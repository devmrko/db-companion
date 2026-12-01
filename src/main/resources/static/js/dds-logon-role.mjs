import {assistantApi,assistantPost} from './ai-assistant.mjs';
import {t} from './i18n.mjs';
import {requireAdminContext} from './dds-admin-context.mjs';

if(typeof document!=='undefined')document.querySelectorAll('[data-dds-logon]').forEach(root=>{
  if(!requireAdminContext(root))return;
  const get=name=>root.querySelector(`[data-dl-${name}]`),post=(path,data)=>assistantApi('/db/security/manage/'+path,assistantPost(get('csrf'),data));
  let busy=false,plan=null;
  function controls(){root.querySelectorAll('input,select,button').forEach(n=>n.disabled=busy);get('preview').disabled=busy||!get('data-role').value;get('apply').disabled=busy||!plan||!get('consent').checked;}
  function reset(){plan=null;get('review').hidden=true;get('consent').checked=false;controls();}
  async function work(action){if(busy)return;busy=true;controls();get('message').textContent=t('ddsManage.working','Working');try{await action();}catch(error){reset();get('message').textContent=error.message;}finally{busy=false;controls();}}
  async function load(){reset();get('form').hidden=true;get('empty').hidden=true;get('data-role').replaceChildren();const data=await assistantApi('/db/security/manage/logon-role-state');get('data-role').replaceChildren(...['',...data.dataRoles].map(name=>{const o=document.createElement('option');o.value=name;o.textContent=name;return o;}));get('form').hidden=!data.dataRoles.length;get('empty').hidden=!!data.dataRoles.length;get('message').textContent=t('ddsManage.loaded','Loaded');}
  get('load').addEventListener('click',()=>work(load));
  document.querySelectorAll('[data-dds-logon-open]').forEach(button=>button.addEventListener('click',()=>work(load)));
  document.addEventListener('dds-configuration-changed',event=>{if(event.detail?.kind==='ROLE')work(load);});
  get('form').addEventListener('input',reset);
  get('form').addEventListener('submit',event=>{event.preventDefault();work(async()=>{reset();plan=await post('logon-role-preview',{databaseRole:get('db-role').value,dataRole:get('data-role').value});get('sql').textContent=plan.statements.join(';\n')+';';get('review').hidden=false;get('message').textContent=t('ddsManage.review','Review');});});
  get('consent').addEventListener('change',controls);
  get('apply').addEventListener('click',()=>{if(busy||!plan||!get('consent').checked)return;const selected=plan;reset();work(async()=>{await post('logon-role-apply',{token:selected.token,confirmation:selected.confirmation,consent:true});await load();get('message').textContent=t('ddsManage.verified','Verified');});});
  controls();
});
