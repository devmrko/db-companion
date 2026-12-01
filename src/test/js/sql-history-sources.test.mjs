import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {detailRequest, sourceFields} from '../../main/resources/static/js/execution-history.mjs';

test('supplemental detail uses an encoded session selection, never schema or arbitrary SQL', () => {
  assert.equal(detailRequest('history','SYS','x&sql=drop'),'/ai-executions/sql/sources/detail?id=x%26sql%3Ddrop');
  assert.equal(detailRequest('history','SYS','x&sql=drop','Asia/Seoul'),'/ai-executions/sql/sources/detail?id=x%26sql%3Ddrop&zone=Asia%2FSeoul');
});
test('history search, paging, refresh and detail share the selected time zone', () => {
  const html=readFileSync(new URL('../../main/resources/templates/ai-sql-history.html',import.meta.url),'utf8');
  assert.ok(html.includes('name="zone"'));
  assert.ok(html.includes('data-time-zone=${displayTimeZone}'));
  assert.ok(html.includes('${item.displayTime}'));
  assert.ok(html.includes('${observedDisplayTime}'));
  assert.ok(html.includes('${policiesObservedDisplayTime}'));
  assert.ok(!html.includes('${item.time}'));
  for(const link of html.matchAll(/th:href="(@\{\/ai-executions\/sql\/sources[^\"]*)"/g))
    assert.ok(link[1].includes('zone=${displayTimeZone}'));
});
test('raw metadata preserves zero and text without HTML interpretation', () => {
  assert.deepEqual(sourceFields({fields:[{name:'RETURN_CODE',value:0},{name:'OBJECT_NAME',value:'<script>x</script>'},{name:'SCN',value:null}]}),
    [['RETURN_CODE','0'],['OBJECT_NAME','<script>x</script>'],['SCN','—']]);
  assert.deepEqual(sourceFields({}),[]);
});
test('source time fields use server-formatted display values without changing raw metadata', () => {
  const detail={fields:[{name:'LAST_ACTIVE_TIME',value:'2026-12-01 00:10:00'},{name:'EXECUTIONS',value:0}],displayTimes:{LAST_ACTIVE_TIME:'2026-12-01 09:10:00 +09:00'}};
  const fields=sourceFields(detail);
  assert.ok(fields.some(([name,value])=>name==='LAST_ACTIVE_TIME'&&value==='2026-12-01 09:10:00 +09:00'));
  assert.equal(detail.fields[0].value,'2026-12-01 00:10:00');
  assert.ok(fields.some(([,value])=>value==='0'));
});
test('full SQL is shown as text with existing stale request and modal cancellation guards', () => {
  const script=readFileSync(new URL('../../main/resources/static/js/execution-history.mjs',import.meta.url),'utf8');
  assert.ok(script.includes("prompt.textContent = data.sql ?? '—'"));
  assert.ok(script.includes('current !== version || !dialog.open'));
  assert.ok(script.includes("dialog.addEventListener('close'"));
  assert.ok(!script.includes('innerHTML'));
});
