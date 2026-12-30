// Only synthetic data, no external requests or real login.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {startFixtureDiagnostics} from './fixture-diagnostics.mjs';
const {chromium}=await import(process.env.LAYOUT_PLAYWRIGHT_MODULE||'playwright');
const scenario=process.argv[2];
assert.ok(['OCI','SEMANTIC'].includes(scenario));
const oci=scenario==='OCI',origin='https://catalog.invalid';
const resources='src/main/resources/';
const messages=Object.fromEntries((await readFile(resources+'i18n/messages.properties','utf8')).split('\n')
  .filter(line=>line.includes('=')).map(line=>[line.slice(0,line.indexOf('=')),line.slice(line.indexOf('=')+1)]));
async function template(name){
  return (await readFile(resources+'templates/'+name+'.html','utf8')).split('<body>')[1]?.split('</body>')[0]||
    await readFile(resources+'templates/'+name+'.html','utf8');
}
const markup=oci?await template('external-sources'):(await template('fragments/semantic-context'))+(await template('fragments/profile-editor'));
const html=markup.replace('data-external th:attr=', 'data-external data-schema="LAB" data-base="/db/external-sources" th:attr=')
  .replace('data-semantic-context th:attr=', 'data-semantic-context data-schema="LAB" th:attr=')
  .replace('data-profile-editor\n','data-profile-editor data-schema="LAB" data-profile="PROFILE_A" data-url="/ai-profiles/attribute"\n')
  .replaceAll('th:attr="data-csrf-header=' , 'data-csrf-header="X-CSRF-TOKEN" th:attr="data-csrf-header=')
  .replace(/<([a-z][\w:-]*)([^>]*\bth:text="#\{([^}]+)\}"[^>]*)>[\s\S]*?<\/\1>/gi,(_,tag,attrs,key)=>
    '<'+tag+attrs+'>'+(messages[key]||key).replaceAll('&','&amp;').replaceAll('<','&lt;')+'</'+tag+'>')
  .replace(/th:src="@\{\/js\/(semantic-context|profile-editor|external-sources)\.mjs\}"/g,'src="/js/$1.mjs"');
const errors=[],reads=[],writes=[];
const browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.LAYOUT_BROWSER});
let diagnostics;
try{
  const page=await browser.newPage({serviceWorkers:'block'});
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(6500);
  await page.addInitScript(dict=>{window.DB_COMPANION_MESSAGES=dict;},messages);
  diagnostics=await startFixtureDiagnostics(page,{
    directory:process.env.QC_IMPROVEMENTS==='1'?process.env.QC_FIXTURE_DIAGNOSTICS_DIR:undefined,
    name:'data-catalog-'+scenario,origin,
    selectors:{list:'[data-external-oci-result]',provider:'[data-sem-provider]',confirm:'[data-sem-confirm]',attach:'[data-sem-created-link]'}
  });
  const source={name:'CAT_LAB',status:'ENABLED',type:'catalog',description:'Synthetic'};
  const target={schema:'LAB',profile:'PROFILE_A',attribute:'semantic_source'};
  const attributes={scope:'all',provider:'informatica',source_endpoint:'https://catalog.example.com',credential_name:'LAB_CRED',data_source_name:'STORE'};
  await page.context().route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),p=url.pathname;
    const reply=json=>route.fulfill({json});
    try{
      assert.equal(url.origin,origin);
      if(req.method()==='GET'){
        if(p==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
        if(p==='/favicon.ico')return route.fulfill({status:204});
        if(/^\/js\/[a-z0-9-]+\.mjs$/.test(p))return route.fulfill({path:resources+'static'+p,contentType:'text/javascript'});
        if(oci){
          if(p==='/db/external-sources/catalogs')return reply({status:'AVAILABLE',items:[],api:{status:'NOT_VISIBLE',methods:[]}});
          if(p==='/db/external-sources/catalogs/oci'){
            const global=url.searchParams.get('global')==='true';
            reads.push(global);
            const entry={name:global?'REGIONAL':'LOCAL_ONLY',region:'west',registered:global?null:true};
            return reply({accessible:{status:'AVAILABLE',items:[entry],source:'ACCESSIBLE'},
              connections:global?{status:'ACCESS_REQUIRED',error:'ORA-00942',source:'CONNECTIONS',items:[]}:
                {status:'AVAILABLE',items:[entry],source:'CONNECTIONS'}});
          }
        }else{
          if(p==='/ai-profiles/semantic')return reply({supported:true,editable:true,sources:writes.length?[source]:[]});
          if(p==='/semantic-history/status')return reply({storage:'READY'});
          if(p==='/db/functions/list')return reply([]);
          if(p==='/db/functions/glossary-search/status')return reply({owner:'LAB',dictionary:'MISSING'});
          if(p==='/ai-profiles/attribute'){
            assert.deepEqual(Object.fromEntries(url.searchParams),target);
            return reply({target,version:String(writes.length),value:writes.length>1?'["EXISTING","CAT_LAB"]':'["EXISTING"]',maxBytes:32767});
          }
        }
      }
      if(!oci&&req.method()==='POST'){
        const data=req.postDataJSON();
        if(writes.length===0){
          assert.equal(p,'/ai-profiles/semantic');assert.equal(data.confirmed,true);
          assert.equal(data.schema,'LAB');assert.equal(data.name,source.name);assert.equal(data.type,'catalog');
          assert.deepEqual(JSON.parse(data.attributes),attributes);
        }else{
          assert.equal(writes.length,1);assert.equal(p,'/ai-profiles/attribute');
          assert.deepEqual(data,{...target,version:'1',value:'["EXISTING","CAT_LAB"]'});
        }
        writes.push(p);return reply({verified:true,message:'Synthetic verification'});
      }
      throw Error('Unexpected '+req.method()+' '+p);
    }catch(error){errors.push(error.message);return route.abort();}
  });
  await page.goto(origin+(oci?'/?tab=catalogs&aclView=schema':'/'));
  if(oci){
    diagnostics?.stage('check local catalog registration');
    const field=k=>page.locator('[data-external-oci-'+k+']'),result=field('result');
    await field('load').waitFor();assert.deepEqual(reads,[]);
    await field('load').click();
    await result.getByText(messages['ociCatalog.yes'],{exact:true}).waitFor();
    assert.ok((await result.innerText()).includes('LOCAL_ONLY'));
    diagnostics?.stage('change region and check unavailable connection view');
    await field('region').selectOption('global');assert.equal(await result.innerText(),'');
    await field('load').click();
    await result.getByText(messages['ociCatalog.unknown'],{exact:true}).waitFor();
    assert.match(await result.innerText(),/ORA-00942/);
    assert.ok(!(await result.innerText()).includes('LOCAL_ONLY'));
    assert.deepEqual(reads,[false,true]);assert.deepEqual(writes,[]);
  }else{
    diagnostics?.stage('configure catalog provider and scope');
    const field=k=>page.locator('[data-sem-'+k+']');
    await page.locator('details:has(> [data-sem-form]) > summary').click();
    await field('type').selectOption('catalog');
    await field('name').fill(source.name);
    await field('provider').selectOption('informatica');
    await field('credential').fill(attributes.credential_name);
    await field('endpoint').fill(attributes.source_endpoint);
    assert.ok(!Object.hasOwn(JSON.parse(await field('attributes').inputValue()),'data_source_name'));
    await field('confirm').check();await field('scope').selectOption('all');
    assert.ok(!await field('confirm').isChecked());
    await field('dataset').fill('STORE');
    assert.deepEqual(JSON.parse(await field('attributes').inputValue()),attributes);
    assert.deepEqual(writes,[]);
    diagnostics?.stage('confirm synthetic source creation and read back');
    await field('confirm').check();await field('save').click();
    await field('sources').getByText(source.name,{exact:true}).waitFor();
    assert.equal(writes.length,1);
    diagnostics?.stage('attach to the selected profile preserving prior sources');
    await field('created-link').click();
    await page.locator('[data-pe-control] input[value="CAT_LAB"]:checked').waitFor();
    assert.equal(await page.locator('[data-pe-value]').inputValue(),'["EXISTING","CAT_LAB"]');
    await page.locator('[data-pe-save]').click();
    await page.locator('[data-pe-message]').filter({hasText:'Synthetic verification'}).waitFor();
    assert.equal(writes.length,2);
  }
  assert.deepEqual(errors,[]);
  await diagnostics?.finish(false);
  console.log(JSON.stringify({passed:true,scenario,fixture:'synthetic',databaseWrites:0,modelCalls:0}));
}catch(error){
  await diagnostics?.finish(true).catch(e=>console.error('Fixture diagnostics failed:',e.name));
  throw error;
}finally{await browser.close();}
