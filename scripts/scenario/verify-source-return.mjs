import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {checkSetupTab} from './source-setup-tab.mjs';
import {startFixtureDiagnostics} from './fixture-diagnostics.mjs';
const {chromium}=await import(process.env.LAYOUT_PLAYWRIGHT_MODULE||'playwright');
const [screen,variant]=process.argv.slice(2);
const editor=screen==='EDITOR',denied=variant==='permission_missing';
assert.ok((editor||screen==='WORKBENCH')&&(variant==='unprepared'||(editor&&denied)));
const base='https://return.invalid',resources='src/main/resources/';
const template=await readFile(resources+'templates/'+(editor?'fragments/profile-editor':'setup-workbench')+'.html','utf8');
const html=editor?template.replace(/th:attr="data-schema=[^"]*"/,'data-schema="LAB" data-profile="LAB_PROFILE" data-url="/ai-profiles/attribute"')
  .replace('th:src="@{/js/profile-editor.mjs}"','src="/js/profile-editor.mjs"')
  .replace('<body>','<body><button data-edit-profile-attribute="semantic_source">Edit</button>'):
  template.replace(/data-setup-workbench th:attr="[^"]*"/,'data-setup-workbench data-allowed="true" data-schema="LAB" data-catalog-schema="LAB" data-initial-profile="LAB_PROFILE"')
    .replace(/<option th:each[^>]*>/,'<option value="LAB_PROFILE">LAB_PROFILE')
    .replace('th:src="@{/js/setup-workbench.mjs}"','src="/js/setup-workbench.mjs"');
let prepared=false,sources=0,profiles=0;
const errors=[];
const browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.LAYOUT_BROWSER});
let diagnostics;
try{
  const page=await browser.newPage({serviceWorkers:'block'});
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.context().route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),p=url.pathname,target=Object.fromEntries(url.searchParams);
    if(url.origin===base&&req.method()==='GET'){
      if(p==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
      if(p==='/favicon.ico')return route.fulfill({status:204});
      if(/^\/js\/[a-z0-9-]+\.mjs$/.test(p))return route.fulfill({path:resources+'static'+p,contentType:'text/javascript'});
      if(p==='/ai-profiles/attribute'&&target.schema==='LAB'&&target.profile==='LAB_PROFILE'&&target.attribute==='semantic_source'){
        profiles++;
        const changed=prepared&&!editor;
        return route.fulfill({json:{target,version:changed?'2':'1',value:changed?'["FRESH"]':'["EXISTING"]',maxBytes:32767,historyInstalled:true}});
      }
      if(p==='/ai-profiles/semantic'&&target.schema==='LAB'){
        sources++;
        if(denied&&!prepared)return route.fulfill({status:403,json:{error:'Synthetic access denied'}});
        return route.fulfill({json:{supported:true,editable:true,sources:prepared?[{name:'TERMS',type:'custom',status:'ENABLED'}]:[]}});
      }
    }
    errors.push(req.method()+' '+p);
    return route.abort();
  });
  diagnostics=await startFixtureDiagnostics(page,{
    directory:process.env.QC_IMPROVEMENTS==='1'?process.env.QC_FIXTURE_DIAGNOSTICS_DIR:undefined,
    name:screen+'-'+variant,origin:base,selectors:{
      panel:editor?'[data-pe-control]':'[data-wb-body]',
      setupLink:'a[target="_blank"]',
      sourceChoice:editor?'input[value="TERMS"]':'.setup-source-choice',
      confirmation:editor?'[data-pe-save]':'[data-wb-confirm-action]',
    },
  });
  const send=async text=>{
    await page.locator('[data-wb-input]').fill(text);
    await page.locator('[data-wb-send]').click();
  };
  await page.goto(base);
  diagnostics?.stage('identify missing prerequisite');
  if(editor)await page.locator('[data-edit-profile-attribute]').click();
  else await send('이 프로필에 업무 용어를 연결해 줘.');
  const panel=page.locator(editor?'[data-pe-control]':'[data-wb-body]');
  const retry=panel.getByRole('button',{name:'다시 확인'});
  await retry.waitFor();
  const raw=page.locator('[data-pe-value]');
  if(editor){
    await page.locator('[data-pe-raw] summary').click();
    await raw.fill('["DRAFT"]');
  }
  diagnostics?.stage('open setup and verify return to the same screen');
  await checkSetupTab(page,panel.locator('a[target="_blank"]'),denied);
  assert.deepEqual([profiles,sources],[1,1]);
  prepared=true;
  diagnostics?.stage('recheck source and original profile');
  if(editor){
    await retry.click();
    const box=panel.locator('input[value="TERMS"]');
    await box.waitFor();
    assert.equal(await raw.inputValue(),'["DRAFT"]');
    await box.check();
    assert.equal(await raw.inputValue(),'["DRAFT","TERMS"]');
    assert.ok(await page.locator('[data-pe-save]').isEnabled());
  }else{
    await send('준비했어. 다시 확인해 줘');
    await panel.locator('.setup-source-choice').waitFor();
    await send('1번');
    const confirm=panel.locator('[data-wb-confirm-action]');
    await confirm.waitFor();
    assert.ok(await confirm.isDisabled());
    assert.ok((await panel.textContent()).includes('["FRESH","TERMS"]'));
  }
  assert.deepEqual([profiles,sources],[2,2]);
  assert.deepEqual(errors,[]);
  await diagnostics?.finish(false);
  console.log(JSON.stringify({passed:true,screen,variant,fixture:'synthetic',newTab:true,profiles,sources,writes:0}));
}catch(error){
  await diagnostics?.finish(true).catch(reportError=>console.error('Fixture diagnostics failed:',reportError.name));
  throw error;
}finally{await browser.close();}
