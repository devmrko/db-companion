import {t} from './i18n.mjs';
export function aiFailureSummary(outcome){
  if(!outcome?.error)return '';
  if(outcome.error.includes('ORA-24247'))return t('aiFailure.networkAcl','DB 사용자의 외부 통신이 ACL로 차단되었습니다. ADMIN의 계정·권한 설정에서 해당 사용자와 호출 호스트의 통신 권한을 확인하세요. OCI IAM 호출 권한과는 별도입니다.');
  const code=(outcome.error+' '+(outcome.code||'')).match(/ORA-\d{5}/)?.[0]||'';
  return code==='ORA-20404'?t('firstUse.notFound','AI 제공자가 모델·리소스를 찾지 못했거나 접근을 허용하지 않았습니다. 모델·리전·구획·OCI IAM 설정을 확인하세요.'):
    t('firstUse.failure','AI 요청 결과를 확인하지 못했습니다. 아래 오류 상세와 관리자 안내를 확인하세요.')+(code?' · '+code:'');
}
export function renderAiFailure(host,outcome){
  const doc=host.ownerDocument,p=doc.createElement('p');p.className='app-alert is-error';p.textContent=aiFailureSummary(outcome);host.append(p);
  const network=outcome.error?.includes('ORA-24247');
  const a=doc.createElement('a');a.className='app-inline-link';a.href=network?'/db/accounts#ai-network':'/db/credentials';a.textContent=network?t('aiFailure.networkGuide','ADMIN · AI 제공자 통신 권한 설정'):t('firstUse.authGuide','인증·OCI CLI 권한 설정 안내');host.append(a);
  if(network&&outcome.networkHost){const context=doc.createElement('p');context.className='app-filter-message';context.textContent=t('aiFailure.networkHost','설정 대상 호스트: {0}. 직접 입력(CUSTOM)에서 URL·경로를 제외한 이 호스트 하나만 검토하세요.',outcome.networkHost);host.append(context);}
  const details=doc.createElement('details'),summary=doc.createElement('summary'),pre=doc.createElement('pre');summary.textContent=t('firstUse.errorDetail','오류 원문 · 코드 · 단계');pre.className='app-preview-value';pre.textContent=[outcome.error,outcome.code,outcome.phase,outcome.text].filter(Boolean).join('\n');details.append(summary,pre);host.append(details);
}
