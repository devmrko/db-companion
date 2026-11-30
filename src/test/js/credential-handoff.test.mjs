import test from 'node:test';
import assert from 'node:assert/strict';
import {credentialCreationUrl,mountCredentialEntry,mountCredentialHandoff,mountCredentialActions} from '../../main/resources/static/js/credential-handoff.mjs';

test('a visible start action opens the initially closed editor and focuses authentication choice without requests',()=>{
 const panel={open:false},method={focus(){this.focused=true;}};let click;
 const editor={querySelector:s=>s==='[data-lc-panel]'?panel:method};
 const doc={querySelector:()=>editor,querySelectorAll:()=>[{addEventListener:(_,fn)=>{click=fn;}}]};
 mountCredentialActions(doc);assert.equal(panel.open,false);click();assert.equal(panel.open,true);assert.equal(method.focused,true);
});

test('credential link opens a creation panel without including profile or secret values',()=>{
  const url=new URL(credentialCreationUrl(),'https://example.invalid');
  assert.equal(url.pathname,'/db/credentials');
  assert.deepEqual([...url.searchParams],[['create','credential']]);
  assert.equal(url.hash,'#credential-create');
});
test('deep link only expands the credential editor and focuses its name',()=>{
  const panel={open:false},banner={hidden:true},name={focus(){this.focused=true;}};
  const editor={querySelector:s=>s==='[data-lc-panel]'?panel:name};
  const doc={querySelector:s=>s==='[data-credential-entry]'?banner:editor};
  assert.equal(mountCredentialEntry(doc,{href:'https://example.invalid'+credentialCreationUrl()}),true);
  assert.equal(panel.open,true);assert.equal(name.focused,true);assert.equal(banner.hidden,false);
  panel.open=false;
  assert.equal(mountCredentialEntry(doc,{href:'https://example.invalid/db/credentials'}),false);
  assert.equal(panel.open,false);
  assert.equal(mountCredentialEntry({querySelector:()=>null},{href:'https://example.invalid'+credentialCreationUrl()}),false);
});
test('refresh is explicit, prevents duplicate requests and recovers from failure',async()=>{
  const nodes=[];
  const doc={createElement:tag=>{const n={tag,children:[],attrs:{},setAttribute(k,v){this.attrs[k]=v;},append(...v){this.children.push(...v);},addEventListener(k,v){this[k]=v;}};nodes.push(n);return n;}};
  let calls=0,reject;
  mountCredentialHandoff({append(){}},{doc,refresh:()=>{calls++;return new Promise((_,r)=>{reject=r;});}});
  const button=nodes.find(n=>n.tag==='button'),link=nodes.find(n=>n.tag==='a');
  assert.equal(calls,0);assert.equal(link.target,'_blank');assert.match(link.rel,/noopener/);
  const pending=button.click();await button.click();assert.equal(calls,1);assert.equal(button.disabled,true);
  reject(new Error('synthetic failure'));await pending;assert.equal(button.disabled,false);
  assert.equal(nodes.find(n=>'data-credential-handoff-note' in n.attrs).textContent,'failed');
});
