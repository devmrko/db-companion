import {assistantApi,assistantPost} from './ai-assistant.mjs';
import {t} from './i18n.mjs';

export function mountRetention(root,csrf){
  const field=root.querySelector('[data-retention-days]');
  const save=root.querySelector('[data-retention-save]');
  const preview=root.querySelector('[data-retention-preview]');
  const dialog=root.querySelector('dialog');
  const confirm=root.querySelector('[data-retention-confirm]');
  const consent=root.querySelector('[data-retention-consent]');
  const message=root.querySelector('[role=status]');
  const api='/ai-executions/sql/archive/retention';
  let policy=null, plan=null, busy=false;
  function controls(){
    field.disabled=save.disabled=busy||!policy;
    preview.disabled=busy||!policy?.days||Number(field.value)!==policy.days;
    confirm.disabled=busy||!consent.checked||!plan?.rows.length;
  }
  async function work(action){
    if(busy)return;
    busy=true;controls();message.textContent='';
    try{await action();}catch(error){message.textContent=error.message;}finally{busy=false;controls();}
  }
  function show(result){
    policy=result;
    field.value=result.days||'';
    root.querySelector('[data-retention-storage]').hidden=!result.needsStorage;
  }
  save.addEventListener('click',()=>work(async()=>{
    if(!field.reportValidity())return;
    show(await assistantApi(api+'/save',assistantPost(csrf,{expectedDays:policy.days,days:Number(field.value)})));
    message.textContent=t('archive.retention.saved');
  }));
  preview.addEventListener('click',()=>work(async()=>{
    plan=null;
    plan=await assistantApi(api+'/preview',assistantPost(csrf,{}));
    root.querySelector('[data-retention-summary]').textContent=plan.owner+' · '+plan.cutoff+' · '+plan.rows.length;
    root.querySelector('pre').textContent=plan.rows.map(row=>row.key+'  '+row.lastSeen).join('\n');
    consent.checked=false;dialog.showModal();
  }));
  confirm.addEventListener('click',()=>work(async()=>{
    const ticket=plan;
    plan=null;
    dialog.close();
    const receipt=await assistantApi(api+'/apply',assistantPost(csrf,{token:ticket.token,consent:consent.checked}));
    message.textContent=t('archive.retention.deleted')+' '+receipt.deleted;
    root.dispatchEvent(new CustomEvent('archive-retention-purged',{bubbles:true}));
  }));
  root.querySelector('[data-retention-cancel]').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{plan=null;controls();});
  consent.addEventListener('change',controls);
  field.addEventListener('input',controls);
  controls();
  return async ready=>{
    root.hidden=!ready;
    if(ready)await work(async()=>{policy=null;show(await assistantApi(api));});
  };
}
