import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {automationRows, csv} from '../../../scripts/scenario/qc-automation.mjs';

function sample() {
  const ids = ['missing','queued','synthetic'];
  const cycle = {id:'run',specification_digest:'abc',
    cases:ids.map((id,i) => ({id,status:['UNBOUND','NOT_RUN','PARTIAL'][i]})),
    bindings:ids.slice(1).map(id => ({id:'test-' + id,case_ids:[id],evidence_scope:'fixture'}))};
  const work = {run_id:'run',items:[
    {id:'automation-1',category:'automation',case_ids:[...ids,'retired']},
    {id:'other',category:'evidence',case_ids:ids}]};
  const spec = {specification_digest:'abc', cases:ids.map(id => ({id,screen:'screen',variant:'failure'}))};
  return {cycle,work,spec};
}

test('automation inventory distinguishes missing, unrun and partial cases and preserves stale IDs', () => {
  const {cycle,work,spec} = sample();
  const rows = automationRows(cycle,work,spec);
  assert.deepEqual(rows.map(r => r.action), ['검사 작성','실행 이력 및 승인 확인','남은 실환경 단계 확인','명세 연결 확인']);
  assert.equal(rows[0].bindings, '');
  assert.equal(rows[2].bindings, 'test-synthetic');
  assert.equal(rows[2].scope, 'fixture');
  assert.equal(rows[3].id, 'retired');
  assert.ok(rows.every(r => r.item === 'automation-1'));
});

test('a report rejects mixed cycles, mismatched specifications and ambiguous IDs', () => {
  const {cycle,work,spec} = sample();
  assert.throws(() => automationRows(cycle,{...work,run_id:'old'},spec), /Mixed/);
  assert.throws(() => automationRows(cycle,work,{...spec,specification_digest:'old'}), /Mixed/);
  spec.cases.push(spec.cases[0]);
  assert.throws(() => automationRows(cycle,work,spec), /Duplicate/);
});

test('spreadsheet export protects formula-like fields and quotes Korean text', () => {
  const text = csv([{item:'=123',goal:'검색, "범위"\n확인',next:'  +1'}]);
  assert.ok(text.startsWith('\uFEFF'));
  assert.ok(text.includes('"\'=123"'));
  assert.ok(text.includes('"검색, ""범위""\n확인"'));
  assert.ok(text.includes('"\'  +1"'));
});

test('source return fixtures only read synthetic editor and workbench data',()=>{
  const {bindings}=JSON.parse(readFileSync('qc/bindings.json','utf8'));
  for(const [screen,kind,variant] of [
    ['fragments-profile-editor','EDITOR','permission_missing'],
    ['fragments-profile-editor','EDITOR','unprepared'],
    ['setup-workbench','WORKBENCH','unprepared']
  ]){
    const id=screen+'-01-'+variant;
    const matches=bindings.filter(b=>b.case_ids.includes(id));
    assert.equal(matches.length,1);
    const [binding]=matches;
    assert.deepEqual(binding.case_ids,[id]);
    assert.equal(binding.evidence_scope,'fixture');
    assert.deepEqual(binding.command,['node','scripts/scenario/verify-source-return.mjs',kind,variant]);
    for(const flag of ['needs_db','db_writes','paid_ai','external_writes'])assert.equal(binding[flag],false);
  }
});

test('preset checks isolate access, preparation, cancellation, stale reviews and response loss on each screen', () => {
  const {bindings} = JSON.parse(readFileSync('qc/bindings.json','utf8'));
  for (const [flow, kind] of [['01','PROFILE'],['02','TEAM']]) {
    for (const variant of ['ready','cancel','failure','recovery','permission_missing','unprepared']) {
      const id = 'fragments-nl2sql-presets-' + flow + '-' + variant;
      const matches = bindings.filter(b => b.case_ids.includes(id));
      assert.equal(matches.length, 1);
      const [binding] = matches;
      assert.deepEqual(binding.case_ids, [id]);
      assert.equal(binding.evidence_scope, 'fixture');
      assert.deepEqual(binding.command,['node','scripts/scenario/verify-preset-review.mjs',kind,variant]);
      for (const flag of ['needs_db','db_writes','paid_ai','external_writes']) assert.equal(binding[flag], false);
    }
  }
});
