import {t} from './i18n.mjs';

export function bindStatus(status) {
  switch (status) {
    case 'FOUND': return t('sqlh.binds.found', '수집된 바인드 정보입니다. 매 실행의 전체 입력값은 아닙니다.');
    case 'NOT_CAPTURED': return t('sqlh.binds.notCaptured', '바인드 위치는 확인했지만 값이 수집되지 않았습니다.');
    case 'NOT_FOUND': return t('sqlh.binds.notFound', '조회 가능한 수집 바인드가 없습니다. 바인드가 없었다는 뜻은 아닙니다.');
    case 'UNAVAILABLE': return t('sqlh.binds.unavailable', '현재 계정에서 바인드 수집 정보를 조회할 수 없습니다.');
    default: return t('sqlh.binds.unconfirmed', '바인드 수집 정보를 확인하지 못했습니다.');
  }
}

export function bindRows(binds) {
  return (binds?.items ?? []).map(item => {
    const captured = item.captured === true || item.captured === 'YES';
    const capturedNo = item.captured === false || item.captured === 'NO';
    const value = captured
      ? (item.hasValue === true ? (item.value == null ? 'NULL' : String(item.value)) : t('sqlh.binds.valueUnavailable', '값 미제공(NULL 여부 미확정)'))
      : capturedNo ? t('sqlh.binds.noValue', '값 미수집') : t('sqlh.binds.valueUnknown', '값 확인불가');
    const flag = captured ? t('sqlh.binds.captured', '수집됨')
      : capturedNo ? t('sqlh.binds.notCapturedFlag', '미수집') : t('sqlh.binds.captureUnknown', '확인불가');
    return [item.name ?? '—', item.position ?? '—', item.dataType ?? '—',
      flag,
      item.displayLastCaptured ?? item.lastCaptured ?? '—', value];
  });
}

export function renderBindValues(section, binds) {
  if (!section) return;
  section.hidden = !binds;
  section.querySelector('[data-bind-status]').textContent = binds ? bindStatus(binds.status) : '';
  section.querySelector('[data-bind-unavailable]').hidden = binds?.status !== 'UNAVAILABLE';
  const body = section.querySelector('[data-bind-rows]');
  body.replaceChildren();
  for (const values of bindRows(binds)) {
    const row = document.createElement('tr');
    for (const value of values) {
      const cell = document.createElement('td'); cell.textContent = String(value); row.append(cell);
    }
    row.lastElementChild.className = 'app-metadata-text';
    body.append(row);
  }
  section.querySelector('[data-bind-table]').hidden = !binds?.items?.length;
  section.querySelector('[data-bind-more]').hidden = !binds?.more;
}
