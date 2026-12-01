import {t} from './i18n.mjs';
import {seconds} from './elapsed-time.mjs';

const installed=Symbol.for('db-companion.request-elapsed');
export function trackableRequest(input,base){
  try{
    if(input==null)return false;
    const url=new URL(input?.url??input,base),origin=new URL(base).origin;
    return url.origin===origin&&/^https?:$/.test(url.protocol)&&
      !/^\/(?:js|css|webjars|images|i18n)(?:\/|$)/.test(url.pathname)&&
      !/^\/(?:ai-test\/progress|app\/feature-access)\/?$/.test(url.pathname)&&
      !/\.(?:js|mjs|css|map|svg|png|jpe?g|gif|ico|woff2?|ttf|pdf|csv|zip|xlsx?)$/i.test(url.pathname)&&
      !/(?:^|\/)(?:download|export)(?:\/|$)/i.test(url.pathname);
  }catch{return false;}
}

export function createRequestTracker({now=()=>performance.now(),changed=()=>{}}={}){
  const active=new Map();
  const snapshot=()=>({count:active.size,elapsedMillis:active.size?Math.max(0,now()-Math.min(...active.values())):0});
  const notify=()=>{try{changed(snapshot());}catch{/* Observation must not interrupt a request. */}};
  return {snapshot,begin(){const id=Symbol();active.set(id,now());notify();let done=false;return ()=>{if(done)return;done=true;if(active.delete(id))notify();};},reset(){active.clear();notify();}};
}

export function announceRequestStage(label){
  if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('app:request-stage',{detail:String(label||'')}));
}

/** Instrument response waiting only. Never retries, consumes bodies or alters API errors. */
export function installRequestTiming(win,doc){
  if(win[installed])return win[installed];
  const element=(tag,css)=>{const node=doc.createElement(tag);node.className=css;return node;};
  const host=element('div','app-request-elapsed'),spinner=element('span','app-request-spinner'),label=element('span','app-request-label'),time=element('span','app-request-time');
  host.dataset.requestElapsed='';host.hidden=true;
  host.setAttribute('popover','manual');
  spinner.setAttribute('aria-hidden','true');label.setAttribute('role','status');label.setAttribute('aria-live','polite');time.setAttribute('aria-live','off');host.append(spinner,label,time);doc.body.append(host);
  let timer=null,detail='',navigation=null;
  const cancelTick=()=>{if(timer!==null)win.clearTimeout(timer);timer=null;};
  const render=()=>{
    cancelTick();const value=tracker.snapshot();host.hidden=value.count===0;
    const parent=doc.querySelector?.('dialog[open]')||doc.body;
    if(host.parentElement!==parent){try{host.hidePopover?.();}catch{/* Optional top-layer support. */}parent.append(host);}
    try{if(value.count&&!host.matches?.(':popover-open'))host.showPopover?.();else if(!value.count)host.hidePopover?.();}catch{/* Detached/inactive documents still clean up. */}
    if(!value.count){detail='';return;}
    const text=(detail||t('requestElapsed.waiting','서버 응답 대기'))+(value.count>1?' · '+t('requestElapsed.concurrent','{0}개 요청',value.count):'');
    if(label.textContent!==text)label.textContent=text;
    time.textContent=seconds(value.elapsedMillis);timer=win.setTimeout(render,250);
  };
  const tracker=createRequestTracker({now:()=>win.performance.now(),changed:()=>render()});
  const base=()=>win.location.href;
  const nativeFetch=win.fetch;
  const fetch=typeof nativeFetch==='function'?async function(...args){
    const finish=trackableRequest(args[0],base())?tracker.begin():()=>{};
    try{return await nativeFetch.apply(this,args);}finally{finish();}
  }:nativeFetch;
  if(typeof nativeFetch==='function')win.fetch=fetch;
  const prototype=win.XMLHttpRequest?.prototype,open=prototype?.open,send=prototype?.send,requests=new WeakMap();
  function trackedOpen(method,url,...args){const result=open.call(this,method,url,...args);requests.set(this,url);return result;}
  function trackedSend(...args){
    const finish=trackableRequest(requests.get(this),base())?tracker.begin():()=>{};
    const complete=()=>{this.removeEventListener('loadend',complete);finish();};
    this.addEventListener('loadend',complete,{once:true});
    try{return send.apply(this,args);}catch(error){complete();throw error;}
  }
  if(prototype){prototype.open=trackedOpen;prototype.send=trackedSend;}
  const defer=fn=>win.queueMicrotask(fn);
  const startNavigation=()=>{navigation?.();navigation=tracker.begin();};
  const submit=event=>defer(()=>{
    const form=event.target,submitter=event.submitter,target=submitter?.formTarget||form.target||'_self',action=submitter?.hasAttribute('formaction')?submitter.formAction:form.action||base(),method=submitter?.formMethod||form.method;
    if(!event.defaultPrevented&&target==='_self'&&method!=='dialog'&&!form.hasAttribute('data-request-background')&&trackableRequest(action,base()))startNavigation();
  });
  const click=event=>defer(()=>{
    const link=event.target?.closest?.('a[href]');
    if(!link||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||link.hasAttribute('download')||link.target&&link.target!=='_self'||!trackableRequest(link.href,base()))return;
    const next=new URL(link.href,base()),current=new URL(base());
    if(next.pathname===current.pathname&&next.search===current.search&&(next.hash||current.hash))return;
    startNavigation();
  });
  const stage=event=>{detail=typeof event.detail==='string'?event.detail:'';render();};
  const reset=()=>{navigation=null;tracker.reset();cancelTick();};
  const restore=event=>{if(event.persisted)reset();};
  doc.addEventListener('submit',submit,true);doc.addEventListener('click',click,true);win.addEventListener('app:request-stage',stage);win.addEventListener('pagehide',reset);win.addEventListener('pageshow',restore);
  const api={tracker,dispose(){reset();doc.removeEventListener('submit',submit,true);doc.removeEventListener('click',click,true);win.removeEventListener('app:request-stage',stage);win.removeEventListener('pagehide',reset);win.removeEventListener('pageshow',restore);if(win.fetch===fetch)win.fetch=nativeFetch;if(prototype?.open===trackedOpen)prototype.open=open;if(prototype?.send===trackedSend)prototype.send=send;host.remove();delete win[installed];}};
  win[installed]=api;return api;
}
