import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {adminContext,canManageKind,requireAdminContext} from '../../main/resources/static/js/dds-admin-context.mjs';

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
  for(const kind of ['ROLE','APPLICATION','GRANT'])assert.equal(canManageKind(root,kind),true);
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
