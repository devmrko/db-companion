import {assistantApi} from './ai-assistant.mjs';
import {t} from './i18n.mjs';

/** Shared account picker: clear stale choices before loading, preserve only still-valid selection. */
export async function loadAccountOptions(select,{includeAdmin=false}={}){
 const selected=select.value;
 select.replaceChildren(new Option(t('accountGrant.select','계정을 선택하세요'),''));
 const accounts=await assistantApi('/db/accounts/targets'+(includeAdmin?'?includeAdmin=true':''));
 for(const item of accounts)select.add(new Option(item.name+' · '+item.accountStatus,item.name));
 select.value=accounts.some(a=>a.name===selected)?selected:'';
 return accounts;
}
