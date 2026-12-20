import test from 'node:test';
import assert from 'node:assert/strict';
import {compare,inventory,summarize} from '../../../scripts/scenario/natural-language-report.mjs';
import {ontologyPairs} from '../../../scripts/scenario/ontology-query-fixture.mjs';

const cases=['readiness','source-correction','permission-denied','external-summary','custom-access','practice-prompt','practice-cancel','practice-stale','cancel-consent','connection',
  'assistant-model','feedback-summary','agent-teams','memory-stores','workflow-agents',
  'saved-executions','problem-list','problem-retest','problem-version','audit-collection',
  'credential-list','db-links','external-tables','ords-modules','scheduled-jobs','db-functions',
  'scott-lost','scott-partial','scott-empty','scott-unknown',
  'scott-rephrase','scott-follow-up','scott-review-turns',
  'scott-existing','scott-install','scott-cancel','scott-stale','scott-conflict','scott-mismatch','scott-denied','scott-offline',
  'release-follow-up','release-stale-head','release-stale-hash','release-reset',
  'release-compare','release-history','release-deploy','release-cancel','release-mismatch','release-offline',
  'ontology-read','ontology-read-error','ontology-follow-up','ontology-drill','ontology-breakdown','ontology-paraphrase','ontology-order-ai','ontology-analysis','ontology-metric','ontology-rule-review','ontology-rule-revise','ontology-filter','ontology-filter-manage','ontology-filter-history','ontology-filter-versions','ontology-filter-compare','ontology-filter-transfer','ontology-filter-business','ontology-filter-metadata','ontology-filter-value','ontology-filter-choice','ontology-filter-order','ontology-filter-numbers','ontology-filter-summary','ontology-filter-change','ontology-filter-error','ontology-meaning','ontology-meaning-change','ontology-rdf-number','ontology-number','ontology-path','ontology-changed','ontology-no-term','ontology-cancel','ontology-stale','glossary-read','account-list','account-status','property-graphs',
  'dds-roles','dds-grants','vpd-policies','table-indexes','vector-metadata',
  'paraphrase','follow-up','correction','cancel'];
const expected=[['C1','창원'],['C2','창원']];
const right={value:expected},wrong={value:[['U1','울산']]},missing={error:'UNVERIFIED'};

test('the ontology browser fixture loads and registers exactly the tracked comparison cases',()=>{
  const ids=[];
  ontologyPairs(id=>ids.push(id));
  assert.deepEqual(ids.sort(),cases.filter(id=>id.startsWith('ontology-')).sort());
});

test('same wrong result, a missing row, or a changed order cannot establish parity',()=>{
  for(const bad of [wrong,{value:expected.slice(0,1)},{value:[...expected].reverse()}]){
    assert.equal(compare('correction',bad,bad,expected).comparison,'FAIL');
    assert.equal(compare('correction',right,bad,expected).comparison,'FAIL');
  }
  assert.equal(compare('correction',missing,right,expected).comparison,'UNVERIFIED');
  assert.equal(compare('correction',wrong,missing,expected).comparison,'FAIL');
});

test('cancel must consume the preview without generation or execution',()=>{
  const cancelled=['preview','cancel'];
  const result=compare('cancel',{value:cancelled},{value:[...cancelled,'generate']},cancelled);
  assert.equal(result.menu,'MATCH');
  assert.equal(result.natural,'FAIL');
  assert.equal(result.comparison,'FAIL');
});

test('all menu links are tracked, fixture results never confirm a full menu or live run',async()=>{
  const entries=await inventory();
  assert.equal(entries.length,29);
  const matches=cases.map(id=>compare(id,right,right,expected));
  const navigation=new Map(entries.map(e=>[e.route,'MATCH']));
  const report=summarize(entries,matches,['ISOLATED_DATABASE_NOT_READY'],navigation);
  assert.equal(report.passed,true);
  assert.equal(report.live.state,'BLOCKED');
  assert.deepEqual(report.menus.filter(m=>m.fixture==='PARTIAL').map(m=>m.route),
    ['/db/demo-data','/ai-setup','/','/ai-setup/assistant','/ai-test','/vector-search','/ai-profiles','/ai-assistant','/ai-feedback','/ai-agents','/ai-memory','/ai-agent-engine',
      '/business-glossary','/ontology','/ontology-query','/semantic-versions','/db/accounts','/db/security','/db/vpd','/tables',
      '/db/credentials','/db/external-sources','/db/ords','/db/scheduler','/db/functions','/db/scott-demo',
      '/ai-executions','/ai-test/problems','/db/audit']);
  assert.equal(report.menus.filter(m=>m.fixture==='UNVERIFIED').length,0);
  navigation.delete('/db/audit');
  assert.equal(summarize(entries,matches,[],navigation).passed,false);
  assert.throws(()=>summarize(entries,matches.slice(1),[],navigation));
  matches[0]=compare('readiness',missing,right,expected);
  matches[1]=compare('source-correction',right,wrong,expected);
  const failures=summarize(entries,matches,[],navigation);
  assert.equal(failures.passed,false);
  assert.equal(failures.live.state,'UNVERIFIED');
  assert.equal(failures.menus.find(m=>m.route==='/ai-setup').fixture,'UNVERIFIED');
  assert.equal(failures.menus.find(m=>m.route==='/ai-profiles').fixture,'FAIL');
});
