import {t} from './i18n.mjs';
import {assistantApi,assistantPost} from './ai-assistant.mjs';

const label=key=>t('aclManage.'+key,key);
const PRIVILEGES=['connect','resolve','http'];
export const canManageAcl=(login,schema)=>login==='ADMIN'&&schema==='ADMIN';
export const canApplyAcl=(plan,typed,consent,busy)=>!!plan&&typed===plan.confirmation&&consent&&!busy;
/** Mirrors the server rule: only a plain direct grant of connect/resolve/http can be removed here. */
export function removableAce(acl){
  return !!acl&&acl.grantType==='GRANT'&&acl.invertedPrincipal==='NO'&&!acl.startDate&&!acl.endDate
    &&['DATABASE','DATABASE USER'].includes(acl.principalType)&&PRIVILEGES.includes(String(acl.privilege).toLowerCase());
}
const port=value=>value===''||value==null?null:Number(value);
export function aclDraft(action,values){
  return {action,host:values.host.trim(),principal:values.principal.trim().toUpperCase(),lowerPort:port(values.lowerPort),upperPort:port(values.upperPort),privileges:values.privileges};
}
export function aclDialog(root,onChanged){
  const get=key=>root.querySelector(`[data-am-${key}]`),dialog=get('dialog'),csrf=root.querySelector('[data-catalog-csrf]');
  const boxes=[...root.querySelectorAll('[data-am-privilege]')];let plan=null,busy=false,action='ADD';
  const note=text=>{get('message').textContent=text;};
  function controls(){get('preview').disabled=busy;get('apply').disabled=!canApplyAcl(plan,get('confirm').value,get('consent').checked,busy);get('close').disabled=busy;}
  function invalidate(){plan=null;get('review').hidden=true;get('confirm').value='';get('consent').checked=false;controls();}
  get('form').addEventListener('input',invalidate);get('form').addEventListener('change',invalidate);
  get('confirm').addEventListener('input',controls);get('consent').addEventListener('change',controls);
  get('close').addEventListener('click',()=>{if(!busy)dialog.close();});
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  const values=()=>({host:get('host').value,principal:get('principal').value,lowerPort:get('lower').value,upperPort:get('upper').value,privileges:boxes.filter(b=>b.checked).map(b=>b.value)});
  get('preview').addEventListener('click',async()=>{
    if(busy)return;invalidate();busy=true;controls();note(t('ui.8bf609c884ca','불러오는 중…'));
    try{plan=await assistantApi(root.dataset.base+'/acl/manage/preview',assistantPost(csrf,aclDraft(action,values())));
      get('sql').textContent=plan.sql;get('warning').textContent=label(action==='ADD'?'warnAdd':'warnRemove');
      get('confirm-label').textContent=t('aclManage.confirm','확인 문구 입력: {0}',plan.confirmation);get('review').hidden=false;note(label('review'));
    }catch(ex){note(ex.message);}finally{busy=false;controls();}
  });
  get('apply').addEventListener('click',async()=>{
    if(!canApplyAcl(plan,get('confirm').value,get('consent').checked,busy))return;
    const payload={token:plan.token,confirmation:get('confirm').value};plan=null;busy=true;controls();note(t('ui.8bf609c884ca','불러오는 중…'));
    try{const result=await assistantApi(root.dataset.base+'/acl/manage/apply',assistantPost(csrf,payload));get('review').hidden=true;
      if(result.status==='VERIFIED'){dialog.close();await onChanged();}else note(label('uncertain'));
    }catch(ex){get('review').hidden=true;note(ex.message);}finally{busy=false;controls();}
  });
  function open(mode,acl){
    if(busy)return;action=mode;get('form').reset();invalidate();note('');
    const fixed=mode==='REMOVE';get('title').textContent=label(fixed?'removeTitle':'addTitle');
    for(const node of [get('host'),get('principal'),get('lower'),get('upper'),...boxes])node.disabled=fixed;
    if(fixed){get('host').value=acl.host;get('principal').value=acl.principal;get('lower').value=acl.lowerPort??'';get('upper').value=acl.upperPort??'';
      boxes.forEach(b=>{b.checked=b.value===String(acl.privilege).toLowerCase();});}
    dialog.showModal();(fixed?get('preview'):get('host')).focus();
  }
  return {add:()=>open('ADD'),remove:acl=>open('REMOVE',acl)};
}
