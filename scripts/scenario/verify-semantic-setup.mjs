// Synthetic HTTP backend + actual application templates/modules. No database or AI calls.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
const {chromium}=await import(process.env.LAYOUT_PLAYWRIGHT_MODULE||'playwright');
const root=process.cwd();
const messages=Object.fromEntries((await fs.readFile('src/main/resources/i18n/messages.properties','utf8')).split('\n').filter(line=>line.includes('=')).map(line=>[line.slice(0,line.indexOf('=')),line.slice(line.indexOf('=')+1)]));
let dictionary=false,callback=false,source=false,profileValue='[]',sourceWrites=0;
const errors=[];
async function html(file,scripts){
  let body=await fs.readFile(path.join(root,'src/main/resources/templates',file),'utf8');
  body=body.replace(/<([a-z][\w:-]*)([^>]*\bth:text="#\{([^}]+)\}"[^>]*)>[\s\S]*?<\/\1>/gi,(_,tag,attrs,key)=>`<${tag}${attrs}>${(messages[key]||key).replaceAll('&','&amp;').replaceAll('<','&lt;')}</${tag}>`);
  body=body.replace('data-semantic-context th:attr="data-schema=${selectedSchema}"','data-semantic-context data-schema="APP"');
  body=body.replaceAll('th:attr="data-csrf-header=${_csrf.headerName}"','data-csrf-header="X-CSRF-TOKEN"');
  body=body.replace('data-glossary-function th:attr="data-base=@{/db/functions/glossary-search}"','data-glossary-function data-base="/db/functions/glossary-search"');
  return body+scripts.map(s=>`<script type="module" src="/js/${s}.mjs"></script>`).join('');
}
const server=http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost');
    const json=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));};
    if(url.pathname.startsWith('/js/')){res.setHeader('Content-Type','text/javascript');res.end(await fs.readFile(path.join(root,'src/main/resources/static',url.pathname)));return;}
    if(url.pathname==='/ai-profiles/detail'){
      let page=await html('fragments/semantic-context.html',['semantic-context','profile-editor']);
      let editor=await html('fragments/profile-editor.html',[]);
      editor=editor.replace(/th:attr="data-schema=.*?"/,'data-schema="APP" data-profile="QC" data-url="/ai-profiles/attribute"');
      res.setHeader('Content-Type','text/html');res.end(page+editor);return;
    }
    if(url.pathname==='/db/functions/glossary-search'){
      res.setHeader('Content-Type','text/html');res.end(await html('glossary-function.html',['glossary-function']));return;
    }
    if(url.pathname==='/business-glossary'){
      res.setHeader('Content-Type','text/html');res.end('<main id="glossary"><a data-glossary-setup-return hidden>Continue callback setup</a><details data-glossary-storage-panel><summary>Storage</summary><button id="prepare">Prepare synthetic prerequisites</button></details></main><script type="module">import {mountGlossarySetupReturn} from "/js/semantic-setup.mjs";mountGlossarySetupReturn(document.querySelector("main"));document.querySelector("#prepare").onclick=async()=>{await fetch("/fixture/prepare",{method:"POST"});};</script>');return;
    }
    if(url.pathname==='/fixture/prepare'){dictionary=true;json({ready:true});return;}
    if(url.pathname==='/db/functions/glossary-search/status'){
      json({owner:'APP',dictionary:dictionary?'READY':'MISSING',text:dictionary?'READY':'MISSING',function:callback?'READY':'MISSING',canCreate:true,errors:[],codes:[],example:'synthetic'});return;
    }
    if(url.pathname==='/db/functions/glossary-search/preview'){json({token:'synthetic',sql:'CREATE FUNCTION synthetic',expires:new Date(Date.now()+60000).toISOString()});return;}
    if(url.pathname==='/db/functions/glossary-search/create'){
      assert.ok(dictionary);callback=true;
      json({owner:'APP',dictionary:'READY',text:'READY',function:'READY',canCreate:true,errors:[],codes:[],example:'synthetic'});return;
    }
    if(url.pathname==='/db/functions/list'){json(callback?[{reference:'"APP"."DBC_GLOSSARY_CONTEXT"'}]:[]);return;}
    if(url.pathname==='/semantic-history/status'){json({storage:'READY'});return;}
    if(url.pathname==='/ai-profiles/attribute'){
      if(req.method==='POST'){
        let raw='';for await(const chunk of req)raw+=chunk;
        const data=JSON.parse(raw);assert.equal(data.value,'["QC_SOURCE"]');profileValue=data.value;json({verified:true,message:'Synthetic save verified'});return;
      }
      json({target:{schema:'APP',profile:'QC',attribute:'semantic_source'},value:profileValue,version:profileValue==='[]'?'v1':'v2',maxBytes:32767,choices:[]});return;
    }
    if(url.pathname==='/ai-profiles/semantic'){
      if(req.method==='POST'){assert.ok(callback);source=true;sourceWrites++;json({verified:true,message:'Synthetic source created'});return;}
      json({version:'synthetic',supported:true,editable:true,sources:source?[{name:'QC_SOURCE',type:'custom',status:'ENABLED',callbacks:{global_callback_func:'APP.DBC_GLOSSARY_CONTEXT'}}]:[]});return;
    }
    res.statusCode=404;res.end();
  }catch(error){errors.push(error.message);res.statusCode=500;res.end('Synthetic backend error');}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
let browser;
try{
  browser=await chromium.launch({headless:true,executablePath:process.env.LAYOUT_BROWSER});
  const page=await browser.newPage();page.setDefaultTimeout(10000);page.on('pageerror',error=>errors.push(error.message));
  const stage=name=>console.log(JSON.stringify({stage:name}));
  stage('missing_callback');
  await page.goto(base+'/ai-profiles/detail?profile=QC');
  await page.waitForFunction(()=>document.querySelector('[data-sem-callback-status]').textContent.includes('콜백 준비'));
  assert.equal(await page.locator('[data-sem-save]').isDisabled(),true);
  await page.locator('[data-sem-setup-link]').click();
  stage('function_setup');
  await page.locator('[data-gf-prepare]').waitFor({state:'visible'});
  assert.equal(await page.locator('[data-gf-preview]').isDisabled(),true);
  await page.locator('[data-gf-prepare]').click();
  stage('dictionary_setup');
  await Promise.all([page.waitForResponse(response=>response.url().endsWith('/fixture/prepare')),page.locator('#prepare').click()]);
  await page.locator('[data-glossary-setup-return]').click();
  stage('create_callback');
  await page.locator('[data-gf-preview]').click();
  await page.locator('[data-gf-consent]').check();await page.locator('[data-gf-create]').click();
  await page.waitForFunction(()=>!document.querySelector('[data-gf-test]').disabled||document.querySelector('[data-gf-message]').textContent.includes('함수가 생성'));
  await page.locator('[data-gf-return]').click();
  stage('returned_to_profile');
  assert.equal(new URL(page.url()).searchParams.get('profile'),'QC');
  await page.waitForFunction(()=>document.querySelector('[data-sem-callback-status]').textContent.includes('확인됨'));
  await page.locator('[data-sem-form]').evaluate(form=>form.closest('details').open=true);
  await page.locator('[data-sem-name]').fill('QC_SOURCE');await page.locator('[data-sem-confirm]').check();
  await page.locator('[data-sem-save]').click();await page.locator('[data-sem-created-link]').waitFor({state:'visible'});
  stage('attach_source');
  assert.equal(sourceWrites,1);await page.locator('[data-sem-created-link]').click();
  await page.waitForFunction(()=>document.querySelector('[data-profile-editor] input[type="checkbox"]:checked'));
  await page.locator('[data-pe-save]').click();
  await page.waitForFunction(()=>document.querySelector('[data-pe-message]').textContent.includes('Synthetic save verified'));
  assert.equal(profileValue,'["QC_SOURCE"]');assert.deepEqual(errors,[]);
  await fs.mkdir('.run',{recursive:true});await page.screenshot({path:'.run/semantic-setup-journey.png',fullPage:true});
  console.log(JSON.stringify({fixture:'synthetic HTTP backend; actual UI code',journey:'missing prerequisites → callback creation → original profile → source creation → selected source attachment',passed:true,sourceWrites,databaseCalls:0,aiCalls:0}));
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
