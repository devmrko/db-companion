import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {compareAccess,describeAccess} from '../../main/resources/static/js/access-comparison.mjs';
import {compareClientSummaries} from '../../main/resources/static/js/business-baseline.mjs';
import {externalState} from '../../main/resources/static/js/workbench-sequence.mjs';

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

function payroll(){
  const route='LAB_ROUTE',tool='read_payroll';
  const criteria={route,tool,scopes:['개발','영업'],columns:['급여','계좌'],sumColumn:'급여',cases:[
    {id:'TEAM_A',counts:{개발:3,영업:0},masked:{급여:3,계좌:3},total:null},
    {id:'AUDITOR',counts:{개발:3,영업:1},masked:{급여:0,계좌:4},total:0},
    {id:'BLOCKED',denied:true,http:403}
  ]};
  const input={version:2,source:'EXTERNAL_SUMMARY',route,tool,sumColumn:'급여',checkedAt:'2026-01-01T00:00:00Z',results:[
    {id:'BLOCKED',status:'DENIED',http:403},
    {id:'AUDITOR',status:'RETURNED',counts:{영업:1,개발:3},other:0,masked:{급여:0,계좌:4},total:0,uniqueKeys:true,identityMatch:true},
    {id:'TEAM_A',status:'RETURNED',counts:{영업:0,개발:3},other:0,masked:{급여:3,계좌:3},total:null,uniqueKeys:true,identityMatch:true}
  ]};
  return {input,criteria};
}
test('custom expectations are independent of the observed summary and preserve alias order',()=>{
  const {input,criteria}=payroll();
  assert.throws(()=>compareAccess(input));
  const report=compareAccess(input,criteria);
  assert.deepEqual(report.comparisons.map(c=>c.expected.id),['TEAM_A','AUDITOR','BLOCKED']);
  assert.deepEqual(report.comparisons.map(c=>c.state),Array(3).fill('MATCH'));
  criteria.cases[1].total=20;
  assert.equal(report.comparisons[1].expected.total,0);
  assert.deepEqual(compareAccess(input,criteria).comparisons[1].issues,['amount']);
  input.results[2].identityMatch=false;input.results[2].uniqueKeys=false;input.results[2].other=1;
  input.results[2].total=5;
  assert.deepEqual(compareAccess(input,criteria).comparisons[0].issues,['identity','duplicates','scope','amount']);
});
test('version 2 matches exact denial codes and distinguishes failure from denial',()=>{
  const {input,criteria}=payroll();
  const denied=()=>compareAccess(input,criteria).comparisons[2];
  input.results[0].http=401;
  assert.deepEqual(denied().issues,['httpMismatch']);
  criteria.cases[2].http=0;
  assert.equal(denied().state,'MATCH');
  input.results[0]={id:'BLOCKED',status:'ERROR'};
  assert.equal(denied().state,'UNVERIFIED');
});
test('MCP authentication denial is opt-in and distinct from HTTP denial in both comparison views',()=>{
  const {input,criteria}=payroll();
  const rpc={id:'BLOCKED',status:'DENIED',rpcCode:-32001};
  const original=structuredClone(input);
  input.results[0]=rpc;
  const result=()=>compareAccess(input,criteria).comparisons[2];
  for(const http of [0,401,403]){
    criteria.cases[2].http=http;
    assert.equal(result().state,'MISMATCH');
  }
  criteria.cases[2]={id:'BLOCKED',denied:true,rpcCode:-32001};
  assert.equal(result().state,'MATCH');
  assert.match(describeAccess(result().expected,criteria),/JSON-RPC -32001/);
  assert.match(describeAccess(result().actual,criteria),/JSON-RPC -32001/);
  const [before,after]=compareClientSummaries([original,input],criteria)[2].observations;
  assert.deepEqual([before.state,after.state],['MISMATCH','MATCH']);
  assert.match(describeAccess(before.actual,criteria),/HTTP 403/);
  input.results[0]={id:'BLOCKED',status:'ERROR'};
  assert.equal(result().state,'UNVERIFIED');
});
test('RPC denial rejects ambiguous evidence, unexpected errors and version 1 input',()=>{
  const {input,criteria}=payroll();
  const denied={id:'BLOCKED',status:'DENIED',rpcCode:-32001};
  for(const patch of [{http:200},{http:403},{rpcCode:-32002},{rpcCode:'-32001'},{message:'private'},{rows:[]}]){
    input.results[0]={...denied,...patch};
    assert.throws(()=>compareAccess(input,criteria));
  }
  input.results[0]=denied;
  for(const patch of [{http:0,rpcCode:-32001},{rpcCode:-32002}]){
    criteria.cases[2]={id:'BLOCKED',denied:true,...patch};
    assert.throws(()=>compareAccess(input,criteria));
  }
  const old=summary();
  old.results=[{...denied,id:'ANONYMOUS'}];
  assert.throws(()=>compareAccess(old));
});
test('version 2 checks visible signed sums only for the selected column and permits counts alone',()=>{
  const {input,criteria}=payroll();
  const compare=()=>compareAccess(input,criteria);
  input.results[1].total=criteria.cases[1].total=-100;
  assert.equal(compare().comparisons[1].state,'MATCH');
  input.sumColumn='계좌';
  assert.throws(compare);
  delete input.sumColumn;
  criteria.sumColumn='';
  criteria.columns=[];
  for(const row of [...input.results,...criteria.cases]){
    if(!row.counts)continue;
    delete row.total;row.masked={};
  }
  assert.equal(compare().comparisons[1].state,'MATCH');
  input.results[1].counts.기타=0;
  assert.throws(compare);
});
test('reject malformed criteria, mismatched targets, unregistered users and extra evidence fields',()=>{
  const {input,criteria}=payroll();
  for(const change of [{scopes:['A','A']},{scopes:['A']},{tool:'other'},{route:'other'},
    {cases:[]},{cases:[...criteria.cases,criteria.cases[0]]},{cases:[{id:'BAD USER',denied:true}]},
    {cases:Array.from({length:33},(_,i)=>({id:'U'+i,denied:true}))}]){
    assert.throws(()=>compareAccess(input,{...criteria,...change}));
  }
  for(const patch of [{masked:{급여:4,계좌:0}},{total:0},{counts:{개발:0.5,영업:0}},{masked:-1},{total:'3'},{subject:'raw'}]){
    const copy=structuredClone(criteria);Object.assign(copy.cases[0],patch);
    assert.throws(()=>compareAccess(input,copy));
  }
  for(const change of [{results:[{id:'X',status:'ERROR'}]},{results:[{id:'BLOCKED',status:'DENIED',http:500}]},
    {results:[{...input.results[1],rows:[]}]},{checkedAt:'2026-02-31T00:00:00Z'},{token:'secret'},{criteria}]){
    assert.throws(()=>compareAccess({...input,...change},criteria));
  }
});
test('workflow requires every configured case and excludes stale, missing, failed or example evidence',()=>{
  const {input,criteria}=payroll();
  const time=Date.parse(input.checkedAt);
  const state=()=>externalState(compareAccess(input,criteria),time,time,criteria.cases.length);
  assert.equal(state(),'matched');
  assert.equal(externalState(compareAccess(input,criteria),time,time),'pending');
  input.source='EXAMPLE';assert.equal(state(),'pending');
  input.source='EXTERNAL_SUMMARY';input.checkedAt='2025-01-01T00:00:00Z';assert.equal(state(),'pending');
  input.checkedAt=new Date(time).toISOString();
  input.results[0]={id:'BLOCKED',status:'ERROR'};assert.equal(state(),'pending');
  input.results[0]={...input.results[1],id:'BLOCKED'};assert.equal(state(),'mismatch');
  input.results.shift();assert.equal(state(),'pending');
  assert.equal(externalState({source:input.source,checkedAt:input.checkedAt,comparisons:[]},time,time,0),'pending');
});
test('paired client summaries use the same independent criteria on both sides',()=>{
  const {input,criteria}=payroll();
  const changed=structuredClone(input);changed.results[1].total=10;
  const rows=compareClientSummaries([input,changed],criteria);
  assert.deepEqual(rows[1].observations.map(o=>o.state),['MATCH','MISMATCH']);
  assert.throws(()=>compareClientSummaries([input,{...changed,tool:'unrelated'}],criteria));
});
test('the downloadable inventory example works as a dry run only',()=>{
  const input=JSON.parse(readFileSync(sample+'stock-summary.json','utf8'));
  const criteria={route:'LAB',tool:'list_stock',scopes:['동부','서부','중부'],columns:['원가'],sumColumn:'',
    cases:[{id:'EAST_ONLY',counts:{동부:2,서부:0,중부:0},masked:{원가:2}},{id:'GUEST',denied:true,http:0}]};
  const report=compareAccess(input,criteria);
  assert.deepEqual(report.comparisons.map(c=>c.state),['MATCH','MATCH']);
  assert.equal(externalState(report,0,Date.now(),2),'pending');
});
