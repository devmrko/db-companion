import {t} from './i18n.mjs';
const label=key=>t('credentialHandoff.'+key,key);

/** Open a separate setup tab: the profile draft stays in memory, never in browser storage. */
export function credentialCreationUrl() {
  return '/db/credentials?create=credential#credential-create';
}
export function mountCredentialHandoff(host,{doc=document,credentials=[],refresh}) {
  const node=(tag,text,css)=>{const el=doc.createElement(tag);el.textContent=text;if(css)el.className=css;return el;};
  const notice=node('p',credentials.length?label('returnHelp'):label('missing'),'app-muted app-field-help');
  notice.setAttribute('data-credential-handoff-note','');
  const actions=node('div','','app-editor-actions');
  const create=node('a',label('create'),'app-link');
  create.href=credentialCreationUrl();create.target='_blank';create.rel='noopener noreferrer';
  create.setAttribute('aria-label',label('createLabel'));create.setAttribute('data-credential-create-link','');
  const reload=node('button',label('refresh'),'app-btn app-btn-quiet');reload.type='button';
  reload.setAttribute('data-credential-refresh','');
  reload.addEventListener('click',async()=>{
    if(reload.disabled)return;reload.disabled=true;notice.textContent=label('loading');
    try{await refresh();}catch{notice.textContent=label('failed');}finally{reload.disabled=false;}
  });
  actions.append(create,reload);host.append(notice,actions);
  if(!credentials.length)host.append(node('p',label('returnHelp'),'app-muted app-field-help'));
}

/** A deep link expands the existing form only. It never submits or creates anything. */
export function openCredentialEditor(doc=document){
  const editor=doc.querySelector('[data-local-create][data-kind="CREDENTIAL"]');
  const panel=editor?.querySelector('[data-lc-panel]');if(!panel)return false;
  panel.open=true;panel.scrollIntoView?.({block:'start'});
  (editor.querySelector('[data-lc-template]')??editor.querySelector('[data-lc-name]'))?.focus();return true;
}
export function mountCredentialActions(doc=document){
  doc.querySelectorAll('[data-credential-create-open]').forEach(button=>button.addEventListener('click',()=>openCredentialEditor(doc)));
}
export function mountCredentialEntry(doc=document,location=window.location) {
  const url=new URL(location.href);
  if(url.pathname!=='/db/credentials'||url.searchParams.get('create')!=='credential')return false;
  if(!openCredentialEditor(doc))return false;
  const banner=doc.querySelector('[data-credential-entry]');if(banner)banner.hidden=false;
  return true;
}
if(typeof document!=='undefined'){
  mountCredentialActions();
  // Initial fragment navigation can move focus after module evaluation.
  if(document.readyState==='complete')mountCredentialEntry();
  else window.addEventListener('load',()=>mountCredentialEntry(),{once:true});
}
