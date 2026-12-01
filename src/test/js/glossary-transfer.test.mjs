import test from 'node:test';
import assert from 'node:assert/strict';
import {selectedImportRows,renderImportPreview,MAX_IMPORT_BYTES} from '../../main/resources/static/js/glossary-transfer.mjs';
const preview={entries:['NEW','UPDATE','UNCHANGED','CONFLICT'].map((status,row)=>({row,status,value:{term:'<img>',definition:'<script>'}}))};
test('import selection excludes identical ambiguous duplicate and unknown rows',()=>{
  assert.equal(MAX_IMPORT_BYTES,4_000_000);assert.equal(selectedImportRows(preview,[0,1]),true);
  for(const rows of [[],[2],[3],[5],[0,0]])assert.equal(selectedImportRows(preview,rows),false);
  assert.equal(selectedImportRows(null,[0]),false);
});
class Node {
  constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.textContent='';this.events={};}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  addEventListener(type,fn){this.events[type]=fn;}
  set innerHTML(value){throw Error('Unsafe content rendering');}
}
test('all writes require manual selection; imported markup stays plain text',()=>{
  globalThis.document={createElement:tag=>new Node(tag)};
  try{const root=new Node('main');let changes=0;const selection=renderImportPreview(root,preview,()=>{changes++;});const all=n=>[n,...n.children.flatMap(all)];
    const nodes=all(root),checks=nodes.filter(n=>n.tag==='input');assert.equal(checks.length,4);
    assert.ok(checks.every(n=>!n.checked));assert.deepEqual(checks.map(n=>n.disabled),[false,false,true,true]);
    assert.ok(nodes.some(n=>n.textContent.includes('<script>')));
    const select=nodes.find(n=>n.tag==='button'&&n.textContent==='전체 선택'),clear=nodes.find(n=>n.tag==='button'&&n.textContent==='전체 해제');
    select.events.click();assert.deepEqual(checks.map(n=>n.checked),[true,true,false,false]);assert.equal(changes,1);assert.equal(select.disabled,true);
    checks[0].checked=false;checks[0].events.change();assert.equal(select.disabled,false);
    clear.events.click();assert.ok(checks.every(n=>!n.checked));assert.equal(clear.disabled,true);
    checks.forEach(n=>{n.disabled=true;});selection.controls();assert.equal(select.disabled,true);assert.equal(clear.disabled,true);
  }finally{delete globalThis.document;}
});
