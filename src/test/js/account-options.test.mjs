import test from 'node:test';
import assert from 'node:assert/strict';
import {loadAccountOptions} from '../../main/resources/static/js/account-options.mjs';

test('shared account picker preserves only available selections and clears stale choices on failure',async t=>{
 const originalOption=globalThis.Option;
 globalThis.Option=class{constructor(text,value){this.text=text;this.value=value;}};
 t.after(()=>{if(originalOption===undefined)delete globalThis.Option;else globalThis.Option=originalOption;});
 let reply=[{name:'SAMPLE_APP',accountStatus:'OPEN'}],status=200;const urls=[];
 t.mock.method(globalThis,'fetch',async url=>{urls.push(url);return new Response(JSON.stringify(status===200?reply:{error:'Read failed'}),{status,headers:{'content-type':'application/json'}});});
 const select={value:'SAMPLE_APP',options:[],replaceChildren(...items){this.options=items;this.value=items[0].value;},add(item){this.options.push(item);}};
 await loadAccountOptions(select);
 assert.equal(select.value,'SAMPLE_APP');assert.deepEqual(urls,['/db/accounts/targets']);
 assert.equal(select.options[1].text,'SAMPLE_APP · OPEN');
 reply=[{name:'ADMIN',accountStatus:'OPEN'}];await loadAccountOptions(select,{includeAdmin:true});
 assert.equal(select.value,'');assert.equal(urls.at(-1),'/db/accounts/targets?includeAdmin=true');
 select.value='ADMIN';status=503;await assert.rejects(()=>loadAccountOptions(select,{includeAdmin:true}),/Read failed/);
 assert.equal(select.value,'');assert.equal(select.options.length,1);
});
