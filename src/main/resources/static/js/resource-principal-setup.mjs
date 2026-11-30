import {assistantApi,assistantPost} from './ai-assistant.mjs';
import {loadAccountOptions} from './account-options.mjs';
import {t} from './i18n.mjs';

export function principalSetupInput(operation,target){
 if(!['RP_USER','RP_DATABASE'].includes(operation)||operation==='RP_USER'&&!target)return null;
 return {schema:'ADMIN',kind:operation,name:'OCI$RESOURCE_PRINCIPAL',username:operation==='RP_DATABASE'?'ADMIN':target,body:''};
}

if(typeof document!=='undefined')document.querySelectorAll('[data-resource-principal]').forEach(root=>{
 const get=k=>root.querySelector('[data-rp-'+k+']'),label=k=>t('rpSetup.'+k,k);
 const post=(path,data)=>assistantApi('/db/objects/create/'+path,assistantPost(get('csrf'),data));
 let plan=null,busy=false;
 const input=()=>principalSetupInput(get('operation').value,get('name').value);
 const controls=()=>{
  const database=get('operation').value==='RP_DATABASE';get('target-field').hidden=database;get('refresh').hidden=database;
  for(const key of ['name','operation','refresh','consent'])get(key).disabled=busy;
  get('preview').disabled=busy||!input();get('apply').disabled=busy||!plan||!get('consent').checked;
  get('mode-help').textContent=label(database?'databaseHelp':'userHelp');
 };
 const clear=()=>{plan=null;get('consent').checked=false;get('review').hidden=true;get('result').textContent='';controls();};
 async function run(action){if(busy)return;busy=true;controls();get('message').textContent=label('working');try{await action();}catch(error){get('message').textContent=error.message;}finally{busy=false;controls();}}
 for(const key of ['name','operation'])get(key).addEventListener('input',()=>{clear();get('message').textContent='';});
 get('consent').addEventListener('change',controls);
 const load=()=>run(async()=>{clear();await loadAccountOptions(get('name'));get('message').textContent=label('choose');});
 get('refresh').addEventListener('click',load);
 get('preview').addEventListener('click',()=>{if(!input())return;run(async()=>{clear();const request=input();plan=await post('preview',request);get('sql').textContent=plan.sql;get('binding').textContent=label('binding')+' '+request.username;get('review').hidden=false;get('message').textContent=label('review');});});
 get('apply').addEventListener('click',()=>{
  if(busy||!plan||!get('consent').checked)return;
  const token=plan.token;plan=null;get('consent').checked=false;
  run(async()=>{const result=await post('apply',{token,consent:true,secret:''});get('result').textContent=JSON.stringify(result,null,2);get('message').textContent=label(result.verified?'done':'uncertain');});
 });
 load();
});
