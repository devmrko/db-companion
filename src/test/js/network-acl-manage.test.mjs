import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {canManageAcl,canApplyAcl,removableAce,aclDraft} from '../../main/resources/static/js/network-acl-manage.mjs';

test('ACL changes are ADMIN-only and need exact confirmation and consent',()=>{
  assert.equal(canManageAcl('ADMIN','ADMIN'),true);assert.equal(canManageAcl('APP','APP'),false);assert.equal(canManageAcl('ADMIN','APP'),false);
  const plan={confirmation:'h.example.com'};assert.equal(canApplyAcl(plan,'h.example.com',true,false),true);
  for(const args of [[null,'h.example.com',true,false],[plan,'H.example.com',true,false],[plan,'h.example.com',false,false],[plan,'h.example.com',true,true]])assert.equal(canApplyAcl(...args),false);
});
test('only plain direct user grants offer removal',()=>{
  const acl={grantType:'GRANT',invertedPrincipal:'NO',startDate:null,endDate:null,principalType:'DATABASE',privilege:'HTTP'};
  assert.equal(removableAce(acl),true);
  for(const change of [{grantType:'DENY'},{invertedPrincipal:'YES'},{startDate:'2026-01-01'},{endDate:'2027-01-01'},{principalType:'XS'},{privilege:'SMTP'}])assert.equal(removableAce({...acl,...change}),false);
  assert.equal(removableAce(null),false);
});
test('draft converts blank ports to null and normalizes principal',()=>{
  assert.deepEqual(aclDraft('ADD',{host:' h.example.com ',principal:' app ',lowerPort:'',upperPort:'',privileges:['http']}),{action:'ADD',host:'h.example.com',principal:'APP',lowerPort:null,upperPort:null,privileges:['http']});
  assert.equal(aclDraft('REMOVE',{host:'h',principal:'A',lowerPort:'443',upperPort:'443',privileges:['connect']}).lowerPort,443);
});
test('ACL UI is text-only and wired into the Network ACL tab',()=>{
  const code=fs.readFileSync('src/main/resources/static/js/network-acl-manage.mjs','utf8');assert.doesNotMatch(code,/innerHTML|insertAdjacentHTML|eval\(/);
  const html=fs.readFileSync('src/main/resources/templates/external-sources.html','utf8');
  for(const key of ['dialog','form','host','principal','lower','upper','preview','apply','confirm','consent','sql'])assert.match(html,new RegExp(`data-am-${key}[ >]`),key);
  const page=fs.readFileSync('src/main/resources/static/js/external-sources.mjs','utf8');
  assert.match(page,/kind!=='acl'\|\|!aclAdmin\(\)/);assert.match(page,/aclView==='all'&&aclAdmin\(\)&&removableAce\(entry\.acl\)/);
});
