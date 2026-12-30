import {t} from './i18n.mjs';

export const sourceUrl=schema=>'/ai-profiles/semantic?'+new URLSearchParams({schema});
export function checkedSources(result){
  if(result?.supported===false && result.reason==='api'){
    throw Object.assign(new Error(t('semanticContext.api','필수 API를 확인하지 못했습니다. 실행 권한이 없으면 ADMIN 로그인 후 사용자 선택·권한 부여를 진행하세요.')),{sourceAccess:true});
  }
  if(result?.supported===false && result.reason==='version')throw new Error(t('semanticContext.version','앱 검증 버전 기준 미충족 또는 버전 확인 불가'));
  if(result?.supported===true && result.editable===false)throw new Error(t('semanticContext.ownerOnly','소유자 계정으로 로그인해야 설정할 수 있습니다.'));
  if(result?.supported!==true||result.editable!==true||!Array.isArray(result.sources)||
    result.sources.some(s=>!s||typeof s.name!=='string'||!s.name.trim()||typeof s.status!=='string'||!s.status.trim())){
    throw new Error(t('semanticContext.unavailable','DB 지원 여부를 확인하지 못했습니다. 권한과 연결을 확인하세요.'));
  }
  return result.sources;
}

// A preparation tab cannot authorize a change in the original tab. The caller
// owns the current target, draft and approval, and supplies its guarded retry.
export function showSourceSetup(host,{el,profile,error,retry}){
  const message=error?.message||t('nlPreset.none','사용 가능한 활성 소스가 없습니다.');
  host.append(el('p',message,'app-muted'));
  const access=error?.status===403||error?.sourceAccess;
  let settings;
  if(access||!error){
    const link=el('a',access?t('adminHelp.title','ADMIN 조치 안내')+' · DBMS_AI_SEM':
      t('semanticContext.create','Semantic Source 생성'),'app-link');
    link.target='_blank';link.rel='noopener noreferrer';
    if(access)link.href='/db/admin-help#semantic-access';
    else settings=link;
    host.append(link,el('p',t('credentialHandoff.returnHelp','새 탭에서 준비한 뒤 이 창으로 돌아와 목록을 새로고침하세요. 입력한 프로필 값은 유지됩니다.'),'app-muted'));
  }
  function selectProfile(name){
    if(!settings)return;
    settings.hidden=!name;
    if(name)settings.href='/ai-profiles/detail?'+new URLSearchParams({profile:name})+'#semantic-context';
    else settings.removeAttribute('href');
  }
  selectProfile(profile);
  host.append(retry(t('setup.inspect','다시 확인')));
  return {message,selectProfile};
}
