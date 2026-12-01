import {assistantApi,assistantPost} from './ai-assistant.mjs';
import {t} from './i18n.mjs';
import {loadAccountOptions} from './account-options.mjs';
export const networkCanApply=(plan,consent,busy)=>!!plan&&consent&&!busy;
export const networkInput=(name,provider,customHost='')=>({name:name.trim(),provider,customHost:provider==='CUSTOM'?customHost.trim():null});
export function networkHandoff(search){const p=new URLSearchParams(search),name=p.get('networkUser'),host=p.get('networkHost');return name&&host&&/^[A-Z][A-Z0-9_]{2,29}$/.test(name)&&host.length<=253&&/^[a-z0-9.-]+$/.test(host)?{name,host}:null;}
if(typeof document!=='undefined')document.querySelectorAll('[data-ai-network]').forEach(root=>{
 const get=k=>root.querySelector('[data-an-'+k+']'),label=k=>t('aiNetwork.'+k,k),post=(path,data)=>assistantApi('/db/accounts/ai-network/'+path,assistantPost(get('csrf'),data));
 let plan=null,busy=false;
 const controls=()=>{const custom=get('provider').value==='CUSTOM';get('host-field').hidden=!custom;get('host').required=custom;for(const k of ['name','provider','host','refresh','consent'])get(k).disabled=busy;for(const k of ['status','preview'])get(k).disabled=busy||!get('name').value||custom&&!get('host').value.trim();get('apply').disabled=!networkCanApply(plan,get('consent').checked,busy);};
 const clear=()=>{plan=null;get('review').hidden=true;get('consent').checked=false;controls();};
 const input=()=>networkInput(get('name').value,get('provider').value,get('host').value);
 async function run(action){if(busy)return;busy=true;controls();get('message').textContent=label('working');try{await action();}catch(e){get('message').textContent=e.message;}finally{busy=false;controls();}}
 for(const k of ['name','provider','host'])get(k).addEventListener('input',()=>{clear();get('result').textContent='';get('message').textContent='';});
 get('consent').addEventListener('change',controls);
 const handoff=networkHandoff(location.search);
 const load=()=>run(async()=>{clear();get('result').textContent='';const accounts=await loadAccountOptions(get('name'),{includeAdmin:true});if(handoff&&accounts.some(a=>a.name===handoff.name)){get('name').value=handoff.name;get('provider').value='CUSTOM';get('host').value=handoff.host;}get('message').textContent=label('chooseAccount');});
 get('refresh').addEventListener('click',load);
 get('status').addEventListener('click',()=>{if(!get('name').value)return;run(async()=>{clear();const state=await post('status',input());get('result').textContent=JSON.stringify(state,null,2);get('message').textContent=label('checked');});});
 get('preview').addEventListener('click',()=>{if(!get('name').value)return;run(async()=>{clear();get('result').textContent='';plan=await post('preview',input());get('sql').textContent=plan.sql;get('result').textContent=JSON.stringify(plan.before,null,2);get('review').hidden=false;get('message').textContent=label('scope');});});
 get('apply').addEventListener('click',()=>{if(!networkCanApply(plan,get('consent').checked,busy))return;const token=plan.token;run(async()=>{clear();const result=await post('apply',{token,confirmed:true});get('result').textContent=JSON.stringify(result,null,2);get('message').textContent=label('done');});});
 load();
});
