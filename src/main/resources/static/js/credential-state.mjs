import {t} from './i18n.mjs';

export function credentialState(value){
  if(value==='TRUE')return t('credentials.enabled','활성');
  if(value==='FALSE')return t('credentials.disabled','비활성');
  return value||'—';
}
