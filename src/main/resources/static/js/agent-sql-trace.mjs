import {jsonTree} from './json-view.mjs';

// Only trust unambiguous string fields in the stored envelope. Never search row values for SQL.
function fields(source) {
  const tree = jsonTree(source);
  const result = new Map();
  if (tree?.kind !== 'object') return null;
  for (const [key, value] of tree.entries) {
    const name = key.toLowerCase();
    if (result.has(name)) return null;
    result.set(name, value.kind === 'string' ? value.value : null);
  }
  return result;
}

function action(value) {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

// This is a display hint for a saved SHOWSQL response, never a statement to execute.
export function sqlResponse(value) {
  if (typeof value !== 'string') return null;
  let text = value.trim();
  if (text.startsWith('"')) {
    try { text = JSON.parse(text).trim(); } catch { return null; }
  }
  const fenced = text.match(/^```(?:sql)?[ \t]*\r?\n([\s\S]+?)\r?\n```$/i);
  const statement = fenced ? fenced[1].trim() : text;
  return /^(?:SELECT|WITH)\b/i.test(statement) ? statement : null;
}

export function toolSqlTrace({input, output}) {
  const name = action(fields(input)?.get('action'));
  const known = ['SHOWSQL', 'RUNSQL', 'EXPLAINSQL'].includes(name) ? name : '';
  const envelope = known === 'SHOWSQL' ? fields(output) : null;
  const sql = action(envelope?.get('status')) === 'SUCCESS' && !envelope.has('error')
    ? sqlResponse(envelope.get('result')) : null;
  return {action: known, sql};
}

export function showSqlPage(data, conversationId, page) {
  const prompts = data?.prompts;
  if (!conversationId || data?.conversationId !== conversationId || prompts?.number !== page
      || !Array.isArray(prompts.items)) return null;
  return prompts.items.filter(item => action(item.action) === 'SHOWSQL' && item.id);
}

export function matchesShowSql(detail, conversationId, item) {
  return Boolean(conversationId && detail?.conversationId === conversationId && item.id && detail.id === item.id
    && action(detail.action) === 'SHOWSQL' && action(item.action) === 'SHOWSQL' && detail.profile === item.profile);
}
