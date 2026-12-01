import {assistantApi,assistantPost} from './ai-assistant.mjs';
import {t} from './i18n.mjs';
import {loadAccountOptions} from './account-options.mjs';
export function mountAccountGrants(root){
 const get=k=>root.querySelector('[data-ag-'+k+']'),label=k=>t('accountGrant.'+k,k),post=(path,data)=>assistantApi('/db/accounts/'+path,assistantPost(get('csrf'),data));
 let plan=null,busy=false;
 const own=()=>get('operation').value==='OWN_SQL_CACHE';
 const controls=()=>{for(const key of ['name','operation','refresh','consent','confirmation'])get(key).disabled=busy;get('confirmation-field').hidden=!own();get('preview').disabled=busy||!get('name').value;get('apply').disabled=busy||!plan||!get('consent').checked||own()&&get('confirmation').value!==plan.confirmation;};
 const clear=()=>{plan=null;get('review').hidden=true;get('consent').checked=false;get('confirmation').value='';get('raw-warning').hidden=true;controls();};
 async function run(action){if(busy)return;busy=true;controls();get('message').textContent=label('working');try{await action();}catch(e){get('message').textContent=e.message;}finally{busy=false;controls();}}
 for(const key of ['name','operation'])get(key).addEventListener('input',clear);
 get('consent').addEventListener('change',controls);get('confirmation').addEventListener('input',controls);
 const params=new URLSearchParams(location.search),target=params.get('historyTarget'),database=params.get('historyDb');
 const load=()=>run(async()=>{clear();get('result').textContent='';const accounts=await loadAccountOptions(get('name'));if(target&&database===root.dataset.database&&accounts.some(a=>a.name===target)){get('name').value=target;get('operation').value='OWN_SQL_CACHE';}get('message').textContent=target&&database!==root.dataset.database?t('ownSqlCache.databaseMismatch','접속 DB를 확인하세요. 전달된 다른 DB의 대상 계정을 선택하지 않았습니다.'):label(accounts.length?'choose':'empty');});
 get('refresh').addEventListener('click',load);
 get('preview').addEventListener('click',()=>{if(!get('name').value)return;run(async()=>{clear();get('result').textContent='';plan=await post(own()?'own-sql-cache/preview':'privilege-preview',{name:get('name').value,operation:get('operation').value});get('sql').textContent=plan.statements.join(';\n')+(plan.statements.length?';':'');get('confirmation').placeholder=plan.confirmation||'';get('raw-warning').hidden=!plan.existingDirectRawGrant;get('review').hidden=false;get('message').textContent=own()?t('ownSqlCache.review','제한뷰 SQL과 DB 사용자 필터, 대상 계정을 확인하세요.'):label('help');});});
 get('apply').addEventListener('click',()=>{if(!plan||busy||!get('consent').checked||own()&&get('confirmation').value!==plan.confirmation)return;const scoped=own(),payload={token:plan.token,confirmed:true,...(scoped?{confirmation:get('confirmation').value,scopeConsent:true}:{})};run(async()=>{clear();const status=await post(scoped?'own-sql-cache/apply':'privilege-apply',payload);get('result').textContent=JSON.stringify(status,null,2);get('message').textContent=scoped?t('ownSqlCache.configured','제한뷰와 SELECT 위임을 확인했습니다. 일반 계정으로 다시 로그인해 원천을 새로고침하고 실제 조회를 확인하세요.'):label('done');});});
 return load();
}
if(typeof document!=='undefined')document.querySelectorAll('[data-privilege-setup]').forEach(mountAccountGrants);
