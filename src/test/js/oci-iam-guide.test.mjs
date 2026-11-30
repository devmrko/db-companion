import test from 'node:test';
import assert from 'node:assert/strict';
import {iamCliPlan} from '../../main/resources/static/js/oci-iam-guide.mjs';
const input={adb:'ocid1.autonomousdatabase.oc1.iad.example',compartment:'ocid1.compartment.oc1..example',group:'ocid1.dynamicgroup.oc1..example',name:'training-chat',region:'us-ashburn-1',adbRegion:'ap-seoul-1'};
test('embedding permission stays separate from chat and catalogue permissions',()=>{const p=iamCliPlan({...input,mode:'EMBED'});assert.match(p.statement,/use generative-ai-text-embedding/);assert.doesNotMatch(p.statement,/generative-ai-family|generative-ai-chat|generative-ai-model/);assert.match(p.commands,/verify current Memory Store state/);assert.doesNotMatch(p.commands,/send ONE small CHAT/);});
test('CLI policy scopes inference to one ADB without changing existing group membership',()=>{
 const p=iamCliPlan(input);assert.match(p.statement,/use generative-ai-chat in compartment id/);assert.ok(p.statement.endsWith("request.principal.id = '"+input.adb+"'"));assert.match(p.commands,/oci iam policy create/);assert.match(p.commands,/oci iam dynamic-group get/);assert.doesNotMatch(p.commands,/dynamic-group update|manage generative-ai|policy delete/);
});
test('every value interpolated into shell commands is validated',()=>{
 for(const key of Object.keys(input))assert.throws(()=>iamCliPlan({...input,[key]:"x'$(echo injected)"}));
});
test('catalogue guidance grants inspection only and returns to the selector without inference',()=>{
 const p=iamCliPlan({...input,mode:'CATALOG'});
 assert.match(p.statement,/to inspect generative-ai-model in compartment id/);
 assert.ok(p.statement.endsWith("request.principal.id = '"+input.adb+"'"));
 assert.match(p.commands,/reload the OCI catalogue/);assert.doesNotMatch(p.commands,/use generative-ai-chat|send ONE small CHAT|manage generative-ai/);
 assert.throws(()=>iamCliPlan({...input,mode:'ALL'}));
});
