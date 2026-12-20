import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {renderAggregationReview} from '../../main/resources/static/js/aggregation-review.mjs';

test('dedicated execution preview uses the same review without executing or changing SQL',async()=>{
  const source=readFileSync('src/main/resources/static/js/select-ai-test.mjs','utf8');
  const body=source.split("get('execute').addEventListener('click',async()=>{")[1].split('\n  });')[0];
  const calls=[],items=[],nodes={'execution-sql':{},'execution-consent':{checked:true}};
  const latest={id:'test',confirmation:{conditions:[{value:'per device'}]}};
  const execution={token:'preview',resultId:latest.id,sql:'SELECT COUNT(*) FROM x',aggregationChecks:[
    {code:'COUNT_ROWS',expression:'COUNT(*)'},{code:'NO_EVIDENCE'},{code:'NO_GRAIN'}]};
  const doc={createElement:tag=>({tag})};
  const aggregationPanel={replaceChildren(){items.length=0;},append(n){items.push(n);}};
  const context={busy:false,remoteRunning:false,latest,execution:null,aggregationPanel,
    renderAggregationReview:(...args)=>renderAggregationReview(...args,doc),
    executionDialog:{showModal:()=>calls.push('review')},controls(){},get:key=>nodes[key],message(){},
    post:async path=>{calls.push(path);return execution;}};
  const open=vm.runInNewContext('(async()=>{'+body+'\n})',context);
  await open();
  assert.deepEqual(calls,['execute/preview','review']);
  assert.equal(nodes['execution-sql'].textContent,execution.sql);
  assert.equal(nodes['execution-consent'].checked,false);
  assert.match(items.map(i=>i.textContent).join(' '),/per device.*결과 행.*관계 미확인.*집계 기준 미확인/);
  execution.aggregationChecks=[];
  await open();assert.equal(items.length,0);assert.equal(aggregationPanel.hidden,true);
});
