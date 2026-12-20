import assert from 'node:assert/strict';
import {access,readFile} from 'node:fs/promises';
import {isDeepStrictEqual} from 'node:util';

// Numbers refer to the menu inventory. Readiness uses the dashboard summary, not the detailed check.
const links={
  'scott-lost':['26','scott-demo-01-recovery','setup-workbench-01-recovery'],
  'scott-partial':['26','scott-demo-01-recovery','setup-workbench-01-recovery'],
  'scott-empty':['26','scott-demo-01-recovery','setup-workbench-01-recovery'],
  'scott-unknown':['26','scott-demo-01-recovery','setup-workbench-01-recovery'],
  'scott-existing':['26','scott-demo-01-ready','setup-workbench-01-ready'],
  'scott-rephrase':['26','scott-demo-01-ready','setup-workbench-01-ready'],
  'scott-follow-up':['26','scott-demo-01-ready','setup-workbench-01-ready'],
  'scott-review-turns':['26','scott-demo-01-cancel','setup-workbench-01-cancel'],
  'scott-install':['26','scott-demo-01-unprepared','setup-workbench-01-ready'],
  'scott-cancel':['26','scott-demo-01-cancel','setup-workbench-01-cancel'],
  'scott-stale':['26','scott-demo-01-failure','setup-workbench-01-failure'],
  'scott-conflict':['26','scott-demo-01-failure','setup-workbench-01-failure'],
  'scott-mismatch':['26','scott-demo-01-failure','setup-workbench-01-failure'],
  'scott-denied':['26','scott-demo-01-permission_missing','setup-workbench-01-permission_missing'],
  'scott-offline':['26','scott-demo-01-failure','setup-workbench-01-failure'],
  'release-follow-up':['16','semantic-versions-01-ready','setup-workbench-01-ready'],
  'release-stale-head':['16','semantic-versions-01-failure','setup-workbench-01-failure'],
  'release-stale-hash':['16','semantic-versions-01-failure','setup-workbench-01-failure'],
  'release-reset':['16','semantic-versions-01-cancel','setup-workbench-01-cancel'],
  'release-compare':['16','semantic-versions-01-ready','setup-workbench-01-ready'],
  'release-history':['16','semantic-versions-01-ready','setup-workbench-01-ready'],
  'release-deploy':['16','semantic-versions-01-ready','setup-workbench-01-ready'],
  'release-cancel':['16','semantic-versions-01-cancel','setup-workbench-01-cancel'],
  'release-mismatch':['16','semantic-versions-01-failure','setup-workbench-01-failure'],
  'release-offline':['16','semantic-versions-01-failure','setup-workbench-01-failure'],
  'ontology-read':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-follow-up':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-drill':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-breakdown':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-paraphrase':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-order-ai':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-analysis':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-metric':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-rule-review':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-rule-revise':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-filter':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-filter-manage':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-filter-history':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-filter-versions':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-filter-compare':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-filter-transfer':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-filter-business':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-filter-metadata':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-filter-value':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-filter-choice':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-filter-order':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-filter-numbers':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-filter-summary':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-filter-change':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-meaning':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-meaning-change':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-rdf-number':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-number':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-path':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-changed':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-no-term':['15','ontology-query-01-ready','setup-workbench-01-ready'],
  'ontology-cancel':['15','ontology-query-01-cancel','setup-workbench-01-cancel'],
  'ontology-stale':['15','ontology-query-01-failure','setup-workbench-01-failure'],
  'ontology-filter-error':['15','ontology-query-01-failure','setup-workbench-01-failure'],
  'ontology-read-error':['15','ontology-query-01-failure','setup-workbench-01-failure'],
  'practice-prompt':['01','demo-data-01-ready','setup-workbench-01-ready'],
  'practice-cancel':['01','demo-data-01-cancel','setup-workbench-01-cancel'],
  'practice-stale':['01','demo-data-01-failure','setup-workbench-01-failure'],
  readiness:['02','dashboard-01-ready','setup-workbench-01-ready'],
  connection:['03','dashboard-01-ready','setup-workbench-01-ready'],
  'cancel-consent':['04','setup-workbench-01-cancel','setup-workbench-01-cancel'],
  'source-correction':['07','ai-profiles-01-cancel','setup-workbench-01-cancel'],
  'permission-denied':['07','ai-profiles-01-permission_missing','setup-workbench-01-permission_missing'],
  'external-summary':['18','fragments-dds-runtime-01-ready','setup-workbench-01-ready'],
  'custom-access':['18','fragments-dds-runtime-01-ready','setup-workbench-01-ready'],
  'glossary-read':['13','business-glossary-01-ready','setup-workbench-01-ready'],
  'assistant-model':['08','ai-assistant-01-ready','setup-workbench-01-ready'],
  'feedback-summary':['09','ai-feedback-01-ready','setup-workbench-01-ready'],
  'agent-teams':['10','ai-agents-01-ready','setup-workbench-01-ready'],
  'memory-stores':['11','ai-memory-01-ready','setup-workbench-01-ready'],
  'workflow-agents':['12','ai-agent-engine-01-ready','setup-workbench-01-ready'],
  'saved-executions':['27','ai-executions-01-ready','setup-workbench-01-ready'],
  'problem-list':['28','ai-problems-01-ready','setup-workbench-01-ready'],
  'problem-retest':['28','ai-problems-01-ready','setup-workbench-01-ready'],
  'problem-version':['28','ai-problems-01-ready','setup-workbench-01-ready'],
  'audit-collection':['29','audit-history-01-ready','setup-workbench-01-ready'],
  'credential-list':['21','credentials-02-ready','setup-workbench-01-ready'],
  'db-links':['22','external-sources-01-ready','setup-workbench-01-ready'],
  'external-tables':['22','external-sources-01-ready','setup-workbench-01-ready'],
  'ords-modules':['23','ords-01-ready','setup-workbench-01-ready'],
  'scheduled-jobs':['24','scheduler-01-ready','setup-workbench-01-ready'],
  'db-functions':['25','functions-01-ready','setup-workbench-01-ready'],
  'account-list':['17','account-setup-01-ready','setup-workbench-01-ready'],
  'account-status':['17','account-setup-01-ready','setup-workbench-01-ready'],
  'property-graphs':['14','ontology-02-ready','setup-workbench-01-ready'],
  'dds-roles':['18','deep-data-security-01-ready','setup-workbench-01-ready'],
  'dds-grants':['18','deep-data-security-01-ready','setup-workbench-01-ready'],
  'vpd-policies':['19','vpd-management-01-ready','setup-workbench-01-ready'],
  'table-indexes':['20','table-detail-01-ready','setup-workbench-01-ready'],
  'vector-metadata':['06','vector-search-01-ready','setup-workbench-01-ready'],
  paraphrase:['05','ai-test-01-ready','setup-workbench-01-ready'],
  'follow-up':['05','ai-test-01-ready','setup-workbench-01-ready'],
  correction:['05','ai-test-01-ready','setup-workbench-01-ready'],
  cancel:['05','ai-test-01-cancel','setup-workbench-01-cancel']
};

export async function inventory(){
  const doc=await readFile('docs/explanation/natural-language-coverage.md','utf8');
  const template=await readFile('src/main/resources/templates/fragments/common.html','utf8');
  const routes=Array.from(template.matchAll(/<a class="app-nav-item"[^>]*th:href="@\{([^}]+)\}"/g),m=>m[1]);
  const entries=Array.from(doc.matchAll(/^\| \[(\d\d) ([^\]]+)\]\([^)]*templates\/fragments\/common\.html[^)]*\) `([^`]+)`/gm),
    ([,number,title,route])=>({number,title,route}));
  assert.ok(routes.length>0);
  assert.deepEqual(entries.map(item=>item.route),routes);
  assert.deepEqual(entries.map(item=>item.number),routes.map((_,i)=>String(i+1).padStart(2,'0')));
  const bindings=JSON.parse(await readFile('qc/bindings.json','utf8')).bindings;
  const binding=bindings.find(b=>b.id==='natural-language-parity-fixture');
  assert.equal(binding.evidence_scope,'fixture');
  assert.deepEqual(new Set(binding.case_ids),new Set(['fragments-common-01-ready',...Object.values(links).flatMap(([,menu,natural])=>[menu,natural])]));
  return entries;
}

export function compare(id,menu,natural,expected){
  const [number,menuCase,naturalCase]=links[id];
  const status=side=>side.error|| (isDeepStrictEqual(side.value,expected)?'MATCH':'FAIL');
  const states={menu:status(menu),natural:status(natural)};
  const comparison=Object.values(states).includes('FAIL')?'FAIL':
    states.menu==='MATCH'&&states.natural==='MATCH'&&isDeepStrictEqual(menu.value,natural.value)?'MATCH':'UNVERIFIED';
  return {id,number,menuCase,naturalCase,...states,comparison};
}

export function summarize(entries,cases,blockers,navigation){
  assert.deepEqual(cases.map(c=>c.id).sort(),Object.keys(links).sort());
  const menus=entries.map(item=>{
    const pairs=cases.filter(c=>c.number===item.number);
    const fixture=pairs.some(c=>c.comparison==='FAIL')?'FAIL':
      pairs.some(c=>c.comparison==='MATCH')?'PARTIAL':'UNVERIFIED';
    return {...item,navigation:navigation.get(item.route)??'UNVERIFIED',comparisons:pairs.map(c=>c.id),fixture};
  });
  assert.equal(menus.flatMap(m=>m.comparisons).length,cases.length);
  return {scope:'fixture',passed:cases.every(c=>c.comparison==='MATCH')&&menus.every(m=>m.navigation==='MATCH'),cases,menus,
    live:{state:blockers.length?'BLOCKED':'UNVERIFIED',blockers}};
}

// Local prerequisites can block a run, but never establish live verification.
export async function localBlockers(){
  const blockers=[];
  try{await access('qc/execution-policy.json');}
  catch{blockers.push('EXECUTION_POLICY_UNAVAILABLE');}
  try{
    const env=JSON.parse(await readFile('qc/local/environment.json','utf8'));
    if(env.ready!==true||env.isolated!==true)blockers.push('ISOLATED_DATABASE_NOT_READY');
  }catch{blockers.push('ENVIRONMENT_UNAVAILABLE');}
  return blockers;
}
