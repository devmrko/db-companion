import {assistantApi} from './ai-assistant.mjs';
import {t} from './i18n.mjs';

export function historySetupUrl(database,user,table){
 return '/tables/history/setup?'+new URLSearchParams({schema:user,table,database,delegate:user});
}
export function mountAccountHistory(root){
 const section=root.querySelector('[data-account-history]'),name=root.querySelector('[data-ag-name]');
 const get=key=>section.querySelector(`[data-ah-${key}]`);
 let generation=0,busy=false;
 const updateLink=()=>{get('metadata').hidden=!get('table').value;if(get('table').value)get('metadata').href=historySetupUrl(section.dataset.database,name.value,get('table').value);};
 function reset(){
  generation++;busy=false;get('table').replaceChildren();get('table').disabled=true;updateLink();
  for(const key of ['sql','load','profile','rows'])get(key).disabled=!name.value;
  section.querySelectorAll('[data-ah-schema]').forEach(node=>{node.value=name.value;});
  get('status').textContent=name.value?name.value+' · '+t('accountHistory.pending','권한 부여와 이력 설치·위임은 별도 단계입니다. 아래 항목을 확인하세요.'):t('accountHistory.choose','위에서 대상 계정을 선택하세요.');
 }
 name.addEventListener('input',reset);name.addEventListener('change',reset);
 get('table').addEventListener('change',updateLink);
 get('load').addEventListener('click',async()=>{
  if(busy||!name.value)return;busy=true;const current=++generation,target=name.value;get('load').disabled=true;get('table').disabled=true;get('metadata').hidden=true;
  get('status').textContent=t('accountGrant.working','처리 중…');
  try{
   const tables=await assistantApi('/db/accounts/history-targets?'+new URLSearchParams({name:target}));
   if(current!==generation)return;
   get('table').replaceChildren(...tables.map(table=>new Option(table,table)));
   get('table').disabled=!tables.length;updateLink();
   get('status').textContent=target+' · '+t(tables.length?'accountHistory.selectTable':'accountHistory.empty',tables.length?'테이블을 선택해 ADMIN 설치 → 사용자 위임을 진행하세요.':'대상 테이블이 없습니다. 일반 계정에서 업무 테이블을 만든 뒤 다시 조회하세요.');
  }catch(error){if(current===generation)get('status').textContent=error.message;}
  finally{if(current===generation){busy=false;get('load').disabled=false;}}
 });
 get('sql').addEventListener('click',()=>{
  const operation=root.querySelector('[data-ag-operation]');operation.value='OWN_SQL_CACHE';operation.dispatchEvent(new Event('input',{bubbles:true}));root.querySelector('[data-ag-preview]').focus();
 });
 reset();
}
if(typeof document!=='undefined')document.querySelectorAll('[data-privilege-setup]').forEach(mountAccountHistory);
