import {t} from './i18n.mjs';
import {compareAccess} from './access-comparison.mjs';

// Compare text as returned by JDBC. Never coerce identifiers, masked cells, NULL
// or high precision numbers to JavaScript Number. Keep duplicate rows.
export function baselineRows(text){
  if(typeof text!=='string'||!text.trim()||text.length>32000)return null;
  const lines=text.replace(/\r\n?/g,'\n').replace(/\n$/,'').split('\n');
  if(lines.length>200)return null;
  const rows=lines.map(line=>line.split('\t').map(v=>v==='\\N'?null:v));
  if(rows[0].length>40||rows.some(r=>r.length!==rows[0].length||r.some(v=>v!==null&&(!v.trim()||v.length>2000))))return null;
  return rows;
}
const normalized=rows=>rows.map(row=>JSON.stringify(row)).sort();
export function compareRows(expected,data){
  if(!expected)return 'baseline';
  if(!data||!Array.isArray(data.rows)||!Array.isArray(data.columns))return 'missing';
  if(data.truncated!==false||data.rows.length>200||data.rows.some(r=>!Array.isArray(r)||r.length!==data.columns.length||
      r.some(c=>c?.truncated!==false||(c.value!==null&&typeof c.value!=='string'))))return 'clipped';
  if(data.columns.length!==expected[0].length)return 'columns';
  const left=normalized(expected),right=normalized(data.rows.map(row=>row.map(c=>c.value)));
  return left.length===right.length&&left.every((v,i)=>v===right[i])?'MATCH':'MISMATCH';
}

const fingerprint=/^[a-f0-9]{64}$/;
const present=value=>typeof value==='string'&&value.trim().length>0;
export const normalizeSql=value=>String(value||'').trim().replace(/^```(?:sql)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/i,'$1').trim().replace(/;$/,'').trim();
export function attemptFacts(attempt){
  let meta={};
  try{meta=JSON.parse(attempt?.conditions||'{}')||{};}catch{/* Unstructured older note. */}
  return queryFacts(attempt,meta);
}
function queryFacts(attempt,meta){
  const profile=meta.profileVersion;
  const glossary=meta.businessGlossary;
  const terms=Array.isArray(glossary?.selected)?glossary.selected.map(h=>h?.term):[];
  const conditions=Array.isArray(meta.conditions)?meta.conditions:[];
  const filters=conditions.map(c=>[c?.key,c?.value]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
  const source=attempt?.snapshotKind;
  const generated=source==='USER_SELECTED'||source==='BATCH_USER_SELECTED'||source==='CURRENT_QUERY';
  const isQuery=/^(?:SELECT|WITH)\b/i.test(normalizeSql(attempt?.sql).replace(/^(?:(?:--[^\n]*\n|\/\*[\s\S]*?\*\/)\s*)+/,''));
  const generation=!generated?'unknown':attempt.availability==='FAILED'?'failed':isQuery?'generated':
    attempt.error?.replace(/^phase=.*$/gm,'').trim()?'failed':'unknown';
  const versionValid=profile?.scheme==='AI_PROFILE_SHA256_V1'&&typeof profile.value==='string'&&fingerprint.test(profile.value)&&present(profile.owner)&&present(profile.profile)
    &&attempt?.profile===profile.owner+'.'+profile.profile;
  const validGlossary=!glossary||(glossary.owner===profile?.owner&&glossary.profile===profile?.profile&&glossary.question===attempt?.input
    &&Array.isArray(glossary.selected)&&terms.every(v=>present(v?.id)&&present(v.term)&&Number.isSafeInteger(v.revision)&&v.revision>0));
  const revisionSide=source==='USER_SELECTED'&&['BEFORE','AFTER'].includes(meta.ontologyRevision)?meta.ontologyRevision:null;
  return {generation,source,profile,terms,conditions,revisionSide,answer:meta.confirmationAnswer,
    filters:JSON.stringify([meta.confirmationQuestion||'',meta.confirmationAnswer||'',filters]),
    valid:versionValid&&validGlossary&&(!meta.conditions||Array.isArray(meta.conditions))&&filters.every(([k,v])=>present(k)&&present(v)),
    resultId:meta.resultId,archiveId:source==='USER_SELECTED'&&present(meta.resultId)&&present(meta.archiveId)?meta.archiveId:null};
}

export function inspectBaseline(parent,side,expected){
  const {attempt,archive}=side;
  const facts=attemptFacts(attempt);
  const base={facts,execution:'unknown',verdict:'UNVERIFIED'};
  const fail=reason=>({...base,reason});
  if(!attempt||attempt.parentId!==parent.id||attempt.input!==parent.question)return fail('question');
  if(facts.source==='BATCH_USER_SELECTED')return fail('batch');
  if(facts.generation!=='generated')return fail('noSql');
  if(!facts.archiveId)return fail('link');
  if(!archive)return fail(side.unavailable?'unavailable':'missing');
  if(archive.source==='EXAMPLE'||archive.example===true)return fail('example');
  const data=archive.data;
  if(archive.version!==1||!present(archive.id)||archive.id!==facts.archiveId||archive.question!==parent.question||!data)return fail('question');
  return inspectRows(base,attempt,archive,expected);
}

function inspectRows(base,attempt,{schema,profile,resultId,data},expected){
  const {facts}=base;
  const fail=reason=>({...base,reason});
  if(!facts.valid)return fail('version');
  if(schema!==facts.profile.owner||data.actor!==schema||profile!==facts.profile.profile)return fail('actor');
  if(!present(facts.resultId)||resultId!==facts.resultId||data.searchId!==resultId
    ||!present(data.sql)||normalizeSql(attempt.sql)!==data.sql||!fingerprint.test(data.hash))return fail('link');
  const executed=Date.parse(data.executedAt),generated=Date.parse(attempt.capturedAt);
  if(!Number.isFinite(executed)||!Number.isFinite(generated)||generated>executed)return fail('time');
  base.execution='executed';
  base.generated=generated;
  base.executed=executed;
  base.actor=data.actor;
  const result=compareRows(expected,data);
  if(result==='clipped'||result==='missing')return fail(result);
  base.observed={columns:data.columns,rows:data.rows.map(row=>row.map(c=>c.value))};
  if(result!=='MATCH'&&result!=='MISMATCH')return fail(result);
  return {...base,verdict:result};
}

export function compareBusiness({parent,before,after,expected,scopeConfirmed,dataset,example=false,compareVersions=false}){
  const baseline=baselineRows(expected);
  const a=inspectBaseline(parent,before,baseline),b=inspectBaseline(parent,after,baseline);
  const sameAttempt=before.attempt?.id===after.attempt?.id;
  if(compareVersions!==true)return compareObservations(a,b,baseline,scopeConfirmed,dataset,example,sameAttempt);
  // A retained version identifies the profile settings, not the version of an external catalog.
  const from=a.facts.profile,to=b.facts.profile;
  const pair={owner:from?.owner,profile:from?.profile,before:from?.value,after:to?.value};
  const result=compareObservations(a,b,baseline,scopeConfirmed,dataset,example,sameAttempt,pair);
  if(result.reason==='version'&&from?.value===to?.value&&from?.owner===to?.owner)
    return {...result,reason:'distinctVersions',sides:result.sides.map(s=>({...s,reason:'distinctVersions'}))};
  if(result.change==='UNVERIFIED')return result;
  let reason='';
  if(!present(before.attempt.id)||!present(after.attempt.id)||before.archive.id===after.archive.id)reason='link';
  else if([a,b].some(({facts})=>facts.terms.length||facts.revisionSide)||
      before.archive.conversationId||after.archive.conversationId)reason='contextChanged';
  else if(!present(before.attempt.model)||before.attempt.model!==after.attempt.model)reason='modelChanged';
  if(reason)return {...result,change:'UNVERIFIED',reason,sides:result.sides.map(s=>({...s,verdict:'UNVERIFIED',reason}))};
  return {...result,versionPair:pair};
}

// A new execution is checked directly against its generation. It has no archive or saved attempt yet.
export function compareRetest({parent,before,outcome,execution,expected,scopeConfirmed,dataset,versionPair}){
  const baseline=baselineRows(expected),a=inspectBaseline(parent,before,baseline);
  const selection=outcome?.profile?.selection,confirmation=outcome?.confirmation;
  const attempt={input:outcome?.question,sql:outcome?.text,capturedAt:outcome?.requestedAt,
    profile:selection?.owner+'.'+selection?.name,snapshotKind:'CURRENT_QUERY',
    availability:outcome?.error||outcome?.action!=='SQL'?'FAILED':undefined};
  const facts=queryFacts(attempt,{resultId:outcome?.id,businessGlossary:outcome?.glossary,
    profileVersion:{scheme:'AI_PROFILE_SHA256_V1',owner:selection?.owner,profile:selection?.name,value:outcome?.profile?.version},
    confirmationQuestion:confirmation?.question,confirmationAnswer:confirmation?.answer,conditions:confirmation?.conditions});
  let b={facts,execution:'unknown',verdict:'UNVERIFIED'};
  if(attempt.input!==parent.question)b.reason='question';
  else if(facts.generation!=='generated')b.reason='noSql';
  else if(!execution?.data||execution.error)b.reason='missing';
  else b=inspectRows(b,attempt,{...execution,schema:selection?.owner,profile:selection?.name},baseline);
  return compareObservations(a,b,baseline,scopeConfirmed,dataset,
    [outcome,execution].some(value=>value?.example===true||value?.source==='EXAMPLE'),false,versionPair);
}

function compareObservations(a,b,baseline,scopeConfirmed,dataset,example,sameAttempt,versionPair){
  let reason='';
  if(example)reason='example';
  else if(!scopeConfirmed||!present(dataset))reason='scope';
  else if(a.execution==='executed'&&b.execution==='executed'){
    if(sameAttempt||a.facts.resultId===b.facts.resultId||a.executed>=b.executed||a.generated>=b.generated)reason='time';
    else if(a.actor!==b.actor||a.facts.profile.profile!==b.facts.profile.profile)reason='actor';
    else if(a.facts.filters!==b.facts.filters)reason='filters';
    else if(versionPair){
      const from=a.facts.profile,to=b.facts.profile;
      if(from.value===to.value||from.owner!==to.owner||versionPair.owner!==from.owner||versionPair.profile!==from.profile||
          from.value!==versionPair.before||to.value!==versionPair.after)reason='version';
    }else if(a.facts.profile.value!==b.facts.profile.value)reason='version';
  }
  const sides=[a,b].map(v=>reason?{...v,verdict:'UNVERIFIED',reason:v.reason||reason}:v);
  const [first,last]=sides.map(v=>v.verdict);
  const change=sides.some(v=>v.verdict==='UNVERIFIED')?'UNVERIFIED':first===last?'same':last==='MATCH'?'improved':'regressed';
  return {baseline,sides,change,reason};
}

// The access-summary contract has no SQL result ID or glossary revision.
// It is shown as separate client evidence and never promotes a database verdict.
export function compareClientSummaries(inputs,criteria){
  const reports=inputs.map(input=>input?compareAccess(input,criteria):null);
  const template=reports.find(Boolean);
  if(!template)return [];
  return template.comparisons.map(({expected},i)=>({
    expected,observations:reports.map(report=>{
      const row=report?.comparisons[i];
      const example=report?.source==='EXAMPLE';
      return {checkedAt:report?.checkedAt,actual:row?.actual,issues:row?.issues||['missing'],
        state:!report||example?'UNVERIFIED':row.state,example};
    })
  }));
}

// Two existing consented operations. Do not retry or claim a pair after a partial save.
export async function saveProblemPair(resultId,displayed,post,api,save){
  const sameExecution=execution=>execution?.resultId===resultId&&execution.data?.searchId===resultId&&
    execution.data?.executedAt===displayed?.data?.executedAt&&execution.data?.hash===displayed?.data?.hash;
  if(!displayed?.data||displayed.error||!sameExecution(displayed)||
      !sameExecution((await api('/ai-test/options?refresh=false')).execution))
    throw new Error(t('baseline.stale','결과가 바뀌었습니다. 다시 확인하세요.'));
  const archive=await post('results/save',{resultId,consent:true});
  try{
    const snapshot=await api('/ai-executions/results/detail?'+new URLSearchParams({id:archive.id}));
    if(!sameExecution(snapshot)||snapshot.id!==archive.id)throw new Error(t('baseline.stale','결과가 바뀌었습니다. 다시 확인하세요.'));
    const result=await save();
    const detail=await api('/ai-test/problems/detail?'+new URLSearchParams({id:result.id}));
    if(!detail.attempts.some(item=>{
      const facts=attemptFacts(item);
      return facts.resultId===resultId&&facts.archiveId===archive.id;
    }))throw new Error(t('baseline.link','연결을 확인할 수 없습니다.'));
    return result;
  }catch(error){
    throw new Error(t('baseline.partial','조회 결과는 보관됐습니다. 문제 질문과의 연결을 확인하세요.')+' '+error.message);
  }
}
