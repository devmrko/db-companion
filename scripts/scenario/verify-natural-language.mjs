// Synthetic browser comparison only. Real target history, preflight and approvals belong to scenario-qc.
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import {compare,inventory,localBlockers,summarize} from './natural-language-report.mjs';
import {openFixture} from './natural-language-fixture.mjs';
import {customAccess,customExpected} from './access-criteria-fixture.mjs';
import {observeBatch,batchExpected,versionExpected} from './batch-retest-fixture.mjs';
import {practicePairs} from './practice-data-fixture.mjs';
import {ontologyPairs} from './ontology-query-fixture.mjs';
import {releasePairs} from './release-fixture.mjs';
import {scottPairs} from './scott-fixture.mjs';
const {chromium}=await import(process.env.LAYOUT_PLAYWRIGHT_MODULE||'playwright');

const natural='/ai-setup/assistant';
async function ask(page,question){
  await page.locator('[data-wb-input]').fill(question);
  await page.locator('[data-wb-send]').click();
  await page.locator('[data-wb-workspace][aria-busy=false]').waitFor();
}
async function connection({page,events},chat){
  if(!chat)return page.locator('.app-summary-row .app-stat').evaluateAll(cards=>cards.map(card=>
    card.querySelector('.app-stat-label').textContent.trim()+' · '+card.querySelector('strong').textContent.trim()));
  await page.locator('.app-assistant-launcher').click();
  await page.locator('[data-wb-input]').waitFor();
  await ask(page,'지금 연결한 DB와 계정을 보여 줘');
  assert.deepEqual(events,[]);
  assert.doesNotMatch(await page.locator('[data-wb-log]').innerText(),/LAB_DB|QC_LAB/);
  return page.locator('[data-wb-body] [role=status] li').allTextContents();
}
async function readiness({page},chat){
  if(chat)await ask(page,'지금 AI를 쓰려면 뭐가 더 필요해?');
  const panel=page.locator('[data-setup-summary-result]');
  await panel.waitFor();
  return panel.locator('p,dl div').allTextContents();
}
async function source({page,events},chat,denied){
  if(chat)await ask(page,'이 프로필에 업무 용어를 연결해 줘.');
  else await page.locator('[data-edit-profile-attribute=semantic_source]').click();
  if(denied){
    const notice=page.locator(chat?'[data-wb-status]':'[data-pe-message]');
    await notice.filter({hasText:chat?/권한 부족/:/QC_DENIED/}).waitFor();
    assert.equal(await page.locator('[data-wb-confirm-action]:enabled,[data-pe-save]:enabled').count(),0);
    return events;
  }
  let value;
  if(chat){
    const panel=page.locator('[data-wb-body]');
    assert.doesNotMatch(await panel.innerText(),/DISABLED/);
    await ask(page,'1번');
    assert.equal(await panel.locator('pre').nth(1).textContent(),'["OLD"]');
    await ask(page,'1번 말고 2번');
    value=await panel.locator('pre').nth(1).textContent();
    assert.ok(await panel.locator('[data-wb-confirm-action]').isDisabled());
    await ask(page,'취소해 줘');
    assert.equal(await panel.locator('[data-wb-confirm-action]').count(),0);
  }else{
    const box=name=>page.locator('[data-pe-control] input[value="'+name+'"]');
    await box('OLD').check();
    assert.ok(await box('DISABLED').isDisabled());
    await box('OLD').uncheck();await box('NEW').check();
    value=await page.locator('[data-pe-value]').inputValue();
    await page.locator('[data-pe-close]').click();
    assert.ok(!await page.locator('[data-profile-editor]').isVisible());
  }
  return {events,value};
}

const ulsan='울산 주문을 보여 줘',changwon='창원 주문을 보여 줘';
const followup=ulsan+'\n조건 변경 요청 (이전 조건과 충돌하면 새 조건을 사용)\n이번엔 창원만';
async function query({page,events,questions},chat,turns,final,cancel){
  const ctl=key=>page.locator('[data-test-'+key+']');
  async function dismiss(){
    await Promise.all([page.waitForResponse(response=>response.url().endsWith('/ai-test/cancel')),ctl('close').click()]);
  }
  const chatButton=page.locator('[data-wb-confirm-action]');
  const consent=async execution=>{
    const apply=chat?chatButton:ctl(execution?'execution-run':'run');
    assert.ok(await apply.isDisabled());
    const check=chat?page.locator('[data-wb-body] input[type=checkbox]'):ctl(execution?'execution-consent':'consent');
    await check.check();await apply.click();
  };
  // A menu user asks the complete question. Chat may rephrase it or amend a previous turn.
  const prompt=chat?final:final.includes('창원')?changwon:ulsan;
  if(chat){
    for(const turn of turns)await ask(page,turn);
  }else{
    if(turns.length>1){
      await ctl('question').fill(ulsan);await ctl('sql').click();
      await dismiss();
    }
    await ctl('question').fill(prompt);await ctl('sql').click();
    await ctl('dialog').waitFor();
    assert.equal(await ctl('prompt').textContent(),prompt);
  }
  assert.deepEqual(questions,turns.length===1?[prompt]:[ulsan,prompt]);
  if(cancel){
    if(chat)await ask(page,'조회 취소해 줘');
    else await dismiss();
    await page.locator(chat?'[data-wb-input]:enabled':'[data-test-question]:enabled').waitFor();
    return events;
  }
  await consent(false);
  if(!chat)await ctl('execute').click();
  const sql=chat?page.locator('[data-wb-body] pre').first():ctl('execution-sql');
  await sql.filter({hasText:'SELECT ORDER_ID'}).waitFor();
  const reviewed=await sql.textContent();
  await consent(true);
  const table=page.locator(chat?'[data-wb-body] table':'[data-test-rows] table');
  await table.waitFor();
  return {events,reviewed,rows:await table.locator('tr').evaluateAll(rows=>rows.map(row=>Array.from(row.cells,cell=>cell.textContent)))};
}

async function access({page},chat){
  if(chat)await ask(page,'두 사용자의 접근 권한을 비교해 줘.');
  else await page.locator('[data-dds-runtime] details summary').first().click();
  const panel=page.locator(chat?'[data-wb-body]':'[data-mcp-comparison]');
  const result=panel.locator('[role=status]');
  const row=(id,uls,chw,total,masked)=>({id,uls,chw,total,masked,other:0,status:'RETURNED',identityMatch:true,uniqueOrders:true});
  const data={source:'EXTERNAL_SUMMARY',route:'AgentCore-ADB',tool:'get_northwind_impact_orders',
    version:1,checkedAt:'2026-01-01T00:00:00Z',results:[row('ULS',5,0,1500000,0),row('CHW',0,5,null,5),
      row('BOTH',5,5,3250000,0),{id:'ANONYMOUS',status:'DENIED',http:403}]};
  const states=[];
  for(const variant of ['match','changed']){
    if(variant==='changed'){
      data.results[1]=row('CHW',0,5,1750000,0);
      data.results.splice(2,1);
      data.results[2]=row('ANONYMOUS',1,0,100,0);
    }
    await panel.locator('input[type=file]').setInputFiles({name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
    await result.locator('details').nth(3).waitFor();
    states.push(await result.locator('summary').allTextContents());
    if(variant==='match')assert.match(await result.textContent(),/HTTP 403/);
    else assert.match(await result.textContent(),/금액 마스킹 불일치.*측정 결과 없음.*미인증 요청에 응답 반환/);
  }
  return states;
}

// The same workbench preview is already checked, but has not been submitted.
async function cancelConsent({page,events},chat){
  await ask(page,ulsan);
  const panel=page.locator('[data-wb-body]');
  const apply=panel.locator('[data-wb-confirm-action]');
  assert.ok(await apply.isDisabled());
  const consent=panel.locator('input[type=checkbox]');
  await consent.check();
  assert.ok(await apply.isEnabled());
  const previous=await apply.elementHandle();
  const checkbox=await consent.elementHandle();
  if(chat)await ask(page,'이 작업을 취소해 줘');
  else{
    await panel.getByRole('button',{name:'취소',exact:true}).click();
    await page.locator('[data-wb-workspace][aria-busy=false]').waitFor();
  }
  return {events,actions:await apply.count(),disabled:await previous.evaluate(node=>node.disabled),
    checked:await checkbox.evaluate(node=>node.checked)};
}

async function catalogMenu(page,id){
  if(id==='assistant-model'){
    await page.locator('[data-as-profile]:enabled').waitFor();
    return page.locator('[data-as-profile] option:checked').allTextContents();
  }
  if(id==='feedback-summary'){
    const types=await page.locator('.app-feedback-table tbody td:nth-child(2)').allTextContents();
    return [...new Set(types)].map(type=>type+' · '+types.filter(v=>v===type).length);
  }
  if(id==='agent-teams')return page.locator('[data-team-schema] tbody a').allTextContents();
  if(id==='memory-stores'||id==='workflow-agents'){
    const options=page.locator((id==='memory-stores'?'[data-mb-store]':'[data-engine-agents]')+' option:not([value=""])');
    await options.first().waitFor({state:'attached'});
    return options.allTextContents();
  }
  if(id==='saved-executions'){
    const rows=page.locator('.app-execution-table tbody tr');
    await rows.first().waitFor();
    return rows.evaluateAll(items=>items.map(row=>Array.from(row.cells,c=>c.textContent.trim()).slice(0,3).join(' · ')));
  }
  if(id==='problem-list'){
    const rows=page.locator('[data-problem-list] tbody tr');
    await rows.first().waitFor();
    return rows.evaluateAll(items=>items.map(row=>{
      const [,status,question,count]=Array.from(row.cells,c=>c.textContent);
      return [status,'실행 기록 '+count,question].join(' · ');
    }));
  }
  if(id==='audit-collection'){
    const fields=page.locator('[data-au-status] > div');
    await fields.nth(4).waitFor();
    return fields.evaluateAll(items=>items.slice(1,5).map(row=>Array.from(row.children,c=>c.textContent).join(' · ')));
  }
  if(id==='db-functions'){
    const links=page.locator('[data-functions-list] a.app-function-item');
    await links.first().waitFor();
    return links.evaluateAll(nodes=>nodes.map(n=>Array.from(n.children,v=>v.textContent).join(' · ')));
  }
  if(id==='ords-modules'){
    await page.locator('[data-ords-modules] select').waitFor();
    return page.locator('[data-ords-modules] option:not([value=""])').allTextContents();
  }
  const section={'db-links':'external','external-tables':'external','scheduled-jobs':'scheduler','credential-list':'credentials'}[id];
  if(section){
    const rows=page.locator('[data-'+section+'-list] tbody tr');
    await rows.first().waitFor();
    return rows.evaluateAll((nodes,section)=>nodes.map(row=>{
      const cells=Array.from(row.cells,c=>c.textContent);
      if(section==='scheduler')return [cells[0],cells[2],cells[3]].join(' · ');
      const name=cells[1]+'.'+cells[0];
      return section==='external'?name:name+' · '+cells[2];
    }),section);
  }
  if(id==='account-list'){
    await page.locator('[data-ag-name]:enabled').waitFor();
    return page.locator('[data-ag-name] option:not([value=""])').allTextContents();
  }
  if(id==='account-status'){
    await page.locator('[data-as-name]').fill('QC_READER');
    await page.locator('[data-as-status]').click();
    const output=page.locator('[data-as-result]');
    await output.filter({hasText:'accountStatus'}).waitFor();
    const data=JSON.parse(await output.textContent());
    return [data.name+' · '+data.accountStatus,...data.privileges,...data.packages];
  }
  if(id==='property-graphs'){
    await page.locator('[data-on-view=property-graphs]').click();
    const graphs=page.locator('[data-on-property-graphs]');
    await graphs.locator('details summary').click();
    const graph=await graphs.locator('strong').textContent();
    const details=await graphs.locator('details p').textContent();
    const statuses=details.split(' · ').map(value=>value.split(': ')[1]);
    return [[graph,await graphs.locator('.badge').textContent(),...statuses].join(' · ')];
  }
  if(id==='vpd-policies'){
    const rows=page.locator('[data-vpd-list] tbody tr');
    await rows.first().waitFor();
    return rows.evaluateAll(items=>items.map(row=>{
      const [,group,,statements,state]=row.cells;
      const operations=Array.from(statements.querySelectorAll('span'),s=>s.textContent);
      const flag={'활성':'YES','비활성':'NO'}[state.textContent];
      return [group.textContent,row.cells[0].textContent,flag,operations.join(', ')].join(' · ');
    }));
  }
  if(id==='vector-metadata'){
    await page.locator('[data-provider]').selectOption('database');
    await page.locator('[data-db-model]').waitFor();
    const values=selector=>page.locator(selector+' option:not([value=""])').allTextContents();
    return ['벡터 열 · '+(await values('[data-vector]')).join(', '),
      'DB 모델 · '+(await values('[data-db-model]')).join(', ')];
  }
  if(id==='table-indexes'){
    const row=page.locator('[data-index-schema] tbody tr');
    const [owner,type]=(await row.locator('.app-muted').first().textContent()).split(' · ');
    const name=await row.locator('.app-object-title').textContent();
    return [owner+'.'+name+' · '+type+' · '+await row.locator('td:last-child div').first().textContent()];
  }
  const rows=page.locator('[data-dds-list] tbody tr');
  await rows.first().waitFor();
  if(id==='dds-roles')return rows.locator('td:first-child').allTextContents();
  await page.locator('[data-dds-tab=grants]').click();
  await page.locator('[data-dds-list] th[title=GRANT_NAME]').waitFor();
  return rows.evaluateAll(items=>items.map(row=>{
    const [owner,name,schema,table,type]=Array.from(row.cells,cell=>cell.textContent);
    return owner+'.'+name+' · '+schema+'.'+table+' · '+type;
  }));
}

async function catalogRead({page,events},chat,id,question){
  if(!chat)return catalogMenu(page,id);
  await ask(page,question);
  const panel=page.locator('[data-wb-body]');
  assert.deepEqual(events,[]);
  assert.doesNotMatch(await panel.innerText(),/PRIVATE_/);
  assert.doesNotMatch(await page.locator('[data-wb-log]').innerText(),/AI_HELPER|LAB_NOTES|TEAM_REPORT|긍정|REGIONAL|BY_REGION|LOCAL_MODEL|IX_TITLE|G_DOCS|DEMO_GRAPH|QC_DISABLED|CREATE SESSION|DOCS_LINK|EXT_DOCS|DOCS_KEY|OLD_KEY|REFRESH_DOCS|BILLING|PROFILE_ALPHA|합성 주문 합계|AUDIT_VIEW|docs\.api|PRIVATE_/);
  if(id==='feedback-summary')assert.equal(await panel.locator('a').getAttribute('href'),'/ai-feedback?schema=QC_LAB&profile=QC_PROFILE');
  return panel.locator('[role=status] li').allTextContents();
}

async function glossary({page},chat){
  const snapshots=[];
  for(const [filter,question] of [['','업무 용어 목록 보여 줘'],['연체','업무 용어에서 연체를 찾아 줘'],['정상 납부','이번엔 정상 납부를 찾아 줘']]){
    if(chat){
      await ask(page,question);
      snapshots.push(await page.locator('[data-wb-body] section.setup-source-choice button:first-child').allTextContents());
      assert.doesNotMatch(await page.locator('[data-wb-log]').innerText(),/PRIVATE_DEFINITION/);
    }else{
      await page.locator('[data-glossary-filter]:enabled').waitFor();
      if(filter){
        await page.locator('[data-glossary-filter]').fill(filter);
        await page.locator('[data-glossary-filter-run]').click();
        await page.locator('[data-glossary-filter]:enabled').waitFor();
      }
      snapshots.push(await page.locator('[data-glossary-rows] tr').evaluateAll(rows=>
        rows.map(row=>row.cells[0].textContent+' · '+row.cells[2].textContent)));
    }
  }
  return snapshots;
}

// Check the destination against both the menu inventory and the rendered sidebar.
// No target operation is performed or credited by this check.
async function checkNavigation(browser,entries){
  const results=new Map();
  const {page,events,errors}=await openFixture(browser,natural);
  let requests=0;
  page.on('request',()=>requests++);
  try{
    for(const {route,title} of entries){
      const before=errors.length,previous=requests;
      const anchor=page.locator('#app-sidebar a.app-nav-item[href="'+route+'"]');
      await ask(page,title+' 메뉴는 어디에 있나요?');
      const links=await page.locator('[data-wb-body] a').evaluateAll(nodes=>nodes.map(a=>a.getAttribute('href')));
      const answer=page.locator('[data-wb-log] article:last-child a');
      const ok=await anchor.count()===1&&links.length===1&&links[0]===route&&
        await answer.count()===1&&await answer.getAttribute('href')===route&&
        before===errors.length&&previous===requests&&!events.length;
      results.set(route,ok?'MATCH':'FAIL');
      if(!ok)console.error('menu',route,links,errors.slice(before,before+1));
    }
  }finally{await page.close();}
  return results;
}

const scenarios=[];
function pair(id,screen,run,expected){scenarios.push({id,screen,run,expected});}
pair('problem-retest','/ai-test/problems',observeBatch,batchExpected);
pair('problem-version','/ai-test/problems',(f,chat)=>observeBatch(f,chat,true),versionExpected);
practicePairs(pair);
ontologyPairs(pair);
releasePairs(pair);
scottPairs(pair);
pair('glossary-read','/business-glossary',glossary,[['연체 · v3','정상 납부 · v2'],['연체 · v3'],['정상 납부 · v2']]);
pair('cancel-consent',natural,cancelConsent,{events:['preview','cancel'],actions:0,disabled:true,checked:false});
pair('connection','/',connection,['데이터베이스 · LAB_DB','선택 스키마 · QC_LAB','로그인 계정 · QC_LAB']);
pair('readiness','/',readiness,['QC_PROFILE','PROFILEREADY','GRANTSACTION']);
pair('source-correction','/ai-profiles/detail',(f,c)=>source(f,c,false),{events:['read','sources'],value:'["NEW"]'});
pair('permission-denied','/ai-profiles/detail',(f,c)=>source(f,c,true),['denied']);
pair('custom-access','/db/security',customAccess,customExpected);
pair('external-summary','/db/security',access,[
  ['울산 담당자 · 일치','창원 담당자 · 일치','두 지역 담당자 · 일치','미인증 요청 · 일치'],
  ['울산 담당자 · 일치','창원 담당자 · 불일치','두 지역 담당자 · 미확인','미인증 요청 · 불일치']
]);
for(const [id,screen,question,expected] of [
  ['assistant-model','/ai-assistant','AI 도우미 모델 확인해 줘',['AI_HELPER · fixture / chat-model']],
  ['feedback-summary','/ai-feedback?schema=QC_LAB&profile=QC_PROFILE','이 프로필의 피드백 현황 보여 줘',['긍정 · 2','부정 · 1']],
  ['agent-teams','/ai-agents','에이전트 팀 목록',['TEAM_REPORT']],
  ['memory-stores','/ai-memory','메모리 저장소 목록 보여 줘',['LAB_NOTES','LAB_HISTORY']],
  ['workflow-agents','/ai-agent-engine','워크플로우 에이전트 목록 보여 줘',['BILLING_FLOW']],
  ['saved-executions','/ai-executions','최근 실행 이력 보여 줘',['2026-12-01 11:30:00 · PROFILE_ALPHA · SHOWSQL']],
  ['problem-list','/ai-test/problems','저장한 문제 질문 목록 보여 줘',['검토 중 · 실행 기록 2 · 합성 주문 합계','접수 · 실행 기록 0 · 합성 건수']],
  ['audit-collection','/db/audit','감사 수집 상태 확인해 줘',['원본 조회 · AUDIT_VIEW · READY','저장소 / 수집 코드 · READY / READY',
    '스케줄 작업 · READY · 켜짐','마지막 수집 성공 · 2026-12-01 01:00 UTC']],
  ['credential-list','/db/credentials','인증 정보 목록 보여 줘',['QC_LAB.DOCS_KEY · 활성','QC_LAB.OLD_KEY · 비활성']],
  ['db-links','/db/external-sources?tab=links','DB 링크 목록 보여 줘',['QC_LAB.DOCS_LINK']],
  ['external-tables','/db/external-sources?tab=tables','현재 스키마의 외부 테이블을 알려 줘',['QC_LAB.EXT_DOCS']],
  ['ords-modules','/db/ords','REST API 모듈 목록',['docs.api']],
  ['scheduled-jobs','/db/scheduler','예약 작업 상태 확인해 줘',['REFRESH_DOCS · TRUE · SCHEDULED','OLD_JOB · FALSE · DISABLED']],
  ['db-functions','/db/functions','DB 함수 목록 조회해 줘',['CALC · FUNCTION','BILLING.CALC · PACKAGE']],
  ['account-list','/db/accounts','DB 계정 목록 보여 줘',['QC_READER · OPEN','QC_DISABLED · LOCKED']],
  ['account-status','/db/accounts','QC_READER 계정 상태 확인해 줘',['QC_READER · OPEN','CREATE SESSION','DBMS_CLOUD_AI']],
  ['property-graphs','/ontology','속성 그래프 목록',['DEMO_GRAPH · VALID · VALID · INVALID']],
  ['dds-roles','/db/security','DDS 데이터 역할 목록 보여 줘',['REGIONAL','HQ']],
  ['dds-grants','/db/security','DDS 권한 조회',['QC_LAB.G_DOCS · QC_LAB.DOCS · TABLE']],
  ['vpd-policies','/db/vpd','DOCS 테이블의 VPD 정책 확인해 줘',
    ['REGION_GROUP · BY_REGION · YES · SELECT, UPDATE','SYS_DEFAULT · READ_DOCS · NO · SELECT']],
  ['vector-metadata','/vector-search?schema=QC_LAB&table=DOCS','DOCS 벡터 열 조회',
    ['벡터 열 · EMB, ALT_EMB','DB 모델 · QC_LAB.LOCAL_MODEL']],
  ['table-indexes','/tables/detail?schema=QC_LAB&table=DOCS&tab=indexes','DOCS 테이블의 벡터 인덱스를 보여 줘',
    ['QC_LAB.IX_TITLE · NORMAL · VALID']]
])pair(id,screen,(f,c)=>catalogRead(f,c,id,question),expected);

for(const [id,turns,final,city] of [
  ['paraphrase',['울산 주문 내역 좀 뽑아줘'],'울산 주문 내역 좀 뽑아줘','울산'],
  ['follow-up',[ulsan,'이번엔 창원만'],followup,'창원'],
  ['correction',[ulsan,'울산 말고 창원만'],changwon,'창원'],
  ['cancel',[ulsan],ulsan,null]
]){
  const events=turns.length===1?['preview']:['preview','cancel','preview'];
  const expected=city?{events:[...events,'generate','execute/preview','execute'],
    reviewed:"SELECT ORDER_ID, CITY FROM QC_ORDERS WHERE CITY = '"+city+"' ORDER BY ORDER_ID",
    rows:[['ORDER_ID','CITY'],...city==='울산'?[['U1','울산']]:[['C1','창원'],['C2','창원']]]}:['preview','cancel'];
  pair(id,'/ai-test',(f,c)=>query(f,c,turns,final,!city),expected);
}

async function observe(browser,test,chat){
  let fixture;
  try{
    const entry=chat&&/^(ontology|release|scott)-/.test(test.id)?'/':chat&&test.id!=='connection'?natural:test.screen;
    const comparisonPanel=!chat&&['external-summary','custom-access'].includes(test.id);
    fixture=await openFixture(browser,entry,{id:test.id,chat,denied:test.id==='permission-denied',admin:test.screen==='/db/accounts'||comparisonPanel});
    const value=await test.run(fixture,chat);
    fixture.finish();
    assert.deepEqual(fixture.errors,[]);
    return {value};
  }catch(error){
    const status=error.code==='ERR_ASSERTION'||fixture?.errors.length?'FAIL':'UNVERIFIED';
    console.error(test.id,chat?'natural':'menu',status,fixture?.errors.slice(0,3),error.message.slice(0,350));
    return {error:status};
  }finally{await fixture?.page.close();}
}

const entries=await inventory(),cases=[];
const browser=await chromium.launch({headless:true,executablePath:process.env.LAYOUT_BROWSER});
let navigation;
try{
  navigation=await checkNavigation(browser,entries);
  for(const test of scenarios){
    const menu=await observe(browser,test,false);
    const naturalResult=await observe(browser,test,true);
    cases.push(compare(test.id,menu,naturalResult,test.expected));
  }
}finally{await browser.close();}
const report=summarize(entries,cases,await localBlockers(),navigation);
await mkdir('.run/qc-parity',{recursive:true});
const dir=await mkdtemp('.run/qc-parity/'+Date.now()+'-');
await writeFile(dir+'/report.json',JSON.stringify(report,null,2)+'\n',{mode:0o600});
console.log(JSON.stringify({scope:report.scope,passed:report.passed,cases,report:dir+'/report.json'}));
if(!report.passed)process.exitCode=1;
