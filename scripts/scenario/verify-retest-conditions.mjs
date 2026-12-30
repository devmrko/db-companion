import assert from 'node:assert/strict';
import {openFixture} from './natural-language-fixture.mjs';
import {startFixtureDiagnostics} from './fixture-diagnostics.mjs';
const {chromium}=await import(process.env.LAYOUT_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.LAYOUT_BROWSER});
let diagnostics;
try{
  const {page,errors,finish}=await openFixture(browser,'/ai-test');
  diagnostics=await startFixtureDiagnostics(page,{
    directory:process.env.QC_IMPROVEMENTS==='1'?process.env.QC_FIXTURE_DIAGNOSTICS_DIR:undefined,
    name:'saved-conditions',origin:new URL(page.url()).origin,
    selectors:{profile:'[data-test-profile]',question:'[data-test-question]',conditions:'[data-test-condition-dialog]',
      error:'[data-test-condition-error]',preview:'[data-test-dialog]'}
  });
  page.setDefaultTimeout(6500);
  const ctl=key=>page.locator('[data-test-'+key+']');
  await page.locator('[data-test-profile]:enabled').waitFor();
  const question='지난달 실적',confirmationQuestion='기준 날짜는?',confirmationAnswer='결제일';
  const conditions=[{key:'period',topic:'기간',value:'2026-01'},{key:'free-1',topic:'기타',value:'취소 건 제외'}];
  const metadata={profileVersion:{scheme:'AI_PROFILE_SHA256_V1',owner:'QC_LAB',profile:'QC_PROFILE',value:'a'.repeat(64)},
    resultId:'r',archiveId:'a',confirmationQuestion,confirmationAnswer,conditions};
  const attempt={id:'t',parentId:'p',profile:'QC_LAB.QC_PROFILE',snapshotKind:'USER_SELECTED',input:question,
    sql:'SELECT 1 FROM DUAL',conditions:JSON.stringify(metadata)};
  const base=new URL(page.url()).origin,requests=[];
  await page.route(base+'/ai-test/problems/detail?id=p',route=>route.fulfill({json:{
    parent:{id:'p',question,expected:'NEVER_SEND_EXPECTATION'},attempts:[attempt]}}));
  await page.route(base+'/ai-test/condition/preview',route=>{
    requests.push(route.request().postDataJSON());
    return route.fulfill({status:503,json:{error:'QC_CONDITION_UNAVAILABLE'}});
  });
  await page.goto(base+'/ai-test?problem=p&attempt=t');
  const reuse=page.getByRole('button',{name:'저장한 조건 불러오기'});
  diagnostics?.stage('match saved question and profile');
  await reuse.waitFor();
  await ctl('question').fill('다른 질문');
  assert.ok(await reuse.isHidden());
  await ctl('question').fill(question);
  diagnostics?.stage('load and edit confirmed conditions');
  await reuse.click();
  assert.equal(await ctl('condition-question').inputValue(),confirmationQuestion);
  assert.equal(await ctl('condition-answer').inputValue(),confirmationAnswer);
  assert.equal(await page.locator('[data-test-condition-value="period"]').inputValue(),'2026-01');
  assert.equal(await ctl('condition-free').inputValue(),'취소 건 제외');
  assert.equal(requests.length,0);
  await ctl('condition-answer').fill('승인일');
  diagnostics?.stage('preview failure preserves draft without retry');
  await ctl('condition-review').click();
  await ctl('condition-error').waitFor();
  assert.ok((await ctl('condition-error').textContent()).includes('QC_CONDITION_UNAVAILABLE'));
  assert.ok(await ctl('dialog').isHidden());
  assert.equal(await ctl('condition-answer').inputValue(),'승인일');
  diagnostics?.stage('reopen a clean condition form');
  await ctl('condition-close').click();
  await ctl('condition-open').click();
  for(const key of ['question','answer','free'])assert.equal(await ctl('condition-'+key).inputValue(),'');
  assert.equal(await page.locator('[data-test-condition-choice]:checked').count(),0);
  assert.equal(requests.length,1);
  assert.equal(requests[0].confirmationAnswer,'승인일');
  assert.equal(requests[0].question,question);
  assert.deepEqual(requests[0].conditions.map(c=>c.value),conditions.map(c=>c.value));
  assert.ok(!JSON.stringify(requests).includes('NEVER_SEND_EXPECTATION'));
  assert.deepEqual(errors,[]);finish();
  await diagnostics?.finish(false);
  console.log(JSON.stringify({passed:true,fixture:'synthetic',previewFailures:1,modelCalls:0}));
}catch(error){
  await diagnostics?.finish(true).catch(reportError=>console.error('Fixture diagnostics failed:',reportError.name));
  throw error;
}finally{await browser.close();}
