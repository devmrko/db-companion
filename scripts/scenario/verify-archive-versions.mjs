import assert from 'node:assert/strict';
import {openFixture} from './natural-language-fixture.mjs';
import {trial} from './batch-retest-fixture.mjs';
import {startFixtureDiagnostics} from './fixture-diagnostics.mjs';
const {chromium}=await import(process.env.LAYOUT_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.LAYOUT_BROWSER});
let diagnostics;
try{
  const {page,errors,finish}=await openFixture(browser,'/ai-test/problems');
  const origin=new URL(page.url()).origin;
  diagnostics=await startFixtureDiagnostics(page,{
    directory:process.env.QC_IMPROVEMENTS==='1'?process.env.QC_FIXTURE_DIAGNOSTICS_DIR:undefined,
    name:'archive-versions',origin,selectors:{versions:'[data-archive-versions]',detail:'[data-problem-detail]'}
  });
  page.setDefaultTimeout(6500);
  const {detail,archive}=trial({id:'Q1',question:'합성 주문 합계'});
  detail.parent.status='UNDER_REVIEW';
  const first=detail.attempts[0];
  first.model='synthetic';
  const next=structuredClone(archive);
  next.id='saved-second';next.resultId=next.data.searchId='second';
  next.data.sql='SELECT SUM(AMOUNT) FROM QC_ORDERS';
  next.data.rows[0][0].value='3';next.data.executedAt='2026-01-02T00:01:00Z';
  const meta=JSON.parse(first.conditions);
  meta.profileVersion.value='d'.repeat(64);meta.archiveId=next.id;meta.resultId=next.resultId;
  detail.attempts.push({...first,id:'second-attempt',capturedAt:'2026-01-02T00:00:00Z',sql:next.data.sql,conditions:JSON.stringify(meta)});
  const reads=[],unexpected=[];
  const choose=page.locator('[data-problem-list]').getByRole('button',{name:'합성 주문 합계',exact:true});
  await choose.waitFor();
  const respond=route=>{
    const req=route.request(),url=new URL(req.url());
    if(req.method()==='GET'){
      if(url.pathname==='/ai-test/problems/detail'&&url.search==='?id=Q1')return route.fulfill({json:detail});
      if(url.pathname==='/ai-test/problems/evaluation/history')return route.fulfill({json:[]});
      if(url.pathname==='/ai-executions/results/detail'){
        const row=[archive,next].find(item=>item.id===url.searchParams.get('id'));
        if(row){reads.push(row.id);return route.fulfill({json:row});}
      }
    }
    unexpected.push([req.method(),url.pathname]);return route.abort();
  };
  await page.route(origin+'/ai-test/**',respond);
  await page.route(origin+'/ai-executions/**',respond);
  diagnostics?.stage('default same-version guard');
  await choose.click();
  await page.getByText('변경 전후 기준값 비교',{exact:true}).click();
  const panel=page.locator('details').filter({has:page.locator('[data-archive-versions]')});
  const versions=panel.locator('[data-archive-versions]');
  const check=panel.locator('input[type="checkbox"]:not([data-archive-versions])').first();
  const compare=panel.getByRole('button',{name:'기준값과 비교',exact:true});
  assert.equal(await versions.isChecked(),false);
  await panel.locator('select').nth(0).selectOption(first.id);
  await panel.locator('select').nth(1).selectOption('second-attempt');
  await panel.locator('input.form-control').first().fill('QC-V1');
  await check.check();await compare.click();
  await panel.getByRole('heading',{name:'변경 전후 비교 · 미확인'}).waitFor();
  assert.deepEqual(reads,[archive.id,next.id]);
  assert.match(await panel.innerText(),/프로필 버전이 다르거나/);
  diagnostics?.stage('compare saved SQL and re-confirm scope');
  await versions.check();assert.equal(await check.isChecked(),false);
  await compare.click();assert.deepEqual(reads,[archive.id,next.id]);
  await check.check();await compare.click();
  await panel.getByRole('heading',{name:'변경 전후 비교 · 불일치 → 일치'}).waitFor();
  for(const sql of [first.sql,next.data.sql])await panel.getByText(sql,{exact:true}).waitFor();
  diagnostics?.stage('incomplete archive never proves improvement');
  next.data.truncated=true;
  await compare.click();
  await panel.getByRole('heading',{name:'변경 전후 비교 · 미확인'}).waitFor();
  assert.deepEqual(reads,Array(3).fill([archive.id,next.id]).flat());
  await versions.uncheck();
  assert.equal(await check.isChecked(),false);
  assert.equal(await panel.locator('table').count(),0);
  assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);finish();
  await diagnostics?.finish(false);
  console.log(JSON.stringify({passed:true,fixture:'synthetic',archiveReads:reads.length,databaseWrites:0,modelCalls:0}));
}catch(error){
  await diagnostics?.finish(true).catch(e=>console.error('Fixture diagnostics failed:',e.name));
  throw error;
}finally{await browser.close();}
