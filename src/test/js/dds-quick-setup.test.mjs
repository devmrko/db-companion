import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {quickMapping,quickRoles,mappedGroup,quickColumns,quickPredicate,sameMapping} from '../../main/resources/static/js/dds-quick-setup.mjs';

test('IAM mapping prefixes are assembled from mode, domain and group without changing case',()=>{
  assert.equal(quickMapping('IAM_OAUTH_GROUP','configured-domain','FinanceGroup'),'IAM_OAUTH_GROUP=FinanceGroup');
  assert.equal(quickMapping('IAM_GROUP_NAME','MyDomain','FinanceGroup'),'IAM_GROUP_NAME=MyDomain/FinanceGroup');
  assert.equal(quickMapping('IAM_GROUP_NAME','','FinanceGroup'),'IAM_GROUP_NAME=FinanceGroup');
  assert.equal(quickMapping('LOCAL','',''),'');
  for(const group of ['',' A','A/B','A\nB','IAM_GROUP_NAME=foo'])assert.throws(()=>quickMapping('IAM_OAUTH_GROUP','',group));
  assert.throws(()=>quickMapping('IAM_GROUP_NAME','https://example.invalid','A'));
});
test('existing choices are DB data roles for the chosen identity mode, not an OCI directory',()=>{
  const roles=[{DATA_ROLE:'L',MAPPED_TO:null},{DATA_ROLE:'O',MAPPED_TO:'IAM_OAUTH_GROUP=Finance'},{DATA_ROLE:'I',MAPPED_TO:'IAM_GROUP_NAME=Other/Finance'}];
  assert.deepEqual(quickRoles(roles,'LOCAL').map(row=>row.DATA_ROLE),['L']);
  assert.deepEqual(quickRoles(roles,'IAM_OAUTH_GROUP').map(row=>row.DATA_ROLE),['O']);
  assert.equal(mappedGroup(roles[2]),'Other/Finance');
});
test('Oracle lowercase mapping prefixes match while domain and group identifiers stay exact',()=>{
  const mapping=quickMapping('IAM_GROUP_NAME','Default','MixedCaseGroup');
  const roles=[{DATA_ROLE:'MATCH',MAPPED_TO:'iam_group_name=Default/MixedCaseGroup'},{DATA_ROLE:'OTHER',MAPPED_TO:'iam_group_name=Default/mixedcasegroup'}];
  assert.deepEqual(quickRoles(roles,'IAM_GROUP_NAME').filter(row=>sameMapping(row.MAPPED_TO,mapping)).map(row=>row.DATA_ROLE),['MATCH']);
  assert.equal(sameMapping('iam_oauth_group=MixedCaseGroup','IAM_OAUTH_GROUP=MixedCaseGroup'),true);
  assert.equal(sameMapping('iam_group_name=default/MixedCaseGroup',mapping),true);
  assert.equal(sameMapping('iam_group_name=Default/MixedCaseGroup','IAM_GROUP_NAME=MixedCaseGroup'),true);
  assert.equal(sameMapping('iam_group_name=Business/MixedCaseGroup','IAM_GROUP_NAME=MixedCaseGroup'),false);
  assert.equal(sameMapping('iam_group_name=Business/MixedCaseGroup','IAM_GROUP_NAME=business/MixedCaseGroup'),false);
  assert.equal(sameMapping('iam_oauth_group=Default/MixedCaseGroup','IAM_OAUTH_GROUP=MixedCaseGroup'),false);
  assert.equal(roles[0].MAPPED_TO,'iam_group_name=Default/MixedCaseGroup');
});
test('row conditions offer only compatible columns from the selected table',()=>{
  const columns=[{TABLE_NAME:'T',COLUMN_NAME:'WHO',DATA_TYPE:'VARCHAR2'},{TABLE_NAME:'T',COLUMN_NAME:'N',DATA_TYPE:'NUMBER'},{TABLE_NAME:'T',COLUMN_NAME:'WHEN',DATA_TYPE:'DATE'},{TABLE_NAME:'OTHER',COLUMN_NAME:'OTHER_N',DATA_TYPE:'NUMBER'}];
  assert.deepEqual(quickColumns(columns,'T','NUMBER'),['N']);
  assert.deepEqual(quickColumns(columns,'T','END_USER'),['WHO']);
  assert.deepEqual(quickColumns(columns,'T','TEXT'),['WHO']);
});
test('own-row shortcut reuses the metadata picker and prepares an editable predicate without applying',()=>{
  assert.equal(quickPredicate('LOGIN_NAME','END_USER'),'"LOGIN_NAME" = ORA_END_USER_CONTEXT.username');
  assert.equal(quickPredicate('OTHER_USER','END_USER'),'"OTHER_USER" = ORA_END_USER_CONTEXT.username');
  assert.equal(quickPredicate('LOGIN_NAME','TEXT',"O'Brien"),'"LOGIN_NAME" = \'O\'\'Brien\'');
  assert.equal(quickPredicate('N','NUMBER','12'),'"N" = 12');
  assert.equal(quickPredicate('N','NUMBER','1 OR 1=1'),'');
  assert.equal(quickPredicate('','END_USER'),'');
  const quick=readFileSync('src/main/resources/static/js/dds-quick-setup.mjs','utf8');
  const page=readFileSync('src/main/resources/templates/deep-data-security.html','utf8');
  assert.ok(page.includes('data-dds-own-row th:text="#{ddsLocal.createGrant}"'));
  assert.ok(quick.includes("get('condition').value='END_USER'"));
  assert.ok(quick.includes("get('table').value='';columns()"));
  assert.ok(quick.includes("get('predicate').textContent=quickPredicate"));
});
test('presets only request existing previews, invalidate stale drafts and never apply DDL',()=>{
  const quick=readFileSync('src/main/resources/static/js/dds-quick-setup.mjs','utf8');
  const editor=readFileSync('src/main/resources/static/js/dds-management.mjs','utf8');
  assert.ok(quick.includes("new CustomEvent('dds-editor-preset'"));
  assert.ok(quick.includes("new CustomEvent('dds-preset-changed'"));
  assert.ok(editor.includes('expectedPreset!==presetGeneration'));
  assert.ok(editor.includes('await preview(draft(),generation)'));
  assert.ok(!/assistantPost|innerHTML|localStorage|sessionStorage/.test(quick));
  assert.ok(!/LOGI_USER|DEMO_SHIPMENT|SAMPLE_APP/.test(quick));
});
test('raw predicates preserve complete expressions and do not require a single column',()=>{
  const predicate="REGION IN ('APAC','EU') AND (AMOUNT > 100 OR OWNER_NAME = ORA_END_USER_CONTEXT.username)";
  assert.equal(quickPredicate('','RAW',predicate),predicate);
  const html=readFileSync('src/main/resources/templates/fragments/dds-quick-setup.html','utf8');
  const quick=readFileSync('src/main/resources/static/js/dds-quick-setup.mjs','utf8');
  assert.ok(html.includes('<textarea class="form-control" data-dq-value'));
  assert.ok(html.includes('value="RAW"'));
  assert.ok(quick.includes("get('column').required=!raw"));
  assert.ok(quick.includes('get(\'value\').value.length<=4000'));
});
