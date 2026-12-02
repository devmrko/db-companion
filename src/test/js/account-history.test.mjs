import test from 'node:test';
import assert from 'node:assert/strict';
import {historySetupUrl,mountAccountHistory} from '../../main/resources/static/js/account-history.mjs';

test('history handoff preserves database, object and delegate without query injection',()=>{
 const url=new URL(historySetupUrl('DB & branch','APP_TEST','T & delegate=PUBLIC'),'http://localhost');
 assert.deepEqual(Object.fromEntries(url.searchParams),{schema:'APP_TEST',table:'T & delegate=PUBLIC',database:'DB & branch',delegate:'APP_TEST'});
});
test('changing accounts invalidates an in-flight table lookup and the previous installation link',async t=>{
 const nodes=new Map();
 const node=()=>({value:'',hidden:false,disabled:false,dataset:{},listeners:{},addEventListener(k,v){this.listeners[k]=v;},replaceChildren(...values){this.value=values[0]?.value||'';},focus(){},dispatchEvent(){}});
 for(const key of ['status','metadata','table','sql','load','profile','rows'])nodes.set(key,node());
 const name=node();name.value='APP_A';const schema=node();
 const section={dataset:{database:'DB'},querySelector:s=>nodes.get(s.slice(9,-1)),querySelectorAll:()=>[schema]};
 const root={querySelector:s=>s==='[data-account-history]'?section:s==='[data-ag-name]'?name:node()};
 const original=globalThis.Option;globalThis.Option=class{constructor(text,value){this.value=value;}};t.after(()=>{globalThis.Option=original;});
 let resolve;t.mock.method(globalThis,'fetch',()=>new Promise(r=>{resolve=r;}));
 mountAccountHistory(root);const pending=nodes.get('load').listeners.click();
 name.value='APP_B';name.listeners.change();
 resolve(new Response(JSON.stringify(['APP_A_TABLE']),{headers:{'content-type':'application/json'}}));await pending;
 assert.equal(nodes.get('table').value,'');assert.equal(nodes.get('metadata').hidden,true);assert.equal(schema.value,'APP_B');assert.equal(nodes.get('load').disabled,false);
});
