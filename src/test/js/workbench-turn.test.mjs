import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {sidebarItem} from '../../main/resources/static/js/assistant-navigation.mjs';
import {glossaryLookup,localTask,scottRequest,releaseRequest,releaseFollowUp,ontologyQuestion,ontologyFollowUp,ontologyChoice,ontologyMeaning,conditionRequest,questionParts,manageQuestion,questionEdit,revisedQuestion,comparisonEditConflict,visibleChoice} from '../../main/resources/static/js/workbench-turn.mjs';
import {mountWorkbench} from '../../main/resources/static/js/setup-workbench.mjs';
import {conditionFixture} from './condition-fixture.mjs';
import {metadataRequest} from '../../main/resources/static/js/workbench-turn.mjs';

test('direct requests are separated from questions about changing a policy',()=>{
  for(const q of ['이 작업을 취소해 줘','미리보기 취소','생성안을 취소해 주세요'])assert.equal(localTask(q),'cancel');
  assert.notEqual(localTask('생성안을 취소하지 마세요'),'cancel');
  for(const q of ['지금 AI를 쓰려면 뭐가 더 필요해?','현재 DB에서 AI를 사용하려면 뭐가 더 필요해?','AI 조회 준비 상태'])assert.equal(localTask(q),'readiness');
  for(const q of ['두 사용자가 같은 주문을 볼 때 금액이 어떻게 보이는지 확인해 줘.','MCP 접근 결과를 비교해 줘','두 사용자의 접근 권한을 비교해 줘'])assert.equal(localTask(q),'access');
  for(const q of ['두 사용자 권한 변경을 확인해 줘','업무 용어 연결하지 마','주문을 보여주지 마','사용자 생성 후 권한을 비교해 줘'])assert.equal(localTask(q),'');
  for(const q of ['두 번째 걸로 해 줘','2번','2번째 선택','SECOND'])assert.deepEqual(visibleChoice(q,['ONE','SECOND']),{name:'SECOND'});
  assert.equal(visibleChoice('2번 말고 1번',['ONE','SECOND']),null);
  assert.equal(visibleChoice('두 번째가 뭐야?',['ONE','SECOND']),null);
  assert.equal(visibleChoice('3번',['ONE','SECOND']).name,null);
});

test('SCOTT setup routes explicit installation only to review and keeps data queries separate',()=>{
  for(const q of ['SCOTT 예제 스키마 설치해 줘','예제 스키마 설치 SQL 보여 줘','EMP·DEPT 예제 데이터 설치 준비해 주세요'])
    assert.equal(scottRequest(q),'preview',q);
  for(const q of ['SCOTT 설치 상태 확인해 줘','스콧 예제 설치됐나요?'])assert.equal(scottRequest(q),'status',q);
  for(const q of ['SCOTT 기존 데이터 재검증해 줘','EMP와 DEPT 다시 확인해 줘'])assert.equal(scottRequest(q),'verify',q);
  for(const q of ['SCOTT 계정 생성해 줘','SCOTT 설치하지 마세요','EMP와 DEPT를 삭제하고 재설치해 줘',
    'SCOTT 예제 스키마 메뉴 열어 줘','SCOTT 설치 방법 알려줘','SCOTT 월급 합계 보여 줘','EMP DEPT 조인해 줘',
    '다른 계정에 SCOTT 설치해줘','SCOTT 설치 미리보기 취소해 줘'])assert.equal(scottRequest(q),'',q);
});

test('SCOTT changes in word order retain the request and checking installation never means preview',()=>{
  for(const q of ['기존 SCOTT 데이터 재검증해 줘','이미 설치된 스콧 예제 데이터가 맞는지 확인해 주세요',
    '기존 EMP랑 DEPT를 다시 검증해 줄래요?','SCOTT 예제 데이터가 정상인지 확인해 줘','설치된 SCOTT 테이블을 다시 점검해 줘'])
    assert.equal(scottRequest(q),'verify',q);
  for(const q of ['SCOTT 설치 가능 여부 좀 확인해 줘','SCOTT 설치 확인해 줘','SCOTT 예제가 설치돼 있는지 확인해 줘','스콧에 예제 데이터가 이미 있나요?',
    '현재 SCOTT 설치 상태만 알려 줘','SCOTT 설치 여부를 확인해 주세요','SCOTT 설치 가능한지 확인해 줘'])
    assert.equal(scottRequest(q),'status',q);
  for(const q of ['SCOTT 설치 SQL만 보여 줘','스콧 예제 스키마를 설치해 줄래요?','SCOTT 설치 SQL 미리 보여 주세요'])
    assert.equal(scottRequest(q),'preview',q);
});

test('SCOTT follow-ups need active context, and never interpret general queries or approval as installation',()=>{
  for(const [q,expected] of [['그럼 다시 검증해 줘','verify'],['기존 데이터 좀 다시 검증해 줘','verify'],['기존 데이터가 맞는지 확인해 주세요','verify'],
    ['그럼 설치 상태는?','status'],['다시 상태 확인해 줘','status'],['설치 SQL만 보여 줘','preview'],
    ['그럼 설치해 줘','preview'],['SQL 미리보기 보여줘','preview']]){
    assert.equal(scottRequest(q),'',q);
    assert.equal(scottRequest(q,true),expected,q);
  }
  for(const q of ['현재 주문 내역 다시 검증해 줘','그럼 다른 계정으로 설치해 줘','승인','실행해 줘','그대로 진행해',
    'SCOTT.EMP 급여 합계 알려 줘','이전 SQL 보여줘','SCOTT 설치하지 마세요','재설치해 줘','설치 방법만 알려줘',
    '내 권한 확인해 줘','설치 미리보기 취소해 줘','EMP랑 DEPT 조인해 줘','SCOTT 계정을 만들어 줘'])
    assert.equal(scottRequest(q,true),'',q);
});

test('release requests only open the manager with an explicit version or history',()=>{
  for(const q of ['업무 지식 v2를 운영 버전과 비교해 줘','시맨틱 2번 버전 내용 보여 줘','업무 지식 버전 2 조회해 줘'])
    assert.deepEqual(releaseRequest(q),{number:2,history:false,prepare:false},q);
  assert.deepEqual(releaseRequest('업무 지식 v2로 운영 전환해 줘'),{number:2,history:false,prepare:true});
  assert.deepEqual(releaseRequest('업무 지식 배포 이력 보여 줘'),{number:null,history:true,prepare:false});
  assert.deepEqual(releaseRequest('현재 업무 지식 운영 버전 알려 주세요'),{number:null,history:false,prepare:false});
  for(const q of ['시맨틱 소스를 연결해 줘','업무 지식에서 주문을 찾아 줘','업무 지식 배포 메뉴 열어 줘',
    '업무 지식 v1로 배포하지 마세요','업무 지식 v2를 삭제해 줘','업무 지식 v2와 v3 비교해 줘','업무 지식 v2.1로 전환해 줘'])
    assert.equal(releaseRequest(q),null,q);
});

test('release turns distinguish viewing a numbered version, comparing it and preparing a switch',()=>{
  for(const q of ['2번 버전 보여 줘','버전 2 내용 확인해 주세요','그럼 2번 버전을 보여 줄래요?'])
    assert.deepEqual(releaseFollowUp(q),{number:2,history:false,prepare:false},q);
  assert.deepEqual(releaseFollowUp('이번에는 v3 보여줘',true),{number:3,history:false,prepare:false});
  for(const q of ['현재 운영 버전과 비교해 줘','그럼 지금 운영 중인 버전이랑 비교해 주세요','운영본과 차이 보여줘'])
    assert.equal(releaseFollowUp(q,true),'compare',q);
  for(const q of ['이걸로 전환 준비해 줘','이 버전으로 운영 전환 준비해 주세요','그럼 이걸로 배포해 줘'])
    assert.equal(releaseFollowUp(q,true),'prepare',q);
  assert.equal(releaseFollowUp('이걸로 전환 준비해 줘'),'missing');
  assert.equal(releaseFollowUp('현재 운영 버전과 비교해 줘'),'missing');
  assert.equal(releaseFollowUp('그대로 진행해',true),'confirm');
  for(const q of ['v3 보여줘','2번','이걸로 바꿔','그대로 진행해'])assert.equal(releaseFollowUp(q),null,q);
  for(const q of ['2번 버전 삭제해 줘','2번 버전과 3번 버전 비교해 줘','이걸로 전환하지 마세요',
    '이 버전으로 전환하는 방법만 알려줘','운영 매출과 비교해 줘','계정 2번 보여 줘','2.1번 버전 보여줘',
    '다른 계정에 배포해 줘','3번 버전으로 전환 준비해 줘'])assert.equal(releaseFollowUp(q,true),null,q);
});

test('dictionary turns use the displayed expression and reject contradictory or ambiguous meanings',()=>{
  const customer={expression:'고객',selected:'a',options:[{name:'구매 고객',id:'a'},{name:'지원 고객',id:'b'}]};
  const order={expression:'주문',selected:'',options:[{name:'접수',id:'c'},{name:'완료',id:'d'}]};
  const both=[customer,order];
  assert.equal(ontologyMeaning('뜻 목록 보여 줘',both).meaning,'list');
  assert.equal(ontologyMeaning('정의 적용해 줘',both).meaning,'apply');
  assert.equal(ontologyMeaning('이 뜻으로 관계를 찾아 줘',both).meaning,'apply');
  for(const request of ['지원 고객으로 선택해 줘','구매 고객 말고 지원 고객으로 바꿔 줘','고객은 2번 의미로 바꿔 줘','고객의 두 번째 뜻을 선택해 주세요'])
    assert.deepEqual(ontologyMeaning(request,both),{meaning:'select',group:customer,id:'b'});
  assert.equal(ontologyMeaning('두 번째 의미로 선택해 줘',[customer]).id,'b');
  for(const request of ['두 번째 의미로 선택해 줘','고객은 3번으로 바꿔 줘','지원 고객 말고 구매 고객으로 바꿔 줘','없는 의미로 바꿔 줘'])
    assert.equal(ontologyMeaning(request,both).meaning,'invalid');
  assert.equal(ontologyMeaning('구매 고객으로 선택해 줘',[customer,{...customer,expression:'회원'}]).meaning,'invalid');
  for(const request of ['1번 경로 선택해 줘','지원 고객으로 바꾸지 마세요','고객 정의를 삭제해 줘','주문 금액을 보여 줘'])
    assert.equal(ontologyMeaning(request,both),null);
});

test('numbered path requests select only displayed ordinals and require the right prior choice',()=>{
  const items=[{selected:true},{selected:false}];
  assert.equal(ontologyFollowUp('경로 후보 보여 줘',true),'paths');
  for(const q of ['두 번째 경로 선택해 줘','연결 후보 2번 선택해 주세요','1번 말고 2번 경로로','1번 경로 말고 2번 경로 선택해 줘']){
    const action=ontologyFollowUp(q,true);
    assert.equal(action.preview,false);
    assert.equal(ontologyChoice(action,items),items[1]);
    assert.equal(ontologyFollowUp(q,false),'missing');
  }
  const combined=ontologyFollowUp('1번 관계로 SQL 만들어 줘',true);
  assert.equal(combined.preview,true);
  assert.equal(ontologyChoice(combined,items),items[0]);
  for(const q of ['0번 경로','3번 경로','2번 말고 1번 경로','1번 경로 말고 1번 경로']){
    assert.equal(ontologyChoice(ontologyFollowUp(q,true),items),null);
  }
  assert.equal(ontologyChoice(ontologyFollowUp('1번 말고 2번 경로',true),[{},{}]),null);
  for(const q of ['1번 계정 선택해 줘','경로 선택 방법만 알려 줘','2번 경로 선택하지 마세요','2번','1번 관계 삭제해 줘'])
    assert.equal(ontologyFollowUp(q,true),null);
});

test('relationship requests keep the question and follow only the active ontology panel',()=>{
  for(const question of ['고객과 주문 관계를 찾아 줘','고객과 주문의 연결 경로를 찾아 줘','A와 B 사이의 관계를 알려 주세요.'])
    assert.equal(ontologyQuestion(question),question);
  for(const question of ['고객과 주문 금액을 보여 줘','관계를 찾아 줘','고객과 주문 관계를 삭제해 줘','고객과 주문 관계를 찾지 마세요'])
    assert.equal(ontologyQuestion(question),'');
  for(const question of ['이 경로로 SQL 만들어 줘','선택한 경로로 SQL 생성해 줘','이 관계로 쿼리 만들어 주세요']){
    assert.equal(ontologyFollowUp(question),'missing');
    assert.equal(ontologyFollowUp(question,true),'preview');
  }
  for(const question of ['결과를 확인해 줘','조회 결과 보여 줘','그대로 실행해 줘']){
    assert.equal(ontologyFollowUp(question),null);
    assert.equal(ontologyFollowUp(question,true),'result');
  }
  for(const question of ['이 경로로 SQL 만들지 마','울산 주문 결과 보여줘','결과 확인 방법만 알려 줘','다른 관계로 SQL 생성해 줘'])
    assert.equal(ontologyFollowUp(question,true),null);
});

test('knowledge search keeps the business question and excludes menu, policy and write requests',()=>{
  for(const [request,question] of [
    ['업무 지식에서 고객과 주문의 연결 경로를 찾아 줘','고객과 주문의 연결 경로를 찾아 줘'],
    ['온톨로지로 12월 주문 금액 100만 원 이상만 보여 주세요','12월 주문 금액 100만 원 이상만 보여 주세요'],
    ['온톨로지 기반으로 주문과 고객은 어떤 관계인가요?','주문과 고객은 어떤 관계인가요?']
  ])assert.equal(ontologyQuestion(request),question);
  for(const request of ['주문 합계 보여 줘','온톨로지 질의 메뉴 열어 줘','업무 지식에서 정의를 삭제해 줘',
    '온톨로지로 관계를 조회하지 마세요','온톨로지로 어떻게 조회하나요?','업무 지식에서 새 버전으로 배포해 줘',
    '온톨로지에서 주문 관계를 등록하고 보여 줘','이 프로필에 업무 지식을 연결해 줘'])assert.equal(ontologyQuestion(request),'');
});

function fixture(initialProfile='',privileges={owner:'DEMO',privileges:['CREATE SESSION','CREATE TABLE']},login='DEMO'){
  const doc={documentElement:{lang:'ko'},createElement:tag=>new Element(tag)};
  class Element{
    constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.events={};this.isConnected=true;}
    append(...nodes){this.children.push(...nodes);}
    prepend(...nodes){this.children.unshift(...nodes);}
    replaceChildren(...nodes){this.children=nodes;}
    addEventListener(name,handler){this.events[name]=handler;}
    setAttribute(){}
    dispatchEvent(){}
    walk(){return [this,...this.children.flatMap(n=>n.walk())];}
    querySelectorAll(selector){return this.walk().filter(n=>selector==='[data-wb-confirm-action]'?Object.hasOwn(n.dataset,'wbConfirmAction'):n.tag===selector);}
    querySelector(selector){return this.querySelectorAll(selector)[0];}
  }
  const controls={},calls=[],server={owner:'DEMO',resultId:'q1'};
  for(const key of ['log','input','form','csrf','profiles','target','retarget','status','body','title','step','workspace','send'])controls[key]=new Element(key);
  controls.profiles.options=[{value:'FIRST'},{value:'SECOND'}];
  controls.retarget.parentElement=new Element('div');
  const root=new Element('main');
  root.dataset={schema:login,allowed:'true',initialProfile};
  root.querySelector=selector=>controls[selector.slice(9,-1)];
  async function api(url,options){
    const data=options&&JSON.parse(options.body);
    calls.push({url,data});
    if(server.sequence)return server.sequence(url,data);
    if(server.menu?.has(url))return server.menu.get(url);
    if(url==='/ai-setup/conversation/session-privileges')return privileges;
    if(url.startsWith('/ai-profiles/attribute?'))return {value:'["EXISTING"]',version:'original'};
    if(url.startsWith('/ai-profiles/semantic?'))return {supported:true,editable:true,
      sources:['ONE','OFF','TWO'].map(name=>({name,status:name==='OFF'?'DISABLED':'ENABLED'}))};
    if(url==='/ai-test/selection'){server.name=data.name;return {saved:true};}
    if(url==='/ai-test/profile')return {profile:{name:server.name,status:'ENABLED'},attributes:[
      {name:'OBJECT_LIST',value:JSON.stringify([{owner:'DEMO',name:'ORDERS'},{owner:'DEMO',name:'LINES'}])},
      {name:'semantic_source',value:JSON.stringify(server.sources||[])}]};
    if(url==='/business-glossary/status')return {owner:server.owner,table:'READY'};
    if(url==='/business-glossary/search'){
      const term={id:'t',term:server.term||'영향 주문',definition:'SYNTHETIC_DEFINITION',revision:3,enabled:true};
      return server.search={id:'s'+calls.length,owner:server.owner,profile:server.name,question:data.question,
        targets:[{expression:term.term,termIds:server.conflict?['t','t2']:['t']}],
        hits:server.empty?[]:[{term}],more:server.more,expires:new Date(Date.now()+60000).toISOString()};
    }
    if(url==='/ai-test/evidence/search')return {id:'r',schema:'DEMO',question:data.question,
      routes:[{id:'a',tables:['ORDERS','LINES'],evidence:['rel'],relations:['rel']},
        {id:'b',tables:['PRIVATE'],evidence:['private'],relations:[]}],
      evidence:[{id:'rel',source:'ORDERS',target:'LINES',kind:'RELATION',usable:true,from:['ID'],to:['OID']},
        {id:'private',source:'PRIVATE',usable:true}]};
    if(url==='/ai-test/evidence/choose'){
      if(server.expired)throw new Error('Expired evidence');
      return server.saved={hash:'h',question:server.search.question,schema:'DEMO',route:data.route,
        references:['ORDERS','LINES'].map(table=>({schema:'DEMO',table,revision:1}))};
    }
    const profile={selection:{name:server.name,owner:server.owner},provider:'synthetic',version:'v1'};
    if(url==='/ai-test/preview'||url==='/ai-test/condition/preview'){
      server.question=data.question;
      const glossary=data.glossary?.enabled?{...server.search,selected:server.search.hits}:null;
      const confirmation=data.conditions?{originalQuestion:data.question,question:data.confirmationQuestion,answer:data.confirmationAnswer,conditions:data.conditions}:null;
      return {action:data.action,question:data.question,confirmation,glossary,evidence:data.useOntology?server.saved:null,
        preview:{profile,source:'synthetic',token:'prepare-'+calls.length}};
    }
    if(url==='/ai-test/cancel'){
      if(server.cancelFails)throw new Error('failed');
      return {cancelled:true};
    }
    if(url==='/ai-test/generate')return {id:'q1',action:'SQL',question:server.question,profile,text:'SELECT 1 FROM DUAL;'};
    if(url==='/ai-test/execute/preview')return {resultId:server.resultId,token:'execute-1',sql:server.sql||'SELECT 1 FROM DUAL',aggregationChecks:server.checks};
    if(url==='/ai-test/execute')return {resultId:server.resultId,data:{columns:['VALUE'],rows:[[{value:'PRIVATE_ROW'}]]}};
    throw new Error('Unexpected API '+url);
  }
  const workbench=mountWorkbench(root,{doc,api});
  return {workbench,calls,controls,server,root,api,shown:()=>controls.body.walk().map(n=>n.textContent).join(' ')};
}
function approve(controls){
  const check=controls.body.querySelector('input');
  check.checked=true;check.events.change();
  const apply=controls.body.querySelector('[data-wb-confirm-action]');
  assert.equal(apply.disabled,false);
  return apply;
}

const clickStep=async(f,label)=>{
  const button=panelButton(f.controls,label);
  assert.ok(button,label+' · '+f.shown());
  await button.events.click();
};
const accountRequest='테스트 계정을 만들고 AI 사용 권한을 부여한 다음, 필요한 설정이 빠졌는지 확인해 줘.';
function setupAdmin(){
  const f=fixture('',undefined,'ADMIN');
  const state={name:'LAB_USER',exists:true,accountStatus:'OPEN',privileges:['CREATE SESSION'],packages:[]};
  const grant=()=>{state.privileges.push('CREATE SEQUENCE');state.packages=['SYS.DBMS_CLOUD:EXECUTE','C##CLOUD$SERVICE.DBMS_CLOUD_AI:EXECUTE'];};
  f.server.sequence=(url,data)=>{
    if(url==='/db/accounts/status?name=LAB_USER')return state;
    if(url==='/db/accounts/privilege-preview')return {...data,token:'server-preview',statements:['GRANT CREATE SEQUENCE TO LAB_USER']};
    if(url==='/db/accounts/privilege-apply'){
      if(!f.server.partial)grant();
      if(f.server.lost)throw new Error('connection lost');
      return state;
    }
    throw new Error('unexpected request');
  };
  return Object.assign(f,{state,grant});
}
test('step plan asks only for the missing target, checks the prerequisite and requires a new approval on resume',async()=>{
  const f=setupAdmin();
  f.state.exists=false;
  await f.workbench.receive(accountRequest);
  assert.match(f.shown(),/실습 계정 준비.*Select AI 권한.*재조회/);
  await clickStep(f,'순서대로 시작');
  const name=f.controls.body.querySelector('input');
  name.value='SYS';await clickStep(f,'다음');
  assert.deepEqual(f.calls,[]);
  name.value='lab_user';await clickStep(f,'다음');
  assert.match(f.shown(),/메뉴 결과 대기/);
  assert.equal(f.calls.length,1);
  f.state.exists=true;
  await clickStep(f,'결과 다시 확인');
  await clickStep(f,'권한 변경안');
  const old=approve(f.controls);
  assert.equal(f.calls.at(-1).url,'/db/accounts/privilege-preview');
  await f.workbench.receive('취소');
  assert.ok(old.disabled);assert.match(f.shown(),/중단됨/);
  await f.workbench.receive('재개');
  await old.events.click();
  assert.ok(!f.calls.some(c=>c.url.includes('apply')));
  await clickStep(f,'권한 변경안');
  await approve(f.controls).events.click();
  assert.match(f.shown(),/표시된 단계의 확인을 마쳤습니다/);
  assert.deepEqual(f.calls.filter(c=>c.url.includes('apply')).map(c=>c.data),[{token:'server-preview',confirmed:true}]);
  const count=f.calls.length;
  await f.workbench.receive('재개');assert.equal(f.calls.length,count);
  assert.equal(f.calls.at(-1).url,'/db/accounts/status?name=LAB_USER');
});
test('lost grant responses only re-read state, even when partially applied or canceled',async()=>{
  for(const partial of [true,false]){
    const f=setupAdmin();Object.assign(f.server,{lost:true,partial});
    await f.workbench.receive('LAB_USER 계정을 만들고 AI 권한 부여 후 확인해 줘');
    await clickStep(f,'순서대로 시작');await clickStep(f,'권한 변경안');
    await approve(f.controls).events.click();
    assert.match(f.shown(),/부분 적용/);
    await f.workbench.receive('재개');
    if(partial){
      assert.match(f.shown(),/불일치.*부분 적용.*CREATE SEQUENCE.*DBMS_CLOUD_AI:EXECUTE/);f.grant();await f.workbench.receive('재개');
    }
    assert.match(f.shown(),/표시된 단계의 확인을 마쳤습니다/);
    assert.equal(f.calls.filter(c=>c.url.includes('apply')).length,1);
    assert.equal(f.calls.filter(c=>c.url.includes('preview')).length,1);
  }
});
test('feedback needs a visible profile choice before any request',async()=>{
  const f=fixture();
  await f.workbench.receive('피드백 현황 보여 줘');
  assert.match(f.shown(),/1\. FIRST.*2\. SECOND/);
  assert.deepEqual(f.calls,[]);
});
test('verified grants skip writes, an account change invalidates the old plan, and a non-admin cannot begin',async()=>{
  const q='LAB_USER 계정을 만들고 AI 권한 부여 후 확인해 줘';
  const f=setupAdmin();f.grant();await f.workbench.receive(q);await clickStep(f,'순서대로 시작');
  assert.ok(f.calls.every(c=>c.url.startsWith('/db/accounts/status?')));
  assert.match(f.shown(),/표시된 단계의 확인을 마쳤습니다/);
  const u=fixture();await u.workbench.receive(q);await clickStep(u,'순서대로 시작');
  assert.match(u.shown(),/ADMIN/);assert.deepEqual(u.calls,[]);
  u.root.dataset.catalogSchema='OTHER';await u.workbench.receive('재개');
  assert.match(u.shown(),/바뀌었습니다/);assert.deepEqual(u.calls,[]);
});
test('read-only chain resumes at the failed step and does not repeat successful reads',async()=>{
  const f=fixture();
  let denied=true;
  f.server.sequence=url=>{
    if(url.includes('roles'))return {status:'AVAILABLE',rows:[{DATA_ROLE:'ROLE_OK'}]};
    if(denied)throw new Error('temporary');
    return {status:'AVAILABLE',rows:[]};
  };
  await f.workbench.receive('DDS 역할 목록 보여주고 DDS 정책 보여줘');
  await clickStep(f,'순서대로 시작');assert.match(f.shown(),/ROLE_OK.*중단/);
  denied=false;await f.workbench.receive('재개');
  assert.equal(f.calls.filter(c=>c.url.includes('roles')).length,1);
  assert.equal(f.calls.length,3);assert.match(f.shown(),/표시된 단계의 확인을 마쳤습니다/);
});
test('owner workflow rejects an incomplete run, a different table and a changed DDS revision before awaiting external proof',async()=>{
  const f=fixture(),run={id:'run',at:'2026',state:'CHECK_REQUIRED',payload:{runId:'run',stage:'VERIFIED',input:{prefix:'T_',tables:[{name:'ITEM',rows:2}]},
    created:['T_ITEM'],checks:[{table:'T_ITEM',expected:2,actual:2,matches:true}]}};
  const grant={OWNER:'DEMO',OBJECT_OWNER:'DEMO',OBJECT_NAME:'T_OTHER',OBJECT_TYPE:'TABLE',GRANT_NAME:'READ',GRANTEE:'R1',GRANTEE_TYPE:'DATA ROLE',PRIVILEGE:'SELECT'};
  let revision='v1',storage='MISSING';
  f.server.sequence=url=>{
    if(url==='/db/demo-data/local')return {owner:'DEMO',storage};
    if(url.endsWith('/history'))return [run];
    if(url.endsWith('/manage/state'))return {revision,state:{grants:[grant],roles:[{DATA_ROLE:'R1'}]}};
    throw new Error('unexpected request');
  };
  await f.workbench.receive('테스트 환경을 준비하고 가상 데이터를 만든 다음 DDS 정책을 적용하고 사용자별 접근을 검증해 줘');
  await clickStep(f,'순서대로 시작');
  assert.equal(f.calls.length,1);assert.match(f.shown(),/저장소 생성 SQL/);
  storage='READY';await clickStep(f,'다시 확인');
  assert.match(f.shown(),/CHECK_REQUIRED/);assert.ok(!panelButton(f.controls,'이력 사용'));
  run.state='SUCCEEDED';await clickStep(f,'다시 확인');await clickStep(f,'이력 사용');
  assert.match(f.shown(),/찾지 못했습니다/);
  grant.OBJECT_NAME='T_ITEM';await clickStep(f,'다시 확인');
  revision='v2';await clickStep(f,'이 정책으로 검증');
  assert.match(f.shown(),/바뀌었습니다/);
  await clickStep(f,'다시 확인');await clickStep(f,'이 정책으로 검증');
  assert.match(f.shown(),/외부 검증 대기/);
  assert.doesNotMatch(f.shown(),/표시된 단계의 확인을 마쳤습니다/);
  const source='src/main/resources/static/examples/access/';
  const summary=JSON.parse(execFileSync(process.execPath,[source+'summarize.mjs'],{input:readFileSync(source+'example.json')}));
  const select=async()=>{
    const input=f.controls.body.querySelector('input');
    input.files=[{size:1000,text:async()=>JSON.stringify(summary)}];
    await input.events.change();
  };
  summary.checkedAt=new Date().toISOString();
  await select();
  assert.match(f.shown(),/완료로 처리하지 않습니다/);
  summary.source='EXTERNAL_SUMMARY';await select();
  assert.ok(!panelButton(f.controls,'동일한 환경'));
  summary.results.push({...summary.results[0],id:'BOTH',chw:5,total:3250000});
  summary.checkedAt='2001-01-01T00:00:00Z';await select();
  assert.ok(!panelButton(f.controls,'동일한 환경'));
  summary.checkedAt=new Date().toISOString();summary.results.at(-1).total=0;await select();
  assert.match(f.shown(),/기준과 다릅니다/);
  summary.results.at(-1).total=3250000;await select();
  revision='v3';await clickStep(f,'동일한 환경');
  assert.match(f.shown(),/바뀌었습니다/);
  await clickStep(f,'다시 확인');await clickStep(f,'이 정책으로 검증');
  summary.checkedAt=new Date().toISOString();
  await select();await clickStep(f,'동일한 환경');
  assert.match(f.shown(),/외부 요약 일치.*표시된 단계의 확인을 마쳤습니다/);
  assert.ok(f.calls.every(c=>!c.data));
});
const panelButton=(controls,part)=>controls.body.walk().find(n=>n.tag==='button'&&n.textContent.includes(part));

test('local profile metadata requests require review without model calls or unrequested changes',async()=>{
  const q='이 프로필에서 테이블 설명과 업무 주석을 참고해서 SQL을 생성하도록 설정해 줘.';
  assert.deepEqual(metadataRequest(q),['comments','annotations']);
  assert.deepEqual(metadataRequest('업무 주석만 사용하지 마'),null);
  assert.deepEqual(metadataRequest('테이블 설명 포함하는 방법 알려 줘'),null);
  assert.deepEqual(metadataRequest('업무 주석 켜 줘'),['annotations']);
  const f=fixture('FIRST'),values={comments:'false',annotations:null},writes=[];
  f.server.sequence=(url,data)=>{
    assert.ok(url.startsWith('/ai-profiles/attribute'));
    if(data){
      assert.equal(data.version,String(writes.length));
      writes.push(data.attribute);values[data.attribute]=data.value;return {verified:true};
    }
    const target=Object.fromEntries(new URL(url,'http://local').searchParams);
    assert.equal(target.profile,'FIRST');
    return {target,value:values[target.attribute],version:String(writes.length)};
  };
  await f.workbench.receive(q);
  assert.deepEqual(writes,[]);assert.match(f.shown(),/SET_ATTRIBUTE/);
  const old=approve(f.controls);
  await f.workbench.receive('취소해 줘');await old.events.click();
  assert.deepEqual(writes,[]);
  await f.workbench.receive(q);await approve(f.controls).events.click();
  assert.deepEqual(writes,['comments','annotations']);
  await f.workbench.receive(q);
  assert.equal(f.controls.body.querySelector('[data-wb-confirm-action]'),undefined);
  assert.equal(writes.length,2);
});

test('source setup returns to the current profile with fresh values and a new approval',async()=>{
  const f=fixture('FIRST');
  let reads=0;
  f.server.sequence=(url,data)=>{
    assert.equal(data,undefined);
    if(url.startsWith('/ai-profiles/attribute?')){
      assert.equal(new URL(url,'http://local').searchParams.get('profile'),'FIRST');
      return {value:reads?'["EXISTING"]':'[]',version:'v'+reads};
    }
    assert.equal(url,'/ai-profiles/semantic?schema=DEMO');
    return {supported:true,editable:true,sources:++reads===1?[]:[{name:'TERMS',status:'ENABLED'}]};
  };
  await f.workbench.receive('이 프로필에 업무 용어를 연결해 줘.');
  const link=f.controls.body.querySelector('a'),retry=panelButton(f.controls,'다시 확인');
  assert.equal(link.href,'/ai-profiles/detail?profile=FIRST#semantic-context');
  assert.equal(link.rel,'noopener noreferrer');
  assert.ok(retry);
  await f.workbench.receive('준비했어. 다시 확인해 줘');
  assert.equal(reads,2);
  await f.workbench.receive('1번');
  assert.match(f.shown(),/\["EXISTING","TERMS"\]/);
  assert.ok(f.controls.body.querySelector('[data-wb-confirm-action]').disabled);
  const prior=f.calls.length;
  await retry.events.click();
  assert.equal(f.calls.length,prior);
  assert.ok(f.calls.every(c=>!c.data));
});

test('uncertain package support in chat points to ADMIN help and cannot be mistaken for no sources',async()=>{
  const f=fixture('FIRST');
  f.server.sequence=url=>url.startsWith('/ai-profiles/attribute?')?{value:'[]',version:'1'}:
    {supported:false,editable:true,reason:'api',sources:[]};
  await f.workbench.receive('이 프로필에 업무 용어를 연결해 줘.');
  assert.match(f.shown(),/DBMS_AI_SEM/);
  assert.doesNotMatch(f.shown(),/활성 소스가 없습니다/);
  assert.equal(f.controls.body.querySelector('a').href,'/db/admin-help#semantic-access');
  const retry=panelButton(f.controls,'다시 확인');
  f.server.sequence=()=>{throw Object.assign(new Error('PRIVATE_RESPONSE'),{status:403});};
  await retry.events.click();
  assert.doesNotMatch(f.shown(),/PRIVATE_RESPONSE|FIRST|DBMS_AI_SEM/);
  assert.equal(panelButton(f.controls,'다시 확인'),undefined);
});
test('the assistant shows both risks before separate consent and cancels a modified SQL view',async()=>{
  const {workbench,calls,server,controls,shown}=fixture('FIRST');
  server.sql='SELECT SUM(p.n), SUM(DISTINCT p.n) FROM p JOIN d ON p.id=d.id';
  server.checks=[{code:'REPEATED_MEASURE',expression:'SUM(p.n)',relation:'P ↔ D'},{code:'DISTINCT_VALUES',expression:'SUM(DISTINCT p.n)'}];
  await workbench.receive('지난달 이용 시간을 보여 줘');
  await approve(controls).events.click();
  assert.match(shown(),/집계 점검.*중복 위험.*누락 위험/);
  assert.equal(calls.at(-1).url,'/ai-test/execute/preview');
  const action=approve(controls);
  controls.body.querySelector('pre').textContent='SELECT 2 FROM dual';
  await action.events.click();
  assert.equal(calls.at(-1).url,'/ai-test/cancel');
  assert.equal(calls.some(c=>c.url==='/ai-test/execute'),false);
});
async function editContext(controls,condition=''){
  await panelButton(controls,'조건과 업무 근거 확인').events.click();
  controls.body.querySelector('textarea').value=condition;
  await panelButton(controls,'업무 용어와 관계 확인').events.click();
}
test('same account, profile, glossary revision and relationship produce identical Q5 preview inputs in both handlers',async()=>{
  for(const rule of ['주문 ID별로 한 건씩 계산합니다.','주문 ID별 예상 손실을 한 번만 합산합니다.']){
    const {workbench,calls,server,controls,api}=fixture('FIRST');
    const question='영향 주문 실적을 보여 줘';
    await workbench.receive(question);await editContext(controls,rule);
    await panelButton(controls,'관계 찾기').events.click();
    await panelButton(controls,'ORDERS(ID)').events.click();
    const assistant=calls.at(-1);
    assert.equal(assistant.url,'/ai-test/condition/preview');
    const f=conditionFixture();
    f.node('question').value=f.context.conditionOriginal=question;f.context.selected='FIRST';
    f.node('condition-free').value=rule;
    f.context.contextToggle.checked=true;
    f.context.reviewedContext={scope:{name:'FIRST',schema:'DEMO',objects:['DEMO.ORDERS','DEMO.LINES'],sources:[]},
      search:server.search,snapshot:server.saved};
    f.context.post=(path,payload)=>api('/ai-test/'+path,{body:JSON.stringify(payload)});
    await f.click();
    assert.equal(f.shown(),1,f.error());
    assert.notEqual(calls.at(-1),assistant);
    assert.deepEqual(calls.at(-1),assistant);
    assert.equal(f.context.snapshot,server.saved);
    assert.equal(f.context.terms,server.search);
    assert.equal(f.node('consent').checked,false);
  }
});
test('ordinary previews never inject a domain answer and opt-in glossary review keeps independent approvals',async()=>{
  for(const [question,rule] of [['지난달 울산 영향 주문 실적을 보여 줘','주문 ID별로 한 건씩 계산'],['서버별 가동률을 보여 줘','점검 시간 제외']]){
    const {workbench,calls,controls,shown,server}=fixture('FIRST');
    server.term=question.includes('가동률')?'가동률':'영향 주문';
    await workbench.receive(question);
    assert.deepEqual(calls.map(c=>c.url),['/ai-test/selection','/ai-test/preview']);
    assert.equal(calls.at(-1).data.conditions,undefined);
    assert.doesNotMatch(shown(),/주문 건수|예상 손실/);
    const previous=approve(controls);
    await editContext(controls,rule);
    assert.equal(calls[2].url,'/ai-test/cancel');
    assert.equal(previous.disabled,true);
    assert.ok(shown().includes(server.term+' v3'));
    assert.doesNotMatch(controls.log.walk().map(n=>n.textContent).join(' '),/SYNTHETIC_DEFINITION/);
    await panelButton(controls,'용어만 첨부').events.click();
    assert.equal(calls.at(-1).url,'/ai-test/condition/preview');
    const request=calls.at(-1).data;
    assert.equal(request.originalQuestion,question);
    assert.equal(request.conditions[0].value,rule);
    assert.deepEqual(request.glossary.termIds,['t']);
    assert.equal(request.useOntology,false);
    await approve(controls).events.click();
    assert.deepEqual(calls.slice(-2).map(c=>c.url),['/ai-test/generate','/ai-test/execute/preview']);
    assert.equal(controls.body.querySelector('[data-wb-confirm-action]').disabled,true);
    await workbench.receive('취소');
    assert.equal(calls.at(-1).url,'/ai-test/cancel');
  }
});
test('a custom condition alone uses the existing approval path without dictionary or ontology access',async()=>{
  const {workbench,calls,controls}=fixture('FIRST');
  await workbench.receive('월별 대기 시간을 보여 줘');
  await panelButton(controls,'조건과 업무 근거 확인').events.click();
  controls.body.querySelector('textarea').value='영업일 기준';
  await panelButton(controls,'조건만 적용').events.click();
  assert.equal(calls.at(-1).url,'/ai-test/condition/preview');
  assert.equal(calls.at(-1).data.conditions[0].value,'영업일 기준');
  assert.equal(calls.some(c=>/glossary|evidence|generate|execute/.test(c.url)),false);
  assert.equal(controls.body.querySelector('[data-wb-confirm-action]').disabled,true);
});
test('Q3 re-searches the full corrected question and drops earlier route, terms and approval',async()=>{
  const {workbench,calls,controls,shown}=fixture('FIRST');
  await workbench.receive('울산 영향 주문을 보여 줘');
  await editContext(controls);
  await panelButton(controls,'관계 찾기').events.click();
  assert.doesNotMatch(shown(),/PRIVATE/);
  const oldRoute=panelButton(controls,'ORDERS(ID)');
  await oldRoute.events.click();
  const old=calls.at(-1).data;
  assert.equal(old.evidenceHash,'h');
  const ticket=approve(controls);
  const count=calls.length;
  await workbench.receive('울산 말고 창원만');
  assert.equal(calls[count].url,'/ai-test/cancel');
  assert.equal(calls.at(-1).url,'/business-glossary/search');
  assert.equal(calls.at(-1).data.question,'창원 영향 주문을 보여 줘');
  await oldRoute.events.click();await ticket.events.click();
  assert.equal(calls.at(-1).url,'/business-glossary/search');
  await panelButton(controls,'용어만 첨부').events.click();
  assert.equal(calls.at(-1).data.evidenceHash,null);
  assert.notEqual(calls.at(-1).data.glossary.searchId,old.glossary.searchId);
});
test('conflict, empty search, expiry, account switch and limits stop before model calls',async()=>{
  for(const key of ['conflict','empty','more','expired','changed','timeout']){
    const {workbench,controls,calls,server}=fixture('FIRST');
    server[key]=true;
    await workbench.receive('울산 영향 주문을 보여 줘');
    if(key==='changed')server.owner='OTHER';
    const initial=calls.length;
    await editContext(controls);
    if(key==='conflict')assert.ok(controls.body.walk().some(n=>n.textContent?.includes('여러 정의')));
    if(key==='expired'){
      await panelButton(controls,'관계 찾기').events.click();
      await panelButton(controls,'ORDERS(ID)').events.click();
    }
    if(key==='timeout'){
      server.search.expires='2000-01-01';
      await panelButton(controls,'용어만 첨부').events.click();
    }
    assert.ok(controls.status.textContent,key);
    assert.equal(calls.slice(initial).some(c=>/preview|generate|execute/.test(c.url)),false,key);
  }
});
test('a semantic source replaces local attachments and a disabled one blocks preparation',async()=>{
  for(const name of ['ONE','OFF']){
    const {workbench,server,calls,controls}=fixture('FIRST');
    server.sources=[name];
    await workbench.receive('울산 영향 주문 실적을 보여 줘');
    await editContext(controls,'주문 ID별 예상 손실');
    if(name==='ONE')await panelButton(controls,'시맨틱 소스 사용').events.click();
    assert.equal(calls.some(c=>/glossary|evidence|generate/.test(c.url)),false);
    assert.equal(calls.at(-1).url.endsWith('/condition/preview'),name==='ONE');
  }
});
test('own system privileges stay in the panel, outside the conversation and without a profile',async()=>{
  for(const question of ['이 계정의 권한 확인해 줘','내 권한 알려줘','현재 로그인한 계정에 어떤 권한이 있어?','제 시스템 권한을 조회해 주세요']){
    const {workbench,calls,controls,shown}=fixture();
    await workbench.receive(question);
    assert.deepEqual(calls,[{url:'/ai-setup/conversation/session-privileges',data:undefined}],question);
    assert.match(shown(),/DEMO.*CREATE SESSION.*CREATE TABLE/);
    const log=controls.log.walk().map(n=>n.textContent).join(' ');
    assert.doesNotMatch(log,/CREATE TABLE/);
    assert.match(log,/테이블별 권한과 역할 목록은 포함하지 않습니다/);
  }
  for(const result of [{owner:'OTHER',privileges:['UNTRUSTED']},{owner:'DEMO',privileges:'UNTRUSTED'}]){
    const {workbench,shown,controls}=fixture('',result);
    await workbench.receive('내 권한 확인해 줘');
    assert.doesNotMatch(shown(),/UNTRUSTED/);
    assert.match(controls.status.textContent,/확인하지 못했습니다/);
  }
});
test('order paraphrases preserve the question and stop at the same consent step',async()=>{
  for(const question of ['울산 주문을 보여 줘','울산 주문 내역 좀 뽑아줘','울산 주문 내역 보여줄래?','사용자별 주문 금액을 확인해 줘','두 사용자의 주문 금액을 비교해 줘']){
    const {workbench,calls,controls}=fixture('FIRST');
    await workbench.receive(question);
    assert.deepEqual(calls.map(c=>c.url),['/ai-test/selection','/ai-test/preview'],question);
    assert.equal(calls.at(-1).data.question,question);
    assert.equal(controls.body.querySelector('[data-wb-confirm-action]').disabled,true);
  }
});
test('ambiguous lookup needs an explicit choice and never treats an arbitrary account as self',async()=>{
  for(const question of ['권한 확인해 줘','사용자별 금액 확인해 줘','OTHER 계정의 권한 확인해 줘','내 권한과 다른 사용자의 권한 확인해 줘']){
    const {workbench,calls,shown}=fixture();
    await workbench.receive(question);
    assert.match(shown(),/1\. 내 세션.*2\. 업무 데이터.*3\. MCP/,question);
    await workbench.receive('5번');
    assert.equal(calls.length,0);
    await workbench.receive('1번');
    assert.equal(calls[0].url,'/ai-setup/conversation/session-privileges');
  }
  const {workbench,calls,controls}=fixture('FIRST');
  await workbench.receive('사용자별 금액 확인해 줘');
  await workbench.receive('두 번째');
  assert.equal(calls.length,0);
  await workbench.receive('울산 주문을 보여 줘');
  assert.equal(calls.at(-1).url,'/ai-test/preview');
  await workbench.receive('접근 결과 확인해 줘');
  await workbench.receive('MCP 접근 결과 비교');
  assert.equal(controls.body.querySelector('input').type,'file');
  assert.deepEqual(calls.map(c=>c.url),['/ai-test/selection','/ai-test/preview','/ai-test/cancel']);
});
test('explicit refusal or explanation retires a pending approval without invoking any model or action',async()=>{
  for(const question of ['프로필 생성 방법만 설명해 줘','프로필을 어떻게 만들어?','주문을 보여주지 마세요','계정 권한 변경하지 마','업무 용어 연결하지 말고 설명만 해 줘']){
    const {workbench,calls,controls}=fixture('FIRST');
    await workbench.receive('울산 주문 조회해 줘');
    const old=controls.body.querySelector('[data-wb-confirm-action]');
    const check=controls.body.querySelector('input');
    check.checked=true;check.events.change();
    assert.equal(old.disabled,false);
    await workbench.receive(question);
    assert.equal(old.disabled,true,question);
    await old.events.click();
    assert.equal(controls.body.querySelector('[data-wb-confirm-action]'),undefined);
    assert.deepEqual(calls.map(c=>c.url),['/ai-test/selection','/ai-test/preview','/ai-test/cancel'],question);
    assert.equal(controls.status.textContent,'');
  }
});
test('after a lost profile save only a new verified edit and current readback confirm the change',async()=>{
  const f=fixture('FIRST'),target={schema:'DEMO',profile:'FIRST',attribute:'semantic_source'};
  let value='[]',entries=[],blocked=false;
  const snapshot=semantic_source=>({exists:true,profile:{PROFILE_NAME:'FIRST',PROFILE_ID:'7'},attributes:{semantic_source}});
  f.server.sequence=(url,data)=>{
    if(url.startsWith('/ai-profiles/semantic?'))return {supported:true,editable:true,sources:[{name:'ONE',status:'ENABLED'}]};
    if(url.startsWith('/ai-profiles/history?'))return {entries};
    if(url.startsWith('/ai-profiles/attribute?')){
      if(blocked)throw Object.assign(new Error('PRIVATE_RESPONSE'),{status:403});
      return {target,version:'v1',value};
    }
    if(url==='/ai-profiles/attribute'){
      assert.deepEqual(data,{...target,version:'v1',value:'["ONE"]'});
      value=data.value;
      throw new TypeError('PRIVATE_RESPONSE');
    }
    throw new Error('Unexpected '+url);
  };
  await f.workbench.receive('이 프로필에 업무 용어를 연결해 줘.');
  await f.workbench.receive('1번');
  await approve(f.controls).events.click();
  assert.match(f.shown(),/미확인.*응답 유실.*최근 이력/);
  const old=panelButton(f.controls,'결과 다시 확인');
  entries=[{seq:5,kind:'EDIT',actor:'DEMO',eventAt:'now',profile:'FIRST',payload:JSON.stringify({
    attribute:'semantic_source',outcome:'VERIFIED',before:snapshot('[]'),after:snapshot(value)})}];
  await f.workbench.receive('결과 다시 확인해 줘');
  assert.match(f.shown(),/성공.*승인한 값.*현재 저장값.*#5/);
  const count=f.calls.length;
  await old.events.click();
  assert.equal(f.calls.length,count);
  value='["PRIVATE_VALUE"]';
  await clickStep(f,'결과 다시 확인');
  assert.match(f.shown(),/불일치.*PRIVATE_VALUE/);
  blocked=true;
  await f.workbench.receive('저장 결과 다시 확인해 주세요');
  assert.match(f.shown(),/미확인.*권한 부족.*HTTP 403/);
  assert.doesNotMatch(f.shown(),/PRIVATE_RESPONSE/);
  assert.doesNotMatch(f.controls.log.walk().map(n=>n.textContent).join(' '),/PRIVATE_/);
  assert.equal(f.calls.filter(c=>c.data).length,1);
});
test('typed ordinals act only on displayed profiles and enabled sources, then stop for review',async()=>{
  const {workbench,calls,controls,shown}=fixture();
  await workbench.receive('이 프로필에 업무 용어를 연결해 줘.');
  assert.match(shown(),/2\. SECOND/);
  await workbench.receive('두 번째 걸로 해 줘');
  assert.equal(workbench.selectedTarget(),'SECOND');
  assert.match(shown(),/2\. TWO/);
  await workbench.receive('3번');
  assert.match(shown(),/2\. TWO/);
  await workbench.receive('두 번째 걸로 해 줘');
  assert.match(shown(),/\["EXISTING","TWO"\]/);
  const apply=controls.body.querySelector('[data-wb-confirm-action]');
  assert.equal(apply.disabled,true);
  const check=controls.body.querySelector('input');
  check.checked=true;check.events.change();assert.equal(apply.disabled,false);
  await workbench.receive('첫 번째로 해 줘');
  assert.match(shown(),/\["EXISTING","ONE"\]/);
  assert.equal(controls.body.querySelector('[data-wb-confirm-action]').disabled,true);
  await workbench.receive('취소해 줘');
  await apply.events.click();
  assert.doesNotMatch(shown(),/TWO/);
  assert.equal(calls.length,2);
  assert.ok(calls.every(c=>!c.data));
});
test('filter management keeps the original whole and only removes an unambiguous filter',()=>{
  const base='월별 주문을 보여 줘\n반품 포함';
  const current=base+'\n창원만\n최근 3개월';
  const change=raw=>manageQuestion(base,current,conditionRequest(raw));
  assert.deepEqual(conditionRequest('현재 조건을 보여 줘'),{show:true});
  assert.equal(change('기간 조건은 빼 줘'),base+'\n창원만');
  assert.equal(change('첫 번째 조건을 제거해 줘'),base+'\n최근 3개월');
  assert.equal(change('창원 조건만 빼 주세요'),base+'\n최근 3개월');
  assert.equal(change('처음 질문으로 돌아가자'),base);
  for(const raw of ['3번 조건 빼 줘','반품 포함 조건을 빼 줘','서울 조건 제거해 줘'])assert.equal(change(raw),null);
  for(const raw of ['기간 조건을 빼지 마세요','조회 취소','질문을 바꾸는 방법만 알려 줘','조건 추가해 줘'])
    assert.equal(conditionRequest(raw),null);
  const period=conditionRequest('기간 조건 빼 줘');
  assert.equal(manageQuestion(base,current+'\n지난달',period),null);
  assert.equal(manageQuestion(base,base+'\n최근 3개월 창원만',period),null);
  for(const question of ['최근 3개월 주문과 지난달 매출','지난달 대비 주문 추이','주문을 보여 줘'])
    assert.equal(manageQuestion(question,question,period),null);
  const inline='최근 3개월 창원 주문을 보여 줘';
  assert.equal(manageQuestion(inline,inline,period),'창원 주문을 보여 줘');
  const implicit=revisedQuestion(base,'이번엔 창원만');
  assert.equal(questionParts(base,implicit).filters[0].value,'이번엔 창원만');
  assert.equal(manageQuestion(base,implicit,{remove:'1번'}),base);
});

test('order comparisons keep the population, switch the measure and rank the change',()=>{
  const base='고객과 주문 관계를 찾아 줘';
  const filtered=base+'\nGRADE: VIP\n주문 금액 10,000원 이상';
  const edit=(current,turn)=>manageQuestion(base,current,questionEdit(turn,true));
  const current=filtered+'\n지난달\n지역별 주문 금액 합계 내림차순 상위 10개';
  const turn='지난달보다 주문 금액이 많이 증가한 지역 상위 5개를 보여 줘';
  const increase=edit(current,turn);
  assert.equal(increase,filtered+'\n지난달 대비 지역별 주문 금액 합계 증가액 내림차순 상위 5개 · 이번 달과 지난달 같은 일시 기준 누계(말일 한도), 현재−기준, 양수만');
  assert.equal(edit(increase,turn),increase);
  const rate=edit(increase,'증감률로 바꿔 줘');
  assert.equal(rate,filtered+'\n지난달 대비 지역별 주문 금액 합계 증감률 내림차순 상위 5개 · 이번 달과 지난달 같은 일시 기준 누계(말일 한도), (현재−기준)÷기준×100, 기준 0 또는 누락은 계산 불가 및 순위 제외');
  assert.equal(edit(filtered,'전월 대비 지역별 주문 금액 증감률 상위 5개'),rate);
  assert.equal(edit(rate,'하위 3개만 보여 줘'),rate.replace('내림차순 상위 5개','오름차순 하위 3개'));
  assert.equal(edit(rate,'전체를 오름차순으로 정렬해 줘'),rate.replace('내림차순 상위 5개','오름차순'));
  assert.equal(edit(rate.replace('÷기준','÷현재'),'상위 4개만 보여 줘'),null);
  assert.equal(comparisonEditConflict(rate,rate+'\n어제'),true);
  assert.equal(comparisonEditConflict(rate,rate.replace('지난달','지난주')),true);
  assert.equal(comparisonEditConflict(rate,rate+'\n배송 완료'),false);
  assert.equal(questionEdit(turn)?.compound,undefined);
});

test('comparison windows and decrease formulas remain explicit after a numeric edit',()=>{
  const base='주문 조회';
  const edit=(current,turn)=>manageQuestion(base,current,questionEdit(turn,true));
  const weekly=edit(base,'지난주 대비 상품별 주문 건수 감소율 상위 3개만 보여 줘');
  assert.match(weekly,/월요일부터 같은 요일·시각 기준 누계, \(기준−현재\)÷기준×100, 기준 0 또는 누락은 계산 불가 및 순위 제외, 양수만$/);
  assert.equal(edit(weekly,'수량 2개 이상 주문만 보여 줘'),weekly+'\n주문 수량 2개 이상');
  assert.equal(edit(weekly,'증가액으로 바꿔 줘'),null);
  const daily=edit(base,'어제보다 주문 수량이 많이 감소한 고객 상위 2명');
  assert.match(daily,/고객별 주문 수량 합계 감소분 내림차순 상위 2명 · 오늘과 어제 자정부터 같은 시각 기준 누계, 기준−현재, 양수만$/);
  const yearly=edit(daily,'전년 동월 대비 증감률로 바꿔 줘');
  assert.match(yearly,/전년 동월 대비 고객별 주문 수량 합계 증감률 내림차순 상위 2명 · 이번 달과 전년 동월 같은 일시 기준 누계/);
  assert.equal(edit(yearly,'지난달 울산 주문만 보여 줘'),null);
});

test('ambiguous comparisons and conflicting dates never replace part of a question',()=>{
  const base='주문 조회';
  const edit=(current,turn)=>manageQuestion(base,current,questionEdit(turn,true));
  const turn='지난달 대비 지역별 주문 금액 증감률 상위 5개';
  for(const current of [base+'\n최근 3개월',base+'\n지난달\n이번달',base+'\n어제',base+'\n지난달 제외'])
    assert.equal(edit(current,turn),null,current);
  for(const input of ['지난달 대비 어제 대비 지역별 주문 금액 증감률','지난달 대비 지역별 주문 건수 증가액','지난달 대비 월별 주문 금액 증가율',
    '지난달보다 주문 금액이 많이 증가한 지역 하위 5개','전년 동월 대비 주문 건수 감소율 상위 3개','증감률로 바꿔 줘',
    '지난달 대비 지역별 주문 금액 증가율 상위 0개','어제 대비 지역별 주문 금액 증감률 오름차순 상위 1개'])
    assert.equal(edit(base,input),null,input);
  assert.equal(questionEdit(turn+' 실행해 줘',true),null);
  assert.equal(questionEdit(turn+' 보여 주지 마세요',true),null);
});

test('order summaries keep scope, normalize measures and rank the grouped measure',()=>{
  const original='고객과 주문 관계를 찾아 줘';
  const base=original+'\nGRADE: VIP\n지난달\n주문 지역: (울산 OR 창원)\n주문 금액 100,000원 이상';
  for(const [turn,expected] of [
    ['지역별 주문 금액을 합산해서 상위 5개만 보여 줘','지역별 주문 금액 합계 내림차순 상위 5개'],
    ['고객별 주문 금액 합계 기준으로 하위 10명만 보여 줘','고객별 주문 금액 합계 오름차순 하위 10명'],
    ['상품별 주문 수량 평균을 오름차순으로 정렬해 주세요','상품별 주문 수량 평균 오름차순'],
    ['일별 주문 수량 최소','일별 주문 수량 최솟값'],
    ['월별 주문 금액 최댓값을 알려 줘','월별 주문 금액 최댓값'],
    ['월별 주문 건수를 보여 줘','월별 주문 건수'],
    ['주문 금액을 합산해 줘','주문 금액 합계']
  ]){
    const request=questionEdit(turn,true);
    const next=manageQuestion(original,base,request);
    assert.equal(next,base+'\n'+expected,turn);
    assert.equal(manageQuestion(original,next,request),next,turn);
    assert.equal(manageQuestion('상품 조회','상품 조회',request),null);
    assert.equal(questionEdit(turn)?.compound,undefined);
  }
});

test('ranking edits use one established measure, keep filters and replace the whole previous ranking',()=>{
  const base='주문 조회';
  const edit=(current,turn)=>manageQuestion(base,current,questionEdit(turn,true));
  const old=base+'\n지역별 주문 금액 합계 내림차순 상위 5개\n지난달';
  assert.equal(edit(old,'상위 5개만 보여 줘'),old);
  assert.equal(edit(old,'상위 5개를 보여 줘'),old);
  assert.equal(edit(old,'하위 3개로 바꿔 줘'),base+'\n지역별 주문 금액 합계 오름차순 하위 3개\n지난달');
  assert.equal(edit(old,'오름차순으로 정렬해 줘'),null);
  assert.equal(edit(old,'전체를 오름차순으로 정렬해 줘'),base+'\n지역별 주문 금액 합계 오름차순\n지난달');
  assert.equal(edit(old,'월별 주문 건수를 보여 줘'),base+'\n월별 주문 건수\n지난달');
  assert.equal(edit(old,'20만원 이상 주문만 보여 줘'),old+'\n주문 금액 200,000원 이상');
  assert.equal(edit(base,'상위 3개만 보여 줘'),null);
  assert.equal(edit(old,'하위 3명만 보여 줘'),null);
  assert.equal(edit(base+'\n주문 금액 합계','상위 5개만 보여 줘'),null);
  assert.equal(edit(old+'\n월별 주문 건수','상위 3개만 보여 줘'),null);
  assert.equal(edit(base+'\n상품별 매출 추이','지역별 주문 건수'),null);
  const inline='지역별 주문 건수를 알려 줘';
  assert.equal(manageQuestion(inline,inline,questionEdit('월별 주문 금액 합계',true)),null);
});

test('invalid rankings never add a partial clause or bypass review',()=>{
  const original='주문 조회';
  for(const turn of ['지역별 주문 금액 합계 오름차순 상위 5개','주문 수량 합계 하위 3개','지역별 주문 금액 상위 5개',
    '지역별 주문 금액 합계 상위 -1개','월별 주문 건수 하위 0개','지역별 주문 건수 상위 1.5개',
    '상품별 주문 수량 합계 상위 9007199254740993개','상위 5개 또는 하위 3개','지역별 주문 금액 평균과 합계',
    '월별 주문 건수 상위 5개 제외','월별 주문 건수 내림차순 오름차순','울산 10만원 이상 지역별 주문 금액 합계']){
    const request=questionEdit(turn+' 보여 줘',true);
    assert.ok(request?.compound?.invalid,turn);
    assert.equal(manageQuestion(original,original,request),null);
  }
  for(const turn of ['지역별 주문 금액 합계 상위 5개 실행해 줘','주문 건수 정렬하지 마세요','주문 금액 합산 방법 알려 줘'])
    assert.equal(questionEdit(turn,true),null);
});

test('order predicates normalize won and counts without rounding or losing endpoints',()=>{
  const original='주문 조회';
  for(const [input,expected] of [
    ['50만 원부터 100만원까지','주문 금액 500,000원 이상 1,000,000원 이하'],
    ['10,000원 이상이고 1억 원 미만','주문 금액 10,000원 이상 100,000,000원 미만'],
    ['금액 9007199254740993원 초과','주문 금액 9,007,199,254,740,993원 초과'],
    ['수량 5개~5개','주문 수량 5개 이상 5개 이하'],
    ['수량 3개 초과 5개 미만','주문 수량 3개 초과 5개 미만'],
    ['수량 2개 이하 또는 10만원 이상','(주문 수량 2개 이하 OR 주문 금액 100,000원 이상)'],
    ['수량이 2개 이하이거나 금액이 10만원 미만','(주문 수량 2개 이하 OR 주문 금액 100,000원 미만)'],
    ['수량 5개 이상 AND (금액 10만 원 이하 OR 금액 50만 원 이상)','(주문 수량 5개 이상 AND (주문 금액 100,000원 이하 OR 주문 금액 500,000원 이상))']
  ]){
    const request=questionEdit(input+' 주문만 보여 줘',true);
    const next=manageQuestion(original,original,request);
    assert.equal(next,original+'\n'+expected,input);
    assert.equal(manageQuestion(original,next,request),next);
    assert.equal(manageQuestion('상품 목록','상품 목록',request),null);
  }
  assert.deepEqual(questionEdit('10만원 이상 조건 추가해 줘'),{add:'10만원 이상'});
  assert.equal(questionEdit('수량 3개 이상 주문만 실행해 줘',true),null);
});

test('numeric edits preserve independent filters and refuse partial disjunction changes',()=>{
  const base='주문 조회',current=base+'\n지난달\n(주문 금액 100,000원 이하 AND 주문 수량 5개 초과)\n배송 완료';
  const edit=questionEdit('금액 20만원 이상 조건 추가해 줘',true);
  const revised=manageQuestion(base,current,edit);
  assert.equal(revised,base+'\n지난달\n주문 금액 200,000원 이상\n주문 수량 5개 초과\n배송 완료');
  assert.equal(manageQuestion(base,revised,edit),revised);
  assert.equal(manageQuestion(base,current.replace('AND','OR'),edit),null);
  assert.equal(manageQuestion(base,current+'\n주문 금액 5원 이하',edit),null);
  assert.equal(manageQuestion('10만원 이상 주문 조회','10만원 이상 주문 조회',edit),null);
});

test('unsupported and ambiguous predicates never apply a partial order filter',()=>{
  for(const input of ['5개 초과 6개 미만','5개 이상 3개 이하','0개 미만','2개부터 3개','수량 50원 이상','금액 4개 이하',
    '10,00원 이상','1.5만원 이상','10만원 이상 5개 이하','10만원 이상 AND 5만원 이하','3개 이상이고 4개 이상',
    '5개 이상 OR 2만원 이하 AND 3개 미만','5개 이상 AND (2만원 이하 OR 3개 미만','(5개 이상 OR 2만원 이하))',
    '울산 또는 5개 이상','울산 또는 창원 AND 5개 이상','5개 이상 제외','5개 이상 미지정']){
    const edit=questionEdit('최근 3개월 '+input+' 주문만 보여 줘',true);
    assert.ok(edit?.compound?.invalid,input);
    assert.equal(manageQuestion('주문 조회','주문 조회',edit),null);
  }
});

test('one order follow-up parses the whole sentence and replaces only the requested dimensions',()=>{
  const original='고객과 주문 관계를 찾아 줘';
  const existing=original+'\nGRADE: 일반\n지난달\n창원만\n상품은 모니터';
  const mapped={field:'GRADE',labels:['GRADE'],value:'VIP'};
  const request='VIP 고객 중 최근 3개월 동안 울산에서 주문한 건만 보여 줘';
  const {compound}=questionEdit(request,true);
  assert.deepEqual(compound,{customer:'VIP',period:'최근 3개월',place:'울산'});
  assert.deepEqual(questionEdit('VIP 고객 중 울산에서 최근 3개월 동안 주문한 내역을 보여 주세요',true).compound,compound);
  assert.equal(manageQuestion(original,existing,{compound,mapped}),original+'\nGRADE: VIP\n최근 3개월\n주문 지역: 울산\n상품은 모니터');
  const updated=manageQuestion(original,original,{compound,mapped});
  assert.equal(updated,original+'\nGRADE: VIP\n최근 3개월\n주문 지역: 울산');
  const later=questionEdit('지난달 창원에서 주문한 건만 보여 줘',true);
  assert.equal(manageQuestion(original,updated,later),original+'\nGRADE: VIP\n지난달\n주문 지역: 창원');
  assert.equal(manageQuestion(original,updated,{compound,mapped}),updated);
  assert.equal(manageQuestion(original,existing,{compound}),null);
  assert.equal(manageQuestion(original,existing+'\n어제',{compound,mapped}),null);
  assert.equal(manageQuestion(original,existing+'\n서울만',{compound,mapped}),null);
  assert.equal(manageQuestion('상품 목록','상품 목록',{compound,mapped}),null);
  assert.equal(questionEdit(request).compound,undefined);
  const alternatives=questionEdit('VIP 고객 중 최근 3개월 울산 또는 창원에서 주문한 건만 보여 줘',true);
  assert.equal(manageQuestion(original,original,{...alternatives,mapped}),original+'\nGRADE: VIP\n최근 3개월\n주문 지역: (울산 OR 창원)');
  const inline='지난달 서울 주문 조회';
  const cities=manageQuestion(inline,inline,{...alternatives,mapped});
  assert.equal(cities,'최근 3개월 (울산 OR 창원) 주문 조회\nGRADE: VIP');
  assert.equal(manageQuestion(inline,cities,later),'지난달 창원 주문 조회\nGRADE: VIP');
  const amount=questionEdit('VIP 고객 중 최근 3개월 서울에서 100만원 이상 주문한 건만 보여 줘',true);
  assert.equal(manageQuestion(original,original,{...amount,mapped}),original+'\nGRADE: VIP\n최근 3개월\n주문 지역: 서울\n주문 금액 1,000,000원 이상');
  for(const turn of ['VIP 고객 중 최근 3개월 울산 또는 미지정에서 주문한 건만 보여 줘','VIP 고객 중 어제 오늘 서울에서 주문한 건만 보여 줘','VIP 고객 중 지난달 제외 울산 주문만 보여 줘','VIP 고객 중 최근 3개월 서울에서 100만원 이상 50만원 미만 주문한 건만 보여 줘'])
    assert.ok(questionEdit(turn,true)?.compound?.invalid,turn);
  assert.equal(questionEdit('VIP 고객 중 최근 3개월 울산에서 주문한 건만 실행해 줘',true),null);
  assert.equal(questionEdit('VIP 고객 중 최근 3개월 울산 주문만 보여 주지 마세요',true),null);
});

test('copy one filter from another question without copying unrelated conditions',()=>{
  const original='최근 3개월 울산 주문을 보여 줘';
  const donor='최근 6개월 창원 주문을 보여 줘\n배송 완료';
  const transfer=(field,base=original,source=donor)=>manageQuestion(original,base,{transfer:{field},source});
  assert.deepEqual(conditionRequest('처음 조건에서 지역만 현재 조건으로 바꿔 줘'),{transfer:{base:'1번',source:'현재',field:'지역',numbered:false}});
  assert.deepEqual(conditionRequest('지금 질문에서 기간 조건만 두 번째 이력으로 변경해 주세요'),{transfer:{base:'현재',source:'두번째',field:'기간',numbered:true}});
  for(const turn of ['처음 조건에서 지역만 현재 조건으로 바꾸지 마세요','처음 조건에서 지역만 현재 조건으로 바꾸고 실행해 줘','처음 설정에서 지역만 현재 설정으로 바꿔 줘'])
    assert.equal(conditionRequest(turn),null);
  assert.equal(transfer('지역'),'최근 3개월 창원 주문을 보여 줘');
  assert.equal(transfer('기간'),'최근 6개월 울산 주문을 보여 줘');
  assert.equal(transfer('지역','주문\n지난달','주문\n창원만\n최근 3개월'),'주문\n지난달\n창원만');
  assert.equal(transfer('지역','주문\n지역은 수원\n지난달','주문\n지역은 안양'),'주문\n지역은 안양\n지난달');
  assert.equal(transfer('기간','주문\n창원만','주문\n울산만\n지난달'),'주문\n창원만\n지난달');
  assert.equal(transfer('기간',original,donor+'\n지난달'),null);
  assert.equal(transfer('기간',original,'지난달 대비 주문'),null);
  for(const source of ['주문\n우수 고객만','주문\n울산만\n창원만','주문\n창원만 최근 6개월','주문\n서울 제외','서울 제외 주문','서울 부산 주문','주문\n지역별 합계'])
    assert.equal(transfer('지역',original,source),null,source);
  assert.equal(transfer('지역',original+'\n창원만'),null);
  assert.equal(transfer('지역','김해 주문을 보여 줘','창원 주문을 보여 줘'),null);
  assert.equal(transfer('지역',original,'지역 주문을 보여 줘'),null);
});

test('business filters use explicit labels and copy only one value from the requested question',()=>{
  const original='주문을 보여 줘';
  const target=original+'\n상품은 모니터\n고객 등급은 일반\n주문 상태는 결제 대기\n최근 3개월';
  const source=original+'\n상품은 노트북\n고객 등급은 VIP\n주문 상태는 배송 완료\n서울만';
  for(const [name,before,after] of [['상품','모니터','노트북'],['고객 등급','일반','VIP'],['주문 상태','결제 대기','배송 완료']]){
    const request=conditionRequest('현재 질문에서 '+name+'만 2번 조건으로 바꿔 줘');
    assert.deepEqual(request.transfer,{base:'현재',source:'2번',field:name.replace(' ',''),numbered:true});
    assert.deepEqual(conditionRequest('2번 이력에서 '+name+' 조건만 가져와 주세요'),request);
    const copy=(base,donor)=>manageQuestion(original,base,{...request,source:donor});
    assert.equal(copy(target,source),target.replace(before,after));
    assert.equal(copy(original,source),original+'\n'+source.split('\n').find(line=>line.includes(after)));
    assert.equal(copy(target,source+'\n'+name+'은 다른값'),null);
    assert.equal(copy(target+'\n'+name+'은 다른값',source),null);
    assert.equal(copy(target,original+'\n'+after+'만'),null);
    assert.equal(copy(target,original+'\n'+name+'은 '+after+' 제외'),null);
  }
  const request=conditionRequest('처음 질문에서 상품명만 지금 질문으로 바꿔 줘');
  const base=original+'\n상품명=ABC-12';
  assert.equal(manageQuestion('상품 매출','상품 매출',{...request,source:'주문\n상품은 노트북'}),null);
  assert.equal(manageQuestion(base,base,{...request,source:original+'\n상품명="Model 42"'}),original+'\n상품명="Model 42"');
  for(const value of ['상품은 노트북 또는 키보드','상품은 노트북, 창원만','상품은 노트북 고객 등급은 VIP','상품은 노트북 주문을 보여 줘','상품은','상품별 매출']){
    assert.equal(manageQuestion(original,target,{...request,source:original+'\n'+value}),null,value);
  }
  for(const q of ['처음 조건에서 고객 등급만 현재 조건으로 바꾸지 마세요','2번에서 상품만 가져와서 실행해 줘','처음 조건에서 상태만 현재 조건으로 바꿔 줘'])
    assert.equal(conditionRequest(q),null);
});

test('business filter changes invalidate an approved SQL preview, ambiguous copies leave it untouched',async()=>{
  const {workbench,controls,calls}=fixture('FIRST');
  const ask=q=>workbench.receive(q);
  await ask('주문을 보여 줘');
  await ask('상품은 노트북 조건 추가해 줘');
  await ask('고객 등급은 VIP 조건 추가해 줘');
  await ask('주문 상태는 배송 완료 조건 추가해 줘');
  await ask('노트북 말고 모니터로 바꿔 줘');
  await approve(controls).events.click();
  const before=calls.length,old=approve(controls);
  await ask('처음 질문에서 주문 상태만 가져와 줘');
  assert.equal(calls.length,before);assert.equal(old.disabled,false);
  await ask('2번 이력에서 상품만 가져와 줘');
  assert.equal(calls[before].url,'/ai-test/cancel');
  assert.equal(calls.at(-1).data.question,'주문을 보여 줘\n상품은 노트북\n고객 등급은 VIP\n주문 상태는 배송 완료');
  await ask('직전 조건으로 되돌려 줘');
  assert.equal(calls.at(-1).data.question,'주문을 보여 줘\n상품은 모니터\n고객 등급은 VIP\n주문 상태는 배송 완료');
  assert.ok(!calls.some(c=>c.url==='/ai-test/execute'));
});

test('a selective transfer cancels a pending execution once, can be undone and guards unseen numbers',async()=>{
  const {workbench,controls,calls}=fixture('FIRST');
  const ask=q=>workbench.receive(q);
  await ask('주문을 보여 줘');
  await ask('울산만 보여 줘');
  await ask('최근 3개월 조건 추가해 줘');
  await ask('울산 말고 창원만');
  await approve(controls).events.click();
  const old=approve(controls),before=calls.length;
  const previous=calls.filter(c=>c.url==='/ai-test/preview').at(-1).data.question;
  assert.match(previous,/창원만 보여 줘\n최근 3개월$/);
  await ask('현재 조건에서 지역만 2번 조건으로 바꿔 줘');
  assert.equal(calls.length,before);
  await ask('현재 조건에서 기간만 처음 조건으로 바꿔 줘');
  assert.equal(calls.length,before);
  assert.equal(old.disabled,false);
  await ask('처음 조건에서 지역만 현재 조건으로 바꿔 줘');
  assert.equal(calls[before].url,'/ai-test/cancel');
  assert.equal(calls.slice(before).filter(c=>c.url==='/ai-test/cancel').length,1);
  assert.equal(calls.at(-1).data.question,'주문을 보여 줘\n창원만');
  await ask('직전 조건으로 되돌려 줘');
  assert.equal(calls.at(-1).data.question,previous);
  await ask('조건 변경 이력 보여 줘');
  await ask('현재 조건에서 지역만 2번 조건으로 바꿔 줘');
  assert.equal(calls.at(-1).data.question,'주문을 보여 줘\n울산만\n최근 3개월');
  assert.ok(!calls.some(c=>c.url==='/ai-test/execute'));
});

test('checking active filters preserves SQL consent, changing them cancels the old ticket and restores the first question',async()=>{
  const {workbench,controls,calls,shown}=fixture('FIRST');
  const ask=q=>workbench.receive(q);
  await ask('현재 조건을 보여 줘');assert.equal(calls.length,0);
  await ask('울산 주문을 보여 줘');
  await ask('울산 말고 창원만');
  await ask('최근 3개월 조건 추가해 줘');
  const old=approve(controls),before=calls.length;
  await ask('현재 조건을 보여 줘');
  assert.equal(calls.length,before);assert.equal(old.disabled,false);
  assert.match(shown(),/현재 질문.*창원 주문.*대화로 추가한 조건.*최근 3개월/);
  await ask('기간 조건은 빼 줘');
  assert.equal(old.disabled,true);
  assert.equal(calls[before].url,'/ai-test/cancel');
  assert.equal(calls.at(-1).data.question,'창원 주문을 보여 줘');
  await ask('처음 질문으로 돌아가자');
  assert.equal(calls.at(-1).data.question,'울산 주문을 보여 줘');
  assert.equal(controls.body.querySelector('[data-wb-confirm-action]').disabled,true);
  await ask('조회 취소해 줘');
  const count=calls.length;
  await ask('처음 질문으로 돌아가자');
  assert.equal(calls.length,count);
  assert.ok(!calls.some(c=>/generate|execute/.test(c.url)));
});

test('numbered history commands are distinct from filter removal, other lists and approval',()=>{
  for(const turn of ['지금까지 변경한 조건을 보여 줘','조건 변경 이력 보여 주세요','조회 조건 변경 내역을 알려 줘'])
    assert.deepEqual(conditionRequest(turn),{list:true});
  assert.deepEqual(conditionRequest('두 번째 조건 상태로 돌아가자'),{restore:'두번째'});
  assert.deepEqual(conditionRequest('2번 이력으로 돌아가자'),{restore:'2번'});
  assert.deepEqual(conditionRequest('이력 3번을 복원해 줘'),{restore:'3번'});
  assert.deepEqual(conditionRequest('2번으로 복원',true),{restore:'2번'});
  assert.deepEqual(conditionRequest('다시 직전으로 되돌리기'),{undo:true});
  assert.deepEqual(conditionRequest('2번 조건을 빼 줘',true),{remove:'2번'});
  for(const turn of ['2번으로 복원','두 번째 경로로 돌아가자','이력 2번을 복원하지 마세요','두 번째 조건으로 돌아가서 실행해 줘','프로필 변경 이력 보여 줘'])
    assert.equal(conditionRequest(turn),null);
});

test('pair requests distinguish history numbers from candidates, profiles and ordinary queries',()=>{
  for(const phrase of ['2번과 4번 조건을 비교해 줘','이력 2번과 4번의 차이를 보여 줘','2번 조건이랑 4번 조건 비교해 주세요'])
    assert.deepEqual(conditionRequest(phrase),{pair:['2번','4번']});
  assert.deepEqual(conditionRequest('네 번째와 두 번째 조건을 비교해 줘'),{pair:['네번째','두번째']});
  assert.deepEqual(conditionRequest('2번과 4번 비교해 줘',true),{pair:['2번','4번']});
  for(const phrase of ['2번과 4번 비교해 줘','2번과 4번 프로필을 비교해 줘','2번과 4번 조건을 비교하지 마세요','2번 경로와 4번 경로 비교해 줘','2번과 4번 조건을 비교하고 실행해 줘'])
    assert.equal(conditionRequest(phrase),null);
});

test('first and current refer only to the active question history',()=>{
  for(const phrase of ['처음 질문과 지금 질문을 비교해 줘','원래 조건이랑 현재 조건 비교해 주세요','최초 질문과 현재 질문의 차이를 알려 줘'])
    assert.deepEqual(conditionRequest(phrase),{pair:['1번','현재']});
  assert.deepEqual(conditionRequest('현재 조회 조건과 두 번째 조건을 비교해 줘'),{pair:['현재','두번째']});
  assert.deepEqual(conditionRequest('2번과 지금 조건을 비교해 줘'),{pair:['2번','현재']});
  assert.deepEqual(conditionRequest('처음과 지금 비교해 줘',true),{pair:['1번','현재']});
  assert.equal(conditionRequest('처음 조회와 현재 조회 비교해 줘',true),null);
  for(const phrase of ['처음과 지금 비교해 줘','처음 질문과 현재 질문을 비교하지 마세요','처음 질문과 현재 질문을 비교하고 실행해 줘','처음 주문과 현재 주문을 비교해 줘','첫 번째 경로와 현재 경로 비교해 줘'])
    assert.equal(conditionRequest(phrase),null);
});

test('two chosen versions compare in request order without changing history, service calls or consent',async()=>{
  const {workbench,controls,calls}=fixture('FIRST');
  const ask=q=>workbench.receive(q);
  const diff=()=>controls.body.walk().find(n=>Object.hasOwn(n.dataset,'wbVersionDiff'));
  const entries=()=>controls.body.walk().filter(n=>n.dataset.wbVersion);
  await ask('주문을 보여 줘');
  await ask('울산 조건 추가해 줘');
  await ask('최근 3개월 조건 추가해 줘');
  await ask('울산 말고 창원만');
  await approve(controls).events.click();
  const active=approve(controls),before=calls.length;
  await ask('처음 질문과 현재 질문을 비교해 줘');
  assert.deepEqual(diff().children.map(n=>n.querySelector('strong').textContent),['1번','4번']);
  assert.deepEqual(diff().querySelectorAll('mark').map(n=>n.textContent),['창원','최근 3개월']);
  await ask('4번과 2번 조건을 비교해 줘');
  assert.equal(entries().length,4);
  assert.deepEqual(diff().children.map(n=>n.querySelector('strong').textContent),['4번','2번']);
  assert.deepEqual(diff().querySelectorAll('mark').map(n=>n.textContent),['창원','최근 3개월','울산']);
  await ask('2번과 3번 비교해 줘');
  assert.deepEqual(diff().querySelectorAll('mark').map(n=>n.textContent),['최근 3개월']);
  for(const request of ['4번과 현재 조건을 비교해 줘','3번과 3번 조건을 비교해 줘','0번과 2번 비교해 줘','1번과 9번 조건을 비교해 줘']){
    await ask(request);assert.equal(diff(),undefined);
  }
  assert.equal(calls.length,before);assert.equal(active.disabled,false);
  await ask('직전 조건으로 되돌려 줘');
  assert.equal(calls[before].url,'/ai-test/cancel');
  assert.equal(calls.at(-1).data.question,'주문을 보여 줘\n울산\n최근 3개월');
  await ask('지금 조건과 3번을 비교해 줘');
  assert.deepEqual(diff().children.map(n=>n.querySelector('strong').textContent),['5번','3번']);
  assert.equal(diff().querySelectorAll('mark').length,0);
  await ask('3번과 5번 조건을 비교해 줘');
  assert.equal(diff().querySelectorAll('mark').length,0);
  assert.match(controls.log.children.at(-1).querySelector('p').textContent,/같습니다/);
  assert.ok(!calls.some(c=>c.url==='/ai-test/execute'));
});

test('a visible history number restores only that question, with fresh approvals and reversible history',async()=>{
  const {workbench,controls,calls}=fixture('FIRST');
  const ask=q=>workbench.receive(q),rows=()=>controls.body.walk().filter(n=>n.dataset.wbVersion);
  await ask('울산 주문을 보여 줘');
  await ask('울산 말고 창원만');
  await ask('최근 3개월 조건 추가해 줘');
  await approve(controls).events.click();
  const ticket=approve(controls),before=calls.length;
  await ask('지금까지 변경한 조건을 보여 줘');
  assert.deepEqual(rows().map(row=>row.querySelector('pre').textContent),['울산 주문을 보여 줘','창원 주문을 보여 줘','창원 주문을 보여 줘\n최근 3개월']);
  assert.equal(rows()[2].querySelector('button'),undefined);
  await ask('9번 이력으로 돌아가자');
  await ask('3번 이력으로 돌아가자');
  assert.equal(calls.length,before);assert.equal(ticket.disabled,false);
  const stale=rows()[0].querySelector('button');
  await ask('두 번째 조건 상태로 돌아가자');
  assert.deepEqual(calls[before],{url:'/ai-test/cancel',data:{token:'execute-1'}});
  assert.ok(ticket.disabled);assert.equal(calls.at(-1).data.question,'창원 주문을 보여 줘');
  assert.ok(controls.body.querySelector('[data-wb-confirm-action]').disabled);
  await ask('조회 조건 변경 이력 보여 줘');
  assert.equal(rows().length,4);
  const count=calls.length;
  await stale.events.click();assert.equal(calls.length,count);
  await ask('직전 조건으로 되돌려 줘');
  assert.equal(calls.at(-1).data.question,'창원 주문을 보여 줘\n최근 3개월');
  assert.ok(!calls.some(c=>c.url==='/ai-test/execute'));
});

test('a hidden list cannot restore an unseen question, and cancellation discards all entries',async()=>{
  const {workbench,controls,calls}=fixture('FIRST');
  const ask=q=>workbench.receive(q);
  await ask('주문을 보여 줘');
  await ask('지난달 조건 추가해 줘');
  const before=calls.length;
  await ask('1번 이력으로 돌아가자');
  assert.equal(calls.length,before);
  assert.equal(controls.body.walk().filter(n=>n.dataset.wbVersion).length,2);
  await ask('현재 조건을 보여 줘');
  await ask('1번 이력으로 돌아가자');
  assert.equal(calls.length,before);
  await ask('조회 취소해 줘');
  const cancelled=calls.length;
  await ask('조건 변경 이력 보여 줘');
  await ask('2번 이력으로 돌아가자');
  assert.equal(calls.length,cancelled);
  assert.equal(controls.body.walk().filter(n=>n.dataset.wbVersion).length,0);
});

test('only explicit comparison and undo turns address filter history',()=>{
  for(const turn of ['변경 전후 조건을 비교해 줘','조건 변경 전후 비교해 주세요','직전 조건과 현재 조건을 비교해 줘'])
    assert.deepEqual(conditionRequest(turn),{compare:true});
  for(const turn of ['직전 조건으로 되돌려 줘','이전 질문으로 돌아가자','마지막 조건 변경을 취소해 줘'])
    assert.deepEqual(conditionRequest(turn),{undo:true});
  for(const turn of ['이전 조건으로 되돌리지 마세요','실행 취소','배포 전후 결과를 비교해 줘','주문 변경 전후 금액을 비교해 줘'])
    assert.equal(conditionRequest(turn),null);
});

test('condition comparison preserves the pending execution, undo cancels it and retraces distinct questions',async()=>{
  const {workbench,controls,calls,shown}=fixture('FIRST');
  const ask=q=>workbench.receive(q);
  await ask('울산 주문을 보여 줘');
  await ask('울산 말고 창원만');
  await ask('최근 3개월 조건 추가해 줘');
  await approve(controls).events.click();
  const old=approve(controls),before=calls.length;
  await ask('변경 전후 조건을 비교해 줘');
  assert.equal(calls.length,before);assert.equal(old.disabled,false);
  assert.match(shown(),/변경 전.*창원 주문.*변경 후.*창원 주문.*최근 3개월/);
  assert.deepEqual(controls.body.querySelectorAll('mark').map(n=>n.textContent),['최근 3개월']);
  await ask('직전 조건으로 되돌려 줘');
  assert.deepEqual(calls[before],{url:'/ai-test/cancel',data:{token:'execute-1'}});
  await old.events.click();
  assert.ok(old.disabled);assert.ok(!calls.some(c=>c.url==='/ai-test/execute'));
  assert.equal(calls.at(-1).data.question,'창원 주문을 보여 줘');
  assert.ok(controls.body.querySelector('[data-wb-confirm-action]').disabled);
  await ask('변경 전후 조건을 비교해 줘');
  assert.match(shown(),/변경 전.*울산 주문.*변경 후.*창원 주문/);
  await ask('직전 조건으로 되돌려 줘');
  assert.equal(calls.at(-1).data.question,'울산 주문을 보여 줘');
  const count=calls.length,active=approve(controls);
  await ask('직전 조건으로 되돌려 줘');
  await ask('변경 전후 조건을 비교해 줘');
  assert.equal(calls.length,count);assert.equal(active.disabled,false);
});

test('reset is reversible, duplicate conditions add no step, and a new question has no prior filters',async()=>{
  const {workbench,calls}=fixture('FIRST');
  const ask=q=>workbench.receive(q);
  await ask('주문을 보여 줘');
  await ask('지난달 조건 추가해 줘');
  await ask('지난달 조건 추가해 줘');
  await ask('처음 질문으로 돌아가자');
  await ask('직전 조건으로 되돌려 줘');
  assert.equal(calls.at(-1).data.question,'주문을 보여 줘\n지난달');
  await ask('직전 조건으로 되돌려 줘');
  assert.equal(calls.at(-1).data.question,'주문을 보여 줘');
  await ask('오늘 조건 추가해 줘');
  await ask('지역별 매출을 보여 줘');
  const count=calls.length;
  await ask('직전 조건으로 되돌려 줘');
  assert.equal(calls.length,count);
  assert.equal(calls.at(-1).data.question,'지역별 매출을 보여 줘');
});

test('an ambiguous period drops the approval without running a new query',async()=>{
  const {workbench,controls,calls,shown}=fixture('FIRST');
  await workbench.receive('주문 목록을 보여 줘');
  for(const period of ['지난달','최근 3개월'])await workbench.receive(period+' 조건 추가해 줘');
  const ticket=approve(controls),before=calls.length;
  await workbench.receive('기간 조건은 빼 줘');
  assert.equal(ticket.disabled,true);assert.equal(calls.length,before+1);
  assert.equal(calls.at(-1).url,'/ai-test/cancel');
  assert.match(shown(),/지난달.*최근 3개월/);
  await workbench.receive('2번 조건 빼 줘');
  assert.equal(calls.at(-1).data.question,'주문 목록을 보여 줘\n지난달');
});

test('filters edit one complete phrase without rewriting measures or adding a second copy',()=>{
  const base='고객과 주문 관계를 찾아 줘';
  const city=revisedQuestion(base,'울산만 보여 줘');
  const time=revisedQuestion(city,'최근 3개월만 조회해 줘');
  const full=revisedQuestion(time,'금액 100만 원 이상 조건 추가해 줘');
  assert.equal(full,base+'\n울산만\n최근 3개월만\n금액 100만 원 이상');
  assert.equal(revisedQuestion(full,'울산만'),full);
  assert.equal(revisedQuestion(full,'울산 말고 창원만'),full.replace('울산','창원'));
  assert.equal(revisedQuestion(full,'최근 3개월 대신 최근 6개월로 바꿔 줘'),full.replace('3개월','6개월'));
  assert.equal(revisedQuestion(full,'100만 원 이상 대신 200만 원 이상으로 변경해 줘'),full.replace('100만','200만'));
  assert.equal(revisedQuestion('대만 주문','대만 대신 호주로 바꿔 줘'),'호주 주문');
  assert.equal(revisedQuestion('호주 주문','호주 대신 대만으로 바꿔 줘'),'대만 주문');
  for(const q of ['울산시 주문','울산 주문과 울산 매출','주문',''])
    assert.equal(revisedQuestion(q,'울산 말고 창원만'),null);
  assert.equal(revisedQuestion(full,'100 대신 200으로 바꿔 줘'),null);
  assert.equal(revisedQuestion('금액 100.50 이상','100 대신 200으로 바꿔 줘'),null);
  for(const raw of ['오늘 조건 추가하지 마세요','1번 말고 2번 경로 선택해 줘','계정만 보여 줘','구매 고객으로 선택해 줘','조건 추가 방법만 알려 줘','삭제해 줘'])
    assert.equal(questionEdit(raw),null);
});

test('explicit condition edits also refresh the regular SQL preview and reject missing originals',async()=>{
  const {workbench,calls}=fixture('FIRST');
  await workbench.receive('고객 주문을 보여 줘');
  await workbench.receive('최근 3개월 조건 추가해 줘');
  assert.equal(calls.at(-1).data.question,'고객 주문을 보여 줘\n최근 3개월');
  await workbench.receive('최근 3개월 대신 최근 6개월로 바꿔 줘');
  assert.equal(calls.at(-1).data.question,'고객 주문을 보여 줘\n최근 6개월');
  await workbench.receive('울산 말고 창원만');
  assert.equal(calls.at(-1).url,'/ai-test/cancel');
  assert.equal(calls.filter(c=>c.url==='/ai-test/preview').length,3);
  assert.ok(!calls.some(c=>/generate|execute/.test(c.url)));
});

test('refinement creates a new review and never generates, executes or sends row data automatically',async()=>{
  const {workbench,calls,controls}=fixture('FIRST');
  await workbench.receive('울산 주문을 보여 줘.');
  const old=controls.body.querySelector('[data-wb-confirm-action]');
  assert.equal(old.disabled,true);
  await workbench.receive('이번엔 창원만 보여 줘.');
  assert.notEqual(controls.body.querySelector('[data-wb-confirm-action]'),old);
  assert.match(calls.at(-1).data.question,/울산 주문.*\n.*\n이번엔 창원만/);
  await workbench.receive('취소');
  await workbench.receive('이번엔 대구만 보여 줘');
  assert.deepEqual(calls.map(c=>c.url),Array(2).fill(['/ai-test/selection','/ai-test/preview','/ai-test/cancel']).flat());
});
test('replace a filter, keep the previously displayed profiles, and require a new confirmation',async()=>{
  const {workbench,calls,shown,controls}=fixture();
  await workbench.receive('이번 달 울산 주문을 보여 줘');
  await workbench.receive('두 번째');
  assert.match(shown(),/DEMO.SECOND.*이번 달 울산 주문/);
  const old=approve(controls);
  await workbench.receive('울산 말고 창원만');
  assert.deepEqual(calls[2],{url:'/ai-test/cancel',data:{token:'prepare-2'}});
  assert.equal(calls.at(-1).data.question,'이번 달 창원 주문을 보여 줘');
  await workbench.receive('두 번째 말고 첫 번째');
  assert.equal(workbench.selectedTarget(),'FIRST');
  assert.match(shown(),/DEMO.FIRST.*이번 달 창원 주문/);
  assert.doesNotMatch(shown(),/울산|SECOND/);
  assert.equal(controls.body.querySelector('[data-wb-confirm-action]').disabled,true);
  assert.equal(old.disabled,true);
  await old.events.click();
  await workbench.receive('두 번째 말고 첫 번째');
  assert.equal(calls.at(-1).url,'/ai-test/cancel');
  assert.equal(calls.filter(c=>c.url==='/ai-test/preview').length,3);
  assert.ok(!calls.some(c=>c.url.includes('generate')));
});
test('ordinal corrections stay within enabled sources and reject stale numbers',async()=>{
  const {workbench,calls,shown,controls}=fixture('FIRST');
  await workbench.receive('업무 용어 연결');
  await workbench.receive('2번');
  const old=approve(controls);
  await workbench.receive('2번 말고 3번');
  assert.equal(old.disabled,true);
  assert.match(shown(),/\["EXISTING","TWO"\]/);
  await workbench.receive('두 번째 말고 첫 번째');
  assert.match(shown(),/\["EXISTING","ONE"\]/);
  assert.equal(controls.body.querySelector('[data-wb-confirm-action]').disabled,true);
  await workbench.receive('이 작업을 취소해 줘');
  await workbench.receive('1번 말고 2번');
  assert.equal(calls.length,2);
  assert.doesNotMatch(shown(),/TWO|ONE/);
});
async function conversationFixture(change){
  const f=fixture('FIRST');
  const options={owner:'DEMO',selected:{name:'HELPER',owner:'DEMO'},tokens:{profile:'HELPER',version:'v1'},
    profiles:[{name:'HELPER',provider:'local',model:'M'},{name:'OTHER',provider:'local',model:'N'}]};
  let reads=0;
  f.server.sequence=(url,data)=>{
    if(url==='/ai-assistant/options?refresh=true'){
      const copy=structuredClone(options);
      if(++reads>1)change?.(copy);
      return copy;
    }
    if(url==='/ai-setup/conversation/catalogue')return {};
    if(url==='/ai-assistant/selection'||url==='/ai-assistant/tokens')return {saved:true};
    if(url==='/ai-setup/conversation/message')return {answer:'ok',action:'',executions:[]};
    throw new Error('unexpected request');
  };
  await f.workbench.receive('프로필의 의미를 알려주세요');
  const model=f.controls.body.querySelector('select');
  assert.ok(model,f.shown());
  model.value='HELPER';
  const [tokens,check]=f.controls.body.querySelectorAll('input'),start=panelButton(f.controls,'대화 시작');
  const agree=()=>{check.checked=true;check.events.change();};
  return {...f,model,tokens,check,start,agree};
}
test('conversation consent is reset when model or limit changes and sends a queued question only once',async()=>{
  const f=await conversationFixture();
  await f.start.events.click();
  assert.equal(f.calls.filter(c=>c.data).length,0);
  f.agree();f.model.value='OTHER';f.model.events.change();
  assert.equal(f.check.checked,false);assert.equal(f.start.disabled,true);
  f.model.value='HELPER';f.model.events.change();f.agree();
  f.tokens.value='512';f.tokens.events.input();assert.equal(f.check.checked,false);
  f.agree();
  await Promise.all([f.start.events.click(),f.start.events.click()]);
  await f.start.events.click();
  assert.deepEqual(f.calls.filter(c=>c.data).map(c=>c.url),['/ai-assistant/selection','/ai-assistant/tokens','/ai-setup/conversation/message']);
  assert.deepEqual(f.calls.at(-2).data,{name:'HELPER',version:'v1',maxTokens:512,persistent:false,consent:false});
  assert.equal(f.calls.at(-1).data.consent,true);
  assert.equal(f.calls.at(-1).data.helper,'HELPER');
});
test('stale owner, selected model, provider, profile version or detached consent cannot initiate a paid turn',async()=>{
  for(const change of [o=>o.owner='OTHER',o=>o.selected.owner='OTHER',o=>o.selected.name='OTHER',
    o=>o.tokens.profile='OTHER',o=>o.tokens.version='v2',o=>o.profiles[0].model='N',o=>o.profiles[0].provider='other']){
    const f=await conversationFixture(change);
    f.agree();await f.start.events.click();
    assert.match(f.controls.status.textContent,/다시 선택/);
    assert.deepEqual(f.calls.filter(c=>c.data).map(c=>c.url),['/ai-assistant/selection']);
  }
  const f=await conversationFixture();
  f.agree();await f.workbench.receive('취소');await f.start.events.click();
  assert.equal(f.calls.filter(c=>c.data).length,0);
});
test('a secret-bearing correction cancels approval and never enters the chat or any request',async()=>{
  const f=fixture('FIRST');
  await f.workbench.receive('주문을 보여 줘');
  const apply=approve(f.controls);
  for(const prefix of ['비밀번호=','Bearer ','access_token: ','{"client_secret":"','password = '])
    await f.workbench.receive(prefix+'SYNTHETIC_MARKER');
  await apply.events.click();
  assert.equal(f.calls.at(-1).url,'/ai-test/cancel');
  assert.equal(f.calls.length,3);
  const transcript=f.controls.log.walk().map(n=>n.textContent).join(' ');
  assert.match(transcript,/비밀값/);
  assert.doesNotMatch(transcript+JSON.stringify(f.calls),/SYNTHETIC_MARKER/);
});
test('replacing the reviewed prompt prevents generation and retires its token',async()=>{
  const f=fixture('FIRST');
  await f.workbench.receive('주문을 보여 줘');
  const apply=approve(f.controls);
  f.controls.body.querySelector('pre').textContent='different';
  await apply.events.click();
  assert.equal(f.calls.at(-1).url,'/ai-test/cancel');
  assert.equal(f.calls.filter(c=>c.url==='/ai-test/generate').length,0);
});
test('schema change revokes approval before paid generation or SQL execution, double clicks spend one ticket',async()=>{
  for(const executing of [false,true]){
    const f=fixture('FIRST');
    await f.workbench.receive('주문을 보여 줘');
    if(executing){
      const generate=approve(f.controls);
      await Promise.all([generate.events.click(),generate.events.click()]);
      assert.equal(f.calls.filter(c=>c.url==='/ai-test/generate').length,1);
    }
    const apply=approve(f.controls);
    f.root.dataset.catalogSchema='OTHER';
    await apply.events.click();
    f.root.dataset.catalogSchema='DEMO';
    await apply.events.click();
    assert.equal(f.calls.at(-1).url,'/ai-test/cancel');
    assert.equal(f.calls.filter(c=>c.url==='/ai-test/execute').length,0);
    assert.equal(f.calls.filter(c=>c.url==='/ai-test/generate').length,Number(executing));
  }
});
test('forbidden or expired calls clear private session state without echoing server text',async()=>{
  for(const status of [401,403]){
    const f=fixture('FIRST');
    await f.workbench.receive('주문을 보여 줘');
    const apply=approve(f.controls);
    f.server.sequence=()=>{throw Object.assign(new Error('SYNTHETIC_MARKER'),{status});};
    await apply.events.click();await apply.events.click();
    assert.equal(f.workbench.selectedTarget(),'');
    assert.equal(f.calls.filter(c=>c.url==='/ai-test/generate').length,1);
    assert.doesNotMatch(f.shown()+f.controls.status.textContent+f.controls.log.walk().map(n=>n.textContent).join(' '),/SYNTHETIC_MARKER|주문을 보여/);
  }
});
test('correction and cancellation discard execution tokens before a stale button can run',async()=>{
  for(const correction of ['창원만 보여 줘','아니, 창원만','조회 취소해 줘']){
    const {workbench,calls,shown,controls}=fixture('FIRST');
    await workbench.receive('울산 주문을 보여 줘');
    await approve(controls).events.click();
    assert.match(shown(),/DEMO.FIRST.*울산 주문.*SELECT 1 FROM DUAL/);
    const execute=approve(controls);
    await workbench.receive(correction);
    assert.equal(execute.disabled,true);
    await execute.events.click();
    assert.deepEqual(calls[4],{url:'/ai-test/cancel',data:{token:'execute-1'}});
    assert.ok(!calls.some(c=>c.url==='/ai-test/execute'));
    assert.doesNotMatch(shown(),/SELECT 1/);
    if(correction.includes('취소')){
      await workbench.receive('창원만 보여 줘');
      assert.equal(calls.length,5);
    }else{
      assert.match(calls.at(-1).data.question,/주문.*\n.*\n.*창원만/);
      assert.equal(controls.body.querySelector('[data-wb-confirm-action]').disabled,true);
    }
  }
});
test('retargeting after a result drops the question, rows and profile references',async()=>{
  const {workbench,calls,shown,controls}=fixture('FIRST');
  await workbench.receive('울산 주문을 보여 줘');
  await approve(controls).events.click();
  await approve(controls).events.click();
  assert.match(shown(),/PRIVATE_ROW/);
  await controls.retarget.events.click();
  await workbench.receive('두 번째');
  await workbench.receive('창원만 보여 줘');
  assert.equal(workbench.selectedTarget(),'SECOND');
  assert.doesNotMatch(shown(),/PRIVATE_ROW|울산/);
  assert.equal(calls.length,5);
  await workbench.receive('창원 주문을 보여 줘');
  assert.equal(calls.at(-1).data.question,'창원 주문을 보여 줘');
  assert.match(shown(),/DEMO.SECOND/);
  assert.doesNotMatch(JSON.stringify(calls),/PRIVATE_ROW/);
});
test('a changed account, result mismatch or failed revocation cannot authorize a follow-up',async()=>{
  for(const failure of ['owner','page','resultId','cancelFails']){
    const {workbench,calls,controls,server,root,shown}=fixture('FIRST');
    await workbench.receive('울산 주문을 보여 줘');
    const old=approve(controls);
    if(failure==='page')root.dataset.schema='OTHER';
    else server[failure]=failure==='cancelFails'?true:'OTHER';
    if(failure==='resultId')await old.events.click();
    else await workbench.receive('창원만 보여 줘');
    assert.ok(controls.status.textContent,failure);
    assert.equal(old.disabled,true);
    assert.equal(controls.body.querySelector('[data-wb-confirm-action]'),undefined);
    assert.doesNotMatch(shown(),/PRIVATE_ROW|울산|창원/);
    assert.ok(!calls.some(c=>c.url==='/ai-test/execute'));
    if(failure==='cancelFails')assert.equal(calls.length,3);
    if(failure==='page')assert.equal(calls.length,2);
  }
});
test('integration export resolves a displayed profile, reads it again before download and rejects a changed target',async()=>{
  const f=fixture();
  let modified='v1';
  f.server.sequence=url=>{
    assert.equal(url,'/catalog-preview/profile?schema=DEMO&name=SECOND');
    return {profiles:[{name:'SECOND',id:'3',status:'ENABLED',modified}],attributes:[{name:'model',value:'PRIVATE_DATA'}]};
  };
  await f.workbench.receive('Python 연동 예제 내보내 줘');
  assert.equal(f.calls.length,0);
  await f.workbench.receive('2번');
  assert.match(f.shown(),/python select_ai.py/);
  assert.equal(f.controls.body.querySelector('select').value,'python');
  assert.doesNotMatch(f.shown(),/PRIVATE_DATA/);
  modified='v2';
  await clickStep(f,'선택한 파일 다운로드');
  assert.match(f.controls.status.textContent,/바뀌/);
  assert.equal(f.calls.length,2);assert.ok(f.calls.every(c=>!c.data));
});
test('team examples use a verified team and never submit a question or tool execution',async()=>{
  const f=fixture('FIRST');
  f.server.sequence=url=>{
    assert.equal(url,'/ai-agents/team/attribute?schema=DEMO&team=LAB_TEAM&attribute=status');
    return {target:{schema:'DEMO',team:'LAB_TEAM',attribute:'status'},version:'v1',value:'ENABLED'};
  };
  await f.workbench.receive('Select AI Agent 팀의 Java 예제를 보여 줘');
  assert.match(f.shown(),/팀 이름/);
  await f.workbench.receive('LAB_TEAM');
  assert.match(f.shown(),/class SelectAi.*|javac SelectAi/);
  assert.match(f.shown(),/RUN_TEAM/);assert.doesNotMatch(f.shown(),/FIRST/);
  assert.equal(f.calls.length,1);assert.equal(f.calls[0].data,undefined);
});
test('MCP comparison opens a local file input without contacting any service',async()=>{
  const {workbench,calls,controls}=fixture();
  await workbench.receive('두 사용자의 접근 권한을 비교해 줘.');
  const input=controls.body.querySelector('input');
  assert.equal(input.type,'file');
  const sample='src/main/resources/static/examples/access/';
  const data=execFileSync(process.execPath,[sample+'summarize.mjs'],{
    input:readFileSync(sample+'example.json'),encoding:'utf8'});
  controls.body.querySelector('fieldset').isConnected=true;
  input.files=[{size:data.length,text:async()=>data}];
  await input.events.change();
  const results=()=>controls.body.walk().map(n=>n.textContent).join(' ');
  assert.match(results(),/EXAMPLE/);
  assert.match(results(),/UNVERIFIED/);
  assert.doesNotMatch(results(),/example-a/);
  input.files=[{size:99999,text:async()=>data}];
  await input.events.change();
  assert.match(results(),/invalid/);
  assert.doesNotMatch(results(),/UNVERIFIED/);
  assert.equal(calls.length,0);
});

test('catalog questions reach only the corresponding menu read route, never generation or conversation',async()=>{
  const {workbench,controls,shown,calls,server,root}=fixture();
  root.dataset.catalogSchema='DATA';
  server.menu=new Map([
    ['/db/security/list?schema=DATA&kind=roles&refresh=true',{status:'AVAILABLE',rows:[{DATA_ROLE:'PRIVATE_ROLE'}]}],
    ['/db/security/list?schema=DATA&kind=grants&refresh=true',{status:'AVAILABLE',rows:[{OWNER:'DATA',GRANT_NAME:'G1',OBJECT_OWNER:'DATA',OBJECT_NAME:'DOCS',OBJECT_TYPE:'TABLE'}]}],
    ['/db/vpd/list?schema=DATA&table=DOCS',{status:'AVAILABLE',policies:[{name:'READ_DOCS',properties:{ENABLE:'YES'},definition:{statements:['SELECT']}}]}],
    ['/vector-search/metadata?schema=DATA&table=DOCS&refresh=true',{columns:[{name:'BODY',type:'CLOB'},{name:'VEC',type:'VECTOR'}],options:{models:[{owner:'DEMO',name:'LOCAL_MODEL'}],credentials:['NEVER_SHOW']}}],
    ['/ontology/detail?schema=DATA&table=DOCS',{revision:7,document:{source:{schema:'DATA',table:'DOCS'}}}],
    ['/ontology/rdf?schema=DATA&table=DOCS&revision=7',{versionIri:'urn:test:7',triples:[{},{}],text:'NEVER_SHOW'}],
    ['/ontology/metadata-graph/list',[{name:'DEMO_GRAPH',status:'VALID',nodesStatus:'VALID',edgesStatus:'VALID'}]]
  ]);
  for(const [q,expected] of [
    ['현재 스키마의 DDS 데이터 역할 목록 보여 줘',/PRIVATE_ROLE/],
    ['DDS 정책 조회해 주세요',/DATA.G1.*DATA.DOCS/],
    ['docs 테이블의 VPD 정책 확인해 줘',/READ_DOCS.*YES.*SELECT/],
    ['DOCS 임베딩 모델 보여줘',/VEC.*DEMO.LOCAL_MODEL/],
    ['DOCS RDF 보여 줘',/버전 7.*2개.*urn:test:7/]
  ]){
    await workbench.receive(q);assert.match(shown(),expected,q);assert.doesNotMatch(shown(),/NEVER_SHOW/);
  }
  await workbench.receive('속성 그래프 목록');
  assert.match(shown(),/로그인한 계정의 스키마/);assert.equal(calls.length,6);
  root.dataset.catalogSchema='DEMO';
  await workbench.receive('Property Graph 목록');
  assert.match(shown(),/DEMO_GRAPH.*VALID/);
  assert.deepEqual(calls.map(c=>c.url),[...server.menu.keys()]);
  assert.deepEqual(calls.at(-1).data,{schema:'DEMO'});
  assert.doesNotMatch(controls.log.walk().map(e=>e.textContent).join(' '),/PRIVATE_ROLE|READ_DOCS|LOCAL_MODEL|DEMO_GRAPH|urn:test:7/);
});
test('account catalog uses ADMIN checks and does not infer roles from direct privileges',async()=>{
  const blocked=fixture();
  await blocked.workbench.receive('DB 계정 목록 보여줘');
  assert.match(blocked.shown(),/ADMIN/);assert.deepEqual(blocked.calls,[]);
  const {workbench,server,calls,shown}=fixture('',undefined,'ADMIN');
  server.menu=new Map([
    ['/db/accounts/targets',[{name:'APP_USER',accountStatus:'OPEN'}]],
    ['/db/accounts/status?name=APP_USER',{name:'APP_USER',exists:true,accountStatus:'OPEN',privileges:['CREATE SESSION'],packages:['APP.T:SELECT']}]
  ]);
  await workbench.receive('계정 목록 확인해 줘');
  assert.match(shown(),/APP_USER.*OPEN/);
  await workbench.receive('app_user 계정의 권한 확인해 줘');
  assert.match(shown(),/OPEN.*CREATE SESSION.*APP.T:SELECT/);
  assert.deepEqual(calls.map(c=>c.url),[...server.menu.keys()]);
});
test('menu picker prompts for missing inputs, leaves unauthorized and failed lookups unverified, and redirects changes',async()=>{
  const {workbench,server,controls,calls,shown}=fixture();
  const url='/db/vpd/list?schema=DEMO&table=DOCS';
  server.menu=new Map([[url,{status:'ACCESS_REQUIRED',policies:[]}]]);
  await workbench.receive('DB 설정 조회');
  await panelButton(controls,'VPD 정책').events.click();
  const input=controls.body.querySelector('input');
  input.value='DATA.DOCS';
  await panelButton(controls,'조회').events.click();
  assert.equal(calls.length,0);
  input.value='DOCS';await panelButton(controls,'조회').events.click();
  assert.match(shown(),/조회 권한/);assert.doesNotMatch(shown(),/항목이 없습니다/);
  server.menu.set(url,{status:'AVAILABLE',policies:[]});
  await workbench.receive('DOCS VPD 정책 조회');
  assert.match(shown(),/항목이 없습니다/);
  for(const q of ['DOCS 벡터 인덱스 만들어 줘','DDS 정책 변경해 줘','속성 그래프 생성해 줘','VPD 정책 삭제해 줘']){
    await workbench.receive(q);
    assert.match(shown(),/변경은 해당 메뉴/);
    assert.equal(controls.body.querySelectorAll('a').length,1);
  }
  assert.deepEqual(calls.map(c=>c.url),[url,url]);
});
test('an intervening menu lookup cancels a pending SQL approval before reading',async()=>{
  const {workbench,server,calls}=fixture('FIRST');
  const url='/db/security/list?schema=DEMO&kind=roles&refresh=true';
  server.menu=new Map([[url,{status:'AVAILABLE',rows:[]}]]);
  await workbench.receive('주문 수 보여 줘');
  await workbench.receive('DDS 역할 목록');
  assert.deepEqual(calls.slice(-2).map(c=>c.url),['/ai-test/cancel',url]);
});

test('a location request must resolve to a unique visible internal menu link',()=>{
  const anchor=(href,label,hidden=false)=>({
    getAttribute:key=>key==='href'?href:label,closest:()=>hidden,querySelector:()=>null
  });
  const audit=anchor('/db/audit','감사 기록');
  const resolve=(q,...links)=>sidebarItem(q,{querySelectorAll:()=>links});
  for(const q of ['감사 로그 어디서 봐?','감사 기록 화면을 열어 주세요','감사 기록 메뉴 보여 줘']){
    assert.equal(resolve(q,audit).href,'/db/audit');
  }
  assert.equal(resolve('ORDS 메뉴로 이동해 줘',anchor('/db/ords','REST API 관리')).href,'/db/ords');
  for(const q of ['감사 기록을 삭제해 줘','감사 기록을 보여 줘','감사 기록 열지 마','감사 기록과 계정 화면을 열어 줘']){
    assert.equal(resolve(q,audit),null);
  }
  const q='감사 기록 화면 어디야?';
  assert.equal(resolve(q,audit,audit),null);
  assert.equal(resolve(q,anchor('/db/audit','감사 기록',true)),null);
  for(const path of ['//elsewhere.invalid','https://elsewhere.invalid','/db/../audit','/db/audit?x=1']){
    assert.equal(resolve(q,anchor(path,'감사 기록')),null);
  }
});

test('glossary list and follow-up stay on the read path only in the glossary workspace',async()=>{
  assert.equal(glossaryLookup('업무 용어 목록 보여 줘'),'');
  assert.equal(glossaryLookup('용어 사전에서 주문 금액을 검색해 주세요'),'주문 금액');
  for(const q of ['주문을 조회해 줘','이번엔 정상 납부를 찾아 줘','업무 용어에서 연체를 수정해 줘','업무 용어에서 연체 말고 주문 찾아 줘']){
    assert.equal(glossaryLookup(q),null);
  }
  const f=fixture('FIRST');
  f.server.sequence=url=>{
    if(url==='/business-glossary/status')return {owner:'DEMO',table:'READY'};
    if(url.startsWith('/business-glossary/list?'))return {rows:[],more:false};
    throw new Error('Unexpected '+url);
  };
  await f.workbench.receive('업무 용어 목록 보여 줘');
  await f.workbench.receive('이번엔 정상 납부를 찾아 줘');
  assert.deepEqual(f.calls.map(c=>decodeURIComponent(c.url)),['/business-glossary/status',
    '/business-glossary/list?filter=&offset=0','/business-glossary/status','/business-glossary/list?filter=정상+납부&offset=0']);
  await f.workbench.receive('취소해 줘');
  await f.workbench.receive('이번엔 정상 납부를 찾아 줘');
  assert.equal(f.calls.filter(c=>c.url.includes('business-glossary')).length,4);
});

test('the glossary shortcut checks storage and account before requesting terms',async()=>{
  for(const status of [{owner:'OTHER',table:'READY'},{owner:'DEMO',table:'MISSING'}]){
    const f=fixture();
    f.server.sequence=()=>status;
    await f.workbench.receive('업무 용어 목록');
    assert.deepEqual(f.calls.map(c=>c.url),['/business-glossary/status']);
  }
});
