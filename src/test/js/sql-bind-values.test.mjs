import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bindRows,bindStatus} from '../../main/resources/static/js/sql-bind-values.mjs';

test('bind rows preserve captured zero and text but never present uncaptured values as evidence',()=>{
  assert.deepEqual(bindRows({items:[
    {name:':prompt',position:1,dataType:'CLOB',captured:false,hasValue:false,value:'not evidence'},
    {name:':n',position:0,dataType:'NUMBER',captured:true,hasValue:true,value:0,lastCaptured:'2026-12-01 16:00:00 +09:00'},
    {name:'<script>',captured:'YES',hasValue:true,value:'<img onerror=x>'},
    {name:':null',captured:true,hasValue:false,value:null,displayLastCaptured:'2026-12-01 16:01:00 +09:00',lastCaptured:'2026-12-01 07:01:00'}
  ]}),[
    [':prompt',1,'CLOB','미수집','—','값 미수집'],
    [':n',0,'NUMBER','수집됨','2026-12-01 16:00:00 +09:00', '0'],
    ['<script>','—','—','수집됨','—','<img onerror=x>'],
    [':null','—','—','수집됨','2026-12-01 16:01:00 +09:00','값 미제공(NULL 여부 미확정)']
  ]);
});
test('capture absence, unavailable access and incomplete lookup remain distinct',()=>{
  assert.match(bindStatus('NOT_CAPTURED'),/값이 수집되지/);
  assert.match(bindStatus('NOT_FOUND'),/없었다는 뜻은 아닙니다/);
  assert.match(bindStatus('UNAVAILABLE'),/조회할 수 없습니다/);
  assert.match(bindStatus('UNCONFIRMED'),/확인하지 못했습니다/);
  assert.deepEqual(bindRows(null),[]);
});
test('unknown or missing capture flags never imply NO or expose an unconfirmed value',()=>{
  for(const captured of ['UNKNOWN',null,undefined,'']) {
    const row=bindRows({items:[{name:':x',captured,hasValue:true,value:'unconfirmed'}]})[0];
    assert.equal(row[3],'확인불가');
    assert.equal(row[5],'값 확인불가');
  }
  const no=bindRows({items:[{name:':x',captured:'NO',hasValue:true,value:'not captured'}]})[0];
  assert.equal(no[3],'미수집');assert.equal(no[5],'값 미수집');
});
test('bind UI is text-only, reset between requests and makes no execution or proximity correlation',()=>{
  const script=readFileSync('src/main/resources/static/js/sql-bind-values.mjs','utf8');
  const history=readFileSync('src/main/resources/static/js/execution-history.mjs','utf8');
  assert.ok(script.includes('cell.textContent = String(value)'));
  assert.ok(!/innerHTML|insertAdjacentHTML|fetch\(|setInterval/.test(script));
  assert.ok(history.includes('renderBindValues(cursorBinds,null)'));
  assert.ok(history.includes('renderBindValues(cursorBinds, data.binds)'));
});
