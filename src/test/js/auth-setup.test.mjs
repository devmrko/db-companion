import test from 'node:test';
import assert from 'node:assert/strict';
import {credentialKind,needsSecret,isPrincipal,iamExample} from '../../main/resources/static/js/auth-setup.mjs';
import {ready} from '../../main/resources/static/js/local-object-creation.mjs';
import fs from 'node:fs';
test('authentication must be selected and secret requirements follow the method',()=>{
 assert.equal(credentialKind(''),null);assert.equal(credentialKind('BASIC'),'CREDENTIAL');
 for(const kind of ['CREDENTIAL','OCI_CREDENTIAL','VECTOR_TOKEN','VECTOR_OCI']){assert(needsSecret(kind));assert(!ready({},true,false,false,'',kind));assert(ready({},true,false,false,'synthetic',kind));assert.equal(credentialKind(kind==='CREDENTIAL'?'BASIC':kind),kind);}
 for(const kind of ['RP_DATABASE','RP_USER']){assert(isPrincipal(kind));assert(!needsSecret(kind));assert(ready({},true,false,false,'',kind));assert(!ready({},true,false,true,'',kind));}
});
test('IAM examples distinguish resource identities from user groups and use explicit placeholders',()=>{
 assert.match(iamExample('RP_DATABASE'),/dynamic-group.*<DOMAIN_NAME>/);assert.match(iamExample('RP_USER'),/<ADB_OCID>/);
 assert.match(iamExample('OCI_CREDENTIAL'),/Allow group/);assert.doesNotMatch(iamExample('OCI_CREDENTIAL'),/dynamic-group|in tenancy|manage/);
});
test('authentication copy is translated and secret fields stay out of public preview input',()=>{
 const labels=JSON.parse(fs.readFileSync(new URL('../../../tools/i18n/feature-auth-setup.json',import.meta.url)));
 for(const [key,values]of Object.entries(labels)){assert.equal(values.length,4,key);assert(values.every(v=>v.trim()),key);}
 const js=fs.readFileSync(new URL('../../main/resources/static/js/auth-setup.mjs',import.meta.url),'utf8');assert.doesNotMatch(js,/localStorage|sessionStorage|innerHTML|\bfetch\(/);
});
