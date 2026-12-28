// node scripts/scenario/qc-automation.mjs .run/qc/<cycle> > .run/automation.csv
// Only read the same immutable cycle. Never infer a live PASS from a registered fixture.
import {readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export function automationRows(cycle, work, spec) {
  if (!cycle.id || cycle.id !== work.run_id || !cycle.specification_digest ||
      cycle.specification_digest !== spec.specification_digest) throw Error('Mixed QC cycles or specifications');
  const index = items => {
    const byId = new Map(items.map(item => [item.id, item]));
    if (items.length !== byId.size) throw Error('Duplicate QC ID');
    return byId;
  };
  const results = index(cycle.cases), cases = index(spec.cases);
  const bindings = new Map();
  for (const binding of cycle.bindings) {
    for (const id of binding.case_ids) {
      if (!bindings.has(id)) bindings.set(id, []);
      bindings.get(id).push(binding);
    }
  }
  const rows = [];
  for (const item of work.items.filter(i => i.category === 'automation')) {
    for (const id of new Set(item.case_ids.length ? item.case_ids : [''])) {
      const info = cases.get(id), result = results.get(id), links = bindings.get(id) || [];
      const status = result?.status ?? 'UNKNOWN';
      const action = !info || !result ? '명세 연결 확인'
        : status === 'UNBOUND' ? '검사 작성'
        : status === 'NOT_RUN' ? '실행 이력 및 승인 확인'
        : status === 'PARTIAL' ? '남은 실환경 단계 확인' : '결과 검토';
      rows.push({item:item.id, action, screen:info?.screen ?? '', id, variant:info?.variant ?? '',
        goal:info?.goal ?? '', status, bindings:links.map(b => b.id).join(' / '),
        scope:links.map(b => b.evidence_scope).join(' / '), next:item.next_action});
    }
  }
  return rows;
}

export function csv(rows) {
  const quote = value => {
    const s = String(value ?? '');
    const safe = /^[\s]*[=+@-]/.test(s) ? "'" + s : s;
    return '"' + safe.replaceAll('"','""') + '"';
  };
  const headers = ['일감','조치','화면','사례 ID','유형','목표','상태','등록 검사','검증 범위','다음 단계'];
  return '\uFEFF' + [headers, ...rows.map(r =>
    [r.item,r.action,r.screen,r.id,r.variant,r.goal,r.status,r.bindings,r.scope,r.next]
  )].map(row => row.map(quote).join(',')).join('\r\n') + '\r\n';
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  if (!dir) throw Error('Supply the scenario-qc cycle directory');
  const read = name => JSON.parse(readFileSync(join(dir,name + '.json'),'utf8'));
  const rows = automationRows(read('qc-cycle'), read('qc-work-items'), read('integration-specification'));
  process.stdout.write(csv(rows));
}
