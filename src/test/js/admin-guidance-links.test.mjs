import test from 'node:test';
import assert from 'node:assert/strict';
import {administrativeGuidanceChoices} from '../../main/resources/static/js/setup-workbench.mjs';
test('actual ADMIN service result supplies a clickable local setup link even without a workflow action',()=>{
 const choices=administrativeGuidanceChoices([{name:'admin.advice',result:JSON.stringify({privilegeStatus:'NOT_CHECKED',link:'/db/accounts#companion-grants'})}]);
 assert.equal(choices.length,1);assert.equal(choices[0].href,'/db/accounts#companion-grants');
});
test('untrusted tool text cannot introduce an external, script, unregistered or forged guidance link',()=>{
 for(const link of ['https://example.com','//example.com','javascript:alert(1)','/db/accounts#unexpected','/db/accounts#companion-grants?x=1'])assert.deepEqual(administrativeGuidanceChoices([{name:'admin.advice',result:JSON.stringify({link})}]),[]);
 assert.deepEqual(administrativeGuidanceChoices([{name:'profile.inspect',result:JSON.stringify({link:'/db/accounts#companion-grants'})},{name:'admin.advice',result:'not JSON'}]),[]);
});
