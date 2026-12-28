import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const template = readFileSync(new URL('../../main/resources/templates/ai-agent-executions.html', import.meta.url), 'utf8');

// Keep the real page handlers, request gates, result parser and comparison code.
// Only the document and the stored history responses are supplied by the fixture.
class Element {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.dataset = {};
    this.events = {};
    this.value = '';
    this.textContent = '';
  }
  addEventListener(name, listener) { this.events[name] = listener; }
  fire(name) { return this.events[name]({target: this}); }
  showModal() { this.open = true; }
  close() { this.open = false; this.fire('close'); }
  setAttribute(name, value) { this[name] = value; }
  removeAttribute(name) { delete this[name]; }
  append(...nodes) {
    for (const child of nodes) { child.parent = this; this.children.push(child); }
  }
  replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
  remove() { this.parent.children = this.parent.children.filter(child => child !== this); }
  querySelectorAll(tag) {
    return this.children.flatMap(c => c.tag === tag ? [c] : c.querySelectorAll(tag));
  }
}

function stored(invocationId, count, status = 'success') {
  return {invocationId, name:'COUNT_ITEMS', input:JSON.stringify({action:'runsql'}),
    output:JSON.stringify({status, result:JSON.stringify([{N:count}])})};
}

async function openHistory(t, readCall = id => stored(id, 0)) {
  const fields = new Map();
  for (const [, name] of template.matchAll(/\bdata-agent-([\w-]+)\b/g)) fields.set(name, new Element(name));
  const el = name => name === 'expected'
    ? fields.get('expected-label').children.find(item => 'agentExpected' in item.dataset)
    : fields.get(name);
  el('task').dataset.agentTask = '1';
  const root = {
    dataset:{schema:'APP', runId:'run-1'},
    querySelector: selector => el(selector.match(/^\[data-agent-(.+)\]$/)[1]),
    querySelectorAll: selector => selector === '[data-agent-task]' ? [el('task')] : [],
  };
  const previous = globalThis.document;
  globalThis.document = {
    querySelectorAll: selector => selector === '[data-agent-executions]' ? [root] : [],
    createElement: tag => new Element(tag),
  };
  t.after(() => { if (previous === undefined) delete globalThis.document; else globalThis.document = previous; });
  const requests = t.mock.method(globalThis, 'fetch', async path => {
    const {pathname, searchParams} = new URL(path, 'https://local.invalid');
    switch (pathname) {
      case '/ai-executions/agents/task': return Response.json({runId:'run-1', order:1, conversationId:'c1'});
      case '/ai-executions/agents/tools': return Response.json({number:1, hasNext:false,
        items:['1','2'].map(invocationId => ({invocationId, name:'COUNT_ITEMS'}))});
      case '/ai-executions/agents/tool': return Response.json(await readCall(searchParams.get('invocation')));
      default: throw new Error('Unexpected request: ' + pathname);
    }
  });
  await import('../../main/resources/static/js/agent-executions.mjs?case=' + encodeURIComponent(t.name));
  await el('task').fire('click');
  await el('tools').fire('click');
  const buttons = el('tool-list').querySelectorAll('button');
  assert.equal(buttons.length, 2);
  const input = value => { el('expected').value = value; el('expected').fire('input'); };
  return {el, input, select: index => buttons[index].fire('click'), requests: requests.mock};
}

test('stored zero differs from ten and matches zero without another request', async t => {
  const {el, input, select, requests} = await openHistory(t);
  await select(0);
  assert.equal(el('check').hidden, false);
  input('10');
  el('compare').fire('click');
  assert.equal(el('verdict').textContent, 'MISMATCH · 기준값 10 · 저장값 0');
  input('0');
  el('compare').fire('click');
  assert.equal(el('verdict').textContent, 'MATCH · 기준값 0 · 저장값 0');
  assert.equal(requests.callCount(), 3);
});

test('editing a baseline, switching calls and closing the dialog clear previous comparisons', async t => {
  const {el, input, select} = await openHistory(t);
  await select(0);
  input('0');
  el('compare').fire('click');
  assert.ok(el('verdict').textContent);
  input('10');
  assert.equal(el('verdict').textContent, '');
  el('compare').fire('click');
  await select(1);
  assert.equal(el('expected').value, '');
  assert.equal(el('verdict').textContent, '');
  input('25');
  el('close').fire('click');
  assert.equal(el('expected'), undefined);
  assert.equal(el('tool-output').textContent, '');
});

test('another invocation cannot supply results for the selected call', async t => {
  const {el,select} = await openHistory(t, () => stored('2', 8));
  await select(0);
  assert.equal(el('tool-detail').hidden, true);
  assert.equal(el('tool-output').textContent, '');
  assert.match(el('tool-detail-message').textContent, /일치하지/);
});

test('a late response cannot replace a newer call even if the transport ignored cancellation', async t => {
  let finish;
  const delayed = new Promise(resolve => { finish = resolve; });
  const {el,select} = await openHistory(t, id => id === '1' ? delayed : stored(id, 5));
  const pending = select(0);
  await select(1);
  assert.equal(el('tool-output').textContent, stored('2',5).output);
  finish(stored('1', 9));
  await pending;
  assert.equal(el('tool-output').textContent, stored('2',5).output);
  assert.match(el('tool-title').textContent, /#2/);
});

test('a table in an error response is viewable but cannot be used as a verified result', async t => {
  const {el,select} = await openHistory(t, id => stored(id, 0, 'error'));
  await select(0);
  assert.equal(el('tool-table').hidden, false);
  assert.equal(el('check-unavailable').hidden, false);
  assert.equal(el('check').hidden, true);
  assert.equal(el('expected'), undefined);
});

test('a clipped preview cannot inherit the previous comparison or be compared as complete', async t => {
  const rows = Array.from({length:201}, (_, N) => ({N}));
  const {el,select,input} = await openHistory(t, id => id === '1' ? stored(id, 0) : {
    ...stored(id, 0), output:JSON.stringify({status:'success', result:rows}),
  });
  await select(0);
  input('0');
  el('compare').fire('click');
  assert.ok(el('verdict').textContent);
  await select(1);
  assert.equal(el('tool-table').hidden, false);
  assert.equal(el('check-unavailable').hidden, false);
  assert.equal(el('check').hidden, true);
  assert.equal(el('expected'), undefined);
  assert.equal(el('verdict').textContent, '');
});
