import test from 'node:test';
import assert from 'node:assert/strict';
import {mountAccountGrants} from '../../main/resources/static/js/account-grants.mjs';

function fixture(){
 const nodes=new Map();
 for(const key of ['name','operation','refresh','consent','confirmation','confirmation-field','preview','apply','review','raw-warning','message','result','sql','csrf'])nodes.set(key,{value:'',checked:false,hidden:false,disabled:false,dataset:{},listeners:{},addEventListener(type,fn){this.listeners[type]=fn;},replaceChildren(){this.value='';},add(){}});
 nodes.get('operation').value='COMPANION_BASIC';
 return {nodes,root:{dataset:{database:'DB'},querySelector(selector){return nodes.get(selector.slice(9,-1));}}};
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('scoped preparation keeps DB handoff and exact confirmation, posts only the dedicated operation',async t=>{
 const originalOption=globalThis.Option,originalLocation=globalThis.location;
 globalThis.Option=class{};globalThis.location={search:'?historyTarget=APP_TEST&historyDb=DB'};
 t.after(()=>{globalThis.Option=originalOption;globalThis.location=originalLocation;});
 const requests=[];
 t.mock.method(globalThis,'fetch',async(url,options)=>{requests.push({url,options});return new Response(JSON.stringify(url.endsWith('/targets')?[{name:'APP_TEST',accountStatus:'OPEN'}]:url.endsWith('/preview')?{token:'token',confirmation:'OWN SQL CACHE / APP_TEST',statements:['CREATE VIEW example'],existingDirectRawGrant:false}:{status:'CONFIGURED'}),{headers:{'content-type':'application/json'}});});
 const {root,nodes}=fixture();await mountAccountGrants(root);
 assert.equal(nodes.get('name').value,'APP_TEST');assert.equal(nodes.get('operation').value,'OWN_SQL_CACHE');
 nodes.get('preview').listeners.click();await flush();
 assert.equal(requests.at(-1).url,'/db/accounts/own-sql-cache/preview');
 nodes.get('consent').checked=true;nodes.get('consent').listeners.change();assert.equal(nodes.get('apply').disabled,true);
 nodes.get('confirmation').value='OWN SQL CACHE / APP_TEST';nodes.get('confirmation').listeners.input();assert.equal(nodes.get('apply').disabled,false);
 nodes.get('apply').listeners.click();await flush();
 assert.equal(requests.at(-1).url,'/db/accounts/own-sql-cache/apply');
 assert.deepEqual(JSON.parse(requests.at(-1).options.body),{token:'token',confirmed:true,confirmation:'OWN SQL CACHE / APP_TEST',scopeConsent:true});
 assert.equal(nodes.get('apply').disabled,true);
});
