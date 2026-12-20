import {t} from './i18n.mjs';
import {jsonTree} from './json-view.mjs';
import {editPair} from './profile-history.mjs';
import {readForm} from './nl2sql-plan.mjs';

const own=(v,k)=>v!=null&&Object.hasOwn(v,k);
const url=(path,params)=>path+'?'+new URLSearchParams(params);
const profileHistory=({schema,profile})=>url('/ai-profiles/history',{schema,profile,page:1,scope:'profile'});

// Preserve full precision, including a seed copied from an existing profile.
function decimal(value){
  const parts=/^([+-]?)(\d*)(?:\.(\d*))?(?:[Ee]([+-]?\d+))?$/.exec(value.trim());
  if(!parts||!(parts[2]||parts[3]))return null;
  const digits=(parts[2]+(parts[3]||'')).replace(/^0+/,'');
  if(!digits)return '0';
  const base=digits.replace(/0+$/,'');
  const scale=Number(parts[4]||0)-(parts[3]?.length||0)+digits.length-base.length;
  if(!Number.isSafeInteger(scale))return null;
  return (parts[1]==='-'?'-':'')+base+'e'+scale;
}
function normalized(node){
  if(!node)throw new Error();
  if(!node.entries)return node.kind==='string'?JSON.stringify(node.value):node.value;
  const items=node.entries.map(([k,v])=>[k,normalized(v)]);
  if(node.kind==='array')return '['+items.map(([,v])=>v).join(',')+']';
  if(new Set(items.map(([k])=>k)).size!==items.length)throw new Error();
  return '{'+items.sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>JSON.stringify(k)+':'+v).join(',')+'}';
}
export function equivalent(key,wanted,actual){
  if(wanted===actual)return true;
  if(['memory_store_name','guardrail'].includes(key)&&wanted===''&&actual===null)return true;
  if(typeof wanted!=='string'||typeof actual!=='string')return false;
  if(['semantic_source','object_list','stop_tokens'].includes(key)){
    try{return normalized(jsonTree(wanted))===normalized(jsonTree(actual));}catch{return false;}
  }
  if(['temperature','max_tokens','seed','top_p','frequency_penalty','presence_penalty'].includes(key)){
    const n=decimal(wanted);return n!==null&&n===decimal(actual);
  }
  return ['comments','annotations','conversation','enforce_object_list','constraints','case_sensitive_values','enable_custom_source_uri'].includes(key)
    &&/^(true|false)$/i.test(wanted.trim())&&wanted.trim().toLowerCase()===actual.trim().toLowerCase();
}

export function diagnose(error,writing=false){
  const raw=String(error?.message||''),status=error?.status;
  const number=raw.match(/(?:\bORA-|Oracle\s*(?:오류|error)\s*[:#]?\s*)(\d{1,5})\b/i)?.[1];
  const code=number?'ORA-'+number.padStart(5,'0'):null;
  const detail=code||(status?'HTTP '+status:'');
  if(status===401||raw===t('ui.b9c067f345b1','로그인 세션이 만료되었습니다. 다시 로그인해 주세요.')||/로그인 세션|session expired/i.test(raw))return {reason:'session',detail};
  if(status===403||code==='ORA-01031'||code==='ORA-24247')return {reason:'denied',detail};
  if(status===404||code==='ORA-20404'||raw===t('ui.0aabadab75aa','변경 이력에서 공통 보관 테이블을 준비해 주세요. 설정 변경은 실행하지 않았습니다.')||
    /저장소.*(?:필요|준비|없)|history.*(?:setup|required|install)|not configured/i.test(raw))return {reason:'missing',detail};
  if(status===409)return {reason:'stale',detail};
  if(status===408||status===502||status===504||/ORA-(03113|03114|12537)/.test(code||'')||(!code&&!status&&writing&&(error instanceof TypeError||error instanceof SyntaxError||/connection lost|network|fetch|timeout|응답을 확인하지 못/i.test(raw))))return {reason:'lost',detail};
  return {reason:'execution',detail};
}

async function attempt(work){
  try{return {value:await work()};}
  catch(error){
    const problem=diagnose(error);
    if(problem.reason==='session')throw Object.assign(new Error(),{status:401});
    return {problem};
  }
}
function historySeq(entries){
  if(!Array.isArray(entries)||entries.some(e=>!Number.isSafeInteger(e.seq)||e.seq<=0))return null;
  return Math.max(0,...entries.map(e=>e.seq));
}
export async function historyBoundary(change,api){
  if(change.kind==='term')return;
  const result=await attempt(()=>api(profileHistory(change)));
  change.floor=historySeq(result.value?.entries);
  change.boundaryError=result.problem;
}
function expectedFields(change){
  if(change.kind==='edit')return [[change.attribute,change.value]];
  const tree=jsonTree(change.input.attributes);
  if(tree?.kind!=='object')throw new Error();
  normalized(tree);
  return [['status',change.input.status],...tree.entries.map(([key,node])=>[key,node.kind==='string'?node.value:normalized(node)])];
}
function snapshotValue(snapshot,key){
  if(key==='status')return snapshot.profile.STATUS;
  if(!own(snapshot.attributes,key))return key==='semantic_source'?'[]':null;
  return snapshot.attributes[key];
}
function matchingEdit(change,entries,fields){
  if(change.floor==null||historySeq(entries)==null)return null;
  const kind=change.kind==='edit'?change.attribute:'CREATE_PROFILE';
  const matches=[];
  for(const e of entries){
    if(e.seq<=change.floor||e.kind!=='EDIT'||e.actor!==change.schema||e.profile!==change.profile)continue;
    const pair=editPair(e);
    if(pair.attribute!==kind)continue;
    const before=JSON.parse(pair.left.payload),after=pair.right&&JSON.parse(pair.right.payload);
    if(change.kind==='create'){
      const r=before.request;
      if(before.exists!==false||before.operation!==kind||!r||
        !['schema','name','kind','source','sourceVersion','description','status','attributes','copyFeedback'].every(k=>r[k]===change.input[k]))continue;
    }else if(!before.exists||before.profile?.PROFILE_NAME!==change.profile||!before.attributes||
      !equivalent(kind,change.before,snapshotValue(before,kind)))continue;
    const sameTarget=after?.exists===true&&after.profile?.PROFILE_NAME===change.profile&&after.attributes&&
      (change.kind==='create'?(after.profile.DESCRIPTION??'')===change.input.description:
        before.profile.PROFILE_ID!=null&&before.profile.PROFILE_ID===after.profile.PROFILE_ID);
    const verified=pair.outcome==='VERIFIED'&&sameTarget&&fields.every(([k,v])=>equivalent(k,v,snapshotValue(after,k)));
    matches.push({seq:e.seq,at:e.eventAt,actor:e.actor,verified:!!verified,outcome:pair.outcome});
  }
  if(matches.length!==1||change.seq!=null&&change.seq!==matches[0].seq)return null;
  change.seq=matches[0].seq;
  return matches[0];
}

async function inspectProfile(change,api){
  const fields=expectedFields(change),values=[];
  const read=attribute=>readForm(api,{schema:change.schema,profile:change.profile,attribute});
  let first;
  for(const [key,expected] of fields){
    const result=await attempt(()=>read(key));
    first??=result.value;
    const actual=result.value?.value;
    values.push({key,expected,actual,problem:result.problem,
      match:actual===undefined?null:equivalent(key,expected,actual)});
    if(result.problem)break;
  }
  // A creation covers multiple attributes. Each version binds the entire profile,
  // but also the field name, so compare the same field at both ends.
  if(fields.length>1&&values.every(v=>v.match!==null)){
    const end=await attempt(()=>read(fields[0][0]));
    if(!end.value||first.version!==end.value.version)return {values:[],problem:end.problem||{reason:'stale'}};
  }
  const history=await attempt(async()=>matchingEdit(change,(await api(profileHistory(change))).entries,fields));
  return {values,history:history.value,problem:values.find(v=>v.problem)?.problem||change.boundaryError||history.problem};
}

const termFields=term=>({term:term.term,definition:term.definition,aliases:term.aliases,
  criteria:term.criteria||'',enabled:term.enabled,rdf:term.rdf??null});
const sameTerm=(a,b)=>normalized(jsonTree(JSON.stringify(termFields(a))))===normalized(jsonTree(JSON.stringify(termFields(b))));
async function inspectTerm(change,api){
  const {draft,original,schema}=change;
  const rev=(original?.revision||0)+1;
  const records=await attempt(()=>api(url('/business-glossary/list',{filter:draft.term,offset:0})));
  const matches=records.value?.rows?.filter(r=>change.id?r.id===change.id:r.term===draft.term);
  if(matches?.length!==1||!matches[0].id||(!change.id&&records.value.more))return {values:[],problem:records.problem||{reason:'missing'}};
  const current=matches[0];
  change.id=current.id;
  const expected={...draft,term:draft.term.trim(),definition:draft.definition.trim(),criteria:draft.criteria?.trim()||'',
    aliases:[...new Set(draft.aliases.map(a=>a.trim()))],rdf:draft.rdf??original?.rdf??null};
  const values=[{key:draft.term,expected:{revision:rev,...termFields(expected)},actual:{revision:current.revision,...termFields(current)},
    match:current.revision===rev&&sameTerm(expected,current)}];
  const history=await attempt(async()=>{
    const {entries}=await api(url('/business-glossary/history',{id:current.id}));
    const found=entries.filter(e=>{
      const c=e.change;
      return /^[1-9]\d*$/.test(e.seq)&&e.actor===schema&&c?.format===1&&c.termId===current.id&&c.after?.id===current.id&&c.after.revision===rev&&
        (original?c.operation==='UPDATE'&&c.before?.id===original.id&&c.before.revision===original.revision&&sameTerm(c.before,original):
          c.operation==='CREATE'&&c.before===null);
    });
    if(found.length!==1)return null;
    const e=found[0];
    return {seq:e.seq,at:e.recordedAt,actor:e.actor,verified:sameTerm(expected,e.change.after),outcome:e.change.operation};
  });
  return {values,history:history.value,problem:history.problem};
}

// The retry path accepts only GET operations. No write payload, token or callback is retained.
export async function inspectChange(change,api){
  const evidence=await (change.kind==='term'?inspectTerm(change,api):inspectProfile(change,api));
  const {values,history,problem}=evidence;
  const known=values.length>0&&values.every(v=>v.match===true);
  const verified=known&&history?.verified&&!problem&&
    (change.acknowledged||change.kind!=='term'&&change.failure?.reason==='lost');
  const state=values.some(v=>v.match===false)?'mismatch':verified?'success':'unknown';
  return {...evidence,state};
}
