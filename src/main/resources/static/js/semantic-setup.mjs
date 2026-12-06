import {t} from './i18n.mjs';

// Only profile screens can be return destinations; never navigate to supplied hosts.
export function profileReturnPath(value,origin) {
  try {
    const url=new URL(value,origin);
    if(url.origin!==origin||!['/ai-profiles','/ai-profiles/detail'].includes(url.pathname)||url.username||url.password)return null;
    return url.pathname+url.search+'#semantic-context';
  }catch{return null;}
}
export function callbackSignatureReady(details) {
  if(!Array.isArray(details)||details.length!==1)return false;
  const detail=details[0],types=new Set((detail.objects||[]).filter(o=>o.status==='VALID').map(o=>o.type));
  if(detail.definition?.member ? !types.has('PACKAGE')||!types.has('PACKAGE BODY') : !types.has('FUNCTION'))return false;
  const args=detail.arguments||[];
  return args.length===2&&args[0].subprogramId===args[1].subprogramId
    &&args.some(a=>a.position===0&&a.type==='CLOB')
    &&args.some(a=>a.position===1&&a.type==='CLOB'&&a.direction==='IN');
}
export function managedCallbackReady(status) {
  return status?.dictionary==='READY'&&status.text==='READY'&&status.function==='READY';
}
export function setupLink(returnPath,origin) {
  const path=profileReturnPath(returnPath,origin);
  return '/db/functions/glossary-search'+(path?'?'+new URLSearchParams({returnTo:path}):'');
}
export function mountSetupReturn(root,location=window.location) {
  const path=profileReturnPath(new URLSearchParams(location.search).get('returnTo')||'',location.origin);
  const link=root.querySelector('[data-gf-return]');
  if(path){link.href=path;link.hidden=false;link.textContent=t('semanticSetup.return','프로필 설정으로 돌아가기');}
  const prepare=root.querySelector('[data-gf-prepare]');
  if(prepare)prepare.href='/business-glossary?'+new URLSearchParams({callbackSetup:'1',...(path?{returnTo:path}:{})});
}
export function mountGlossarySetupReturn(root,location=window.location) {
  const params=new URLSearchParams(location.search);
  if(params.get('callbackSetup')!=='1')return;
  const link=root.querySelector('[data-glossary-setup-return]');
  link.href=setupLink(params.get('returnTo')||'',location.origin);link.hidden=false;
  root.querySelector('[data-glossary-storage-panel]').open=true;
}
