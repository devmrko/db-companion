import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {assistantApi,profileLabel,assistantPost,tokenValue,adminRemedy,assistantError} from '../../main/resources/static/js/ai-assistant.mjs';
test('redirected login and non-JSON errors preserve an actionable status',async t=>{
  const fetch=t.mock.method(globalThis,'fetch');
  for(const [status,redirected] of [[200,true],[401,false],[403,false]]){
    fetch.mock.mockImplementationOnce(async()=>({status,redirected,headers:new Headers()}));
    await assert.rejects(assistantApi('/local-test'),{status:redirected?401:status});
  }
});
test('400 conversation diagnostics survive both legacy codes and structured tool errors',()=>{
  const legacy=assistantError({error:'Failed',diagnostic:'CONVERSATION_ARGUMENT'},400);
  assert.deepEqual(legacy.diagnostic,{code:'CONVERSATION_ARGUMENT'});
  const diagnostic={code:'CONVERSATION_ARGUMENT',tool:'workspace.glossaryList',requestId:'request-1'};
  assert.deepEqual(assistantError({error:'Failed',diagnostic},400).diagnostic,diagnostic);
});
test('RDF owner prerequisite error gives the fixed owner grants only in RDF operations',()=>{
  const error={error:'ORA-20004: Check RDF owner creation privileges before setup.'};
  const guidance=adminRemedy(error,503,'/ontology/native/install','APP_TEST');
  assert.match(guidance,/CREATE TRIGGER, CREATE TYPE TO "APP_TEST"/);assert.doesNotMatch(guidance,/ANY|DBA/);
  assert.equal(adminRemedy(error,503,'/other','APP_TEST'),'');
  assert.equal(adminRemedy(error,503,'/ontology/native/install',''),'');
});
test('token entry distinguishes inheritance from positive integer output limits',()=>{
  assert.equal(tokenValue(''),null);assert.equal(tokenValue(' 4096 '),4096);
  for(const value of ['0','-1','1.5','1e4','NaN','2147483648','3;DROP'])assert.throws(()=>tokenValue(value));
});
test('profile persistence requires separate explicit consent and does not run AI',()=>{
  const code=fs.readFileSync('src/main/resources/static/js/ai-assistant.mjs','utf8');
  assert.match(code,/persistent&&\(maxTokens===null\|\|!consent\)/);
  assert.match(code,/version:tokens.version/);assert.match(code,/tokens-reset/);
  assert.doesNotMatch(code,/innerHTML|localStorage|sessionStorage|\/generate/);
});
import {explanationRequest,explanationPreviewRequest} from '../../main/resources/static/js/function-explain.mjs';
test('business context is reviewed separately and never part of the execution request',()=>{
  assert.deepEqual(explanationPreviewRequest('APP','F'),{schema:'APP',reference:'F',businessContext:''});
  assert.equal(explanationPreviewRequest('APP','F','<script>context').businessContext,'<script>context');
  const code=fs.readFileSync('src/main/resources/static/js/function-explain.mjs','utf8');
  assert.match(code,/get\('context'\).addEventListener\('input'.*preview=null.*get\('consent'\).checked=false/);
  assert.match(code,/if\(refining\).*get\('refined'\).textContent=result.text/);
  assert.match(code,/get\('context'\).value=''/);
  assert.match(code,/get\('context'\).disabled=busy/);
});
test('explanation sends only explicit consent and a one-use token, not editable source or action',()=>{
  assert.deepEqual(explanationRequest({token:'one-use',source:'private',profile:'OTHER',action:'runsql'},true),{token:'one-use',consent:true});
  assert.equal(explanationRequest({token:'one-use'},'true').consent,false);
});
test('profile labels handle default models and preserve exact database text',()=>{
  assert.equal(profileLabel({name:'A<>',provider:'oci',model:null}),'A<> · oci');
  assert.equal(profileLabel({name:'A',provider:'oci',model:'model'}),'A · oci / model');
});
test('POST helper keeps source out of URLs and includes CSRF header',()=>{
  const options=assistantPost({dataset:{csrfHeader:'X-CSRF-TOKEN'},value:'test'},{schema:'APP',reference:'F'});
  assert.equal(options.method,'POST');assert.equal(options.headers['X-CSRF-TOKEN'],'test');assert.deepEqual(JSON.parse(options.body),{schema:'APP',reference:'F'});
});
test('modal uses plaintext and explicit click consent with no retry or browser persistence',()=>{
  const code=fs.readFileSync('src/main/resources/static/js/function-explain.mjs','utf8');
  assert.match(code,/textContent=result.text/);assert.match(code,/running=true;spent=true/);assert.match(code,/!get\('consent'\).checked/);assert.match(code,/dialog.addEventListener\('cancel'/);
  assert.doesNotMatch(code,/innerHTML|eval\(|localStorage|sessionStorage|setInterval|setTimeout/);
  assert.match(code,/get\('source-details'\)/);
});
test('assistant translations are complete and preserve placeholder arguments',()=>{
  for(const [key,values]of Object.entries(JSON.parse(fs.readFileSync('tools/i18n/feature-assistant.json','utf8')))){
    assert.equal(values.length,4,key);const args=v=>[...new Set(v.match(/\{\d+\}/g)||[])].sort();
    values.forEach((value,i)=>{assert.ok(value.trim());assert.deepEqual(args(value),args(values[0]));if(i)assert.doesNotMatch(value,/[가-힣]/u);});
  }
});
test('only document-analysis validation errors retain the bounded untrusted reply',()=>{
  const payload={error:'Rejected JSON',rawResponse:'<script>untrusted text</script>'};
  const own=assistantError(payload,422,'/business-glossary/document/analyze');
  assert.equal(own.rawResponse,payload.rawResponse);
  assert.equal(own.message,'Rejected JSON');
  assert.equal(assistantError(payload,422,'/other').rawResponse,undefined);
  assert.equal(assistantError(payload,503,'/business-glossary/document/analyze').rawResponse,undefined);
  assert.equal(assistantError({...payload,rawResponse:'x'.repeat(2000001)},422,'/business-glossary/document/analyze').rawResponse,undefined);
});
