import {t} from './i18n.mjs';
import {diagnose,historyBoundary,inspectChange} from './change-readback.mjs';

const labels={
  "title": "저장 결과 확인",
  "session": "로그인 세션이 끝났습니다. 다시 로그인한 뒤 변경 이력을 확인하세요.",
  "denied": "권한 부족 · 관리자에게 대상과 필요한 권한을 확인하세요.",
  "missing": "대상 또는 설정을 찾지 못했습니다. 대상 이름과 저장소 설정을 확인하세요.",
  "stale": "대상이 변경되었습니다. 최신 값을 다시 조회하세요.",
  "lost": "응답 유실 · 저장값과 이력으로 적용 여부를 확인하세요.",
  "execution": "실행 오류 · 오류 코드와 대상 설정을 확인하세요.",
  "uncertain": "저장 응답만으로 적용 여부를 확인할 수 없습니다.",
  "mismatch": "불일치 · 승인한 값과 현재 값이 다릅니다.",
  "success": "성공 · 승인한 값과 현재 저장값, 변경 이력이 일치합니다.",
  "unknown": "미확인 · 저장 여부를 판단할 근거가 부족합니다.",
  "noValue": "현재 값을 읽지 못했습니다.",
  "equal": "일치",
  "different": "불일치",
  "unavailable": "미확인",
  "expected": "승인한 값",
  "actual": "현재 저장값",
  "history": "변경 이력",
  "noHistory": "최근 이력에서 이번 변경을 식별할 수 없습니다.",
  "incomplete": "이력에서 승인한 값의 저장을 확인하지 못했습니다.",
  "safe": "다시 저장하기 전에 결과를 재조회하세요. 재조회는 값을 변경하지 않습니다.",
  "retry": "결과 다시 확인",
  "open": "관리 화면에서 확인",
  "permissions": "계정 권한 확인",
  "test": "질문으로 확인",
  "missingRights": "확인되지 않은 직접 권한",
  "grantMismatch": "불일치 · 필요한 직접 권한이 일부 없습니다."
};
export const readbackLabel=(key,...args)=>t('readback.'+key,labels[key],...args);
const msg=readbackLabel;
const hint=problem=>[msg(problem.reason),problem.detail].filter(Boolean).join(' · ');
export const recoveryAdvice=(error,writing=false)=>hint(diagnose(error,writing));
const recheck=/^(?:(?:방금|마지막|이전)\s*)?(?:(?:저장|변경|적용)(?:한|된|했는지|됐는지)?\s*)?(?:값|결과|이력|상태|설정)?(?:을|를|이|가)?\s*(?:다시\s*(?:확인|조회|검증)|재확인|재조회|확인|검증)(?:해(?:\s*(?:줘요?|주세요|봐))?)?[.!?]?$/;
const text=value=>value===undefined?'—':value===null?'NULL':typeof value==='string'?value||'""':JSON.stringify(value,null,2);

export function workbenchVerification(ui){
  const {api,schema,workspace,button,el,link,say}=ui;
  let last=null;
  const current=record=>last===record&&ui.body()===record.host;
  function guard(){
    ui.checkAccount?.();
    if(ui.selected&&ui.selected()!==schema)throw Object.assign(new Error(msg('stale')),{status:409});
  }
  const read=async url=>{
    guard();
    const value=await api(url);
    guard();
    return value;
  };
  function render(record,result){
    const {change}=record;
    const {values,history,problem,state}=result;
    const term=change.kind==='term';
    if(change.kind==='create'&&!record.selected&&state!=='mismatch'&&(state==='success'||change.acknowledged)){
      ui.created(change.profile);
      record.selected=true;
    }
    const host=workspace(msg('title'),'result');
    record.host=host;
    host.append(el('h3',[schema,term?change.draft.term:change.profile,change.attribute].filter(Boolean).join(' · ')));
    const status=el('p',msg(state),state==='mismatch'?'app-alert is-error':'app-filter-message');
    status.setAttribute('role','status');host.append(status);
    if(change.failure)host.append(el('p',hint(change.failure),'app-filter-message'));
    if(problem)host.append(el('p',hint(problem),'app-filter-message'));
    if(!values.length)host.append(el('p',msg('noValue')));
    for(const v of values){
      const verdict=v.match===true?'equal':v.match===false?'different':'unavailable';
      const item=el('details',undefined,'app-disclosure');
      item.open=v.match!==true;
      item.append(el('summary',v.key+' · '+msg(verdict)));
      const grid=el('div',undefined,'setup-workspace-diff');
      for(const [label,value] of [['expected',v.expected],['actual',v.actual]]){
        const column=el('section');
        column.append(el('h3',msg(label)),el('pre',text(value),'app-preview-value'));
        grid.append(column);
      }
      item.append(grid);host.append(item);
    }
    host.append(el('h3',msg('history')));
    host.append(el('p',history?[history.actor,history.at,'#'+history.seq,history.outcome].join(' · '):msg('noHistory')));
    if(history&&!history.verified)host.append(el('p',msg('incomplete')));
    if(state!=='success')host.append(el('p',msg('safe')));
    const check=button(msg('retry'),async()=>{
      if(current(record)&&record.host===host)await refresh(record);
    });
    host.append(check);
    link(host,msg('open'),term?'/business-glossary':'/ai-profiles/detail?'+new URLSearchParams({profile:change.profile}));
    if([problem,change.failure].some(p=>p?.reason==='denied'))link(host,msg('permissions'),'/db/accounts');
    if(change.kind==='create'&&state==='success'&&ui.verify)host.append(button(msg('test'),()=>ui.verify(change.profile)));
    // The model receives the last assistant message. Keep all observed values and diagnostics in the panel.
    say('assistant',msg(state)+(state==='success'?'':' '+msg('safe')));
  }
  async function refresh(record){
    const generation=++record.generation;
    let result;
    try{guard();result=await inspectChange(record.change,read);guard();}
    catch(error){
      if(error.status===401){last=null;throw Object.assign(new Error(msg('session')),{status:401});}
      result={state:'unknown',values:[],problem:diagnose(error)};
    }
    if(current(record)&&generation===record.generation)render(record,result);
    return result;
  }
  async function run(request,submit){
    guard();
    const host=ui.body(),change={...structuredClone(request),schema};
    last=null;
    // The boundary is read after approval, immediately before the one permitted write.
    if(change.kind==='term')change.id=change.original?.id;
    try{await historyBoundary(change,read);}
    catch(error){throw Object.assign(new Error(recoveryAdvice(error)),{status:error.status});}
    guard();
    if(ui.body()!==host)return;
    try{
      const saved=await submit();
      if(change.kind==='term'){
        change.id=change.original?.id||saved?.id;
        change.acknowledged=!!change.id&&saved?.id===change.id&&saved.revision===(change.original?.revision||0)+1;
      }else{
        change.acknowledged=saved?.verified===true&&(change.kind==='edit'||saved.done===true&&saved.name===change.profile);
      }
      if(!change.acknowledged){
        const problem=diagnose(new Error(saved?.message||saved?.detail||''));
        change.failure=problem.reason==='execution'&&!problem.detail?{reason:'uncertain'}:problem;
      }
    }catch(error){
      change.failure=diagnose(error,true);
      if(change.failure.reason==='session')throw Object.assign(new Error(msg('session')),{status:401});
    }
    if(ui.body()!==host)return;
    last={change,host,generation:0};
    await refresh(last);
  }
  return {
    run,clear(){last=null;},
    async handle(question){
      if(!last||!current(last)||!recheck.test(question.trim()))return false;
      await refresh(last);return true;
    }
  };
}
