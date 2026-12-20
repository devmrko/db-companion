import {t} from './i18n.mjs';

// Deliberately omit account names, diagnostics and individual audit records.
export function collectionFields(state){
  return [
    ['sourceState',state.source+' · '+state.sourceState],
    ['store',state.store+' / '+state.packageState],
    ['job',state.jobState+' · '+(state.enabled?t('audit.enabled','켜짐'):t('audit.disabled','꺼짐'))],
    ['lastSuccess',state.config.LAST_SUCCESS||'—']
  ];
}
