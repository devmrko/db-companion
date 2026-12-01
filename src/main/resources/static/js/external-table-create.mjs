import {t} from './i18n.mjs';
import {assistantApi,assistantPost} from './ai-assistant.mjs';

const label=key=>t('externalCreate.'+key,key);
export const canCreateHere=(schema,login)=>!!schema&&schema===login;
export const canApplyCreate=(plan,typed,consent,busy)=>!!plan&&typed===plan.confirmation&&consent&&!busy;
export function createDraft(schema,values){
  return {schema,table:values.table.trim().toUpperCase(),credential:values.credential.trim().toUpperCase(),uris:values.uris,columns:values.columns,
    format:values.format,delimiter:values.format==='CSV'?values.delimiter:'COMMA',skipHeader:values.format==='CSV'&&values.skipHeader};
}
// Server preview -> exact table name + consent -> one create call. Inputs change invalidate the preview.
export function createDialog(root,onCreated){
  const get=key=>root.querySelector(`[data-xt-${key}]`),dialog=get('dialog'),csrf=root.querySelector('[data-catalog-csrf]');
  let plan=null,busy=false;
  const note=text=>{get('message').textContent=text;};
  function controls(){
    get('preview').disabled=busy;get('apply').disabled=!canApplyCreate(plan,get('confirm').value,get('consent').checked,busy);get('close').disabled=busy;
    const csv=get('format').value==='CSV';get('delimiter-field').hidden=!csv;get('header-field').hidden=!csv;
  }
  function invalidate(){plan=null;get('review').hidden=true;get('confirm').value='';get('consent').checked=false;controls();}
  get('form').addEventListener('input',invalidate);get('form').addEventListener('change',invalidate);
  get('confirm').addEventListener('input',controls);get('consent').addEventListener('change',controls);
  get('close').addEventListener('click',()=>{if(!busy)dialog.close();});
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  const values=()=>({table:get('table').value,credential:get('credential').value,uris:get('uris').value,columns:get('columns').value,format:get('format').value,delimiter:get('delimiter').value,skipHeader:get('header').checked});
  get('preview').addEventListener('click',async()=>{
    if(busy)return;invalidate();busy=true;controls();note(t('ui.8bf609c884ca','불러오는 중…'));
    try{plan=await assistantApi(root.dataset.base+'/tables/create/preview',assistantPost(csrf,createDraft(root.dataset.schema,values())));
      get('sql').textContent=plan.sql;get('confirm-label').textContent=t('externalCreate.confirm','확인 문구 입력: {0}',plan.confirmation);get('review').hidden=false;note(label('review'));
    }catch(ex){note(ex.message);}finally{busy=false;controls();}
  });
  get('apply').addEventListener('click',async()=>{
    if(!canApplyCreate(plan,get('confirm').value,get('consent').checked,busy))return;
    const current=plan,payload={token:plan.token,confirmation:get('confirm').value};plan=null;busy=true;controls();note(t('ui.8bf609c884ca','불러오는 중…'));
    try{const receipt=await assistantApi(root.dataset.base+'/tables/create/apply',assistantPost(csrf,payload));
      get('review').hidden=true;
      if(receipt.status==='VERIFIED'){dialog.close();await onCreated(receipt.table);}
      else note([label('uncertain'),receipt.error].filter(Boolean).join(' · '));
    }catch(ex){get('review').hidden=true;note(ex.message);}finally{busy=false;controls();}
  });
  return ()=>{if(busy)return;get('form').reset();invalidate();note('');dialog.showModal();get('table').focus();};
}
