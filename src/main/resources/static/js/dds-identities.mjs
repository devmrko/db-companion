import {assistantApi,assistantPost} from './ai-assistant.mjs';
import {canApply} from './dds-management.mjs';
import {t} from './i18n.mjs';
import {requireAdminContext} from './dds-admin-context.mjs';
export const localRoles=roles=>roles.filter(r=>!(r.MAPPED_TO??'').trim()).map(r=>r.DATA_ROLE);
export const userAssignments=(state,user)=>state.assignments.filter(r=>r.GRANTEE===user&&r.GRANTEE_TYPE==='END USER');
export function localProbeReady(state,user,owner,table) {
  return Boolean(state?.users?.some(row=>row.USERNAME===user&&row.AUTHENTICATION_TYPE==='PASSWORD')
    &&userAssignments(state,user).length&&owner&&table);
}
export function probeSummary(result){
  return [result.endUser,result.rolesStatus==='VERIFIED'?result.activeRoles.join(', '):t('ddsIdentity.rolesUnknown','Roles unverified'),
    result.queryStatus==='READ_COMPLETED'?t('ddsIdentity.rows','Visible rows')+': '+result.visibleRows:
      t('ddsIdentity.queryFailed','Read rejected or failed')+' ('+(result.queryCode??'')+')'].join(' · ');
}
if(typeof document!=='undefined')document.querySelectorAll('[data-ddsi]').forEach(root=>{
  if(!requireAdminContext(root))return;
  const get=k=>root.querySelector(`[data-di-${k}]`),text=(k,v)=>get(k).textContent=v;
  const post=(path,data)=>assistantApi('/db/security/manage/'+path,assistantPost(get('csrf'),data));
  let state=null,revision='',plan=null,busy=false;
  function controls(){root.querySelectorAll('button,input,select').forEach(n=>n.disabled=busy);get('apply').disabled=!canApply(plan,get('confirm').value,get('consent').checked,busy);
    get('probe-run').disabled=busy||!localProbeReady(state,get('user').value,get('probe-owner').value,get('table').value);
    get('preview').disabled=busy||(get('action').value!=='CREATE'&&(!get('user').value||!get('role').value));
    get('probe-password').disabled=busy||!state?.users?.some(row=>row.USERNAME===get('user').value&&row.AUTHENTICATION_TYPE==='PASSWORD');
  }
  function invalidate(){plan=null;get('review').hidden=true;get('consent').checked=false;get('confirm').value='';get('password').value='';controls();}
  function options(node,values){node.replaceChildren(...values.map(value=>{const o=document.createElement('option');o.value=value;o.textContent=value;return o;}));}
  function detail(){invalidate();get('probe-password').value='';get('probe-consent').checked=false;text('probe-result','');
    const user=get('user').value,row=state.users.find(r=>r.USERNAME===user);
    text('detail',row?[row.ACCOUNT_STATUS,row.AUTHENTICATION_TYPE,row.SCHEMA??''].filter(Boolean).join(' · '):t('ddsIdentity.empty','No local users'));
    get('assignments').replaceChildren(...userAssignments(state,user).map(r=>{const li=document.createElement('li');li.textContent=[r.DATA_ROLE,r.START_TIME,r.END_TIME].filter(Boolean).join(' · ');return li;}));
    text('next',!state.users.length?t('ddsLocal.needUsers','먼저 비밀번호 인증 로컬 사용자를 만드세요.'):
      !localRoles(state.roles).length?t('ddsLocal.needRole','ADMIN으로 Data Role을 만들고 접속 권한을 연결하세요.'):
      !userAssignments(state,user).length?t('ddsLocal.needAssignment','선택 사용자에게 Data Role을 부여하세요.'):
      t('ddsLocal.chooseTarget','데이터 소유자와 테이블을 선택한 뒤 해당 사용자의 비밀번호로 조회하세요.'));
    controls();
  }
  function mode(){invalidate();const create=get('action').value==='CREATE',noRoles=!localRoles(state?.roles??[]).length;get('name-field').hidden=!create;get('name').required=create;get('auth-field').hidden=!create;get('role-field').hidden=create||noRoles;get('no-roles').hidden=create||!noRoles;}
  async function run(work){if(busy)return;busy=true;controls();text('message',t('ddsManage.working','Working'));try{await work();}catch(e){invalidate();text('message',e.message);}finally{busy=false;controls();}}
  async function load(){invalidate();state=null;revision='';get('content').hidden=true;get('next').textContent='';const data=await assistantApi('/db/security/manage/identities');state=data.state;revision=data.revision;
    options(get('user'),state.users.map(r=>r.USERNAME));options(get('role'),['',...localRoles(state.roles)]);detail();mode();
    options(get('probe-owner'),[]);options(get('table'),[]);
    const targets=await assistantApi('/db/security/manage/identity-probe-targets');options(get('probe-owner'),['',...targets.owners]);
    if(!state.users.length)get('edit').open=true;get('content').hidden=false;text('message',t('ddsManage.loaded','Loaded'));controls();
  }
  get('load').addEventListener('click',()=>run(load));get('user').addEventListener('change',detail);
  document.addEventListener('dds-configuration-changed',event=>{if(event.detail?.kind==='ROLE')run(load);});
  get('action').addEventListener('change',mode);get('form').addEventListener('input',invalidate);
  get('probe-owner').addEventListener('change',()=>run(async()=>{
    options(get('table'),[]);get('probe-password').value='';get('probe-consent').checked=false;
    const data=await assistantApi('/db/security/manage/identity-probe-targets?'+new URLSearchParams({owner:get('probe-owner').value}));
    options(get('table'),['',...data.tables]);text('message',data.tables.length?t('ddsManage.loaded','Loaded'):t('ddsLocal.noTables','선택 소유자에 조회할 테이블이 없습니다. 데이터 소유자를 확인하세요.'));
  }));
  get('table').addEventListener('change',controls);
  get('form').addEventListener('submit',e=>{e.preventDefault();run(async()=>{
    const create=get('action').value==='CREATE';invalidate();
    plan=await post('identity-preview',{revision,draft:{action:get('action').value,username:create?get('name').value:get('user').value,
      role:create?'':get('role').value,passwordAuthentication:create&&get('auth').checked}});
    text('sql',plan.sql);text('confirm-label',plan.confirmation);get('password-field').hidden=!plan.draft.passwordAuthentication;get('review').hidden=false;text('message',t('ddsManage.review','Review'));
  });});
  get('confirm').addEventListener('input',controls);get('consent').addEventListener('change',controls);
  get('probe-form').addEventListener('input',()=>text('probe-result',''));
  get('apply').addEventListener('click',()=>{
    if(!canApply(plan,get('confirm').value,get('consent').checked,busy))return;
    const payload={token:plan.token,confirmation:get('confirm').value,consent:true,password:get('password').value};invalidate();
    run(async()=>{try{await post('identity-apply',payload);}finally{payload.password='';}await load();text('message',t('ddsManage.verified','Verified'));});
  });
  get('probe-form').addEventListener('submit',e=>{e.preventDefault();if(!localProbeReady(state,get('user').value,get('probe-owner').value,get('table').value))return;const payload={owner:get('probe-owner').value,username:get('user').value,password:get('probe-password').value,table:get('table').value,consent:get('probe-consent').checked};
    get('probe-password').value='';get('probe-consent').checked=false;text('probe-result','');
    run(async()=>{try{text('probe-result',probeSummary(await post('identity-probe',payload)));text('message',t('ddsIdentity.probeDone','Read observation completed'));}finally{payload.password='';}});
  });
  for(const [selector,action] of [['[data-dds-create-user]','CREATE'],['[data-dds-assign-user]','GRANT'],['[data-dds-probe-user]','PROBE']])
    document.querySelectorAll(selector).forEach(button=>button.addEventListener('click',()=>run(async()=>{await load();if(action==='PROBE'){get('probe').open=true;}else{get('action').value=action;mode();get('edit').open=true;}})));
  controls();
});
