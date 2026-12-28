import test from 'node:test';
import assert from 'node:assert/strict';
import {toolSqlTrace, showSqlPage, matchesShowSql, sqlResponse} from '../../main/resources/static/js/agent-sql-trace.mjs';

const sql = 'SELECT count(*) FROM example';
const stored = result => JSON.stringify({status:'success', result});
const input = JSON.stringify({action:'showSQL', prompt:'count examples'});

test('only an explicit successful SHOWSQL result identifies generated text', () => {
  for (const value of [sql, JSON.stringify(sql), '```sql\n' + sql + '\n```']) {
    assert.deepEqual(toolSqlTrace({input, output:stored(value)}), {action:'SHOWSQL', sql});
  }
  assert.equal(sqlResponse('with x as (select 1 n from dual) select n from x'), 'with x as (select 1 n from dual) select n from x');
});

test('a count result, diagnostic SQL, and even SQL in a request cannot identify executed SQL', () => {
  const result = stored('[{"TOTAL":0}]');
  const request = JSON.stringify({action:'runsql', prompt:sql});
  assert.deepEqual(toolSqlTrace({input:request, output:result, toolOutput:sql}), {action:'RUNSQL', sql:null});
  for (const value of [sql, request, '{}', '{"action":"chat"}', '{"action":"showsql","ACTION":"runsql"}']) {
    assert.equal(toolSqlTrace({input:value, output:stored(sql)}).sql, null);
  }
});

test('refuses ambiguous envelopes, failed calls, row contents, and prose', () => {
  for (const output of [null, sql, '{', '{"status":"error","result":"select x"}',
    '{"status":"success","error":"failed","result":"select x"}',
    '{"status":"success","result":"select x","result":"select y"}',
    stored([{sql}]), stored(JSON.stringify([{sql}])), stored('Try: ' + sql), stored('selected 1'),
    stored('select ' + 'x'.repeat(250000))]) assert.equal(toolSqlTrace({input, output}).sql, null);
});

test('SHOWSQL pages and details stay scoped to the selected conversation, action and record', () => {
  const item = {id:'9007199254740993', action:'showsql', profile:'A'};
  const page = {conversationId:'c', prompts:{number:2, items:[{action:'CHAT', preview:sql}, item, {action:'RUNSQL',id:'x'}]}};
  assert.deepEqual(showSqlPage(page,'c',2), [item]);
  assert.equal(showSqlPage(page,'other',2), null);
  assert.equal(showSqlPage(page,'c',1), null);
  assert.equal(showSqlPage(page,null,2), null);
  const detail = {...item, conversationId:'c', response:sql};
  assert.equal(matchesShowSql(detail,'c',item),true);
  for (const change of [{id:'9007199254740992'},{action:'chat'},{conversationId:'d'},{profile:'B'}]) {
    assert.equal(matchesShowSql({...detail,...change},'c',item),false);
  }
});
