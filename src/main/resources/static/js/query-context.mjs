import {t} from './i18n.mjs';
import {automaticSelection,validSelection,selectionRequest,sameSelection} from './business-glossary.mjs';

const label=(key,fallback)=>t('queryContext.'+key,fallback);
const stale=()=>new Error(label('stale','프로필, 용어 또는 관계를 확인할 수 없습니다. 질문과 조회 범위를 다시 확인하세요.'));
const conflict=()=>new Error(label('missing','일치하는 용어가 없거나 정의가 충돌합니다. 용어와 질문을 확인하세요.'));
function list(value){
  const data=JSON.parse(value||'[]');
  if(!Array.isArray(data))throw stale();
  return data;
}

export async function profileScope(api,schema,name){
  const detail=await api('/ai-test/profile');
  if(!schema||!name||detail.profile?.name!==name||detail.profile.status!=='ENABLED')throw stale();
  const attrs=new Map(detail.attributes.map(({name,value})=>[name.toLowerCase(),value]));
  const sources=list(attrs.get('semantic_source'));
  const objects=list(attrs.get('object_list'));
  if(!objects.length||objects.some(o=>!o?.owner||!o.name||/[%*]/.test(o.owner+o.name))
    ||/^exclude$/i.test(attrs.get('object_list_mode')))throw new Error(label('objects','먼저 프로필에서 조회할 개별 테이블이나 뷰를 지정하세요.'));
  if(sources.length){
    const status=await api('/ai-profiles/semantic?'+new URLSearchParams({schema}));
    if(!status.supported||sources.some(name=>!status.sources.some(s=>s.name===name&&s.status==='ENABLED')))throw stale();
  }
  return {schema,name,sources,objects:objects.map(o=>o.owner+'.'+o.name)};
}

export function checkTerms(scope,question,search){
  const ids=automaticSelection(search);
  if(!ids)throw new Error(label('limit','용어 전송 한도를 넘었습니다. 질문 범위를 좁혀 주세요.'));
  if(scope.sources.length||!search.id||search.owner!==scope.schema||!validSelection(search,ids,question,scope.name))throw stale();
  if(!ids.length||search.hits.some(h=>!h.term.enabled||!h.term.revision||!h.term.definition?.trim())
    ||search.targets.some(t=>t.termIds.length!==1||!ids.includes(t.termIds[0])))throw conflict();
  return ids;
}
export function checkEvidence(scope,question,snapshot){
  if(scope.sources.length||!snapshot?.hash||snapshot.schema!==scope.schema||snapshot.question!==question
    ||!snapshot.references?.length||snapshot.references.some(r=>r.schema!==scope.schema||!scope.objects.includes(r.schema+'.'+r.table)))throw stale();
}
export function contextRoutes(scope,question,result){
  if(scope.sources.length||!result.id||result.limited||result.schema!==scope.schema||result.question!==question)throw stale();
  const items=new Map(result.evidence.map(e=>[e.id,e]));
  return result.routes.filter(route=>route.id&&route.tables.length&&route.tables.every(table=>scope.objects.includes(scope.schema+'.'+table))
    &&route.evidence.length&&route.evidence.every(id=>{
      const e=items.get(id);
      return e?.usable&&route.tables.includes(e.source)&&(!e.target||route.tables.includes(e.target));
    })&&route.relations.every(id=>route.evidence.includes(id)&&items.get(id).kind==='RELATION'))
    .map(route=>({...route,caption:[route.tables.join(' → '),...route.relations.map(id=>{
      const e=items.get(id);
      return e.source+'('+e.from.join(', ')+') → '+e.target+'('+e.to.join(', ')+')';
    })].join(' · ')}));
}

export function scopeLines(scope,search,snapshot){
  return [
    label('scope','프로필 객체 목록')+' · '+scope.objects.join(', '),
    ...(scope.sources.length?[label('semantic','시맨틱 소스만 사용합니다. 실제로 참조한 정의는 확인되지 않았습니다.')+' '+scope.sources.join(', ')]:[]),
    ...(search?.hits||[]).map(({term})=>term.term+' v'+term.revision+' · '+term.definition),
    ...(snapshot?[snapshot.route+' · '+snapshot.references.map(r=>r.table+' v'+r.revision).join(', ')]:[])
  ];
}
export function contextRequest(scope,question,search,snapshot){
  const ids=search?checkTerms(scope,question,search):[];
  if(snapshot)checkEvidence(scope,question,snapshot);
  if(!scope.sources.length&&!search)throw conflict();
  return {...selectionRequest(Boolean(search),search,ids),useOntology:Boolean(snapshot),evidenceHash:snapshot?.hash??null};
}
export function matchesContext(value,scope,question,search,snapshot,answer){
  const p=value?.preview?.profile?.selection;
  return Boolean(value?.preview?.token)&&p?.owner===scope.schema&&p.name===scope.name&&value.question===question&&value.action==='SQL'
    &&(!search||value.glossary?.owner===scope.schema&&Array.isArray(value.glossary.selected))
    &&sameSelection(value.glossary,Boolean(search),search,search?.hits.map(h=>h.term.id)||[])
    &&(value.evidence?.hash??null)===(snapshot?.hash??null)
    &&(!snapshot||value.evidence.schema===scope.schema&&value.evidence.question===question&&value.evidence.route===snapshot.route
      &&value.evidence.references?.length===snapshot.references.length&&snapshot.references.every(r=>
        value.evidence.references.some(v=>v.schema===r.schema&&v.table===r.table&&v.revision===r.revision)))
    &&(!answer?!value.confirmation:value.confirmation?.answer===answer.confirmationAnswer&&value.confirmation.question===answer.confirmationQuestion
      &&value.confirmation.originalQuestion===question&&value.confirmation.conditions?.length===answer.conditions.length
      &&answer.conditions.every(c=>value.confirmation.conditions.some(a=>a.key===c.key&&a.value===c.value&&a.topic===c.topic)));
}

// The search and path choice are local database operations. Only a later approved
// preview may be sent to a model. Both screens display the same subset of routes.
export async function reviewContext({api,post,schema,name,question,show,choose,active,accept}){
  const scope=await profileScope(api,schema,name);
  if(!active())return;
  show(...scopeLines(scope));
  if(scope.sources.length)return choose(label('useSource','시맨틱 소스 사용'),()=>accept(scope,null,null));
  const status=await api('/business-glossary/status');
  if(status.owner!==schema||status.table!=='READY')throw conflict();
  const search=await post('/business-glossary/search',{question,profile:name,useText:false});
  if(!active())return;
  try{checkTerms(scope,question,search);}
  catch(error){
    // Keep definitions in the local review panel. The existing API sends all
    // matching definitions together, so a conflict requires a revised question.
    if(search.owner===schema&&search.profile===name&&search.question===question
      &&search.targets.some(v=>v.termIds.length>1)&&!search.more){
      show(label('conflict','같은 표현에 여러 정의가 있습니다. 원하는 용어를 명시해 질문을 다시 입력하세요.'),
        ...search.hits.map(({term})=>term.term+' v'+term.revision+' · '+term.definition));
    }
    throw error;
  }
  show(...scopeLines(scope,search).slice(1));
  choose(label('terms','용어만 첨부'),()=>accept(scope,search,null));
  choose(label('relations','테이블 관계 찾기'),async()=>{
    const result=await post('/ai-test/evidence/search',{schema,question,anchor:''});
    if(!active())return;
    const routes=contextRoutes(scope,question,result);
    if(!routes.length)throw stale();
    for(const route of routes)choose(route.caption,async()=>{
      checkTerms(scope,question,search);
      const saved=await post('/ai-test/evidence/choose',{searchId:result.id,route:route.id});
      if(!active())return;
      checkEvidence(scope,question,saved);
      if(saved.route!==route.id||saved.references.length!==route.tables.length
        ||route.tables.some(table=>!saved.references.some(r=>r.table===table)))throw stale();
      await accept(scope,search,saved);
    });
  });
}
