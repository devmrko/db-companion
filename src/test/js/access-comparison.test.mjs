import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {compareAccess} from '../../main/resources/static/js/access-comparison.mjs';

const sample='src/main/resources/static/examples/access/';
function summarize(data){
  const input=JSON.stringify(data);
  return JSON.parse(execFileSync(process.execPath,[sample+'summarize.mjs'],{input,encoding:'utf8'}));
}
const sampleData=()=>JSON.parse(readFileSync(sample+'example.json','utf8'));
const summary=()=>summarize(sampleData());
const states=data=>compareAccess(data).comparisons.map(c=>c.state);
test('external converter strips subjects and order IDs and leaves missing cases unverified',()=>{
  const input=summary();
  assert.equal(compareAccess(input).source,'EXAMPLE');
  assert.throws(()=>compareAccess({...input,source:'VERIFIED'}));
  assert.deepEqual(states(input),['MATCH','MATCH','UNVERIFIED','MATCH']);
  assert.doesNotMatch(JSON.stringify(input),/example-a|end_user|order_id|subject|A1/);
  input.results.push({...input.results[0],id:'BOTH',chw:5,total:3250000});
  assert.deepEqual(states(input),Array(4).fill('MATCH'));
});
test('identity mismatch, other plant, duplicate order and partial exposure fail independently',()=>{
  const data=sampleData(),[a,b]=data.checks;
  a.rows[1].order_id=a.rows[0].order_id;
  a.rows[2].end_user='other';
  b.rows[0].plant_code='OTHER';
  b.rows[2].estimated_loss_krw=0;
  const results=compareAccess(summarize(data)).comparisons;
  assert.deepEqual(results[0].issues,['identity','duplicates']);
  assert.deepEqual(results[1].issues,['scope','mask','amount']);
});
test('transport failure and malformed evidence do not establish denial or masking',()=>{
  const data=sampleData();
  data.checks[2].http=500;
  delete data.checks[1].rows[0].estimated_loss_krw;
  assert.deepEqual(states(summarize(data)),['MATCH','UNVERIFIED','UNVERIFIED','UNVERIFIED']);
  data.checks[2].http=200;
  assert.equal(states(summarize(data))[3],'MISMATCH');
});
test('reject unknown fields, duplicate cases, invalid counts, unsupported route and raw input',()=>{
  assert.throws(()=>compareAccess(sampleData()));
  for(const patch of [{masked:-1},{masked:6},{uls:'5'},{uniqueOrders:1},{id:'OTHER'},{total:1.1},{token:'synthetic'},{rows:[]}]){
    const data=summary();Object.assign(data.results[0],patch);assert.throws(()=>compareAccess(data));
  }
  const data=summary();
  assert.throws(()=>compareAccess({...data,route:'direct'}));
  assert.throws(()=>compareAccess({...data,tool:'other'}));
  assert.throws(()=>compareAccess({...data,results:[data.results[0],data.results[0]]}));
  assert.throws(()=>compareAccess({...data,results:[{id:'ANONYMOUS',status:'DENIED',http:500}]}));
});
