import test from 'node:test';
import assert from 'node:assert/strict';
import {cataloguePages,modelFormat,subscribedModelRegions} from '../../main/resources/static/js/oci-profile-picker.mjs';
test('catalogue pagination preserves exact choices and follows each cursor',async()=>{
 const calls=[];const rows=await cataloguePages(async q=>{calls.push(q);return q.page?{items:[{value:'B'}],nextPage:''}:{items:[{value:'A'}],nextPage:'next'};},{kind:'MODELS'});
 assert.deepEqual(rows,[{value:'A'},{value:'B'}]);assert.deepEqual(calls,[{kind:'MODELS',page:''},{kind:'MODELS',page:'next'}]);
});
test('failed and cyclic pages never become a complete empty catalogue',async()=>{
 await assert.rejects(cataloguePages(async()=>{throw new Error('denied');},{}),/denied/);
 await assert.rejects(cataloguePages(async()=>({items:[],nextPage:'again'}),{}));
});
test('OCI model OCID selection distinguishes Cohere from generic API format',()=>{assert.equal(modelFormat('Cohere'),'COHERE');assert.equal(modelFormat('Google'),'GENERIC');});
test('regions are the intersection of subscriptions and live model availability, never their union',()=>{
 const map=subscribedModelRegions([{value:'us-ashburn-1'},{value:'ap-seoul-1'}],[{value:'model-a',regions:['us-ashburn-1','us-chicago-1']}]);assert.deepEqual([...map.keys()],['us-ashburn-1']);assert.equal(map.get('us-ashburn-1')[0].value,'model-a');
});
test('aborted lookup never follows a late page even if transport ignores cancellation',async()=>{
 const controller=new AbortController();let calls=0;
 await assert.rejects(cataloguePages(async()=>{calls++;controller.abort();return {items:[{value:'stale'}],nextPage:'next'};},{},{signal:controller.signal}),{name:'AbortError'});
 assert.equal(calls,1);
});
test('already aborted lookup never calls the transport',async()=>{
 const controller=new AbortController();controller.abort();let calls=0;
 await assert.rejects(cataloguePages(async()=>{calls++;return {items:[]};},{},{signal:controller.signal}),{name:'AbortError'});
 assert.equal(calls,0);
});
