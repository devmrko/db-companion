import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {practiceFixture} from './practice-data-fixture.mjs';
import {ontologyFixture} from './ontology-query-fixture.mjs';
import {batchRetestFixture} from './batch-retest-fixture.mjs';
import {releaseFixture} from './release-fixture.mjs';
import {scottFixture} from './scott-fixture.mjs';

const base='https://parity.test',resources='src/main/resources/';
const template=file=>readFile(resources+'templates/'+file+'.html','utf8');
const fragment=async name=>(await template('fragments/'+name)).split('<body>')[1].split('</body>')[0];
const owner='QC_LAB',name='QC_PROFILE';
const profile={selection:{owner,name},provider:'fixture',model:'local',version:'v1'};
const setup='<section data-setup-summary-result><p>QC_PROFILE</p><dl><div><dt>PROFILE</dt><dd><span class="app-setup-state app-setup-READY">READY</span></dd></div><div><dt>GRANTS</dt><dd><span class="app-setup-state app-setup-ACTION">ACTION</span></dd></div></dl></section>';
const orders=[['U1','울산'],['C1','창원'],['C2','창원']];
const sources=['OLD','DISABLED','NEW'].map(name=>({name,status:name==='DISABLED'?'DISABLED':'ENABLED'}));
async function shell(file,script){
  let html=await template(file);
  if(['credentials','external-sources','ords','scheduler','functions'].includes(file)){
    html=html.replace(/th:attr="data-schema=[^"]*data-base=@\{(\/db\/[a-z-]+)\}"/,'data-schema="QC_LAB" data-base="$1"');
  }
  if(['ai-executions','ai-agents','ai-feedback'].includes(file)){
    html=html.replace(/<header th:replace="[^"]+"><\/header>/,'<header class="app-topbar" data-admin-account="QC_LAB"></header>')
      .replace(/<tr th:if="[^"]*#lists\.isEmpty\((?:teams|result\.page\.items)\)[^"]*">.*?<\/tr>/g,'');
  }
  if(file==='ai-agents'){
    html=html.replace(/th:attr="data-team-schema=[^"]+"/,'data-team-schema="QC_LAB"')
      .replace(/(<a data-team-name [^>]*>)/,'$1TEAM_REPORT')
      .replace(/(<td [^>]*team.description[^>]*>)/,'$1PRIVATE_DESCRIPTION');
  }
  if(file==='ai-feedback'){
    html=html.replace(/th:attr="data-feedback-schema=[^"]+"/,'data-feedback-schema="QC_LAB" data-feedback-profile="QC_PROFILE"')
      .replace(/<tr th:each="item : [^"]*result\.page\.items[^"]*">[^]*?<\/tr>/,row=>
        ['긍정','부정','긍정'].map(type=>row.replace(/(<td data-feedback-type [^>]*>)/,'$1'+type)
          .replace('</a>','PRIVATE_QUESTION</a>').replace('</span>','PRIVATE_REPLY</span>')).join(''));
  }
  if(file==='demo-data'){
    html=html.replace('name="targetOwner"','name="targetOwner" readonly value="QC_LAB"')
      .replace(/<option th:each="wallet [^>]*>/,'<option value="fixture">fixture')
      .replace(/<option th:each="preset [^>]*>/,'<option value="custom">custom')
      .replace('data-demo-build disabled th:text="#{demoData.build}">','data-demo-build disabled>프롬프트 만들기')
      .replace('data-synthetic-local><summary th:text="#{demoData.localOptional}">','data-synthetic-local><summary>앱 내부 생성·검증')
      .replace('</body>','<script type="module" src="/js/synthetic-data.mjs"></script></body>');
  }
  if(file==='dashboard'){
    html=html.replace(/<header th:replace="[^"]+"><\/header>/,'<header class="app-topbar" data-admin-account="QC_LAB"></header>')
      .replace(/(<strong th:text="[^"]*info.database[^"]*">)—/,'$1LAB_DB')
      .replace(/(<strong th:text="[^"]*(?:selectedSchema|info.username)[^"]*">)—/g,'$1QC_LAB')
      .replace('</body>','<script type="module" src="/js/floating-assistant.mjs"></script></body>');
  }
  if(file==='ai-executions'){
    html=html.replace('data-execution-history th:attr=', 'data-execution-history data-schema="QC_LAB" th:attr=')
      .replace(/<div class="app-alert is-error app-execution-error"[^>]*><\/div>/,'')
      .replace(/<tr th:if="[^"]*history.items[^"]*">.*?<\/tr>/,'')
      .replace(/(<td data-history-time[^>]*>)/,(_,tag)=>tag+'2026-12-01 11:30:00')
      .replace(/(<td data-history-profile><span [^>]*>)/,'$1PROFILE_ALPHA')
      .replace(/(<td data-history-action[^>]*>)/,'$1SHOWSQL')
      .replace(/(<button [^>]*app-execution-open[^>]*>)/,'$1PRIVATE_PROMPT');
  }
  if(file==='setup-workbench'||file==='scott-demo'){
    const source=(await template('scott-demo')).match(/<div th:fragment="setup"[^]*?<\/div>(?=<\/main>)/)[0];
    const setup=source.replace('data-scott-setup th:attr=', 'data-scott-setup data-owner="QC_LAB" data-database="LAB_DB" th:attr=')
      .replace(/<p class="app-alert" th:if=[^>]*><\/p>/,'')
      .replace(/th:text="#\{([^}]+)\}">[^<]*/g,(_,key)=>'>'+(messages[key]||key))
      .replace(/th:text="\$\{info\.(database|username)\}">/g,(_,key)=>'>'+(key==='database'?'LAB_DB':owner));
    html=file==='scott-demo'?html.replace(source,()=>setup):
      html.replace('<template data-wb-scott th:insert="~{scott-demo :: setup}"></template>',()=>'<template data-wb-scott>'+setup+'</template>');
  }
  if(file==='setup-workbench'||file==='semantic-versions'){
    const manager=(await fragment('semantic-release')).match(/<section th:fragment="manager"[^]*<\/section>/)[0]
      .replace('data-semantic-release th:attr=', 'data-semantic-release data-base="/semantic-releases" th:attr=')
      .replace(/th:text="#\{(semantic\.[^}]+)\}">[^<]*/g,(_,key)=>'>'+messages[key]);
    html=file==='semantic-versions'?html.replace('<section th:replace="~{fragments/semantic-release :: manager}"></section>',()=>manager)
      :html.replace('<template data-wb-release th:insert="~{fragments/semantic-release :: manager}"></template>',()=>'<template data-wb-release>'+manager+'</template>');
  }
  if(file==='setup-workbench'||file==='ontology-query'){
    const source=(await template('ontology-query')).match(/<section data-ontology-query [^]*?<\/section>\s*<\/main>/)[0].split('</main>')[0];
    const query=source.replace('data-ontology-query th:fragment=', 'data-ontology-query data-schema="QC_LAB" data-base="/ontology-query" data-rdf="/ontology/rdf" th:fragment=')
      .replace('<section th:replace="~{fragments/question-analysis :: settings}"></section>',await fragment('question-analysis'))
      .replace(/th:text="#\{([^}]+)\}"><\/button>/g,(_,key)=>'>'+(messages[key]||key)+'</button>');
    html=file==='ontology-query'?html.replace(source,()=>query)
      .replace('</body>','<script src="/webjars/cytoscape/3.34.1/dist/cytoscape.min.js"></script></body>'):
      html.replace('<template data-wb-ontology th:insert="~{ontology-query :: query}"></template>',()=>'<template data-wb-ontology>'+query+'</template>');
  }
  if(file==='setup-workbench')html=html.replace('<aside th:replace="~{fragments/common :: sidebar}"></aside>',sidebar).replace(/<option th:each[^>]*>/,'<option value="QC_PROFILE">QC_PROFILE');
  if(file==='deep-data-security'){
    html=html.replace('<section th:replace="~{fragments/dds-runtime :: runtime}"></section>',await fragment('dds-runtime'))
      .replace('</body>','<script type="module" src="/js/dds-runtime.mjs"></script></body>');
  }
  if(file==='account-setup')html=html.replace('</body>','<script type="module" src="/js/account-grants.mjs"></script></body>');
  if(file==='ontology'){
    for(const part of ['erd','relationships','wizard']){
      const tag=part==='wizard'?'div':'section';
      html=html.replace('<'+tag+' th:replace="~{fragments/ontology-'+part+' :: '+part+'}"></'+tag+'>',await fragment('ontology-'+part));
    }
    html=html.replace('data-ontology th:attr=', 'data-ontology data-schema="QC_LAB" data-base="/ontology" th:attr=');
  }
  if(file==='ai-test'){
    for(const item of ['business-glossary','question-analysis']){
      html=html.replace(new RegExp('<section th:replace="~\\{fragments/'+item+' :: [^"]+"></section>'),await fragment(item));
    }
  }
  return html.replace('data-setup-workbench th:attr=', 'data-setup-workbench data-schema="QC_LAB" data-database="LAB_DB" data-catalog-schema="QC_LAB" data-allowed="true" data-initial-profile="QC_PROFILE" th:attr=')
    .replace('data-assistant-settings th:attr=', 'data-assistant-settings data-base="/ai-assistant" th:attr=')
    .replace('data-memory-browser th:attr=', 'data-memory-browser data-schema="QC_LAB" th:attr=')
    .replace('data-engine th:attr=', 'data-engine data-schema="QC_LAB" th:attr=')
    .replace('data-dashboard-readiness th:attr=', 'data-dashboard-readiness data-summary-url="/ai-setup/summary" th:attr=')
    .replace('data-profile-editor\n','data-profile-editor data-schema="QC_LAB" data-profile="QC_PROFILE" data-url="/ai-profiles/attribute"\n')
    .replace('data-dds-runtime th:attr=', 'data-dds-runtime open data-admin-context="false" th:attr=')
    .replace('data-dds th:attr=', 'data-dds data-schema="QC_LAB" data-base="/db/security" th:attr=')
    .replace('data-vpd th:attr=', 'data-vpd data-schema="QC_LAB" data-base="/db/vpd" th:attr=')
    .replace('data-vector-list>', 'hidden>')
    .replace('data-vector-explorer\n','data-vector-explorer data-schema="QC_LAB" data-table="DOCS" data-base="/vector-search"\n')
    .replaceAll(/th:attr="data-csrf-header=[^"]*"/g,'data-csrf-header="X-CSRF-TOKEN"')
    .replace(/<script\b[^>]*th:src=[^>]*><\/script>/g,'')
    .replace('</body>',(file==='fragments/profile-editor'?'<button data-edit-profile-attribute="semantic_source">semantic_source</button>':'')+
      (script?'<script type="module" src="/js/'+script+'.mjs"></script>':'')+'</body>');
}
const messages=Object.fromEntries((await readFile(resources+'i18n/messages_ko.properties','utf8')).split('\n')
  .filter(line=>/^(baseline|accessCheck|menuRead|workbench\.vpd|menu\.item|menu\.term|demoData|synthetic|scottSetup|accountSetup|adminHelp|semantic|confirmAction|ontology|questionAnalysis|setup\.natural|assistantNav|credentials|audit|problemQuestion|workbench\.attempts)\./.test(line)).map(line=>[line.slice(0,line.indexOf('=')),line.slice(line.indexOf('=')+1)]));
// Substitute just the same menu attributes and Korean labels as the sidebar template.
const sidebar=(await template('fragments/common')).match(/<aside th:fragment="sidebar"[^]*?<\/aside>/)[0]
  .replace(/th:href="@\{([^}]+)\}"/g,'href="$1"')
  .replace(/th:aria-label="#\{([^}]+)\}"/g,(_,key)=>'aria-label="'+(messages[key]||'')+'"')
  .replace(/th:text="#\{([^}]+)\}">[^<]*/g,(_,key)=>'>'+(messages[key]||''));
const screens=new Map([
  ['/db/demo-data',await shell('demo-data','demo-data')],
  ['/ai-setup/assistant',await shell('setup-workbench','setup-workbench')],
  ['/',await shell('dashboard','dashboard-readiness')],
  ['/ai-test',await shell('ai-test','select-ai-test')],
  ['/ai-profiles/detail',await shell('fragments/profile-editor','profile-editor')],
  ['/db/security',await shell('deep-data-security','deep-data-security')],
  ['/business-glossary',await shell('business-glossary','business-glossary')],
  ['/ai-assistant',await shell('ai-assistant','ai-assistant')],
  ['/ai-feedback',await shell('ai-feedback')],
  ['/ai-agents',await shell('ai-agents')],
  ['/ai-memory',await shell('ai-memory','memory-browser')],
  ['/ai-agent-engine',await shell('ai-agent-engine','agent-engine')],
  ['/ai-executions',await shell('ai-executions','execution-history')],
  ['/ai-executions/results',await shell('select-ai-results','select-ai-result-archive')],
  ['/ai-test/problems',await shell('ai-problems','problem-questions')],
  ['/db/audit',await shell('audit-history','audit-history')],
  ['/db/credentials',await shell('credentials','credentials')],
  ['/db/external-sources',await shell('external-sources','external-sources')],
  ['/db/scheduler',await shell('scheduler','scheduler')],
  ['/db/ords',await shell('ords','ords')],
  ['/db/functions',await shell('functions','functions')],
  ['/db/accounts',await shell('account-setup','account-setup')],
  ['/db/scott-demo',await shell('scott-demo','scott-demo')],
  ['/semantic-versions',await shell('semantic-versions','semantic-release')],
  ['/ontology-query',await shell('ontology-query','ontology-query')],
  ['/ontology',await shell('ontology','ontology')],
  ['/db/vpd',await shell('vpd-management','vpd-management')],
  ['/vector-search',await shell('vector-search','vector-search')]
]);

// Render a synthetic row in the same Thymeleaf fragment used by the table detail tab.
const indexHtml='<header class="app-topbar" data-admin-account="QC_LAB"></header>'+
  (await fragment('table-structure')).match(/<section th:fragment="indexes[^]*?<\/section>/)[0]
    .replace(/th:attr="data-index-schema=[^"]+"/,'data-index-schema="QC_LAB" data-index-table="DOCS"')
    .replace(/th:attr="data-index-name=[^"]+"/,'data-index-name="IX_TITLE" data-index-owner="QC_LAB" data-index-type="NORMAL" data-index-status="VALID"')
    .replace(/(<span class="app-object-title"[^>]*>)/,'$1IX_TITLE')
    .replace(/(<span class="app-muted"[^>]*>)/,'$1QC_LAB · NORMAL')
    .replace(/(<div th:text="[^"]*item.status[^"]*">)/,'$1VALID')
    .replace(/<tr th:if=[^]*?<\/tr>/,'');

function catalog(path,args,admin){
  if(path==='/ai-assistant/options'){
    assert.deepEqual(args,{refresh:'false'});
    return {owner,selected:{owner,name:'AI_HELPER'},profiles:[{name:'OTHER',provider:'fixture'},
      {name:'AI_HELPER',provider:'fixture',model:'chat-model'}],tokens:null};
  }
  if(path==='/ai-profiles/memory-policy'){
    assert.deepEqual(args,{schema:owner,profile:''});
    return {capability:{memory:true},stores:[{name:'LAB_NOTES',description:'PRIVATE_CONTENT'},{name:'LAB_HISTORY'}]};
  }
  if(path==='/ai-agent-engine/capability'||path==='/ai-agent-engine/agents'){
    assert.equal(args.schema,owner);
    return path.endsWith('/agents')?[{name:'BILLING_FLOW',description:'PRIVATE_CODE'}]:{catalog:true,supported:false,stored:false};
  }
  if(path==='/business-glossary/history/status')return {storage:'READY'};
  if(path==='/business-glossary/list'){
    assert.equal(args.offset,'0');
    const terms=[{term:'연체',revision:3,id:'T1'},{term:'정상 납부',revision:2,id:'T2'}];
    const rows=terms.filter(row=>row.term.includes(args.filter)).map(row=>({...row,definition:'PRIVATE_DEFINITION',aliases:[],enabled:true}));
    return {rows,more:false};
  }
  if(path==='/ai-test/problems/status')return {storage:'READY'};
  if(path==='/ai-test/problems/list'){
    assert.deepEqual(args,{before:''});
    return {rows:[{id:'Q1',status:'UNDER_REVIEW',question:'합성 주문 합계',attempts:2},
      {id:'Q2',status:'RECEIVED',question:'합성 건수',attempts:0}],next:'older'};
  }
  if(path==='/db/audit/status')return {owner,database:'LAB',source:'AUDIT_VIEW',sourceState:'READY',
    store:'READY',packageState:'READY',jobState:'READY',enabled:true,config:{LAST_SUCCESS:'2026-12-01 01:00 UTC'},
    job:{},missingPrivileges:[],error:'PRIVATE_DIAGNOSTIC'};
  if(path==='/db/ords/list'){
    assert.deepEqual(args,{schema:owner});
    return {status:'AVAILABLE',apis:[],tables:{SCHEMAS:[],MODULES:[{ID:'1',NAME:'docs.api'}],
      TEMPLATES:[],HANDLERS:[{SOURCE:'PRIVATE_SOURCE'}],PARAMETERS:[]}};
  }
  if(path==='/db/external-sources/list'){
    assert.equal(args.schema,owner);
    assert.ok(['links','tables'].includes(args.kind));
    return {status:'AVAILABLE',items:[{name:args.kind==='links'?'DOCS_LINK':'EXT_DOCS',owner,description:'PRIVATE_DESCRIPTION'}]};
  }
  if(path==='/db/credentials/list'){
    assert.equal(args.schema,owner);
    return {status:'AVAILABLE',items:[{owner,name:'DOCS_KEY',enabled:'TRUE',usernameFormat:'PRIVATE_USER'},
      {owner,name:'OLD_KEY',enabled:'FALSE'}]};
  }
  if(path==='/db/functions/list'){
    assert.equal(args.schema,owner);
    return [{name:'CALC',object:'CALC',member:null,reference:'CALC'},
      {name:'BILLING.CALC',object:'BILLING',member:'CALC',reference:'BILLING.CALC'}];
  }
  if(path==='/db/scheduler/list'){
    assert.equal(args.schema,owner);
    return {status:'AVAILABLE',items:[{JOB_NAME:'REFRESH_DOCS',ENABLED:'TRUE',STATE:'SCHEDULED',COMMENTS:'PRIVATE_JOB'},
      {JOB_NAME:'OLD_JOB',ENABLED:'FALSE',STATE:'DISABLED'}]};
  }
  if(path==='/db/accounts/targets'){
    assert.ok(admin);
    return [{name:'QC_READER',accountStatus:'OPEN'},{name:'QC_DISABLED',accountStatus:'LOCKED'}];
  }
  if(path==='/db/accounts/status'){
    assert.ok(admin);
    assert.deepEqual(args,{name:'QC_READER'});
    return {name:'QC_READER',exists:true,accountStatus:'OPEN',privileges:['CREATE SESSION'],packages:['DBMS_CLOUD_AI'],quotaBytes:0};
  }
  if(path==='/ontology/catalog'){
    assert.equal(args.schema,owner);
    return {status:'READY',tables:[],entries:[],canInstall:false};
  }
  if(path==='/app/feature-access')return {dds:{roles:'AVAILABLE',grants:'AVAILABLE'}};
  if(path==='/db/security/list'){
    const schema=admin?'ADMIN':owner;
    assert.equal(args.schema,schema);
    assert.ok(['roles','grants'].includes(args.kind));
    const rows=args.kind==='roles'?[{DATA_ROLE:'REGIONAL'},{DATA_ROLE:'HQ'}]:
      [{OWNER:schema,GRANT_NAME:'G_DOCS',OBJECT_OWNER:schema,OBJECT_NAME:'DOCS',OBJECT_TYPE:'TABLE',PREDICATE:'PRIVATE_FILTER'}];
    return {status:'AVAILABLE',columns:Object.keys(rows[0]),rows};
  }
  if(path==='/db/vpd/objects'){
    assert.deepEqual(args,{schema:owner});
    return [{name:'DOCS',type:'TABLE',owned:true,grantSources:[],privileges:[]}];
  }
  if(path==='/db/vpd/list'){
    assert.deepEqual(args,{schema:owner,table:'DOCS'});
    return {status:'AVAILABLE',writable:false,policies:[
      {name:'BY_REGION',group:'REGION_GROUP',definition:null,editable:false,
        properties:{ENABLE:'YES',SEL:'YES',INS:'NO',UPD:'YES',DEL:'NO',IDX:'NO',POLICY_TYPE:'DYNAMIC'}},
      {name:'READ_DOCS',group:'SYS_DEFAULT',definition:{statements:['SELECT']},
        properties:{ENABLE:'NO',SEL:'YES',INS:'NO',UPD:'NO',DEL:'NO',IDX:'NO',POLICY_TYPE:'DYNAMIC'}}
    ]};
  }
  if(path==='/vector-search/metadata'){
    assert.deepEqual({schema:args.schema,table:args.table},{schema:owner,table:'DOCS'});
    return {columns:[{name:'TITLE',type:'VARCHAR2'},{name:'EMB',type:'VECTOR'},{name:'ALT_EMB',type:'VECTOR'}],
      options:{models:[{owner,name:'LOCAL_MODEL'}],credentials:['PRIVATE_CREDENTIAL']}};
  }
}

// A fresh, offline context for each side. No authentication or network passthrough.
export async function openFixture(browser,screen,{denied=false,admin=false,id='',chat=false}={}){
  const practice=id.startsWith('practice-')?practiceFixture(id):null;
  const batch=['problem-retest','problem-version'].includes(id)?batchRetestFixture(id==='problem-version'):null;
  const ontology=id.startsWith('ontology-')?ontologyFixture(id):null;
  const release=id.startsWith('release-')?releaseFixture(id):null;
  const scott=id.startsWith('scott-')?scottFixture(id):null;
  const page=await browser.newPage({serviceWorkers:'block'});
  page.setDefaultTimeout(3000);
  await page.addInitScript(dict=>{window.DB_COMPANION_MESSAGES=dict;},messages);
  const errors=[],events=[],questions=[];
  let pending='',question='',city='';
  function respond(p,args){
    if(p==='/ai-test/options')return {owner,profiles:[{name,provider:'fixture'}],selected:profile.selection,running:false};
    if(p==='/ai-test/progress')return [];
    if(p==='/business-glossary/status')return {owner,table:'READY'};
    if(p==='/ai-test/selection'){assert.equal(args.name,name);return {saved:true};}
    assert.ok(p.startsWith('/ai-test/'),p);
    const action=p.slice(9);
    events.push(action);
    const sql="SELECT ORDER_ID, CITY FROM QC_ORDERS WHERE CITY = '"+city+"' ORDER BY ORDER_ID";
    if(action==='preview'){
      assert.equal(args.action,'SQL');assert.equal(pending,'');
      question=args.question;questions.push(question);
      city=question.lastIndexOf('창원')>question.lastIndexOf('울산')?'창원':'울산';
      pending='draft'+questions.length;
      return {action:'SQL',question,preview:{profile,source:question,token:pending}};
    }
    if(action==='execute/preview'){
      assert.equal(args.resultId,'r1');assert.equal(pending,'');pending='execute';
      return {resultId:'r1',token:pending,sql};
    }
    assert.ok(pending,p);assert.equal(args.token,pending);
    const used=pending;pending='';
    if(action==='cancel')return {cancelled:true};
    assert.equal(args.consent,true);
    if(action==='generate'){
      assert.match(used,/^draft/);
      return {action:'SQL',id:'r1',question,text:sql,profile,elapsedMillis:10};
    }
    assert.equal(action,'execute');assert.equal(used,'execute');
    const rows=orders.filter(row=>row[1]===city).map(row=>row.map(value=>({value})));
    return {resultId:'r1',data:{columns:['ORDER_ID','CITY'],rows,actor:owner},elapsedMillis:10};
  }
  page.on('pageerror',error=>errors.push(error.message));
  page.on('dialog',dialog=>dialog.accept());
  await page.route('**/*',async route=>{
    try{
      const request=route.request(),url=new URL(request.url()),p=url.pathname;
      assert.equal(url.origin,base);
      const post=request.method()==='POST',args=post?request.postDataJSON():Object.fromEntries(url.searchParams);
      if(scott&&p.startsWith('/db/scott-demo/'))return route.fulfill(scott.respond(p,args,post));
      if(release&&p.startsWith('/semantic-releases')){
        const status=release.respond(p,args,post);
        return route.fulfill(status?{json:status}:{status:503,json:{error:'QC_OFFLINE'}});
      }
      const reply=batch?.respond(p,args,post);
      if(reply)return route.fulfill({json:reply});
      const inquiry=ontology?.respond(p,args,post,url);
      if(inquiry)return route.fulfill(inquiry);
      const simulated=practice?.respond(p,args,post);
      if(simulated!==undefined)return route.fulfill({json:simulated});
      if(post&&p==='/ontology/metadata-graph/list'){
        assert.deepEqual(args,{schema:owner});
        return route.fulfill({json:[{name:'DEMO_GRAPH',status:'VALID',nodesStatus:'VALID',edgesStatus:'INVALID'}]});
      }
      if(!post){
        assert.equal(request.method(),'GET');
        if(p==='/tables/detail'){
          assert.deepEqual(args,{schema:owner,table:'DOCS',tab:'indexes'});
          return route.fulfill({contentType:'text/html; charset=utf-8',body:indexHtml});
        }
        if(p==='/ai-agent-engine/tools'){
          assert.equal(screen,'/ai-agent-engine');
          assert.deepEqual(args,{schema:owner});
          return route.fulfill({json:[]});
        }
        if(p==='/ai-profiles/memory-policy/records'){
          assert.equal(screen,'/ai-memory');
          assert.equal(args.name,'LAB_NOTES');
          return route.fulfill({json:{rows:[],page:0,hasNext:false}});
        }
        if(p==='/vendor/ontology-flow/engine-workbench.js')return route.fulfill({path:resources+'static'+p,contentType:'text/javascript'});
        const response=catalog(p,args,admin);
        if(response)return route.fulfill({json:response});
        if(screens.has(p)){
          if(p==='/ai-feedback')assert.deepEqual(args,{schema:owner,profile:name});
          const body=admin?screens.get(p).replaceAll('QC_LAB','ADMIN').replace('data-dds-runtime open data-admin-context="false"','data-dds-runtime open data-admin-context="true"'):screens.get(p);
          return route.fulfill({contentType:'text/html; charset=utf-8',body});
        }
        if(/^\/js\/[a-z0-9-]+\.mjs$/.test(p))return route.fulfill({path:resources+'static'+p,contentType:'text/javascript'});
        if(p==='/favicon.ico')return route.fulfill({status:204});
        if(p==='/ai-setup/summary')return route.fulfill({contentType:'text/html; charset=utf-8',body:setup});
        if(p==='/ai-profiles/attribute'){
          assert.deepEqual(args,{schema:owner,profile:name,attribute:'semantic_source'});
          events.push(denied?'denied':'read');
          if(denied)return route.fulfill({status:403,json:{error:'QC_DENIED'}});
          return route.fulfill({json:{target:args,value:'[]',version:'v1',choices:[],maxBytes:32767}});
        }
        if(p==='/ai-profiles/semantic'){
          assert.equal(args.schema,owner);events.push('sources');
          return route.fulfill({json:{supported:true,editable:true,sources}});
        }
      }
      assert.equal(post,!['/ai-test/options','/ai-test/progress','/business-glossary/status'].includes(p),p);
      return route.fulfill({json:respond(p,args)});
    }catch(error){errors.push(error.message);await route.fulfill({status:400,json:{error:'Unexpected fixture request'}});}
  });
  await page.goto(base+screen);
  return {page,events,questions,errors,batch,ontology,release,scott,finish:()=>{assert.equal(pending,'');practice?.finish(chat);}};
}
