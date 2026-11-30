import test from 'node:test';
import assert from 'node:assert/strict';
import {principalSetupInput} from '../../main/resources/static/js/resource-principal-setup.mjs';

test('Resource Principal setup separates ADMIN execution scope from target user and needs no secret',()=>{
 assert.equal(principalSetupInput('RP_USER',''),null);
 assert.equal(principalSetupInput('CREDENTIAL','SAMPLE_APP'),null);
 assert.deepEqual(principalSetupInput('RP_USER','SAMPLE_APP'),{schema:'ADMIN',kind:'RP_USER',name:'OCI$RESOURCE_PRINCIPAL',username:'SAMPLE_APP',body:''});
 assert.deepEqual(principalSetupInput('RP_DATABASE','SAMPLE_APP'),{schema:'ADMIN',kind:'RP_DATABASE',name:'OCI$RESOURCE_PRINCIPAL',username:'ADMIN',body:''});
});
