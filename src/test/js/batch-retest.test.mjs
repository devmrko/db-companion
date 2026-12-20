import test from 'node:test';
import assert from 'node:assert/strict';
import {batchSource,retestSummary,runRetests} from '../../main/resources/static/js/batch-retest.mjs';
import {trial} from '../../../scripts/scenario/batch-retest-fixture.mjs';

const source=detail=>batchSource(detail,'QC_LAB','QC_PROFILE');
function suite(){
  const responses=structuredClone(trial()),events=[];
  const item={id:'Q1',state:'waiting',source:source(responses.detail)};
  const options={scopeConfirmed:true,dataset:'V1',changed(){},stopped:()=>false,
    api:async path=>{events.push(path);return responses.archive;},
    post:async (path,args)=>{events.push([path,args]);return responses[path];},
    approve:async step=>{events.push(step);return true;}};
  return {responses,item,options,events};
}

test('one saved query per selected profile, excluding duplicate IDs and unexecuted revisions',()=>{
  const {detail}=trial();
  const prior=detail.attempts[0],newer={...prior,id:'later',capturedAt:'2026-01-02T00:00:00Z'};
  detail.attempts.push(newer);
  assert.equal(source(detail).attempt,newer);
  assert.equal(batchSource(detail,'QC_LAB','OTHER'),null);
  detail.attempts.push(newer);
  assert.equal(source(detail).attempt,prior);
  detail.attempts=[{...newer,conditions:JSON.stringify({...JSON.parse(newer.conditions),ontologyRevision:'BEFORE'})}];
  assert.equal(source(detail),null);
  for(const snapshotKind of ['MANUAL','BATCH_USER_SELECTED']){
    detail.attempts=[{...prior,snapshotKind}];
    assert.equal(source(detail),null);
  }
});

test('count regressions separately, exclude incomplete pairs and use only previous mismatches as denominator',()=>{
  const pair=(a,b)=>({state:'compared',result:{sides:[{verdict:a},{verdict:b}]}});
  const ok='MATCH',bad='MISMATCH';
  const items=[pair(bad,ok),pair(bad,bad),pair(ok,bad),pair(ok,ok),pair('UNVERIFIED',ok),
    ...['running','waiting','failed','skipped','stopped','UNVERIFIED'].map(state=>({state}))];
  assert.deepEqual(retestSummary(items),{compared:4,wrong:2,improved:1,regressed:1,remaining:2,excluded:5,rate:50});
  assert.equal(retestSummary([pair(ok,bad)]).rate,null);
  assert.equal(retestSummary([pair(bad,bad)]).rate,0);
});

test('empty, excessive, duplicate and unconfirmed selections never start',async()=>{
  const {item,options,events}=suite();
  for(const items of [[],[item,item],Array.from({length:21},(_,i)=>({id:String(i),state:'stopped'})),[{...item,id:'Q2'}]]){
    await assert.rejects(runRetests(items,options));
  }
  await assert.rejects(runRetests([item],{...options,scopeConfirmed:false}));
  await assert.rejects(runRetests([item],{...options,dataset:' '}));
  assert.deepEqual(events,[]);
});

test('only the original question is sent, then independent consent before execution, no replay',async()=>{
  const {item,options,events}=suite();
  await runRetests([item],options);
  await runRetests([item],options);
  assert.equal(item.result.change,'improved');
  assert.deepEqual(events,['/ai-executions/results/detail?id=saved-Q1',
    ['preview',{action:'SQL',question:'합성 건수 Q1',useOntology:false,evidenceHash:null,glossary:null}],
    'generate',['generate',{token:'send-Q1',consent:true}],['execute/preview',{resultId:'new-Q1'}],
    'execute',['execute',{token:'read-Q1',consent:true}]]);
});

test('skipping cancels only the current token at either consent gate',async()=>{
  for(const gate of ['generate','execute']){
    const {item,options,events}=suite();
    await runRetests([item],{...options,approve:async step=>step!==gate});
    assert.equal(item.state,'skipped');
    assert.deepEqual(events.at(-1),['cancel',{token:gate==='generate'?'send-Q1':'read-Q1'}]);
    assert.ok(!events.some(event=>event[0]===gate));
  }
});

test('truncated archives, missing answers, profile drift or missing preview text cannot trigger generation',async()=>{
  for(const mutate of [s=>s.archive.data.truncated=true,s=>s.detail.parent.expected='',
      s=>s.preview.preview.profile.version='d'.repeat(64),s=>s.preview.preview.source='']){
    const {item,options,responses,events}=suite();
    mutate(responses);
    await runRetests([item],options);
    assert.equal(item.state,'UNVERIFIED');
    assert.ok(!events.includes('generate'));
  }
});

test('prior confirmations cannot be silently dropped when generating from the question alone',async()=>{
  const {item,options,responses,events}=suite();
  const attempt=responses.detail.attempts[0];
  attempt.conditions=JSON.stringify({...JSON.parse(attempt.conditions),confirmationQuestion:'어떤 기간인가요?'});
  item.source=source(responses.detail);
  await runRetests([item],options);
  assert.equal(item.reason,'filters');
  assert.deepEqual(events,[]);
});

test('a stop during preview cancels the token, never opening the approval',async()=>{
  const {item,options,events}=suite();
  await runRetests([item],{...options,stopped:()=>events.length>=2});
  assert.equal(item.state,'stopped');
  assert.deepEqual(events.at(-1),['cancel',{token:'send-Q1'}]);
  assert.ok(!events.includes('generate'));
});

test('changed SQL, result hash or lost response stops subsequent questions without retry',async()=>{
  for(const mutate of [s=>s['execute/preview'].sql='SELECT 1 FROM DUAL',s=>s.execute.data.hash='d'.repeat(64),
      s=>s.generate=null]){
    const {item,options,responses,events}=suite();
    mutate(responses);
    const next={id:'Q2',state:'waiting',source:source(trial({id:'Q2',question:'다음'}).detail)};
    await assert.rejects(runRetests([item,next],options));
    assert.equal(item.state,'UNVERIFIED');
    assert.equal(next.state,'stopped');
    assert.equal(events.filter(event=>event[0]==='generate').length,1);
    assert.equal(retestSummary([item,next]).compared,0);
  }
});

test('known generation and execution failures never count as regressions',async()=>{
  for(const operation of ['generate','execute']){
    const {item,options,responses}=suite();
    responses[operation]={error:'fixture'};
    await runRetests([item],options);
    assert.equal(item.state,'failed');
    assert.equal(retestSummary([item]).regressed,0);
  }
});
