import test from 'node:test';
import assert from 'node:assert/strict';
import {profileReturnPath,setupLink,callbackSignatureReady,managedCallbackReady,mountSetupReturn,mountGlossarySetupReturn} from '../../main/resources/static/js/semantic-setup.mjs';

test('setup returns to the original profile and rejects foreign or unrelated destinations',()=>{
  const origin='https://app.example';
  assert.equal(profileReturnPath('/ai-profiles/detail?profile=QC',origin),'/ai-profiles/detail?profile=QC#semantic-context');
  for(const path of ['https://other.example/ai-profiles','//other.example/ai-profiles','javascript:alert(1)','/logout','/ai-profiles/other',''])assert.equal(profileReturnPath(path,origin),null);
  assert.equal(new URL(setupLink('/ai-profiles/detail?profile=QC',origin),origin).searchParams.get('returnTo'),'/ai-profiles/detail?profile=QC#semantic-context');
});
test('missing or partial managed callback cannot enable source creation',()=>{
  const ready={dictionary:'READY',text:'READY',function:'READY'};
  assert.equal(managedCallbackReady(ready),true);
  for(const key of Object.keys(ready))for(const state of ['MISSING','UNKNOWN','LEGACY','INVALID','CONFLICT'])assert.equal(managedCallbackReady({...ready,[key]:state}),false);
  assert.equal(managedCallbackReady(null),false);
});
test('callback candidates require a valid object and exact unambiguous CLOB input/output',()=>{
  const valid={definition:{member:null},objects:[{type:'FUNCTION',status:'VALID'}],arguments:[{subprogramId:1,position:0,type:'CLOB',direction:'OUT'},{subprogramId:1,position:1,type:'CLOB',direction:'IN'}]};
  assert.equal(callbackSignatureReady([valid]),true);
  assert.equal(callbackSignatureReady([]),false);
  assert.equal(callbackSignatureReady([{...valid,objects:[{type:'FUNCTION',status:'INVALID'}]}]),false);
  assert.equal(callbackSignatureReady([{...valid,arguments:[...valid.arguments,{subprogramId:2,position:0,type:'CLOB'}]}]),false);
  assert.equal(callbackSignatureReady([{...valid,arguments:[valid.arguments[0],{...valid.arguments[1],type:'VARCHAR2'}]}]),false);
  assert.equal(callbackSignatureReady([{...valid,arguments:[valid.arguments[0],{...valid.arguments[1],direction:'IN/OUT'}]}]),false);
  assert.equal(callbackSignatureReady([{...valid,definition:{member:'CALLBACK'},objects:[{type:'PACKAGE',status:'VALID'}]}]),false);
  assert.equal(callbackSignatureReady([{...valid,definition:{member:'CALLBACK'},objects:[{type:'PACKAGE',status:'VALID'},{type:'PACKAGE BODY',status:'VALID'}]}]),true);
});
test('missing glossary round trip preserves the profile through both prerequisite screens',()=>{
  const location={origin:'https://app.example',search:'?returnTo='+encodeURIComponent('/ai-profiles/detail?profile=QC')};
  const nodes={'[data-gf-return]':{hidden:true},'[data-gf-prepare]':{}};
  mountSetupReturn({querySelector:s=>nodes[s]},location);
  assert.equal(nodes['[data-gf-return]'].hidden,false);
  const glossaryLocation=new URL(nodes['[data-gf-prepare]'].href,location.origin);
  const back={hidden:true},panel={open:false};
  mountGlossarySetupReturn({querySelector:s=>s==='[data-glossary-setup-return]'?back:panel},glossaryLocation);
  assert.equal(panel.open,true);assert.equal(back.hidden,false);
  const callbackLocation=new URL(back.href,location.origin);
  assert.equal(callbackLocation.pathname,'/db/functions/glossary-search');
  assert.equal(callbackLocation.searchParams.get('returnTo'),'/ai-profiles/detail?profile=QC#semantic-context');
});
