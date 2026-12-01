import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {adminContext,canManageKind,requireAdminContext,setRoleCapability,capabilitySummary} from '../../main/resources/static/js/dds-admin-context.mjs';

test('only an explicit server-provided ADMIN context enables administrator controls',()=>{
  for(const value of [undefined,'false','TRUE','1']){
    const controls=[{disabled:false},{disabled:false}],root={dataset:{adminContext:value},querySelectorAll:()=>controls};
    assert.equal(adminContext(root),false);assert.equal(requireAdminContext(root),false);
    assert.ok(controls.every(control=>control.disabled));
    assert.equal(canManageKind(root,'GRANT'),true);
    for(const kind of ['ROLE','APPLICATION'])assert.equal(canManageKind(root,kind),false);
  }
  const control={disabled:false},root={dataset:{adminContext:'true'},querySelectorAll:()=>[control]};
  assert.equal(requireAdminContext(root),true);assert.equal(control.disabled,false);
  for(const kind of ['APPLICATION','GRANT'])assert.equal(canManageKind(root,kind),true);
  assert.equal(canManageKind(root,'ROLE'),false);
});
test('capability summary separately identifies all three required privileges',()=>{
  assert.equal(capabilitySummary({canCreateRole:true,canCreateGrant:false,canAdministerGrant:true,privileges:['P']},key=>key),'roleCapabilityReady · grantCapabilityMissing · administerCapabilityReady');
  assert.equal(capabilitySummary({canCreateRole:false,canCreateGrant:true,canAdministerGrant:false},key=>key),'roleCapabilityMissing · grantCapabilityReady · administerCapabilityMissing');
});
test('role creation uses verified capability while administrator-only actions remain restricted',()=>{
  const root={dataset:{adminContext:'false'}};
  setRoleCapability(root,{canCreateRole:true});assert.equal(canManageKind(root,'ROLE'),true);
  assert.equal(canManageKind(root,'APPLICATION'),false);
  for(const capabilities of [null,{}, {canCreateRole:false},{canCreateRole:'true'}]){setRoleCapability(root,capabilities);assert.equal(canManageKind(root,'ROLE'),false);}
  for(const module of ['dds-management.mjs','dds-quick-setup.mjs']){
    const code=fs.readFileSync('src/main/resources/static/js/'+module,'utf8');
    assert.ok(code.indexOf("assistantApi('/db/security/manage/capabilities')")<code.indexOf("assistantApi('/db/security/manage/state')"));
    assert.ok(code.includes("get('capabilities').textContent"));
  }
  const html=fs.readFileSync('src/main/resources/templates/fragments/dds-quick-setup.html','utf8');
  assert.match(html,/<option value="NEW" th:text=/);
  assert.doesNotMatch(html,/<option value="NEW" th:if=/);
});
test('administrator-only modules stop before binding requests or busy-state unlocks',()=>{
  for(const module of ['dds-identities.mjs','dds-logon-role.mjs','dds-runtime.mjs']){
    const code=fs.readFileSync('src/main/resources/static/js/'+module,'utf8');
    assert.match(code,/if\(!requireAdminContext\(root\)\)return;/);
    assert.ok(code.indexOf('if(!requireAdminContext(root))return;')<code.indexOf("const get="));
  }
  for(const file of ['dds-identities.html','dds-logon-role.html','dds-runtime.html']){
    const html=fs.readFileSync('src/main/resources/templates/fragments/'+file,'utf8');
    assert.match(html,/data-admin-context=\$\{ddsAdminContext == true\}/);
    assert.match(html,/<fieldset th:(?:disabled="\$\{ddsAdminContext != true\}"|if="\$\{ddsAdminContext == true\}")>/);
    assert.ok(html.includes('ddsLocal.adminRequired')||html.includes('ddsLocal.adminReturn'));
  }
});
test('administrator role selection distinguishes unloaded, successful empty and failed lookups',()=>{
  const html=fs.readFileSync('src/main/resources/templates/fragments/dds-logon-role.html','utf8');
  const js=fs.readFileSync('src/main/resources/static/js/dds-logon-role.mjs','utf8');
  assert.match(html,/data-dl-message th:text="#{ddsLocal.notLoaded}"/);
  assert.match(html,/data-dl-form hidden/);
  assert.match(html,/data-dl-empty hidden/);
  assert.match(html,/data-dds-manage-kind="ROLE"/);
  assert.ok(js.indexOf("get('empty').hidden=true")<js.indexOf("await assistantApi('/db/security/manage/logon-role-state')"));
  assert.ok(js.includes("get('empty').hidden=!!data.dataRoles.length"));
  assert.ok(js.includes('get(\'message\').textContent=error.message'));
});
