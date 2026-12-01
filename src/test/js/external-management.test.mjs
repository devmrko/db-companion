import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {canConfirm,parseExternalColumns,externalAclLink} from '../../main/resources/static/js/external-management.mjs';
import {networkHandoff} from '../../main/resources/static/js/ai-network-setup.mjs';
test('external table columns accept only bounded structured CSV types',()=>{
 assert.deepEqual(parseExternalColumns('ID NUMBER\nASSIGNED_USER VARCHAR2(128)'),[{name:'ID',type:'NUMBER',length:0},{name:'ASSIGNED_USER',type:'VARCHAR2',length:128}]);
 for(const value of ['','ID NUMBER; DROP TABLE X','ID NUMBER\nID NUMBER','ID VARCHAR2(4001)','ID CLOB','bad NUMBER'])assert.throws(()=>parseExternalColumns(value));
});
test('external mutation requires exact target confirmation and explicit consent',()=>{
 assert.equal(canConfirm({confirmation:'CREATE APP.T'},'CREATE APP.T',true,false),true);
 for(const args of [[null,'X',true,false],[{confirmation:'X'},'Y',true,false],[{confirmation:'X'},'X',false,false],[{confirmation:'X'},'X',true,true]])assert.equal(canConfirm(...args),false);
});
test('ACL handoff carries only target account and hostname and never applies a grant',()=>{
 const link=externalAclLink('APP_USER','https://objectstorage.example.test/n/demo/b/bucket/o/file.csv');
 assert.doesNotMatch(link,/bucket|file.csv/);assert.deepEqual(networkHandoff(link.slice(link.indexOf('?'),link.indexOf('#'))),{name:'APP_USER',host:'objectstorage.example.test'});
 for(const uri of ['http://example.test/a','https://user:secret@example.test/a','https://example.test/a?token=secret'])assert.throws(()=>externalAclLink('APP_USER',uri));
 assert.equal(networkHandoff('?networkUser=BAD;DROP&networkHost=x.example'),null);
});
test('external manager uses text rendering and four reviewed translations',()=>{
 const code=fs.readFileSync('src/main/resources/static/js/external-management.mjs','utf8');assert.doesNotMatch(code,/innerHTML|insertAdjacentHTML|eval\(/);
 const keys=JSON.parse(fs.readFileSync('tools/i18n/feature-external-management.json','utf8'));for(const [key,values]of Object.entries(keys)){assert.equal(values.length,4,key);values.forEach((v,i)=>{assert.ok(v.trim(),key);if(i)assert.doesNotMatch(v,/[가-힣]/u,key);});}
});
