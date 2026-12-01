import {assistantApi,assistantPost} from './ai-assistant.mjs';
import {t} from './i18n.mjs';
const label=key=>t('externalManage.'+key,key);
const node=(tag,text,css)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(css)e.className=css;return e;};
const field=(caption,control)=>{const e=node('label',undefined,'app-field');e.append(node('span',caption),control);return e;};
const input=()=>node('input',undefined,'form-control');
const button=(text,action)=>{const e=node('button',text,'btn app-btn app-btn-secondary');e.type='button';e.addEventListener('click',action);return e;};
export const canConfirm=(plan,confirmation,consent,busy)=>!!plan&&plan.confirmation===confirmation&&consent&&!busy;
export function parseExternalColumns(text){
 const rows=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 if(!rows.length||rows.length>50)throw new Error(label('columnsInvalid'));
 const names=new Set();return rows.map(row=>{
  const m=/^([A-Z][A-Z0-9_]{0,127})\s+(NUMBER|VARCHAR2\(([1-9][0-9]{0,3})\))$/.exec(row);
  if(!m||names.has(m[1])||m[3]&&Number(m[3])>4000)throw new Error(label('columnsInvalid'));
  names.add(m[1]);return {name:m[1],type:m[2]==='NUMBER'?'NUMBER':'VARCHAR2',length:Number(m[3]||0)};
 });
}
export function externalAclLink(user,uri){
 const url=new URL(uri);if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)throw new Error(label('uriHelp'));
 return '/db/accounts?'+new URLSearchParams({networkUser:user,networkHost:url.hostname})+'#ai-network';
}
export function catalogLifecycle(host,entry,base,csrf,changed){
 let active=true,plan=null,busy=false;
 const box=node('details',undefined,'app-disclosure'),body=node('div',undefined,'app-disclosure-body app-glossary-form');box.append(node('summary',label('catalogChange')),body);
 const action=node('select',undefined,'form-select'),confirmation=input(),consent=input();consent.type='checkbox';
 for(const value of ['ENABLE','DISABLE','UNMOUNT']){const o=node('option',label(value));o.value=value;action.append(o);}
 const sql=node('pre',undefined,'app-preview-source'),status=node('p'),review=node('section');review.hidden=true;status.setAttribute('role','status');
 const apply=button(label('apply'),async()=>{
  if(!canConfirm(plan,confirmation.value,consent.checked,busy))return;
  const request={token:plan.token,confirmation:confirmation.value,consent:true};plan=null;busy=true;controls();
  try{const result=await assistantApi(base+'/catalogs/change',assistantPost(csrf,request));if(!active)return;status.textContent=label(result.status==='VERIFIED'?'verified':'unconfirmed');if(result.status==='VERIFIED')await changed();}
  catch(ex){if(active)status.textContent=ex.message;}finally{busy=false;if(active)controls();}
 });
 const preview=button(label('preview'),async()=>{plan=null;review.hidden=true;busy=true;controls();try{
  const result=await assistantApi(base+'/catalogs/change-preview',assistantPost(csrf,{name:entry.name,action:action.value}));if(!active)return;plan=result;sql.textContent=result.sql;confirmation.value='';confirmation.placeholder=result.confirmation;consent.checked=false;review.hidden=false;status.textContent=result.confirmation;
 }catch(ex){if(active)status.textContent=ex.message;}finally{busy=false;if(active)controls();}});
 function controls(){action.disabled=busy;preview.disabled=busy;confirmation.disabled=consent.disabled=busy;apply.disabled=!canConfirm(plan,confirmation.value,consent.checked,busy);}
 action.addEventListener('change',()=>{plan=null;review.hidden=true;controls();});confirmation.addEventListener('input',controls);consent.addEventListener('change',controls);
 review.append(sql,field(label('confirmation'),confirmation),field(label('consent'),consent),apply);body.append(node('p',label('catalogScope')),field(label('action'),action),preview,status,review);host.append(box);controls();
 return ()=>{active=false;plan=null;};
}
export function externalTableEditor(host,{schema,base,csrf,created}){
 let plan=null,busy=false,loaded=false;
 const box=node('details',undefined,'app-card app-module-card'),body=node('div',undefined,'app-glossary-form');box.append(node('summary',label('createTable')),body);host.append(box);
 const name=input(),uri=input(),credential=node('select',undefined,'form-select'),columns=node('textarea',undefined,'form-control'),header=input(),consent=input(),confirmation=input();header.type=consent.type='checkbox';header.checked=true;columns.rows=4;columns.value='SHIPMENT_ID NUMBER\nTRACKING_NO VARCHAR2(40)\nASSIGNED_USER VARCHAR2(128)';name.maxLength=128;uri.maxLength=2048;columns.maxLength=16000;
 const status=node('p'),sql=node('pre',undefined,'app-preview-source'),review=node('section'),acl=node('a',label('acl'),'btn app-btn app-btn-secondary');status.setAttribute('role','status');review.hidden=true;acl.hidden=true;
 const refresh=button(label('credentials'),async()=>{busy=true;controls();try{const data=await assistantApi(base+'/tables/options');credential.replaceChildren();for(const value of data.credentials){const o=node('option',value);o.value=value;credential.append(o);}loaded=true;}catch(ex){status.textContent=ex.message;}finally{busy=false;controls();}});
 const preview=button(label('preview'),async()=>{clear();busy=true;controls();try{
  const value={schema,name:name.value.trim().toUpperCase(),credential:credential.value,uri:uri.value.trim(),columns:parseExternalColumns(columns.value),header:header.checked};
  plan=await assistantApi(base+'/tables/preview',assistantPost(csrf,value));sql.textContent=plan.sql;confirmation.value='';confirmation.placeholder=plan.confirmation;review.hidden=false;acl.href=externalAclLink(schema,value.uri);acl.hidden=false;status.textContent=plan.confirmation;
 }catch(ex){status.textContent=ex.message;}finally{busy=false;controls();}});
 const apply=button(label('createTable'),async()=>{if(!canConfirm(plan,confirmation.value,consent.checked,busy))return;const request={token:plan.token,confirmation:confirmation.value,consent:true};plan=null;busy=true;controls();try{const result=await assistantApi(base+'/tables/create',assistantPost(csrf,request));status.textContent=label(result.status==='CREATED'?'created':'unconfirmed');if(result.status==='CREATED')await created();}catch(ex){status.textContent=ex.message;}finally{busy=false;controls();}});
 function controls(){for(const e of [name,uri,credential,columns,header,refresh,confirmation,consent])e.disabled=busy;preview.disabled=busy||!loaded||!credential.value;apply.disabled=!canConfirm(plan,confirmation.value,consent.checked,busy);}
 function clear(){plan=null;review.hidden=true;consent.checked=false;acl.hidden=true;controls();}
 for(const e of [name,uri,credential,columns,header])e.addEventListener('input',clear);confirmation.addEventListener('input',controls);consent.addEventListener('change',controls);
 review.append(sql,field(label('confirmation'),confirmation),field(label('consent'),consent),apply);
 body.append(node('p',label('tableScope')),field(label('name'),name),refresh,field('Credential',credential),field(label('uri'),uri),node('p',label('uriHelp'),'app-muted'),field(label('columns'),columns),node('p',label('columnsHelp'),'app-muted'),field(label('header'),header),preview,acl,status,review);controls();return box;
}
