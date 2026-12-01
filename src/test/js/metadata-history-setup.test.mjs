import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {historySetupUrl,historyDiagnosticLines} from '../../main/resources/static/js/metadata-history.mjs';
import {handoffControls} from '../../main/resources/static/js/metadata-history-setup.mjs';

test('administrator handoff carries the exact target and DB without external redirect input',()=>{
  const url=new URL(historySetupUrl('A&B','T','DB1','READER'),'https://local.invalid');
  assert.equal(url.pathname,'/tables/history/setup');assert.equal(url.searchParams.get('schema'),'A&B');assert.equal(url.searchParams.get('database'),'DB1');assert.equal(url.searchParams.get('delegate'),'READER');
});
test('missing session privileges, direct privileges and assets are shown independently',()=>{
  const lines=historyDiagnosticLines({missingSessionPrivileges:['ADMINISTER DATABASE TRIGGER'],missingOwnerDirectPrivileges:['ADMINISTER DATABASE TRIGGER'],missingAssets:['APP.DBC_METADATA_AUDIT PACKAGE'],fullSetIncludesInstallation:false});
  assert.equal(lines.length,4);assert.match(lines[0],/현재 연결.*ADMINISTER DATABASE TRIGGER/);assert.match(lines[1],/직접 권한/);assert.match(lines[2],/APP.DBC_METADATA_AUDIT/);assert.match(lines[3],/포함되지 않습니다/);
});
test('setup actions stay disabled for another account, unselected schema or unverified installation',()=>{
  assert.deepEqual(handoffControls({administrator:false,targetSelected:true,state:{canManage:true,installed:true,healthy:true}}),{enable:false,manage:false});
  assert.deepEqual(handoffControls({administrator:true,targetSelected:false,state:{canManage:true,installed:true,healthy:true}}),{enable:false,manage:false});
  assert.deepEqual(handoffControls({administrator:true,targetSelected:true,state:{canManage:true,installed:false}}),{enable:true,manage:false});
});
test('handoff reuses explicit user selection and consent without automatic grants or login',()=>{
  const source=readFileSync('src/main/resources/static/js/metadata-history-setup.mjs','utf8');
  const access=readFileSync('src/main/resources/static/js/history-access.mjs','utf8');
  assert.ok(source.includes("access.dataset.individualOnly='true'"));assert.ok(source.includes('access.dataset.allowedDelegate=root.dataset.delegate'));
  assert.ok(access.includes("all.checked=false"));assert.ok(access.includes('root.dataset.expectedDatabase'));
  assert.ok(source.includes("document.addEventListener('metadata-history-access-changed',refresh)"));
  assert.ok(source.includes("get('refresh').addEventListener('click',()=>window.location.reload())"));
  assert.ok(!/assistantPost|method:\s*['"]POST|localStorage|sessionStorage|innerHTML/.test(source));
});
