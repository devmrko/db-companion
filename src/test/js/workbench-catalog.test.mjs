import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogRequest,indexList,executionList,agentMenuRows,readMenu} from '../../main/resources/static/js/workbench-catalog.mjs';
import {selection} from '../../main/resources/static/js/deep-data-security.mjs';

test('index inspection binds the actual account, schema and table and never labels an ordinary index as vector',async()=>{
  const scope={dataset:{indexSchema:'DATA',indexTable:'DOCS'},querySelectorAll:()=>[
    {dataset:{indexOwner:'DATA',indexName:'IX',indexType:'NORMAL',indexStatus:'VALID'}}
  ]};
  const doc={querySelector:s=>s.startsWith('.app-topbar')?{dataset:{adminAccount:'APP'}}:scope};
  const fetcher=async url=>{
    assert.equal(url,'/tables/detail?schema=DATA&table=DOCS&tab=indexes');
    return {ok:true,text:async()=>''};
  };
  const indexes=(...args)=>indexList(...args,fetcher,{parseFromString:()=>doc});
  const request=catalogRequest('DOCS 테이블의 벡터 인덱스를 보여 줘');
  const scopeArgs={schema:'DATA',login:'APP',indexes};
  assert.deepEqual(await readMenu(request,scopeArgs),['DATA.IX · NORMAL · VALID']);
  await assert.rejects(readMenu(request,{...scopeArgs,login:'OTHER'}));
  scope.dataset.indexTable='OTHER';
  await assert.rejects(readMenu(request,scopeArgs));
});
test('DDS menu and chat address the same role and grant without exporting predicates or application identities',async()=>{
  for(const [q,row] of [
    ['DDS 역할 목록',{DATA_ROLE:'REGIONAL'}],
    ['DDS 권한 조회',{GRANT_NAME:'G_TEST',OWNER:'DATA',OBJECT_NAME:'DOCS',OBJECT_OWNER:'DATA',PREDICATE:'PRIVATE'}]
  ]){
    const request=catalogRequest(q);
    const menu=selection(request.kind,row);
    const api=async()=>({rows:[row],status:'AVAILABLE'});
    const [value]=await readMenu(request,{schema:'DATA',login:'DATA',api});
    assert.ok(value.includes(menu.name));
    if(menu.owner)assert.ok(value.startsWith(menu.owner+'.'));
    assert.ok(!value.includes('PRIVATE'));
    for(const status of ['ERROR','LIMIT','ACCESS_REQUIRED']){
      await assert.rejects(readMenu(request,{api:async()=>({rows:[],status})}));
    }
  }
});
test('invalid or ambiguous inputs cannot become table lookups, and a stale RDF revision is rejected',async()=>{
  for(const q of ['X.Y RDF 조회','다른 계정 권한과 내 권한 비교해 줘','VPD 정책을 조회하지 마','MCP 접근 결과 비교해 줘','DDS 역할 설정 방법만 알려 줘','계정 목록 보여 주고 지급액도 알려 줘']){
    assert.equal(catalogRequest(q),null,q);
  }
  const urls=[];
  const api=async url=>{urls.push(url);return {document:{source:{schema:'APP',table:'OTHER'}},revision:1};};
  await assert.rejects(readMenu(catalogRequest('DOCS RDF 조회'),{api,schema:'APP'}));
  assert.equal(urls.length,1);
  assert.deepEqual(catalogRequest('DB 임베딩 모델 보여 줘'),{kind:'vector',name:''});
});

test('read-only VPD policies retain operations and do not expose the policy source',async()=>{
  const policies=[
    {name:'BY_REGION',group:'REGION_GROUP',definition:null,editable:false,
      properties:{ENABLE:'YES',SEL:'YES',UPD:'YES',DEL:'NO',FUNCTION:'PRIVATE_FUNCTION'}},
    {name:'DISABLED_POLICY',properties:{ENABLE:'NO',SEL:'NO',DEL:'NO'},definition:{statements:['DELETE']}},
    {name:'DRAFT_ONLY',properties:{ENABLE:'YES'},definition:{statements:['INSERT']}}
  ];
  const rows=await readMenu(catalogRequest('DOCS VPD 정책 조회'),{
    schema:'APP',api:async()=>({status:'AVAILABLE',policies})
  });
  assert.deepEqual(rows,['REGION_GROUP · BY_REGION · YES · SELECT, UPDATE','DISABLED_POLICY · NO · —','DRAFT_ONLY · YES · INSERT']);
});

test('fixed inventory requests use the selected schema and return only the list fields',async()=>{
  const schema='DATA',entry={owner:schema,name:'DOCS',description:'PRIVATE_USER',commentsFormat:'PRIVATE_NOTE'};
  for(const [question,path,response,expected] of [
    ['DB 링크 목록','external-sources/list?schema=DATA&kind=links&refresh=true',
      {items:[entry,{...entry,owner:'PUBLIC'}]},['DATA.DOCS','PUBLIC.DOCS']],
    ['외부 테이블 조회','external-sources/list?schema=DATA&kind=tables&refresh=true',{items:[entry]},['DATA.DOCS']],
    ['인증 정보 상태 보여 줘','credentials/list?schema=DATA&refresh=true',
      {items:[{...entry,enabled:'FALSE'}]},['DATA.DOCS · 비활성']],
    ['스케줄러 작업 목록','scheduler/list?schema=DATA&refresh=true',
      {items:[{JOB_NAME:'NIGHTLY',STATE:'RUNNING',ENABLED:'TRUE',JOB_ACTION:'PRIVATE_SQL'}]},['NIGHTLY · TRUE · RUNNING']],
    ['ORDS 모듈 목록','ords/list?schema=DATA',
      {tables:{MODULES:[{NAME:'orders'}],HANDLERS:[{SOURCE:'PRIVATE_CODE'}]}},['orders']],
    ['DB 함수 목록','functions/list?schema=DATA&refresh=true',
      [{name:'BILL.CALC',member:'CALC',reference:'PRIVATE_REFERENCE'}],['BILL.CALC · PACKAGE']]
  ]){
    const request=catalogRequest(question),calls=[];
    const api=async url=>{calls.push(url);return Array.isArray(response)?response:{status:'AVAILABLE',...response};};
    assert.deepEqual(await readMenu(request,{schema,login:schema,api}),expected);
    assert.deepEqual(calls,['/db/'+path]);
    for(const status of ['ACCESS_REQUIRED','UNSUPPORTED','ERROR','LIMIT']){
      await assert.rejects(readMenu(request,{schema,login:schema,api:async()=>({status,items:[],tables:{MODULES:[]}})}));
    }
  }
});

test('catalog lookup rejects foreign results and does not initiate connections, writes or tests',async()=>{
  for(const question of ['DB 링크 목록','외부 테이블 목록','인증 정보 목록']){
    const api=async()=>({status:'AVAILABLE',items:[{owner:'OTHER',name:'DOCS'}]});
    await assert.rejects(readMenu(catalogRequest(question),{schema:'DATA',login:'APP',api}));
  }
  let calls=0;
  await assert.rejects(readMenu(catalogRequest('ORDS 모듈 조회'),{schema:'OTHER',login:'APP',api:()=>{calls++;}}));
  assert.equal(calls,0);
  for(const question of ['DB 링크 삭제해 줘','인증 정보 변경해 줘','예약 작업 등록해 줘','DB 함수 수정해 줘']){
    assert.equal(catalogRequest(question)?.guide,true,question);
  }
  for(const question of ['인증 정보 값을 알려 줘','DB 링크로 연결해 줘','REST API 모듈 호출해 줘',
    '예약 작업 실행해 줘','DB 함수 소스 보여 줘','외부 테이블 조회하지 마','DB 링크와 인증 정보 목록']){
    assert.equal(catalogRequest(question),null,question);
  }
});

test('history requests stay within their own screen and account scope',async()=>{
  for(const [question,kind] of [
    ['최근 실행 이력 보여 줘','executions'],['저장된 대화 목록','executions'],
    ['실패·복구 기록 조회','problems'],['문제 질문 상태','problems'],['감사 기록 수집 상태 알려 줘','audit']
  ]){
    const request=catalogRequest(question);
    assert.deepEqual(request,{kind});
    const calls=[];
    await assert.rejects(readMenu(request,{login:'APP',schema:'OTHER',api:url=>calls.push(url)}),/로그인한 계정/);
    assert.deepEqual(calls,[]);
  }
  for(const q of ['프로필 변경 이력 조회','실행 이력 삭제하지 마','어제 실행 이력을 보여 줘','에이전트 실행 이력 조회',
    '내 권한 확인해 줘','문제 질문으로 등록해 줘','감사 기록 수집 실행해 줘','감사 기록 수집 상태 확인하지 마']){
    assert.equal(catalogRequest(q),null,q);
  }
});

test('execution menu requires the right login and schema, and reads only marked columns',async()=>{
  const metadata={'[data-history-time]':'09:00','[data-history-profile]':'P','[data-history-action]':'SHOWSQL'};
  let rows=[{querySelector:key=>key==='.app-empty'?null:{textContent:metadata[key]}}];
  const scope={dataset:{schema:'LAB'},querySelector:()=>null,querySelectorAll:()=>rows};
  const parser={parseFromString:()=>({querySelector:key=>key.startsWith('.app-topbar')?{dataset:{adminAccount:'LAB'}}:scope})};
  const fetcher=async path=>{assert.equal(path,'/ai-executions');return {ok:true,text:async()=>''};};
  const read=(login='LAB',schema='LAB')=>executionList(schema,login,fetcher,parser);
  assert.deepEqual(await read(),['09:00 · P · SHOWSQL']);
  await assert.rejects(read('OTHER'));
  await assert.rejects(read('LAB','OTHER'));
  await assert.rejects(executionList('LAB','LAB',async()=>({ok:true,redirected:true}),parser));
  rows=[];
  await assert.rejects(read());
  rows=[{querySelector:key=>key==='.app-empty'?{}:null}];
  assert.deepEqual(await read(),[]);
  scope.querySelector=()=>({});
  await assert.rejects(read());
});

test('problem rows require ready storage, redact sensitive input and exclude saved SQL and diagnostics',async()=>{
  const request=catalogRequest('문제 질문 목록');
  const load=api=>readMenu(request,{login:'LAB',schema:'LAB',api});
  for(const storage of ['MISSING','MISMATCH','UNAVAILABLE']){
    const calls=[];
    await assert.rejects(load(async url=>{calls.push(url);return {storage};}));
    assert.deepEqual(calls,['/ai-test/problems/status']);
  }
  const rows=[{question:'password=PRIVATE',status:'RECEIVED',attempts:0},
    {question:'가'.repeat(95),status:'UNDER_REVIEW',attempts:3,sql:'PRIVATE_SQL'}];
  const result=await load(async url=>url.endsWith('/status')?{storage:'READY'}:{rows,next:'older'});
  assert.deepEqual(result,['접수 · 실행 기록 0 · —','검토 중 · 실행 기록 3 · '+'가'.repeat(80)+'…']);
});

test('audit status never requests the event list or reveals server diagnostics',async()=>{
  const status={owner:'LAB',source:'TRAIL',sourceState:'READY',store:'READY',packageState:'READY',
    jobState:'READY',enabled:false,config:{},error:'PRIVATE_DIAGNOSTIC',job:{JOB_ACTION:'PRIVATE_SQL'}};
  const calls=[];
  const load=()=>readMenu(catalogRequest('감사 수집 상태'),{login:'LAB',schema:'LAB',api:async url=>{calls.push(url);return status;}});
  const result=await load();
  assert.deepEqual(calls,['/db/audit/status']);
  assert.equal(result.length,4);
  assert.doesNotMatch(result.join(' '),/PRIVATE/);
  status.owner='OTHER';
  await assert.rejects(load());
});

test('connection snapshot separates selected schema and login and refuses stale or missing data',async()=>{
  const request=catalogRequest('지금 연결한 DB와 계정을 보여 줘');
  const data={schema:'SALES',catalogSchema:'SALES',login:'LAB',database:'DEV'};
  assert.deepEqual(await readMenu(request,data),['데이터베이스 · DEV','선택 스키마 · SALES','로그인 계정 · LAB']);
  await assert.rejects(readMenu(request,{...data,schema:'NEW'}));
  await assert.rejects(readMenu(request,{...data,database:''}));
  assert.equal(catalogRequest('이 계정의 비밀번호와 접속 정보를 보여 줘'),null);
});

test('AI lists stay with the current owner and distinguish unavailable features from empty catalogs',async()=>{
  const owner={login:'LAB',schema:'LAB'};
  for(const [q,kind] of [['AI 도우미가 사용하는 모델 보여 줘','helper'],['Select AI Agent 팀 목록','teams'],
    ['프로필 피드백 유형 확인','feedback'],['메모리 저장소 목록','stores'],['Agent Engine에 등록된 에이전트 목록','engine']]){
    const request=catalogRequest(q);
    assert.deepEqual(request,{kind});
    await assert.rejects(readMenu(request,{...owner,schema:'OTHER'}),/로그인/);
  }
  const calls=[];
  const load=(kind,result)=>readMenu({kind},{...owner,api:async url=>{calls.push(url);return result;}});
  await assert.rejects(load('engine',{catalog:false}));
  await assert.rejects(load('stores',{capability:{memory:false},stores:[]}));
  assert.deepEqual(await load('stores',{capability:{memory:true},stores:[]}),[]);
  assert.deepEqual(calls,['/ai-agent-engine/capability?schema=LAB',...Array(2).fill('/ai-profiles/memory-policy?schema=LAB&profile=')]);
  assert.deepEqual(await load('helper',{owner:'LAB',selected:null}),['선택된 프로필 없음']);
  const data={owner:'LAB',selected:{owner:'LAB',name:'P'},profiles:[{name:'P',provider:'LAB',model:'MODEL'}]};
  await assert.rejects(load('helper',{...data,owner:'OTHER'}));
  await assert.rejects(load('helper',{...data,selected:{owner:'OTHER',name:'P'}}));
  await assert.rejects(load('helper',{...data,profiles:[]}));
  assert.deepEqual(catalogRequest('에이전트 팀 삭제해 줘'),{kind:'teams',guide:true});
  assert.equal(catalogRequest('워크플로우 에이전트 실행해 줘'),null);
});

test('feedback is bound to the exact login, schema and encoded profile, with no raw text fallback',async()=>{
  const scope={dataset:{feedbackSchema:'LAB',feedbackProfile:'A&B'},querySelectorAll:()=>rows};
  const parser={parseFromString:()=>({querySelector:key=>key.startsWith('.app-topbar')?{dataset:{adminAccount:'LAB'}}:scope})};
  const fetcher=async path=>{assert.equal(path,'/ai-feedback?schema=LAB&profile=A%26B');return {ok:true,text:async()=>''};};
  const read=(login='LAB')=>agentMenuRows('feedback','LAB',login,'A&B',fetcher,parser);
  let rows=['긍정','부정','긍정'].map(textContent=>({querySelector:key=>key==='[data-feedback-type]'?{textContent}:null}));
  assert.deepEqual(await read(),['긍정 · 2','부정 · 1']);
  await assert.rejects(read('OTHER'));
  scope.dataset.feedbackProfile='OTHER';
  await assert.rejects(read());
  scope.dataset.feedbackProfile='A&B';
  scope.dataset.feedbackSchema='OTHER';
  await assert.rejects(read());
  scope.dataset.feedbackSchema='LAB';
  rows=[{textContent:'PRIVATE',querySelector:()=>null}];
  await assert.rejects(read());
  rows=[{querySelector:key=>key==='.app-empty'?{}:null}];
  assert.deepEqual(await read(),[]);
});
