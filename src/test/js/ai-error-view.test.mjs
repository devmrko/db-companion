import test from 'node:test';
import assert from 'node:assert/strict';
import {aiFailureSummary} from '../../main/resources/static/js/ai-error-view.mjs';
test('not-found guidance preserves uncertainty and does not repeat internal stack traces',()=>{
 const summary=aiFailureSummary({error:'ORA-20404 provider not found\nC##INTERNAL.PACKAGE line 42'});
 assert.match(summary,/모델|model/);assert.match(summary,/IAM/);assert.doesNotMatch(summary,/C##INTERNAL|line 42|권한 부족으로 확정/);
 assert.equal(aiFailureSummary({text:'success'}),'');
});
test('nested network ACL failure takes precedence over a wrapping provider error',()=>{
 const summary=aiFailureSummary({error:'ORA-20002 provider failure ORA-20000 ORA-24247 denied'});
 assert.match(summary,/ACL/);assert.match(summary,/ADMIN/);assert.match(summary,/IAM/);assert.doesNotMatch(summary,/ORA-20002/);
});
