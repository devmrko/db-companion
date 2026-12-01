import test from 'node:test';
import assert from 'node:assert/strict';
import {trackableRequest,createRequestTracker,installRequestTiming} from '../../main/resources/static/js/request-elapsed.mjs';

const base='https://example.test/ai-test';
test('request scope excludes assets, polling, downloads and other origins without inspecting payloads',()=>{
 for(const url of ['/ai-test/showsql','/business-glossary/documents/preview','/db/accounts/targets',new Request(base+'/options')])assert.equal(trackableRequest(url,base),true);
 for(const url of [undefined,'/ai-test/progress?now=1','/app/feature-access','/js/common.js','/css/common.css','/i18n/messages.js','/webjars/bootstrap.css','/icons.svg','/data/export','/data/result.csv','https://other.test/ai-test','javascript:alert(1)'])assert.equal(trackableRequest(url,base),false,String(url));
});
test('concurrent requests keep oldest elapsed time and idempotent completion survives reset',()=>{
 let now=10;const state=createRequestTracker({now:()=>now});const first=state.begin();now=110;const second=state.begin();now=260;
 assert.deepEqual(state.snapshot(),{count:2,elapsedMillis:250});first();first();assert.deepEqual(state.snapshot(),{count:1,elapsedMillis:150});state.reset();second();assert.deepEqual(state.snapshot(),{count:0,elapsedMillis:0});
 assert.doesNotThrow(()=>createRequestTracker({changed(){throw new Error('render');}}).begin()());
});
function fixture(fetch){
 class Events{listeners=new Map();addEventListener(k,v){const a=this.listeners.get(k)||[];a.push(v);this.listeners.set(k,a);}removeEventListener(k,v){this.listeners.set(k,(this.listeners.get(k)||[]).filter(x=>x!==v));}dispatch(k,value={}){for(const fn of this.listeners.get(k)||[])fn(value);}}
 class Node extends Events{dataset={};hidden=false;attributes={};children=[];textContent='';append(...nodes){this.children.push(...nodes);for(const node of nodes)node.parentElement=this;}setAttribute(k,v){this.attributes[k]=v;}hasAttribute(k){return Object.hasOwn(this.attributes,k);}remove(){this.removed=true;}}
 class Xhr extends Events{open(method,url){this.url=url;}send(){if(this.fail)throw this.fail;}finish(){this.dispatch('loadend');}}
 const doc=new Events();doc.body=new Node();doc.createElement=()=>new Node();
 const timers=new Map();let next=0;
 const win=new Events();Object.assign(win,{location:{href:base},performance:{now:()=>100},queueMicrotask,fetch,XMLHttpRequest:Xhr,setTimeout(fn){const id=++next;timers.set(id,fn);return id;},clearTimeout(id){timers.delete(id);}});
 const activate=()=>doc.dispatch('click',{button:0,target:{closest:()=>({})}});
 const flush=()=>{for(const [id,fn] of [...timers]){timers.delete(id);fn();}};
 return {win,doc,timers,activate,flush};
}
test('fetch preserves success, HTTP failure and rejected error objects and always clears visible/timer state',async()=>{
 let resolve;const response={status:422,ok:false},f=fixture(()=>new Promise(r=>{resolve=r;}));const api=installRequestTiming(f.win,f.doc);
 assert.equal(installRequestTiming(f.win,f.doc),api);assert.equal(f.doc.body.children.length,1);
 f.activate();
 const pending=f.win.fetch('/business-glossary/documents/extract',{method:'POST',body:'unchanged'});assert.equal(api.tracker.snapshot().count,1);assert.equal(f.doc.body.children[0].hidden,false);
 resolve(response);assert.equal(await pending,response);assert.equal(api.tracker.snapshot().count,0);f.flush();assert.equal(f.timers.size,0);assert.equal(f.doc.body.children[0].hidden,true);api.dispose();
 for(const error of [new DOMException('Cancelled','AbortError'),new Error('network')]){
   const g=fixture(()=>Promise.reject(error)),control=installRequestTiming(g.win,g.doc);
   g.activate();await assert.rejects(g.win.fetch('/db/accounts/targets'),e=>e===error);assert.equal(control.tracker.snapshot().count,0);g.flush();assert.equal(g.timers.size,0);control.dispose();
 }
 const error=new Error('sync'),g=fixture(()=>{throw error;}),control=installRequestTiming(g.win,g.doc);g.activate();await assert.rejects(g.win.fetch('/query'),e=>e===error);assert.equal(control.tracker.snapshot().count,0);control.dispose();
});
test('polls and background resources cannot hold the indicator; pagehide and persisted pageshow clean up',async()=>{
 const f=fixture(()=>new Promise(()=>{})),api=installRequestTiming(f.win,f.doc);
 f.activate();
 void f.win.fetch('/ai-test/progress');void f.win.fetch('/app/feature-access');assert.equal(api.tracker.snapshot().count,0);
 void f.win.fetch('/db/accounts/targets');assert.equal(api.tracker.snapshot().count,1);f.win.dispatch('pageshow',{persisted:false});assert.equal(api.tracker.snapshot().count,1);
 f.win.dispatch('pagehide');assert.equal(api.tracker.snapshot().count,0);assert.equal(f.timers.size,0);
 api.tracker.begin();f.win.dispatch('pageshow',{persisted:true});assert.equal(api.tracker.snapshot().count,0);api.dispose();
});
test('XHR completion/abort uses loadend once and synchronous send failure cannot leak state',()=>{
 const f=fixture(async()=>({})),native=f.win.XMLHttpRequest.prototype.send,api=installRequestTiming(f.win,f.doc),xhr=new f.win.XMLHttpRequest();
 f.activate();
 xhr.open('POST','/query');xhr.send('private');assert.equal(api.tracker.snapshot().count,1);xhr.finish();xhr.finish();assert.equal(api.tracker.snapshot().count,0);
 const error=new Error('send');xhr.fail=error;assert.throws(()=>xhr.send(),e=>e===error);assert.equal(api.tracker.snapshot().count,0);api.dispose();assert.equal(f.win.XMLHttpRequest.prototype.send,native);
});
test('status belongs to the open dialog so modal accessibility does not make it inert',async()=>{
 const f=fixture(async()=>({status:200})),dialog=new f.doc.body.constructor();f.doc.querySelector=()=>dialog;
 const api=installRequestTiming(f.win,f.doc),host=f.doc.body.children[0];f.activate();await f.win.fetch('/query');assert.equal(host.parentElement,dialog);
 f.doc.querySelector=()=>null;await f.win.fetch('/query');assert.equal(host.parentElement,f.doc.body);api.dispose();
});
test('navigation and native forms never start waiting; initial/background fetches stay hidden',async()=>{
 const f=fixture(async()=>({})),api=installRequestTiming(f.win,f.doc),form={target:'',action:base+'/submit',method:'post',hasAttribute:()=>false};
 const prevented={target:form,defaultPrevented:false};f.doc.dispatch('submit',prevented);prevented.defaultPrevented=true;await Promise.resolve();assert.equal(api.tracker.snapshot().count,0);
 f.doc.dispatch('submit',{target:form,defaultPrevented:false});await Promise.resolve();assert.equal(api.tracker.snapshot().count,0);f.flush();
 const click=href=>({target:{closest:()=>null},button:0});
 f.doc.dispatch('click',click(base+'#details'));await Promise.resolve();assert.equal(api.tracker.snapshot().count,0);
 f.doc.dispatch('click',click('https://example.test/db/accounts'));await f.win.fetch('/initial-options');assert.equal(api.tracker.snapshot().count,0);api.dispose();assert.equal(f.timers.size,0);
});

test('AJAX form completion cannot leave a navigation timer and chained button requests remain tracked',async()=>{
 let resolve;const f=fixture(()=>new Promise(r=>{resolve=r;})),api=installRequestTiming(f.win,f.doc);
 f.doc.dispatch('submit',{defaultPrevented:false});
 const first=f.win.fetch('/tokens');assert.equal(api.tracker.snapshot().count,1);
 resolve({});await first;assert.equal(api.tracker.snapshot().count,0);
 const second=f.win.fetch('/options');assert.equal(api.tracker.snapshot().count,1);
 resolve({});await second;f.flush();assert.equal(api.tracker.snapshot().count,0);assert.equal(f.doc.body.children[0].hidden,true);
 void f.win.fetch('/background');assert.equal(api.tracker.snapshot().count,0);api.dispose();
});
