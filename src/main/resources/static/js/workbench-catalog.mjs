import {t} from './i18n.mjs';
import {profileLabel} from './ai-assistant.mjs';
import {credentialState} from './credential-state.mjs';
import {collectionFields} from './audit-collection.mjs';
import {problemStatusLabel,problemStorageView} from './problem-status.mjs';
import {containsSecret} from './diagnostic-secrets.mjs';
import {policyStatements} from './vpd-policy.mjs';

// Only fixed menu operations. User input can supply one identifier, never a path or SQL.
const menus={
  connection:'/',accounts:'/db/accounts',account:'/db/accounts',roles:'/db/security',grants:'/db/security',
  vpd:'/db/vpd',vector:'/vector-search',indexes:'/tables',rdf:'/ontology',graphs:'/ontology',
  credentials:'/db/credentials',links:'/db/external-sources?tab=links',tables:'/db/external-sources?tab=tables',
  modules:'/db/ords',jobs:'/db/scheduler',functions:'/db/functions',
  helper:'/ai-assistant',feedback:'/ai-feedback',teams:'/ai-agents',stores:'/ai-memory',engine:'/ai-agent-engine',
  executions:'/ai-executions',problems:'/ai-test/problems',audit:'/db/audit'
};
const tableKinds=['vpd','vector','indexes','rdf'];
const identifier=/^[a-z][a-z0-9_$#]{0,127}$/i;
const msg=(key,...args)=>t('menuRead.'+key,labels[key],...args);
const labels={
  "connection": "접속 정보",
  "connectionHelp": "도우미를 처음 불러온 시점의 정보입니다. 최신 정보는 화면을 새로고침해 확인하세요.",
  "helper": "AI 도우미 모델",
  "feedback": "프로필 피드백 현황",
  "teams": "에이전트 팀 목록",
  "stores": "메모리 저장소 목록",
  "engine": "워크플로우 에이전트 목록",
  "helperHelp": "현재 로그인에서 AI 도우미가 사용하는 프로필과 모델입니다.",
  "feedbackHelp": "선택한 프로필의 첫 페이지에 표시된 피드백을 유형별로 집계합니다.",
  "teamsHelp": "Select AI Agent에 등록된 팀 이름입니다.",
  "storesHelp": "저장소 이름만 표시합니다. 저장된 대화나 기억은 읽지 않습니다.",
  "engineHelp": "Agent Engine에 등록된 이름입니다. 워크플로우를 실행하지 않습니다.",
  "executions": "최근 실행 이력",
  "problems": "저장한 문제 질문",
  "audit": "감사 수집 상태",
  "executionsHelp": "최근 7일(한국 시간) 저장된 대화의 첫 페이지입니다. 일시, 프로필, 작업을 표시합니다.",
  "problemsHelp": "첫 페이지의 상태, 실행 횟수, 질문 앞부분입니다. 전체 내용은 실패·복구 기록에서 확인하세요.",
  "auditHelp": "감사 원본, 저장소, 수집 작업과 마지막 성공 시각입니다. 개별 감사 기록은 감사 화면에서 검색하세요.",
  "accounts": "DB 계정 목록",
  "account": "계정 상태와 직접 부여된 권한",
  "roles": "DDS 데이터 역할",
  "grants": "DDS 데이터 권한",
  "vpd": "VPD 정책",
  "vector": "벡터 열과 DB 임베딩 모델",
  "indexes": "테이블 인덱스",
  "rdf": "온톨로지 RDF",
  "graphs": "속성 그래프",
  "credentials": "인증 정보 목록",
  "links": "DB 링크 목록",
  "tables": "외부 테이블 목록",
  "modules": "REST API 모듈 목록",
  "jobs": "예약 작업 목록",
  "functions": "DB 함수 목록",
  "credentialsHelp": "인증 정보의 소유자, 이름, 활성 상태만 표시합니다.",
  "linksHelp": "조회 가능한 DB 링크입니다. 원격 연결은 시도하지 않습니다.",
  "tablesHelp": "외부 테이블의 소유자와 이름만 표시합니다.",
  "modulesHelp": "본인 스키마의 ORDS 모듈 이름입니다. API를 호출하지 않습니다.",
  "jobsHelp": "작업 이름, 활성 여부, 상태 순으로 표시합니다.",
  "functionsHelp": "독립 함수와 패키지 함수를 구분해 표시합니다.",
  "accountsHelp": "ADMIN이 계정 화면에서 관리할 수 있는 계정과 상태입니다.",
  "accountHelp": "ADMIN 전용입니다. 직접 부여한 시스템·객체 권한만 표시합니다.",
  "rolesHelp": "DBA_DATA_ROLES에서 조회할 수 있는 전체 DB 역할입니다.",
  "grantsHelp": "선택한 스키마에서 보이는 Data Grant와 대상 객체입니다. 사용자별 접근은 별도 검증이 필요합니다.",
  "vpdHelp": "테이블에 보이는 정책, 활성 여부와 적용 구문입니다. 실제로 보이는 행은 따로 확인하세요.",
  "vectorHelp": "열과 조회 가능한 DB 모델을 확인합니다. 임베딩 생성이나 외부 호출은 하지 않습니다.",
  "indexesHelp": "테이블의 전체 인덱스와 DB에 표시된 종류·상태입니다. 벡터 검색에 사용되는지는 실행 계획에서 확인하세요.",
  "rdfHelp": "저장된 최신 온톨로지 정의의 RDF 변환 결과입니다. DB에 적재됐는지는 별도 확인하세요.",
  "graphsHelp": "본인 스키마에서 보이는 그래프와 상태입니다.",
  "unknown": "결과를 확인하지 못했습니다. 메뉴에서 대상과 조회 권한을 확인하세요.",
  "denied": "조회 권한이 필요합니다.",
  "admin": "ADMIN으로 로그인하고 ADMIN 스키마를 선택하세요.",
  "owner": "로그인한 계정의 스키마를 선택하세요.",
  "notFound": "해당 계정이 없습니다.",
  "columns": "벡터 열 · {0}",
  "models": "DB 모델 · {0}",
  "empty": "조회된 항목이 없습니다.",
  "revision": "버전 {0} · 트리플 {1}개",
  "table": "현재 스키마의 테이블 이름을 입력하세요.",
  "panel": "현재 작업에서 조회 결과를 확인하세요.",
  "loading": "조회 중…",
  "detail": "인덱스 상세 보기",
  "lookup": "조회",
  "open": "메뉴 열기",
  "guide": "변경은 해당 메뉴에서 내용을 검토하고 승인하세요. 아직 실행한 작업은 없습니다.",
  "picker": "DB 설정 조회",
  "choose": "조회할 항목을 선택하세요."
};
const endpoint=(path,params)=>path+'?'+new URLSearchParams(params);
const indexesUrl=(schema,table)=>endpoint('/tables/detail',{schema,table,tab:'indexes'});

export function catalogRequest(raw){
  const q=raw.trim().replace(/[.?!。？]+$/u,'').replace(/\s+/g,' ');
  if(/^DB\s*설정\s*조회$/i.test(q))return {kind:'picker'};
  // Explicit changes to these catalogs stay in the original review screens.
  const edit=q.match(/\s*(?:을|를)?\s*(?:생성|추가|삭제|변경|수정|등록|만들어|만들기|활성화|비활성화)(?:해)?(?:\s*(?:줘|주세요))?$/);
  if(edit){
    const subject=q.slice(0,edit.index).trim();
    if(/^(?:DB\s*)?(?:인증\s*정보|credentials?)$/i.test(subject))return {kind:'credentials',guide:true};
    const read=catalogRequest(subject+' 조회');
    if(read&&read.kind!=='picker')return {...read,guide:true};
    if(/^(?:DB\s*)?(?:계정|사용자)$/i.test(subject))return {kind:'accounts',guide:true};
    return null;
  }
  const read=q.replace(/\s*(?:을|를)?\s*(?:좀\s*)?(?:조회(?:해)?|확인(?:해)?|보여|알려|찾아)(?:\s*(?:줘요?|주세요|주시겠어요|줄래요?|봐))?$/,'').trim();
  if(q===read&&!/(?:목록|현황|상태)$/.test(q))return null;
  const subject=read.replace(/^(?:현재 스키마의|현재|지금)\s+/,'').replace(/\s*(?:목록|현황)$/,'').trim();
  if(/^(?:(?:DB\s*)?(?:접속|연결)\s*정보|(?:연결한|접속한)\s*(?:DB|데이터베이스)(?:와\s*(?:로그인\s*)?계정)?|선택한\s*스키마)$/i.test(subject))return {kind:'connection'};
  if(/^(?:DB\s*)?(?:계정|사용자 계정)$/i.test(subject)&&/(?:목록|현황)/.test(read))return {kind:'accounts'};
  if(/^(?:DB\s*)?(?:인증\s*정보|credentials?)(?:\s*상태)?$/i.test(subject)&&/(?:목록|현황|상태)/.test(read))return {kind:'credentials'};
  if(/^(?:DB|데이터베이스)\s*(?:링크|links?)$/i.test(subject))return {kind:'links'};
  if(/^(?:외부\s*테이블|external\s*tables?)$/i.test(subject))return {kind:'tables'};
  if(/^(?:ORDS|REST\s*API)\s*모듈$/i.test(subject))return {kind:'modules'};
  if(/^(?:DB\s*)?(?:예약\s*작업|스케줄러\s*(?:작업|잡|jobs?)|작업\s*스케줄)(?:\s*상태)?$/i.test(subject))return {kind:'jobs'};
  if(/^(?:DB|데이터베이스)\s*함수$/i.test(subject))return {kind:'functions'};
  if(/^(?:최근\s*)?(?:AI\s*)?(?:실행\s*(?:이력|내역|기록)|저장(?:한|된)\s*대화)$/i.test(subject))return {kind:'executions'};
  if(/^(?:최근\s*)?(?:저장(?:한|된)\s*)?(?:문제\s*질문|실패\s*·?\s*복구\s*기록)(?:\s*상태)?$/.test(subject))return {kind:'problems'};
  if(/^감사\s*(?:기록\s*)?수집\s*(?:작업\s*)?상태$/.test(subject))return {kind:'audit'};
  if(/^(?:AI\s*)?도우미(?:가\s*사용하는|의)?\s*(?:현재\s*)?(?:모델|프로필|설정)(?:\s*상태)?$/i.test(subject))return {kind:'helper'};
  if(/^(?:(?:(?:이|선택한)\s*)?프로필(?:의)?\s*)?(?:AI\s*)?(?:피드백|feedback)(?:\s*유형)?$/i.test(subject))return {kind:'feedback'};
  if(/^(?:Select\s*AI\s*)?(?:에이전트|Agent)\s*(?:팀|Teams?)$/i.test(subject))return {kind:'teams'};
  if(/^(?:(?:에이전트|Agent)\s*)?(?:메모리\s*저장소|Memory\s*Stores?)$/i.test(subject))return {kind:'stores'};
  if(/^(?:등록된\s*)?(?:워크플로우?|Agent\s*Engine)(?:에\s*등록된)?\s*(?:에이전트|Agents?)$/i.test(subject))return {kind:'engine'};
  const account=/^([a-z][a-z0-9_]{2,29})\s+(?:DB\s*)?계정(?:의)?\s*(?:상태|(?:시스템\s*)?권한)$/i.exec(subject);
  if(account)return {kind:'account',name:account[1].toUpperCase()};
  if(/^(?:DDS\s*(?:데이터\s*)?역할|DDS\s*data roles?)$/i.test(subject))return {kind:'roles'};
  if(/^DDS\s*(?:정책|데이터\s*권한|권한|data grants?)$/i.test(subject))return {kind:'grants'};
  if(/^(?:Property\s*Graph|속성\s*그래프)(?:\s*상태)?$/i.test(subject))return {kind:'graphs'};
  const match=/^(?:(?!DB\s+임베딩)([a-z][a-z0-9_$#]{0,127})(?:\s*테이블)?(?:의|에|에서)?\s+)?(VPD(?:\s*정책)?|벡터\s*인덱스|(?:DB\s*)?임베딩(?:\s*모델)?|벡터\s*(?:열|컬럼)|RDF(?:\s*정의)?)(?:\s*상태)?$/i.exec(subject);
  if(!match)return null;
  const kind=/^VPD/i.test(match[2])?'vpd':/^RDF/i.test(match[2])?'rdf':/인덱스/.test(match[2])?'indexes':'vector';
  return {kind,name:match[1]?.toUpperCase()||''};
}

function requireResult(valid){
  if(!valid)throw new Error(msg('unknown'));
}
function list(rows){
  requireResult(Array.isArray(rows));return rows;
}
function available(data){
  if(data?.status!=='AVAILABLE')throw new Error(msg(data?.status==='ACCESS_REQUIRED'?'denied':'unknown'));
}
function field(v){requireResult(typeof v==='string'&&v.trim());return v;}
const line=(...items)=>items.filter(Boolean).join(' · ');

// Server-rendered lists must match the signed-in account before reading any cells.
async function menuDocument(url,login,fetcher,parser){
  const response=await fetcher(url,{cache:'no-store',headers:{Accept:'text/html'}});
  requireResult(response.ok&&!response.redirected);
  const doc=parser.parseFromString(await response.text(),'text/html');
  requireResult(doc.querySelector('.app-topbar[data-admin-account]')?.dataset.adminAccount===login);
  return doc;
}

function feedbackUrl(schema,profile){
  return endpoint(menus.feedback,{schema,profile});
}

// Use only marked names and feedback types. Never copy question text or team descriptions.
export async function agentMenuRows(kind,schema,login,profile,fetcher=fetch,parser=new DOMParser()){
  const feedback=kind==='feedback';
  requireResult(feedback||kind==='teams');
  if(feedback)field(profile);
  const doc=await menuDocument(feedback?feedbackUrl(schema,profile):menus.teams,login,fetcher,parser);
  const scope=doc.querySelector(feedback?'[data-feedback-schema]':'[data-team-schema]');
  requireResult(scope&&(feedback?scope.dataset.feedbackSchema===schema&&scope.dataset.feedbackProfile===profile:
    scope.dataset.teamSchema===schema));
  const rows=Array.from(scope.querySelectorAll('tbody tr'));
  requireResult(rows.length);
  if(rows.length===1&&rows[0].querySelector('.app-empty'))return [];
  const values=rows.map(row=>field(row.querySelector(feedback?'[data-feedback-type]':'[data-team-name]')?.textContent?.trim()));
  if(!feedback)return values;
  const counts=new Map();
  for(const type of values)counts.set(type,(counts.get(type)||0)+1);
  return Array.from(counts,([type,count])=>line(type,String(count)));
}

export async function executionList(schema,login,fetcher=fetch,parser=new DOMParser()){
  const doc=await menuDocument(menus.executions,login,fetcher,parser);
  const scope=doc.querySelector('[data-execution-history]');
  requireResult(scope?.dataset.schema===schema&&!scope.querySelector('.app-execution-error'));
  const rows=Array.from(scope.querySelectorAll('.app-execution-table tbody tr'));
  requireResult(rows.length);
  if(rows.length===1&&rows[0].querySelector('.app-empty'))return [];
  return rows.map(row=>line(...['time','profile','action'].map(key=>
    field(row.querySelector('[data-history-'+key+']')?.textContent?.trim()))));
}

export async function indexList(schema,table,login,fetcher=fetch,parser=new DOMParser()){
  const doc=await menuDocument(indexesUrl(schema,table),login,fetcher,parser);
  const scope=doc.querySelector('[data-index-schema]');
  requireResult(scope?.dataset.indexSchema===schema&&scope.dataset.indexTable===table);
  const cells=Array.from(scope.querySelectorAll('[data-index-name]'));
  requireResult(cells.length||scope.querySelector('.app-empty'));
  return cells.map(({dataset:d})=>line(field(d.indexOwner)+'.'+field(d.indexName),field(d.indexType),d.indexStatus||'—'));
}

export async function readMenu({kind,name},{api,post,schema,login,database,catalogSchema,indexes=indexList}){
  if(kind==='connection'){
    requireResult(field(catalogSchema)===schema);
    return [line(t('ui.cb53ca6fdafa','데이터베이스'),field(database)),line(t('ui.6e84bc961027','선택 스키마'),schema),
      line(t('ui.fb0853b6412a','로그인 계정'),field(login))];
  }
  if(kind==='account'||kind==='accounts'){
    if(login!=='ADMIN'||schema!=='ADMIN')throw new Error(msg('admin'));
    if(kind==='accounts')return list(await api('/db/accounts/targets')).map(a=>line(field(a.name),field(a.accountStatus)));
    requireResult(typeof name==='string'&&/^[A-Z][A-Z0-9_]{2,29}$/.test(name));
    const a=await api(endpoint('/db/accounts/status',{name}));
    requireResult(a?.name===name&&typeof a.exists==='boolean');
    if(!a.exists)return [msg('notFound')];
    return [line(name,field(a.accountStatus)),...list(a.privileges).map(field),...list(a.packages).map(field)];
  }
  if(kind==='roles'||kind==='grants'){
    const data=await api(endpoint('/db/security/list',{schema,kind,refresh:'true'}));
    available(data);
    return list(data.rows).map(r=>kind==='roles'?field(r.DATA_ROLE):
      line(field(r.OWNER)+'.'+field(r.GRANT_NAME),field(r.OBJECT_OWNER)+'.'+field(r.OBJECT_NAME),r.OBJECT_TYPE));
  }
  if(['executions','problems','audit','helper','feedback','teams','stores','engine'].includes(kind)&&login!==schema)throw new Error(msg('owner'));
  if(kind==='helper'){
    const data=await api('/ai-assistant/options?refresh=false');
    requireResult(data?.owner===login);
    if(data.selected===null)return [t('assistant.notSelected','선택된 프로필 없음')];
    requireResult(data.selected?.owner===login);
    const selected=list(data.profiles).filter(item=>item.name===data.selected.name);
    requireResult(selected.length===1);
    const [item]=selected;
    field(item.name);field(item.provider);
    return [profileLabel(item)];
  }
  if(kind==='teams'||kind==='feedback')return agentMenuRows(kind,schema,login,name);
  if(kind==='stores'){
    const data=await api(endpoint('/ai-profiles/memory-policy',{schema,profile:''}));
    requireResult(data?.capability?.memory===true);
    return list(data.stores).map(store=>field(store.name));
  }
  if(kind==='engine'){
    const status=await api(endpoint('/ai-agent-engine/capability',{schema}));
    requireResult(status?.catalog===true);
    const rows=await api(endpoint('/ai-agent-engine/agents',{schema}));
    return list(rows).map(agent=>field(agent.name));
  }
  if(kind==='executions')return executionList(schema,login);
  if(kind==='problems'){
    const status=problemStorageView((await api('/ai-test/problems/status')).storage);
    if(!status.ready)throw new Error(status.message);
    const page=await api('/ai-test/problems/list?before=');
    return list(page.rows).map(item=>{
      requireResult(Number.isSafeInteger(item.attempts)&&item.attempts>=0);
      const question=field(item.question).trim();
      const preview=containsSecret(question)?'—':question.length>80?question.slice(0,80)+'…':question;
      return line(problemStatusLabel(field(item.status)),t('workbench.attempts','실행 기록')+' '+item.attempts,preview);
    });
  }
  if(kind==='audit'){
    const status=await api('/db/audit/status');
    requireResult(status?.owner===login&&typeof status.enabled==='boolean'&&status.config&&typeof status.source==='string');
    for(const key of ['sourceState','store','packageState','jobState'])field(status[key]);
    return collectionFields(status).map(([key,value])=>line(t('audit.'+key,key),value));
  }
  if(kind==='modules'){
    if(schema!==login)throw new Error(msg('owner'));
    const snapshot=await api(endpoint('/db/ords/list',{schema}));
    available(snapshot);
    return list(snapshot.tables?.MODULES).map(row=>field(row.NAME));
  }
  if(kind==='functions'){
    const items=await api(endpoint('/db/functions/list',{schema,refresh:'true'}));
    return list(items).map(item=>line(field(item.name),item.member?'PACKAGE':'FUNCTION'));
  }
  if(kind==='links'||kind==='tables'){
    const data=await api(endpoint('/db/external-sources/list',{schema,kind,refresh:'true'}));
    available(data);
    return list(data.items).map(item=>{
      requireResult(item.owner===schema||kind==='links'&&item.owner==='PUBLIC');
      return field(item.owner)+'.'+field(item.name);
    });
  }
  if(kind==='jobs'){
    const data=await api(endpoint('/db/scheduler/list',{schema,refresh:'true'}));
    available(data);
    return list(data.items).map(job=>line(field(job.JOB_NAME),job.ENABLED||'—',job.STATE||'—'));
  }
  if(kind==='credentials'){
    const data=await api(endpoint('/db/credentials/list',{schema,refresh:'true'}));
    available(data);
    return list(data.items).map(item=>{
      requireResult(item.owner===schema);
      return line(field(item.owner)+'.'+field(item.name),credentialState(item.enabled));
    });
  }
  if(kind==='graphs'){
    if(schema!==login)throw new Error(msg('owner'));
    const graphs=await post('/ontology/metadata-graph/list',{schema});
    return list(graphs).map(g=>line(field(g.name),field(g.status),g.nodesStatus,g.edgesStatus));
  }
  requireResult(tableKinds.includes(kind)&&typeof name==='string'&&identifier.test(name));
  const params={schema,table:name};
  if(kind==='indexes')return indexes(schema,name,login);
  if(kind==='vpd'){
    const data=await api(endpoint('/db/vpd/list',params));
    available(data);
    return list(data.policies).map(p=>line(p.group,field(p.name),p.properties?.ENABLE||'—',
      policyStatements(p.properties??{},p.definition?.statements).join(', ')||'—'));
  }
  if(kind==='vector'){
    const data=await api(endpoint('/vector-search/metadata',{...params,refresh:'true'}));
    requireResult(data?.columns?.length);
    const columns=list(data.columns).filter(c=>c.type==='VECTOR').map(c=>field(c.name));
    const options=data.options;
    const models=options?.modelError?msg('unknown'):list(options?.models).map(m=>field(m.owner)+'.'+field(m.name)).join(', ');
    return [msg('columns',columns.join(', ')||msg('empty')),msg('models',models||msg('empty'))];
  }
  const entry=await api(endpoint('/ontology/detail',params));
  const source=entry?.document?.source,revision=entry?.revision;
  requireResult(source?.schema===schema&&source.table===name&&Number.isSafeInteger(revision)&&revision>0);
  const rdf=await api(endpoint('/ontology/rdf',{...params,revision}));
  return [msg('revision',revision,list(rdf.triples).length),field(rdf.versionIri)];
}

export function mountMenuRead(request,context){
  const {kind}=request;
  const {workspace,el,link,button,say,checkAccount,doc,login}=context;
  const selected=()=>doc.querySelector?.('[data-schema-select]')?.value||context.catalogSchema||login;
  const schema=selected();
  if(kind==='picker'){
    const host=workspace(msg('picker'),'select');
    say('assistant',msg('choose'));
    for(const item of Object.keys(menus)){
      if(item==='account'||item==='accounts'&&login!=='ADMIN')continue;
      host.append(button(msg(item),()=>{
        if(host.isConnected===false)return;
        say('user',msg(item));return mountMenuRead({kind:item},context);
      }));
    }
    return;
  }
  if(request.guide){
    const host=workspace(msg(kind),'select');
    say('assistant',msg('guide'));
    host.append(el('p',msg('guide')));link(host,msg('open'),menus[kind]);
    return;
  }
  if(kind==='feedback'&&!context.profile?.()&&context.withTarget){
    return context.withTarget(()=>mountMenuRead(request,context));
  }
  const profile=kind==='feedback'?context.profile?.():null;
  const needsName=tableKinds.includes(kind)&&!request.name;
  const body=workspace(msg(kind),needsName?'select':'result');
  const hint=msg(kind+'Help');
  body.append(el('p',line(schema,hint),'app-filter-message'));
  // Deliberately exclude dictionary values from the conversation sent to the model.
  say('assistant',needsName?msg('table'):msg('panel'));
  const output=el('div');output.setAttribute('role','status');
  const current=()=>{
    checkAccount();
    if(body.isConnected===false)return false;
    if(selected()!==schema||kind==='feedback'&&context.profile?.()!==profile){output.replaceChildren(el('p',msg('unknown')));return false;}
    return true;
  };
  async function load(name){
    if(!current())return;
    output.replaceChildren(el('p',msg('loading')));
    try{
      const items=await readMenu({kind,name},{...context,schema});
      if(!current())return;
      const list=el('ul');
      output.replaceChildren(el('h3',line(msg(kind),name)),items.length?list:el('p',msg('empty')));
      let offset=0;
      function moreItems(){
        for(const value of items.slice(offset,offset+20))list.append(el('li',value));
        offset+=20;
        more.hidden=offset>=items.length;
      }
      const more=button(t('jsonView.more','더 보기'),moreItems);
      moreItems();if(!more.hidden)output.append(more);
      if(kind==='indexes')link(output,msg('detail'),indexesUrl(schema,name));
    }catch(error){
      if(error.status===401||error.status===403)throw error;
      if(current())output.replaceChildren(el('p',error.message||msg('unknown'),'app-alert is-error'));
    }
  }
  if(needsName){
    const input=el('input',undefined,'form-control');input.maxLength=128;
    const label=el('label',msg('table'));label.append(input);
    body.append(label,button(msg('lookup'),()=>load(input.value.trim().toUpperCase())));
    input.addEventListener('input',()=>output.replaceChildren());
  }
  body.append(output);
  link(body,msg('open'),profile?feedbackUrl(schema,profile):menus[kind]);
  if(!needsName)return load(profile||request.name);
}
