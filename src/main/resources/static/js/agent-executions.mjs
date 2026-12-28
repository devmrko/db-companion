import {t} from './i18n.mjs';
import './execution-history.mjs';
import {storedToolRows} from './stored-tool-result.mjs';
import {toolSqlTrace, showSqlPage, matchesShowSql, sqlResponse} from './agent-sql-trace.mjs';
import {renderQueryData} from './query-result-view.mjs';
import {baselineRows, compareRows} from './business-baseline.mjs';

export function agentRequest(kind, schema, runId, order, page = 1) {
  if (!['task', 'conversations', 'tools'].includes(kind)) throw new Error('Invalid agent history request');
  const params = new URLSearchParams({schema, runId, order});
  if (kind === 'conversations' || kind === 'tools') params.set('page', page);
  return `/ai-executions/agents/${kind}?${params}`;
}
export function taskFields(detail) {
  return [['Task', detail.task], ['Agent', detail.agent], [t('ui.8576ea403d3e', "순번"), detail.order], [t('ui.e10195a1239f', "상태"), detail.state],
    [t('ui.5820f0a91949', "시작일시 (DB)"), detail.started], [t('ui.6e331c928584', "종료일시 (DB)"), detail.ended], [t('ui.73a91d202958', "실행 ID"), detail.runId], [t('ui.a53af20a117e', "대화 ID"), detail.conversationId]]
    .map(([label, value]) => [label, value == null || value === '' ? '—' : String(value)]);
}
export function createReadGate() {
  let controller, version = 0;
  return {
    begin() {
      controller?.abort(); controller = new AbortController();
      const current = ++version;
      return {signal: controller.signal, current: () => current === version};
    },
    cancel() { version++; controller?.abort(); },
  };
}
async function readJson(url, signal) {
  const result = await fetch(url, {signal, cache: 'no-store', headers: {Accept: 'application/json'}});
  if (result.redirected || !result.headers.get('content-type')?.includes('application/json')) throw new Error(t('ui.9f0bb0f1f663', "다시 로그인해 주세요."));
  const data = await result.json();
  if (!result.ok) throw new Error(data.error || t('ui.e4596b202ad1', "기록을 조회하지 못했습니다."));
  return data;
}

if (typeof document !== 'undefined') document.querySelectorAll('[data-agent-executions]').forEach(root => {
  const element = name => root.querySelector(`[data-agent-${name}]`);
  const dialog = element('dialog'), content = element('detail'), message = element('message');
  const taskGate = createReadGate(), conversationGate = createReadGate(), promptGate = createReadGate();
  const toolGate = createReadGate(), toolDetailGate = createReadGate();
  let order, conversationId, page = 1, toolPage = 1, sqlOnly = false;
  const mismatch = () => new Error(t('nativeHistory.trace.mismatch', '선택한 기록과 일치하지 않습니다. Task를 다시 열어 주세요.'));
  let comparableRows;
  const clearVerdict = () => {
    element('verdict').textContent = ''; element('verdict').className = '';
  };
  function enableComparison(rows) {
    comparableRows = rows;
    const field = document.createElement('textarea');
    field.dataset.agentExpected = ''; field.className = 'form-control workbench-code';
    field.rows = 3; field.maxLength = 32000; field.autocomplete = 'off'; field.spellcheck = false;
    field.addEventListener('input', clearVerdict);
    element('expected-label').append(field);
    element('check').hidden = false;
  }
  element('compare').addEventListener('click', () => {
    if (!comparableRows || !dialog.open) return;
    const expected = baselineRows(element('expected').value);
    const code = compareRows(expected, comparableRows);
    const decided = code === 'MATCH' || code === 'MISMATCH';
    const label = t('baseline.' + code, code);
    let text = decided ? label : t('baseline.UNVERIFIED', '미확인') + ' · ' + label;
    if (decided && expected.length === 1 && expected[0].length === 1 && comparableRows.rows.length === 1) {
      text += ' · ' + t('nativeHistory.trace.values', '기준값 {0} · 저장값 {1}', expected[0][0] ?? '\\N', comparableRows.rows[0][0].value ?? '\\N');
    }
    element('verdict').className = code === 'MATCH' ? 'app-filter-message' : 'app-alert';
    element('verdict').textContent = text;
  });
  function clearToolDetail() {
    comparableRows = null; clearVerdict(); element('expected')?.remove();
    element('check').open = false; element('check').hidden = true; element('check-unavailable').hidden = true;
    if (sqlOnly) clearConversations();
    element('trace-status').textContent = ''; element('trace-sql').textContent = '';
    element('trace-sql').hidden = true; element('trace-find').hidden = true;
    toolDetailGate.cancel(); element('tool-detail').hidden = true;
    element('tool-table').replaceChildren(); element('tool-table').hidden = true;
    for (const name of ['tool-detail-message','tool-title','tool-input','tool-output','tool-raw']) element(name).textContent = '';
  }
  function clearTools() {
    toolGate.cancel(); clearToolDetail(); element('tool-list').replaceChildren();
    element('tool-pages').hidden = true; element('tool-message').textContent = '';
  }
  function clearPrompt() {
    element('trace-response').hidden = true; element('trace-response').textContent = '';
    promptGate.cancel(); element('prompt-detail').hidden = true; element('prompt-message').textContent = '';
    element('prompt').textContent = ''; element('response').textContent = '';
  }
  function clearConversations() {
    sqlOnly = false; element('trace-note').hidden = true;
    conversationGate.cancel(); clearPrompt(); element('conversation-list').replaceChildren();
    element('conversation-pages').hidden = true; element('conversation-message').textContent = '';
  }
  function clearTask() {
    conversationId = null;
    taskGate.cancel(); clearConversations(); clearTools(); content.hidden = true;
    element('summary').replaceChildren(); element('input').textContent = ''; element('result').textContent = '';
  }
  element('close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', clearTask);
  root.querySelectorAll('[data-agent-task]').forEach(button => button.addEventListener('click', async () => {
    clearTask(); order = button.dataset.agentTask; page = 1;
    const request = taskGate.begin(); message.textContent = t('ui.8bf609c884ca', "불러오는 중…"); dialog.showModal();
    try {
      const data = await readJson(agentRequest('task', root.dataset.schema, root.dataset.runId, order), request.signal);
      if (!request.current() || !dialog.open) return;
      if (data.runId !== root.dataset.runId || String(data.order) !== order) throw mismatch();
      conversationId = data.conversationId;
      taskFields(data).forEach(([label, value]) => {
        const row = document.createElement('div'), term = document.createElement('dt'), text = document.createElement('dd');
        term.textContent = label; text.textContent = value; row.append(term, text); element('summary').append(row);
      });
      element('input').textContent = data.input ?? '—'; element('result').textContent = data.result ?? '—';
      element('conversations').disabled = !data.conversationId;
      element('conversation-message').textContent = data.conversationId ? '' : t('ui.ccc748e9d037', "연결된 대화 ID가 없습니다.");
      content.hidden = false; message.textContent = '';
    } catch (error) {
      if (error.name !== 'AbortError' && request.current() && dialog.open) message.textContent = error.message;
    }
  }));
  async function showPrompt(item, selectedButton) {
    const id = item.id;
    clearPrompt();
    element('conversation-list').querySelectorAll('button').forEach(button => button.removeAttribute('aria-current'));
    selectedButton.setAttribute('aria-current', 'true');
    const request = promptGate.begin(); element('prompt-message').textContent = t('ui.8bf609c884ca', "불러오는 중…");
    try {
      const data = await readJson(`/ai-executions/detail?${new URLSearchParams({schema: root.dataset.schema, id})}`, request.signal);
      if (!request.current() || !dialog.open) return;
      if (sqlOnly) {
        if (!matchesShowSql(data, conversationId, item)) throw mismatch();
        if (!sqlResponse(data.response)) {
          element('trace-response').textContent = t('nativeHistory.trace.missing', '저장된 응답에서 SQL 원문을 확인할 수 없습니다.');
          element('trace-response').hidden = false;
        }
      }
      element('prompt').textContent = data.prompt ?? '—'; element('response').textContent = data.response ?? '—';
      element('prompt-detail').hidden = false; element('prompt-message').textContent = '';
    } catch (error) {
      if (error.name !== 'AbortError' && request.current() && dialog.open) element('prompt-message').textContent = error.message;
    }
  }
  async function showConversations(nextPage, filterSql = false) {
    clearConversations();
    sqlOnly = filterSql; element('trace-note').hidden = !sqlOnly;
    const request = conversationGate.begin(); element('conversation-message').textContent = t('ui.8bf609c884ca', "불러오는 중…");
    try {
      const data = await readJson(agentRequest('conversations', root.dataset.schema, root.dataset.runId, order, nextPage), request.signal);
      if (!request.current() || !dialog.open) return;
      const items = sqlOnly ? showSqlPage(data, conversationId, nextPage) : data.prompts.items;
      if (!items) throw mismatch();
      page = data.prompts.number;
      items.forEach(item => {
        const row = document.createElement('div'), time = document.createElement('time'), button = document.createElement('button');
        row.className = 'app-run-message'; time.textContent = item.created;
        button.type = 'button'; button.className = 'app-inline-link app-table-description';
        button.textContent = item.preview || t('ui.e3ea1373abf1', "질문·응답 상세"); button.title = item.preview || '';
        if (sqlOnly) button.textContent = `SHOWSQL · ${item.profile ?? '—'} · ${button.textContent}`;
        button.addEventListener('click', () => showPrompt(item, button)); row.append(time, button); element('conversation-list').append(row);
      });
      element('conversation-message').textContent = !data.conversationId ? t('ui.ccc748e9d037', "연결된 대화 ID가 없습니다.")
        : data.prompts.items.length ? '' : t('ui.13dec5bdf99b', "보관된 질문·응답이 없습니다.");
      if (sqlOnly) element('conversation-message').textContent = t('nativeHistory.trace.count', '{0}페이지에서 {1}건 확인 · SHOWSQL {2}건', page, data.prompts.items.length, items.length);
      element('conversation-page').textContent = t('ui.25be58ceeac8', "{0} 페이지", page);
      element('conversation-prev').disabled = page <= 1;
      element('conversation-next').disabled = !data.prompts.hasNext || page >= 1000;
      element('conversation-pages').hidden = false;
      if (data.prompts.hasNext && page >= 1000) element('conversation-message').textContent = t('ui.3ac0383b8d23', "연결된 대화는 10,000건까지 조회할 수 있습니다.");
    } catch (error) {
      if (error.name !== 'AbortError' && request.current() && dialog.open) element('conversation-message').textContent = error.message;
    }
  }
  element('conversations').addEventListener('click', () => showConversations(1));
  element('trace-find').addEventListener('click', () => {
    showConversations(1, true);
    element('trace-note').scrollIntoView({block:'center'});
  });
  element('conversation-prev').addEventListener('click', () => showConversations(page - 1, sqlOnly));
  element('conversation-next').addEventListener('click', () => showConversations(page + 1, sqlOnly));
  async function showTool(invocation, selected) {
    clearToolDetail();
    element('tool-list').querySelectorAll('button').forEach(button => button.removeAttribute('aria-current'));
    selected.setAttribute('aria-current','true');
    const request = toolDetailGate.begin(); element('tool-detail-message').textContent = t('ui.8bf609c884ca','불러오는 중…');
    try {
      const params = new URLSearchParams({schema:root.dataset.schema,runId:root.dataset.runId,order,invocation});
      const data = await readJson(`/ai-executions/agents/tool?${params}`,request.signal);
      if (!request.current() || !dialog.open) return;
      if (data.invocationId !== invocation) throw mismatch();
      const trace = toolSqlTrace(data);
      const status = trace.sql ? t('nativeHistory.trace.stored', '이 호출에 저장된 SHOWSQL 응답입니다. 실행 여부는 확인되지 않았습니다.')
        : t('nativeHistory.trace.unknown', '실행 SQL 미확인. 도구 입력과 조회 결과만으로는 실행문을 알 수 없습니다.');
      element('trace-status').textContent = trace.action ? `${trace.action} · ${status}` : status;
      element('trace-sql').textContent = trace.sql ?? ''; element('trace-sql').hidden = !trace.sql;
      element('trace-find').hidden = !conversationId;
      element('tool-title').textContent = `${data.name} · #${data.invocationId} · ${data.started ?? '—'}`;
      element('tool-input').textContent = data.input ?? '—';
      element('tool-output').textContent = data.output ?? '—';
      const rows=storedToolRows(data.output);
      if (trace.action === 'RUNSQL') {
        if (rows?.comparable) enableComparison(rows);
        else element('check-unavailable').hidden = false;
      }
      if(rows){renderQueryData(element('tool-table'),rows);element('tool-table').hidden=false;}
      element('tool-raw').textContent = data.toolOutput ?? '—';
      element('tool-detail').hidden = false; element('tool-detail-message').textContent = '';
    } catch(error) {
      if(error.name !== 'AbortError' && request.current() && dialog.open) element('tool-detail-message').textContent = error.message;
    }
  }
  async function showTools(nextPage) {
    clearTools();
    const request = toolGate.begin(); element('tool-message').textContent = t('ui.8bf609c884ca','불러오는 중…');
    try {
      const data = await readJson(agentRequest('tools',root.dataset.schema,root.dataset.runId,order,nextPage),request.signal);
      if(!request.current() || !dialog.open) return;
      toolPage = data.number;
      for(const item of data.items) {
        const row = document.createElement('div'), button = document.createElement('button');
        row.className = 'app-run-message'; button.type = 'button'; button.className = 'app-inline-link app-table-description';
        button.textContent = `#${item.invocationId} · ${item.name} · ${item.started ?? '—'}`;
        button.addEventListener('click',() => showTool(item.invocationId,button)); row.append(button); element('tool-list').append(row);
      }
      element('tool-message').textContent = data.items.length ? '' : t('nativeHistory.tools.empty','이 Task에 저장된 Tool 호출 없음. Task 완료 상태만으로 실제 조회 실행을 판단할 수 없습니다.');
      element('tool-page').textContent = t('ui.25be58ceeac8','{0} 페이지',toolPage);
      element('tool-prev').disabled = toolPage <= 1;
      element('tool-next').disabled = !data.hasNext || toolPage >= 1000;
      element('tool-pages').hidden = false;
    } catch(error) {
      if(error.name !== 'AbortError' && request.current() && dialog.open) element('tool-message').textContent = error.message;
    }
  }
  element('tools').addEventListener('click',() => showTools(1));
  element('tool-prev').addEventListener('click',() => showTools(toolPage - 1));
  element('tool-next').addEventListener('click',() => showTools(toolPage + 1));
});
