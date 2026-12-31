import assert from 'node:assert/strict';
import {openFixture} from './natural-language-fixture.mjs';
import {startFixtureDiagnostics} from './fixture-diagnostics.mjs';

const {chromium}=await import(process.env.LAYOUT_PLAYWRIGHT_MODULE||'playwright');
const variant=process.argv[2];
assert.ok(['empty','failure','permission_missing','ready','unprepared','cancel','provider-error'].includes(variant));
const browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.LAYOUT_BROWSER});
let diagnostics;
try{
  const {page,errors,finish}=await openFixture(browser,'/ai-test');
  page.setDefaultTimeout(7000);
  const origin=new URL(page.url()).origin;
  diagnostics=await startFixtureDiagnostics(page,{
    directory:process.env.QC_IMPROVEMENTS==='1'?process.env.QC_FIXTURE_DIAGNOSTICS_DIR:undefined,
    name:'glossary-'+variant.replaceAll('_','-'),origin,
    selectors:{toggle:'[data-glossary-enabled]',note:'[data-glossary-note]',plan:'[data-test-comparison-dialog]'}
  });
  const field=key=>page.locator('[data-glossary-'+key+']');
  const test=key=>page.locator('[data-test-'+key+']');
  const question='이번 달 순매출은?',term={id:'term-1',term:'순매출',revision:3,aliases:[],
    definition:'반품 금액을 제외합니다.',criteria:'AMOUNT - REFUND',enabled:true};
  const hit={term,kind:'TERM',expressions:[term.term]};
  const requests=[];
  await page.locator('[data-glossary-enabled]:enabled').waitFor();
  await page.route(origin+'/business-glossary/status',r=>r.fulfill({json:{table:'MISSING'}}));
  await page.route(origin+'/business-glossary/search',r=>{
    const req=r.request().postDataJSON();
    requests.push('search');
    if(req.question!==question||req.profile!=='QC_PROFILE')errors.push('wrong selection');
    if(variant==='failure')return r.fulfill({status:503,json:{error:'QC_LOOKUP_FAILED'}});
    if(variant==='permission_missing')return r.fulfill({status:403,json:{error:'QC_ACCESS_DENIED'}});
    return r.fulfill({json:{id:'search-1',profile:req.profile,question:req.question,mode:'EXACT',
      hits:variant==='empty'?[]:[hit],more:false,expires:'2099-01-01T00:00:00Z'}});
  });
  await page.route(origin+'/ai-test/comparison/**',r=>{
    const path=new URL(r.request().url()).pathname.split('/').pop();
    requests.push(path);
    if(path==='glossary-preview'){
      const body=r.request().postDataJSON();
      if(body.question!==question||body.profile!=='QC_PROFILE'||body.glossary?.searchId!=='search-1'||
          JSON.stringify(body.glossary.termIds)!=='["term-1"]')errors.push('wrong glossary selection');
      return r.fulfill({json:{left:{source:question,token:'A'},right:{source:question+' '+term.criteria,token:'B'}}});
    }
    if(path==='generate'&&variant==='provider-error'){
      const input=r.request().postDataJSON();
      if(input.token!=='B'||!input.consent)errors.push('wrong generation consent');
      return r.fulfill({status:503,json:{error:'QC_GENERATION_FAILED'}});
    }
    errors.push('unexpected comparison call');return r.abort();
  });
  diagnostics?.stage('search and check selection');
  if(variant==='unprepared'){
    await page.reload();
    await field('note').filter({hasText:'업무 용어 사전이 없습니다'}).waitFor();
    assert.ok(await field('enabled').isDisabled());
    assert.ok(await page.locator('[data-business-glossary] a').isVisible());
    assert.deepEqual(requests,[]);
  }else{
    await test('question').fill(question);
    await field('enabled').check();
    await page.locator('[data-glossary-find]:enabled').waitFor();
    const note=await field('note').innerText();
    const results=field('results');
    if(variant==='failure'||variant==='permission_missing'){
      assert.ok(note.includes(variant==='failure'?'QC_LOOKUP_FAILED':'QC_ACCESS_DENIED'));
      assert.equal(await results.innerText(),'');
      assert.ok(await test('sql').isDisabled());
    }else if(variant==='empty'){
      assert.match(await results.innerText(),/검색된 정의가 없습니다/);
      assert.ok(await test('sql').isEnabled());
    }else{
      assert.match(await results.innerText(),/순매출 · v3/);
      assert.match(await field('count').innerText(),/1 \/ 30/);
    }
    assert.deepEqual(requests,['search']);
    if(variant==='ready'){
      await test('question').fill('다른 질문');
      assert.equal(await results.innerText(),'');
      assert.ok(await test('sql').isDisabled());
      await field('enabled').uncheck();
      assert.ok(await test('sql').isEnabled());
    }else{
      diagnostics?.stage('inspect comparison and consent');
      await test('comparison').locator('summary').first().click();
      await page.getByRole('button',{name:'선택 용어 첨부 전후 비교',exact:true}).click();
      const dialog=test('comparison-dialog');
      if(variant==='cancel'||variant==='provider-error'){
        await dialog.waitFor();
        assert.equal(await test('comparison-source').textContent(),'A: '+question+'\n\nB: '+question+' '+term.criteria);
        assert.ok(await test('comparison-right-run').isDisabled());
        if(variant==='provider-error'){
          await test('comparison-consent').check();
          await test('comparison-right-run').click();
          await test('message').filter({hasText:'QC_GENERATION_FAILED'}).waitFor({state:'attached'});
        }
        await test('comparison-close').click();
        assert.ok(await dialog.isHidden());
        assert.equal(await test('question').inputValue(),question);
        assert.deepEqual(requests,variant==='cancel'?['search','glossary-preview']:['search','glossary-preview','generate']);
      }else{
        assert.ok(await dialog.isHidden());
        assert.deepEqual(requests,['search']);
      }
    }
  }
  assert.deepEqual(errors,[]);finish();
  await diagnostics?.finish(false);
  console.log(JSON.stringify({passed:true,variant,fixture:'synthetic',requests,databaseWrites:0,modelCalls:0}));
}catch(error){
  await diagnostics?.finish(true).catch(e=>console.error('Diagnostic failure',e.name));
  throw error;
}finally{await browser.close();}
