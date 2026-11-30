import test from 'node:test';
import assert from 'node:assert/strict';
import {choiceRows} from '../../main/resources/static/js/choice-input.mjs';
test('observed choices are distinct while an unfamiliar current value is preserved without certifying it',()=>{
 const rows=choiceRows('retained',['known','known','',null]);assert.equal(rows.length,2);assert.equal(rows[0].value,'retained');assert.equal(rows[0].observed,false);assert.equal(rows[1].value,'known');assert.equal(rows[1].observed,true);
 assert.deepEqual(choiceRows('known',['known']).map(row=>row.value),['known']);
});
