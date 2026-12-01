import {assistantApi} from './ai-assistant.mjs';
import {historyDiagnosticLines} from './metadata-history.mjs';
import {t} from './i18n.mjs';

export function handoffControls(value) {
  const admin=value?.administrator===true&&value?.targetSelected===true;
  return {enable:admin&&value?.state?.canManage===true,
    manage:admin&&value?.state?.installed===true&&value?.state?.healthy===true};
}
if(typeof document!=='undefined')document.querySelectorAll('[data-history-handoff]').forEach(root=>{
  const get=name=>root.querySelector(`[data-handoff-${name}]`),access=root.querySelector('[data-history-access]');
  access.dataset.expectedDatabase=root.dataset.database;access.dataset.individualOnly='true';access.dataset.allowedDelegate=root.dataset.delegate;
  const open=access.querySelector('[data-access-open]');open.hidden=true;
  for(const option of access.querySelector('[data-access-operation]').options)option.hidden=!['ENABLE','MANAGE'].includes(option.value);
  let busy=false,allowed={enable:false,manage:false};
  async function refresh(){
    if(busy)return;busy=true;get('refresh').disabled=true;get('enable').disabled=true;get('manage').disabled=true;get('verified').hidden=true;
    get('status').textContent=t('history.access.loading','대상과 현재 권한을 확인하고 있습니다…');
    try {
      const value=await assistantApi('/tables/history/setup/status?'+new URLSearchParams({schema:root.dataset.schema,table:root.dataset.table,database:root.dataset.database,delegate:root.dataset.delegate}));
      allowed=handoffControls(value);get('enable').disabled=!allowed.enable;get('manage').disabled=!allowed.manage;
      const next=value.targetSelected!==true?t('history.handoff.select','현재 연결에서 대상 스키마 선택')
        :t(value.administrator?'history.handoff.adminReady':'history.handoff.adminRequired',value.administrator?'관리 계정 확인':'같은 DB의 ADMIN으로 로그인한 뒤 다시 확인하세요.');
      get('status').textContent=[value.loginUser,value.database,value.schema+'.'+value.table,
        next].join(' · ');
      get('diagnostics').replaceChildren(...historyDiagnosticLines(value.state?.setup?.diagnostics).map(line=>{const p=document.createElement('p');p.textContent=line;return p;}));
      get('verified').hidden=value.verified!==true;
    }catch(error){allowed={enable:false,manage:false};get('status').textContent=error.message;}
    finally{busy=false;get('refresh').disabled=false;}
  }
  for(const [name,operation]of [['enable','ENABLE'],['manage','MANAGE']])get(name).addEventListener('click',()=>{if(busy||!allowed[name])return;access.dataset.initialOperation=operation;open.click();});
  // Login in another tab replaces this browser session and its CSRF token.
  get('refresh').addEventListener('click',()=>window.location.reload());
  document.addEventListener('metadata-history-access-changed',refresh);
  refresh();
});
