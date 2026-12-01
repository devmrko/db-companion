import {t} from './i18n.mjs';
import {installRequestTiming} from './request-elapsed.mjs';
import {editGuard} from './edit-guard.mjs';
import {mountSqlHelp,featureForPath} from './sql-help.mjs';
import {mountHelpPanels} from './help-panels.mjs';
import {mountCodeViews} from './code-view.mjs';
import './floating-assistant.mjs';
'use strict';
installRequestTiming(window,document);

document.querySelectorAll('[data-language-form]').forEach(form=>{
  const select=form.querySelector('[data-language-select]'), original=select.value;
  form.querySelector('[data-language-return]').value=location.pathname+location.search;
  form.querySelector('[data-language-submit]').hidden=true;
  let edited=false;
  document.addEventListener('input',event=>{if(!form.contains(event.target)&&event.target.closest('form,dialog'))edited=true;});
  document.addEventListener('change',event=>{if(!form.contains(event.target)&&event.target.closest('dialog'))edited=true;});
  select.addEventListener('change',()=>{
    if(!editGuard.canLeave(()=>confirm(t('language.unsaved','언어를 바꾸면 입력 중인 내용이 사라집니다. 계속할까요?')),edited)){select.value=original;return;}
    form.requestSubmit();
  });
});

document.querySelectorAll('[data-sidebar-toggle]').forEach((button) => {
  const setCollapsed = (collapsed) => {
    document.body.classList.toggle('is-sidebar-collapsed', collapsed);
    document.querySelectorAll('.app-menu-group').forEach(group => {
      if (collapsed) {
        if (group.dataset.expandedBeforeCollapse === undefined) group.dataset.expandedBeforeCollapse = String(group.open);
        group.open = true;
      } else if (group.dataset.expandedBeforeCollapse !== undefined) {
        group.open = group.dataset.expandedBeforeCollapse === 'true';
        delete group.dataset.expandedBeforeCollapse;
      }
    });
    button.setAttribute('aria-expanded', String(!collapsed));
    button.setAttribute('aria-label', collapsed ? t('ui.1f213133dc70', "메뉴 펼치기") : t('ui.9f6ec12024c7', "메뉴 접기"));
    button.title = collapsed ? t('ui.1f213133dc70', "메뉴 펼치기") : t('ui.9f6ec12024c7', "메뉴 접기");
  };
  const compactViewport = window.matchMedia('(max-width: 700px)');
  let desktopCollapsed = false;
  try { desktopCollapsed = sessionStorage.getItem('sidebarCollapsed') === 'true'; } catch (_) { /* Storage is optional. */ }
  setCollapsed(compactViewport.matches || desktopCollapsed);
  compactViewport.addEventListener('change', () => setCollapsed(compactViewport.matches || desktopCollapsed));
  button.addEventListener('click', () => {
    const collapsed = !document.body.classList.contains('is-sidebar-collapsed');
    setCollapsed(collapsed);
    if (!compactViewport.matches) {
      desktopCollapsed = collapsed;
      try { sessionStorage.setItem('sidebarCollapsed', String(collapsed)); } catch (_) { /* Storage is optional. */ }
    }
  });
});

document.querySelectorAll('[data-schema-select]').forEach((select) => {
  const original = select.value;
  select.addEventListener('change', () => {
    if (!editGuard.canLeave(() => confirm(t('ontology.discard', '저장하지 않은 변경을 버릴까요?')))) {
      select.value = original;
      return;
    }
    select.form.requestSubmit();
  });
});

document.querySelectorAll('[data-query-select]').forEach((select) => {
  select.addEventListener('change', () => select.form.requestSubmit());
});
// Feature subflows on a shared page opt in explicitly (for example,
// data-sql-help-feature="ontology-terms" on the glossary panel). This avoids
// inventing URL routes for tabs, dialogs, or API-only actions.
const helpFeature=()=>document.querySelector('[data-sql-help-feature]')?.dataset.sqlHelpFeature||
  (document.body.querySelector('[data-ai-test]')?'ai-test':featureForPath(location.pathname));
document.querySelectorAll('.app-topbar').forEach(root=>mountSqlHelp(root,helpFeature()));
mountHelpPanels(document,window);
mountCodeViews(document.body);
// Hide only confirmed unavailable features; retain unknown/transient states.
if(document.querySelector('.app-topbar'))fetch('/app/feature-access',{cache:'no-store',credentials:'same-origin',headers:{Accept:'application/json'}}).then(async response=>{
  if(!response.ok||!response.headers.get('content-type')?.includes('application/json'))return;
  const value=await response.json(),states=Object.values(value.dds||{});
  if(states.length===4&&states.every(state=>state==='ACCESS_REQUIRED'))document.querySelectorAll('a[href="/db/security"]').forEach(link=>{link.hidden=true;});
  if(['ACCESS_REQUIRED','UNAVAILABLE'].includes(value.auditOriginal)&&value.auditArchive==='MISSING')document.querySelectorAll('a[href="/db/audit"]').forEach(link=>{link.hidden=true;});
}).catch(()=>{/* Capability lookup does not replace page errors. */});
