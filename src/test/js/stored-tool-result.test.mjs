import test from 'node:test';
import assert from 'node:assert/strict';
import {storedToolRows} from '../../main/resources/static/js/stored-tool-result.mjs';
test('stored native result preserves exact large numbers, nulls and literal HTML',()=>{
 const value=storedToolRows('{"status":"success","result":"[{\\"COUNT\\":9007199254740993,\\"OPTIONAL\\":null,\\"TEXT\\":\\"<b>x</b>\\"}]"}');
 assert.deepEqual(value.columns,['COUNT','OPTIONAL','TEXT']);
 assert.deepEqual(value.rows[0].map(x=>x.value),['9007199254740993',null,'<b>x</b>']);
});
test('native SQL extra encoding is decoded only when it yields structured JSON',()=>{
 const row='[{"REGION":"EU","ROW_COUNT":5}]';
 const encoded=JSON.stringify({status:'success',result:JSON.stringify(row).slice(1,-1)});
 assert.equal(storedToolRows(encoded).rows[0][0].value,'EU');
 for(const text of ['plain text','{"result":"not JSON"}','[{"x":1,"x":2}]','[{"nested":{"x":1}}]'])assert.equal(storedToolRows(text),null);
});
test('large result previews keep 200 rows and indicate omitted rows',()=>{
 const value=storedToolRows(JSON.stringify(Array.from({length:201},(_,x)=>({x}))));
 assert.equal(value.rows.length,200);assert.equal(value.truncated,true);
 assert.equal(storedToolRows('[]').rows.length,0);
 const sparse=storedToolRows('[{"A":null},{"B":2}]');
 assert.deepEqual(sparse.rows[0].map(x=>x.value),[null,'—']);
});
