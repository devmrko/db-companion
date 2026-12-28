import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mountOntologyQuery} from '../../main/resources/static/js/ontology-query.mjs';

const template = name => readFileSync(new URL('../../main/resources/templates/' + name + '.html', import.meta.url), 'utf8');
const html = template('ontology-query') + template('fragments/question-analysis');
const question = '상품별 판매량을 보여 줘';

// Only the controls and DOM operations used by this workflow are simulated.
class Control extends EventTarget {
  constructor(tag) {
    super();
    this.tag = tag;
    this.dataset = {};
    this.children = [];
    this.value = this.textContent = '';
  }
  get childNodes() { return this.children; }
  append(...nodes) { this.children.push(...nodes); }
  prepend(...nodes) { this.children.unshift(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  after(node) { this.next = node; }
  before(node) { this.previous = node; }
  setAttribute(key, value) {
    this[key] = value;
    if (key === 'aria-busy' && value === 'false') this.dispatchEvent(new Event('idle'));
  }
  showModal() { this.open = true; }
  close() { this.open = false; }
  fire(type) { this.dispatchEvent(new Event(type, {cancelable:true})); }
}

async function page(t, {mode = 'ORACLE_TEXT', limited = false, ai = false} = {}) {
  const fields = new Map();
  for (const [, key] of html.matchAll(/\bdata-((?:oq|oa|analysis)-[\w-]+|question-analysis)\b/g)) {
    fields.set('[data-' + key + ']', new Control(key));
  }
  const el = name => fields.get('[data-oq-' + name + ']');
  const root = new Control('section');
  root.dataset = {schema:'APP', base:'/ontology-query'};
  root.querySelector = selector => fields.get(selector);
  root.querySelectorAll = () => [];
  root.querySelector('[data-question-analysis]').querySelector = root.querySelector;
  root.querySelector('[data-analysis-language]').selectedOptions = [{textContent:'한국어'}];
  const globals = {
    document:{documentElement:{lang:'ko'}, createElement:tag => new Control(tag)},
    Option:Control,
  };
  for (const [key,value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    t.after(() => { if (previous) Object.defineProperty(globalThis,key,previous); else delete globalThis[key]; });
    globalThis[key] = value;
  }
  const calls = [];
  const selection = {owner:'APP',name:'DEMO'};
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const {pathname, searchParams} = new URL(url, 'https://local.invalid');
    const body = options.body ? JSON.parse(options.body) : undefined;
    if (body) calls.push({pathname, body, language:searchParams.get('language')});
    switch (pathname) {
      case '/ontology-query/options': return Response.json({schema:'APP', tables:[{name:'SALES'}]});
      case '/question-analysis/configuration': return Response.json({language:'ko', state:mode === 'ORACLE_TEXT' ? 'READY' : 'MISSING'});
      case '/ai-assistant/options': return Response.json({selected:ai ? selection : null});
      case '/ontology-query/graphs': return Response.json([]);
      case '/ontology-query/interpret': return Response.json({id:'dict', targets:[], hits:[]});
      case '/ontology-query/grounded-search': return Response.json({
        interpretation:{interpreted:question, terms:[]}, proposals:[],
        search:{analysis:{mode}, routes:[], concepts:[], limited},
      });
      case '/ontology-query/ai-interpret-preview': return Response.json({mode:'INTERPRET',
        request:{profile:{selection, provider:'demo'}, source:JSON.stringify({question}), token:'preview-1'}});
      case '/ontology-query/assistant-generate': return Response.json({
        mode:'INTERPRET', interpretation:{summary:question, questions:['어느 기간인가요?']}});
      case '/ontology-query/cancel': return Response.json({});
      default: throw Error('Unexpected request ' + pathname);
    }
  });
  await mountOntologyQuery(root);
  assert.equal(el('message').textContent, '');
  assert.equal(el('find').disabled, false);
  async function act(name, event = 'click') {
    assert.ok(!el(name).disabled, name + ' must be enabled');
    const idle = new Promise(resolve => root.addEventListener('idle', resolve, {once:true}));
    el(name).fire(event);
    await idle;
    assert.equal(el('message').textContent, '');
    if (el('preview').open) assert.equal(el('preview-status').textContent, '');
  }
  el('question').value = question;
  el('question').fire('input');
  await act('form','submit');
  assert.deepEqual(calls.map(c => c.pathname), [
    '/ontology-query/interpret', ai ? '/ontology-query/ai-interpret-preview' : '/ontology-query/grounded-search'
  ]);
  assert.equal(calls[1].body.question, question);
  assert.equal(calls[1].body.dictionaryId, 'dict');
  assert.equal(calls[1].language, 'ko');
  return {el, calls, act};
}

test('missing Oracle Text offers setup without claiming that no route exists', async t => {
  const {el} = await page(t, {mode:'ORACLE_TEXT_UNCONFIGURED'});
  assert.equal(el('evidence').hidden, false);
  assert.equal(el('path-note').textContent, '');
  assert.ok(el('tokens').children.some(n => n.className === 'app-alert' && n.textContent.includes('Oracle Text')));
  assert.ok(el('tokens').children.some(n => n.href === '#question-analysis-settings'));
  assert.equal(el('sql').disabled, true);
});

for (const limited of [false, true]) {
  test('empty search shows ' + (limited ? 'a limit warning' : 'no matching route'), async t => {
    const {el} = await page(t, {limited});
    assert.equal(el('evidence').hidden, false);
    assert.equal(el('path-note').textContent, limited ? 'paths.limited' : 'paths.noRoute');
    assert.ok(!el('tokens').children.some(n => n.tag === 'a'));
    assert.equal(el('sql').disabled, true);
    assert.equal(el('execute').disabled, true);
  });
}

test('AI interpretation waits for consent and shows the clarification before SQL', async t => {
  const {el, calls, act} = await page(t, {ai:true});
  assert.equal(el('preview').open, true);
  assert.equal(el('generate').disabled, true);
  assert.deepEqual(JSON.parse(el('payload').textContent), {question});
  el('consent').checked = true;
  el('consent').fire('change');
  await act('generate');
  assert.equal(calls.length, 3);
  assert.equal(calls[2].pathname, '/ontology-query/assistant-generate');
  assert.deepEqual(calls[2].body, {token:'preview-1', consent:true});
  assert.equal(el('preview').open, false);
  const panel = el('form').next;
  assert.equal(panel.hidden, false);
  assert.deepEqual(panel.children.slice(-2).map(n => n.textContent), ['어느 기간인가요?', 'grounding.clarify']);
  assert.equal(el('sql').disabled, true);
  assert.equal(el('execute').disabled, true);
});

test('cancelling interpretation discards the preview without generating an answer', async t => {
  const {el, calls, act} = await page(t, {ai:true});
  el('consent').checked = true;
  el('consent').fire('change');
  await act('close-preview');
  assert.equal(calls.length, 3);
  assert.equal(calls[2].pathname, '/ontology-query/cancel');
  assert.deepEqual(calls[2].body, {token:'preview-1'});
  assert.equal(el('preview').open, false);
  assert.equal(el('consent').checked, false);
  assert.equal(el('generate').disabled, true);
});
