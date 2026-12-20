import {t} from './i18n.mjs';

const labels={
  "title": "실행 전 집계 점검",
  "note": "SQL과 선택한 근거를 검토한 결과입니다. 실제 데이터와 집계값은 확인하지 않았습니다.",
  "condition": "확정 조건",
  "REPEATED_MEASURE": "중복 위험 · 한 행이 여러 행과 연결되면 같은 값이 반복됩니다. 연결 여부만 필요하면 EXISTS를, 세부 집계가 필요하면 먼저 기준별 집계를 검토하세요.",
  "DISTINCT_VALUES": "누락 위험 · DISTINCT는 값이 같으면 서로 다른 기록도 하나로 묶습니다. 중복을 판단할 기준 키를 확인하세요.",
  "COUNT_DISTINCT": "서로 다른 값의 수입니다. 대상의 고유 키를 세는지 확인하세요.",
  "COUNT_ROWS": "결과 행을 셉니다. 열을 지정하면 NULL은 제외합니다.",
  "EXISTS_FILTER": "EXISTS는 일치 여부만 확인합니다. 안쪽에 여러 행이 일치해도 그 때문에 바깥 행이 늘지는 않습니다.",
  "NO_GRAIN": "집계 기준 미확인 · 의도한 단위를 확정 조건에 입력해 비교하세요.",
  "NO_EVIDENCE": "관계 미확인 · 선택된 키와 관계 정보가 없습니다. 조인으로 집계 대상이 반복되는지 확인하세요.",
  "NO_RELATION": "관계 미확인 · 조인 열과 일치하는 승인된 관계나 검증된 외래 키를 확인할 수 없습니다.",
  "NO_KEY": "고유성 미확인 · 연결 대상의 유효한 고유 키를 확인할 수 없습니다.",
  "UNKNOWN_COLUMN": "집계 열 미확인 · 열이 속한 테이블과 별칭을 확인하세요.",
  "MULTIPLE_JOINS": "전체 중복 여부 미확인 · 여러 조인을 거친 결과의 집계 단위를 확인하세요.",
  "UNSUPPORTED": "집계 미확인 · 이 SQL 구조나 참조 범위를 분석할 수 없습니다."
};
const message=key=>t('aggReview.'+key,labels[key]);
export function renderAggregationReview(host,preview,outcome,doc=document){
  host.replaceChildren();
  const checks=preview.aggregationChecks||[];
  host.hidden=!checks.length;
  if(host.hidden)return;
  const line=(tag,value,style)=>{
    const item=doc.createElement(tag);
    item.textContent=value;if(style)item.className=style;host.append(item);
  };
  line('h3',message('title'));
  for(const condition of outcome.confirmation?.conditions||[]){
    line('p',message('condition')+' · '+condition.value);
  }
  const answer=outcome.confirmation?.answer;
  if(answer)line('p',message('condition')+' · '+answer);
  for(const check of checks){
    const code=Object.hasOwn(labels,check.code)?check.code:'UNSUPPORTED';
    const warning=code==='REPEATED_MEASURE'||code==='DISTINCT_VALUES';
    line('p',[check.expression,check.relation,message(code)].filter(Boolean).join(' · '),warning?'app-alert':'app-filter-message');
  }
  line('p',message('note'),'app-muted');
}
