import {t} from './i18n.mjs';
import {sourceUrl,checkedSources,showSourceSetup} from './semantic-source-setup.mjs';
export function callbackLink(name,schema) {
  return '/db/functions?'+new URLSearchParams({schema,name});
}
export function sourceDetails(host,source,schema) {
  const info=document.createElement('div');info.className='app-muted';
  for(const [key,name] of Object.entries(source.callbacks??{})) {
    const row=document.createElement('div');row.append(`${key}: `);
    const value=document.createElement(key==='scope'?'span':'a');value.textContent=name;
    if(key!=='scope'){value.href=callbackLink(name,schema);value.target='_blank';value.rel='noopener';}
    row.append(value);info.append(row);
  }
  host.append(info);
}
export function semanticPicker(host,value,data,read,count,revalidate) {
  const {schema,profile}=data.target;
  const el=(tag,text,css)=>{
    const node=document.createElement(tag);if(text)node.textContent=text;if(css)node.className=css;return node;
  };
  const selected=()=>{
    try {const names=JSON.parse(value.value||'[]');return Array.isArray(names)?names:null;}
    catch{return null;}
  };
  let active;
  async function load(returning){
    active?.abort();
    active=new AbortController();
    const {signal}=active;
    const status=el('p',t('ui.8bf609c884ca','불러오는 중…'));
    host.replaceChildren(status);
    const initial=value.value;
    let sources,problem;
    try{
      if(returning)await revalidate(signal);
      if(signal.aborted)return;
      sources=checkedSources(await read(sourceUrl(schema),{signal}));
    }catch(error){
      if(error.name==='AbortError'||signal.aborted)return;
      problem=error;
    }
    if(signal.aborted)return;
    host.replaceChildren();
    if(!sources?.some(s=>s.status==='ENABLED')){
      showSourceSetup(host,{el,profile,error:problem,retry:label=>{
        const button=el('button',label,'btn app-btn app-btn-secondary');button.type='button';
        button.addEventListener('click',()=>load(true),{signal});
        return button;
      }});
    }
    if(!sources?.length)return;
    // A refresh must not replace a draft or reapply a suggestion the user removed.
    if(!returning&&initial===value.value&&selected()&&data.suggestedValue&&
        sources.some(source=>source.name===data.suggestedValue&&source.status==='ENABLED')){
      value.value=JSON.stringify([...new Set([...selected(),data.suggestedValue])]);count();
    }
    status.textContent=t('semanticContext.pickerHelp','소스를 선택하면 연결된 Function이 함께 표시됩니다. 모두 해제하면 프로필 연결을 제거합니다.');
    host.append(status);
    const boxes=[];
    const sync=()=>{
      const names=selected();
      for(const {box,source} of boxes){
        box.checked=!!names?.includes(source.name);
        box.disabled=!names||source.status!=='ENABLED'&&!box.checked;
      }
    };
    for(const source of sources){
      const row=el('div',null,'border rounded p-2 mb-2');
      const label=el('label'),box=el('input');box.type='checkbox';box.value=source.name;
      label.append(box,` ${source.name} · ${source.status}`);row.append(label);sourceDetails(row,source,schema);host.append(row);
      boxes.push({box,source});
      box.addEventListener('change',()=>{
        const current=selected();
        if(!current||box.disabled)return sync();
        const names=new Set(current);
        if(box.checked)names.add(box.value);else names.delete(box.value);
        value.value=JSON.stringify([...names]);sync();count();
      },{signal});
    }
    sync();
    value.addEventListener('input',sync,{signal});
  }
  load(false);
  return ()=>active.abort();
}
