import {readbackLabel,recoveryAdvice} from './workbench-verification.mjs';
import {t} from './i18n.mjs';
import {accountReady,aiGranted,missingGrants,externalState,sequenceRequest,validAccount,verifiedTables,visiblePolicies} from './workbench-sequence.mjs';
import {readMenu} from './workbench-catalog.mjs';
import {mountAccessComparison} from './access-comparison.mjs';

const labels={
  "title": "단계별 작업",
  "account": "실습 계정 준비 · 계정 화면 승인",
  "grant": "Select AI 권한 · SQL 검토 후 승인",
  "environment": "실습 계정과 이력 저장소 확인",
  "data": "가상 데이터 · 생성 화면 승인 및 이력 대조",
  "policy": "DDS 접근 정책 · 설정 화면 승인 및 재조회",
  "external": "사용자별 외부 검증",
  "check": "앞 단계 결과 재조회",
  "privileges": "내 세션 권한 조회",
  "done": "확인 완료",
  "later": "대기",
  "ready": "시작 전",
  "checking": "조회 중",
  "paused": "중단됨",
  "blocked": "확인 필요",
  "input": "입력 필요",
  "menuWait": "메뉴 결과 대기",
  "approval": "승인 대기",
  "externalWait": "외부 검증 대기",
  "result": "조회 결과 {0}건",
  "pauseNote": "남은 작업과 승인을 취소했습니다. 이 화면에서 재개하면 처음부터 반복하지 않습니다.",
  "resume": "재개",
  "pause": "중단",
  "start": "순서대로 시작",
  "menu": "작업 화면 열기 ↗",
  "recheck": "결과 다시 확인",
  "finished": "표시된 단계의 확인을 마쳤습니다.",
  "name": "실습 계정 이름",
  "next": "다음",
  "invalid": "영문자로 시작하는 3~30자의 일반 계정 이름을 입력하세요.",
  "admin": "ADMIN으로 로그인하고 ADMIN 스키마에서 진행하세요.",
  "create": "계정 화면에서 {0} 계정의 생성 여부, 잠금 상태와 CREATE SESSION 권한을 확인하세요. 비밀번호는 계정 화면에서만 입력하세요.",
  "open": "{0} · OPEN · CREATE SESSION",
  "rights": "{0} · 세션·시퀀스 생성 및 DBMS_CLOUD, DBMS_CLOUD_AI 직접 실행 권한 확인",
  "uncertain": "직접 권한을 모두 확인하지 못했습니다. 계정 화면에서 부분 적용 여부를 확인하세요. 재개해도 SQL을 다시 실행하지 않습니다.",
  "preset": "{0}에 Select AI 기본 권한을 부여합니다. 계정 화면의 SELECT_AI 설정을 사용합니다.",
  "preview": "권한 변경안 확인",
  "approve": "{0}에 표시된 권한 부여를 승인합니다. 일부 명령만 적용될 수 있습니다.",
  "apply": "승인한 권한 부여",
  "storage": "가상 데이터 화면에서 이력 저장소 생성 SQL을 검토하고 준비하세요.",
  "prepared": "{0} · 본인 스키마와 이력 저장소 확인",
  "unverified": "생성 결과 미확인 · 이력을 점검하세요.",
  "chooseRun": "가상 데이터 화면에서 조건과 SQL을 검토하고 승인한 뒤 결과를 다시 확인하세요. 이미 생성했다면 최근 20건에서 사용할 이력을 선택하세요.",
  "useRun": "이력 사용",
  "dataOk": "생성 당시 값 대조 완료 · {0}",
  "chooseGrant": "DDS 화면에서 정책을 승인한 뒤 다시 조회하세요. 테이블·권한·역할·조건이 맞는 항목을 선택하세요.",
  "noGrant": "대상 테이블의 역할별 SELECT 권한을 찾지 못했습니다.",
  "useGrant": "이 정책으로 검증",
  "changed": "대상이나 설정이 바뀌었습니다. 다시 확인하세요.",
  "summary": "외부 클라이언트에서 지금 검증하고 요약 파일을 선택하세요. 파일에는 DB와 정책 버전이 없으므로 같은 대상인지 직접 확인해야 합니다.",
  "pending": "예제, 이전 결과 또는 일부 누락된 검증은 완료로 처리하지 않습니다.",
  "mismatch": "결과가 기준과 다릅니다. 외부에서 다시 검증하세요.",
  "sameScope": "동일한 환경과 정책으로 검증한 결과입니다",
  "externalOk": "외부 요약 일치 · 대상은 사용자 확인 · {0}",
  "owner": "실습 계정의 본인 스키마가 필요합니다. 계정을 전환한 뒤 남은 작업을 다시 요청하세요.",
  "failed": "현재 단계를 확인하지 못해 중단했습니다. 대상과 권한을 확인한 뒤 재개하세요.",
  "review": "순서를 확인하세요. 변경은 단계별로 승인하고, 중단한 작업은 이 화면에서 ‘재개’할 수 있습니다."
};
const msg=(key,...args)=>t('sequence.'+key,labels[key],...args);
const ownerOnly=['data','policy','environment'];
const paths={account:'/db/accounts',grant:'/db/accounts#companion-grants',data:'/db/demo-data#synthetic-local',policy:'/db/security#manage-policy',environment:'/db/demo-data#synthetic-local'};
const resume=/^(?:작업\s*)?(?:다시\s*시작|재개|이어\s*하기|이어서|계속)(?:해|해\s*줘|해\s*주세요)?[.!]?$/;

// Scoped to this mounted workbench. Never serialize drafts, approval tokens or result rows.
export function workbenchSteps(ctx){
  const {login,selected,api,post,workspace,el,say,link,button,confirmWork,doc,checkAccount,current}=ctx;
  let plan=null,body=null;
  const sameScope=()=>plan?.login===login&&plan.schema===selected();
  const active=host=>host===body&&current(host)&&sameScope();
  function clear(){plan=null;body=null;}
  function title(step){return step.kind==='read'?step.title:msg(step.kind);}
  function panel(mode){
    body=workspace(msg('title'),mode);
    body.append(el('p',[login,plan.schema,plan.name].filter(Boolean).join(' · '),'app-filter-message'));
    const list=el('ol');
    for(const [i,step] of plan.steps.entries()){
      const status=i<plan.index?'done':i===plan.index?plan.status:'later';
      const item=el('li');
      item.append(el(i===plan.index?'strong':'span',title(step)+' · '+msg(status)));
      if(step.note)item.append(el('p',step.note,'app-filter-message'));
      if(step.items){
        const details=el('details'),ul=el('ul');details.append(el('summary',msg('result',step.items.length)));
        for(const v of step.items)ul.append(el('li',v));
        details.append(ul);item.append(details);
      }
      list.append(item);
    }
    body.append(list);
    return body;
  }
  function control(label,work,host=body){
    return button(msg(label),async()=>{
      checkAccount();
      if(!active(host))return;
      await work();
    });
  }
  function stop(){
    if(!plan||!current(body)||plan.index===plan.steps.length)return false;
    plan.status='paused';
    panel('waiting').append(el('p',msg('pauseNote')),control('resume',advance));
    say('assistant',msg('pauseNote'));return true;
  }
  function wait(reason,kind,status='blocked'){
    plan.status=status;
    panel('select').append(el('p',reason,'app-filter-message'));
    if(paths[kind])link(body,msg('menu'),kind==='account'&&validAccount(plan.name)?paths.account+'#new-user='+encodeURIComponent(plan.name):paths[kind]);
    body.append(control('recheck',advance),control('pause',ctx.cancel));
    say('assistant',reason);
  }
  function complete(note,items){
    Object.assign(plan.steps[plan.index],{note,items});
    plan.index++;
    if(plan.index===plan.steps.length){
      panel('result').append(el('p',msg('finished')));
      say('assistant',msg('finished'));return;
    }
    return advance();
  }
  function askAccount(){
    plan.status='input';
    const host=panel('select'),input=el('input',undefined,'form-control');
    input.maxLength=30;
    const field=el('label',msg('name'));field.append(input);
    const error=el('p',undefined,'app-filter-message');
    host.append(field,error,control('next',()=>{
      const name=input.value.trim().toUpperCase();
      if(!validAccount(name)){error.textContent=msg('invalid');return;}
      plan.name=name;return advance();
    }),control('pause',ctx.cancel));
  }
  async function status(){
    const value=await api('/db/accounts/status?'+new URLSearchParams({name:plan.name}));
    if(value?.name!==plan.name||typeof value.exists!=='boolean')throw new Error();
    return value;
  }
  async function adminStep(step,host){
    if(login!=='ADMIN'||plan.schema!=='ADMIN')return wait(msg('admin'),step.kind);
    if(!validAccount(plan.name))return askAccount();
    const account=await status();
    if(!active(host))return;
    if(!accountReady(account,plan.name))return wait(msg('create',plan.name),'account','menuWait');
    if(step.kind==='account'||step.subject==='account')return complete(msg('open',plan.name));
    if(aiGranted(account,plan.name))return complete(msg('rights',plan.name));
    if(step.kind==='check'||plan.submitted){
      const missing=missingGrants(account);
      wait((missing?.length?readbackLabel('grantMismatch')+' ':'')+msg('uncertain'),'grant');
      if(missing?.length)body.append(el('p',readbackLabel('missingRights')+' · '+missing.join(', ')));
      return;
    }
    plan.status='approval';
    panel('review').append(el('p',msg('preset',plan.name)),control('preview',previewGrant),control('pause',ctx.cancel));
  }
  async function previewGrant(){
    const host=body,name=plan.name;
    try{
      const account=await status();
      if(!active(host))return;
      if(!accountReady(account,name)||aiGranted(account,name))return advance();
      const proposal=await post('/db/accounts/privilege-preview',{name,operation:'SELECT_AI'});
      if(!active(host))return;
      if(proposal?.name!==name||proposal.operation!=='SELECT_AI'||!proposal.token||
          !Array.isArray(proposal.statements)||!proposal.statements.length)throw new Error();
      const target=panel('review'),sql=el('pre',proposal.statements.join(';\n')+';','app-preview-value');
      const shown=sql.textContent;
      target.append(el('p',msg('preset',name)),sql);
      confirmWork(target,msg('title'),msg('approve',name),msg('apply'),async()=>{
        if(!active(target)||sql.textContent!==shown||plan.submitted)return;
        const state=await status();
        if(!active(target))return;
        if(!accountReady(state,name)||aiGranted(state,name))return advance();
        plan.submitted=true;
        try{
          await post('/db/accounts/privilege-apply',{token:proposal.token,confirmed:true});
        }catch(error){
          if(error.status===401||error.status===403)throw Object.assign(new Error(recoveryAdvice(error)),{status:error.status});
          if(active(target))wait(msg('uncertain')+' '+recoveryAdvice(error,true),'grant');
          return;
        }
        if(active(target))return advance();
      });
    }catch(error){failure(error,host);}
  }
  async function dataStep(step,host){
    const state=await api('/db/demo-data/local');
    if(!active(host))return;
    if(state?.owner!==login)throw new Error();
    if(state.storage!=='READY')return wait(msg('storage'),'data','menuWait');
    if(step.kind==='environment'||step.subject==='environment')return complete(msg('prepared',login));
    const history=await api('/db/demo-data/local/history');
    if(!active(host))return;
    if(!Array.isArray(history))throw new Error();
    if(plan.runId){
      const tables=verifiedTables(history.find(run=>run.id===plan.runId));
      if(!tables||JSON.stringify(tables)!==JSON.stringify(plan.tables))return wait(msg('unverified'),'data');
      return complete(msg('dataOk',tables.join(', ')));
    }
    wait(msg('chooseRun'),'data','menuWait');
    const list=el('div',undefined,'workbench-actions');
    for(const run of history){
      const tables=verifiedTables(run);
      if(!tables){list.append(el('p',[run.at,run.state,msg('unverified')].join(' · ')));continue;}
      const pick=control('useRun',()=>{
        plan.runId=run.id;plan.tables=tables;
        return advance();
      });
      pick.textContent=[msg('useRun'),run.at,tables.join(', '),run.id.slice(0,8)].join(' · ');
      list.append(pick);
    }
    body.append(list);
  }
  async function policyStep(host){
    const snapshot=await api('/db/security/manage/state');
    if(!active(host))return;
    const policies=visiblePolicies(snapshot?.state,login,plan.tables);
    wait(msg('chooseGrant'),'policy','menuWait');
    if(!policies.length){body.append(el('p',msg('noGrant')));return;}
    for(const policy of policies){
      const row=el('section',undefined,'app-section');
      const key=[policy.OBJECT_NAME,policy.GRANT_NAME,policy.GRANTEE].join(' · ');
      row.append(el('strong',key),el('pre',[policy.COLUMN_NAME,policy.PREDICATE,policy.START_TIME,policy.END_TIME].filter(Boolean).join(' · ')||'—','app-preview-value'));
      const scope=body;
      row.append(control('useGrant',async()=>{
        try{
          const fresh=await api('/db/security/manage/state');
          if(!active(scope))return;
          if(!snapshot.revision||snapshot.revision!==fresh?.revision)return wait(msg('changed'),'policy');
          plan.policyRevision=snapshot.revision;
          return complete(key);
        }catch(error){failure(error,scope);}
      }));
      body.append(row);
    }
  }
  function external(){
    plan.status='externalWait';
    const host=panel('select'),picker=el('section'),decision=el('section');
    plan.since??=Math.floor(Date.now()/1000)*1000;
    host.append(el('p',msg('summary')),picker,decision,control('pause',ctx.cancel));
    say('assistant',msg('summary'));
    let revision=0;
    mountAccessComparison(picker,doc,(report,required)=>{
      if(!active(host))return;
      const token=++revision;decision.replaceChildren();
      if(!report)return;
      const state=externalState(report,plan.since,Date.now(),required);
      if(state!=='matched'){decision.append(el('p',msg(state)));return;}
      decision.append(control('sameScope',async()=>{
        if(token!==revision)return;
        if(plan.policyRevision){
          try{
            const fresh=await api('/db/security/manage/state');
            if(!active(host)||token!==revision)return;
            if(fresh?.revision!==plan.policyRevision){
              plan.index=plan.steps.findIndex(s=>s.kind==='policy');
              for(const step of plan.steps.slice(plan.index)){delete step.note;delete step.items;}
              delete plan.since;delete plan.policyRevision;
              return wait(msg('changed'),'policy');
            }
          }catch(error){failure(error,host);return;}
        }
        return complete(msg('externalOk',report.checkedAt));
      }));
    });
  }
  function failure(error,host){
    if(error.status===401||error.status===403)throw Object.assign(new Error(recoveryAdvice(error)),{status:error.status});
    if(active(host))wait(msg('failed')+' '+recoveryAdvice(error),plan.steps[plan.index].kind);
  }
  async function advance(){
    checkAccount();
    if(!sameScope()){clear();return;}
    const step=plan.steps[plan.index];
    if(!step)return;
    plan.status='checking';
    const host=panel('waiting');
    try{
      if(step.kind==='read'){
        const items=await readMenu(step.lookup,{login,schema:plan.schema,api,post});
        if(active(host))return complete('',items);
        return;
      }
      if(step.kind==='privileges'){
        const value=await api('/ai-setup/conversation/session-privileges');
        if(value?.owner!==login||!Array.isArray(value.privileges))throw new Error();
        if(active(host))return complete('',value.privileges);
        return;
      }
      if(step.kind==='external')return external();
      const kind=step.subject||step.kind;
      if(ownerOnly.includes(kind)){
        if(login!==plan.schema||['ADMIN','SYS','SYSTEM'].includes(login))return wait(msg('owner'),kind);
        if(kind==='policy')return await policyStep(host);
        return await dataStep(step,host);
      }
      return await adminStep(step,host);
    }catch(error){failure(error,host);}
  }
  function handle(question,example=false){
    if(resume.test(question)&&plan){
      if(!sameScope()){clear();workspace(msg('title'),'waiting').append(el('p',msg('changed')));return true;}
      if(plan.index===plan.steps.length){panel('result');say('assistant',msg('finished'));return true;}
      return advance().then(()=>true);
    }
    const request=sequenceRequest(example?(login==='ADMIN'?'테스트 계정 생성, AI 권한 부여, 권한 확인':'테스트 환경 준비, 가상 데이터 구성, DDS 정책 설정, 사용자별 접근 검증'):question);
    if(!request)return false;
    plan={...request,login,schema:selected(),index:0,status:'ready'};
    panel('select').append(el('p',msg('review')),control('start',advance),control('pause',ctx.cancel));
    say('assistant',msg('review'));
    return true;
  }
  return {handle,stop,clear};
}
