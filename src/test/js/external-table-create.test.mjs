import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {canCreateHere,canApplyCreate,createDraft} from '../../main/resources/static/js/external-table-create.mjs';

test('external table creation is offered only for the signed-in schema and needs exact confirmation',()=>{
  assert.equal(canCreateHere('APP','APP'),true);assert.equal(canCreateHere('OTHER','APP'),false);assert.equal(canCreateHere('','APP'),false);
  const plan={confirmation:'T'};assert.equal(canApplyCreate(plan,'T',true,false),true);
  for(const args of [[null,'T',true,false],[plan,'t',true,false],[plan,'T',false,false],[plan,'T',true,true]])assert.equal(canApplyCreate(...args),false);
});
test('draft normalizes names and drops CSV options for Parquet',()=>{
  const base={table:' sales_ext ',credential:' obj_cred ',uris:'https://h/x',columns:'ID NUMBER',delimiter:'PIPE',skipHeader:true};
  assert.deepEqual(createDraft('APP',{...base,format:'CSV'}),{schema:'APP',table:'SALES_EXT',credential:'OBJ_CRED',uris:'https://h/x',columns:'ID NUMBER',format:'CSV',delimiter:'PIPE',skipHeader:true});
  const parquet=createDraft('APP',{...base,format:'PARQUET'});assert.equal(parquet.delimiter,'COMMA');assert.equal(parquet.skipHeader,false);
});
test('creation UI is text-only and wired into the external table tab',()=>{
  const code=fs.readFileSync('src/main/resources/static/js/external-table-create.mjs','utf8');assert.doesNotMatch(code,/innerHTML|insertAdjacentHTML|eval\(/);
  const html=fs.readFileSync('src/main/resources/templates/external-sources.html','utf8');
  for(const key of ['dialog','form','table','credential','uris','columns','format','preview','apply','confirm','consent','sql'])assert.match(html,new RegExp(`data-xt-${key}[ >]`),key);
  assert.match(fs.readFileSync('src/main/resources/static/js/external-sources.mjs','utf8'),/kind!=='tables'\|\|!canCreateHere/);
});
