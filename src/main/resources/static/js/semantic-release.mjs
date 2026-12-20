import {t} from './i18n.mjs';
import {confirmAction} from './confirm-action.mjs';
import {assistantApi,assistantPost} from './ai-assistant.mjs';
import {changeHistorySummary} from './change-history-summary.mjs';
const label=(key,...args)=>t('semantic.'+key,key,...args);
const node=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e;};
export const versionLabel=v=>`v${v.number} · ${v.name}`;
export function selectionItems(versions){return [['DEFAULT',label('default')],['LIVE',label('live')],...versions.map(v=>[v.id,versionLabel(v)])];}
export function editableMembers(parent,catalog){
  const terms=new Map(catalog.terms.map(t=>[t.id,{kind:'term',id:t.id,label:t.term,revision:t.revision,included:false}]));
  for(const t of parent.terms)terms.set(t.id,{kind:'term',id:t.id,label:t.term,revision:t.revision,included:true});
  const sources=new Map(catalog.sources.map(s=>[s.table,{kind:'source',id:s.table,label:s.table,revision:s.revision,included:false}]));
  for(const e of parent.entries){const table=e.document.source.table;sources.set(table,{kind:'source',id:table,label:table,revision:e.revision,included:true});}
  return [...terms.values(),...sources.values()];
}
export function releaseRows(content,current){
  const index=data=>{
    const rows=new Map();
    for(const t of data.terms)rows.set('term:'+t.id,{kind:'term',name:t.term,revision:t.revision});
    for(const e of data.entries){
      const name=e.document.source.table;
      rows.set('source:'+name,{kind:'source',name,revision:e.revision});
    }
    return rows;
  };
  const target=index(content),base=current?index(current):new Map();
  return [...new Set([...target.keys(),...base.keys()])].map(key=>{
    const before=base.get(key),after=target.get(key);
    return {kind:(after??before).kind,name:before&&after&&before.name!==after.name?before.name+' → '+after.name:(after??before).name,
      current:before?.revision??'—',revision:after?.revision??'—'};
  });
}
export function sameReleaseReview(previous,fresh,id){
  if(!previous||fresh?.storage!=='READY'||previous.head.revision!==fresh.head.revision||
    previous.head.releaseId!==fresh.head.releaseId)return false;
  const target=previous.versions.find(v=>v.id===id);
  if(!target?.hash)return false;
  const matches=fresh.versions.filter(v=>v.number===target.number);
  if(matches.length!==1||matches[0].id!==id||matches[0].hash!==target.hash)return false;
  const base=previous.versions.find(v=>v.id===previous.head.releaseId);
  return !base||fresh.versions.some(v=>v.id===base.id&&v.hash===base.hash);
}

export async function mountReleaseManager(root,{request=null,guard=()=>{},report=()=>{}}={}){
  let reviewed='';
  const get=name=>root.querySelector(`[data-sr-${name}]`);let state,busy=false,editing='',members=[],storagePlan=null;
  const api=async(path='',options)=>{
    guard();
    const data=await assistantApi(root.dataset.base+path,options);
    guard();return data;
  };
  const display=id=>{
    const version=state.versions.find(v=>v.id===id);
    return version?versionLabel(version):id||'—';
  };
  const controls=()=>{
    root.setAttribute('aria-busy',String(busy));
    get('reason').disabled=busy||state?.storage!=='READY'||!get('target').value;
    for(const key of ['create','deploy','target','initialize','parent','load','revise'])get(key).disabled=busy||state?.storage!=='READY';
    get('deploy').disabled||=!get('target').value||!get('reason').value.trim();
    get('load').disabled||=!state?.versions.length;
    get('revise').disabled||=!editing;
    for(const button of get('contents').querySelectorAll('button'))button.disabled=busy;
    get('storage-preview').disabled=busy||state?.storage!=='MISSING';
    get('storage-install').disabled=busy||!storagePlan||!get('storage-consent').checked;
  };
  const options=(host,items)=>host.replaceChildren(...items.map(([value,text])=>{const e=node('option',text);e.value=value;return e;}));
  const reveal=element=>{for(let ancestor=element.parentElement;ancestor&&ancestor!==root;ancestor=ancestor.parentElement)if(ancestor.tagName==='DETAILS')ancestor.open=true;element.scrollIntoView({block:'nearest'});element.focus();};
  function resetTarget(){
    get('target').value='';get('reason').value='';
  }
  function clearDetail(){
    reviewed='';
    get('detail').hidden=true;get('summary').replaceChildren();get('json').textContent='';
  }
  async function snapshot(id){
    const value=await api('/'+encodeURIComponent(id));
    const item=state.versions.find(v=>v.id===id);
    if(value.id!==id||item&&value.hash!==item.hash)throw new Error(label('reload'));
    return value;
  }
  async function checkReview(id){
    resetTarget();
    let fresh;
    try{fresh=await api();}
    catch(error){clearDetail();throw error;}
    if(!sameReleaseReview(state,fresh,id)){
      clearDetail();
      render(fresh);
      report(label('reload'));
      throw new Error(label('reload'));
    }
  }
  async function showContents(id){
    resetTarget();
    if(reviewed===id){
      await checkReview(id);
      get('detail').open=true;get('detail').scrollIntoView({block:'nearest'});
      return;
    }
    clearDetail();
    const version=await snapshot(id),head=state.head.releaseId;
    const base=head&&head!==id?await snapshot(head):null;
    const table=node('table','');table.className='app-table';const thead=node('thead',''),header=node('tr','');
    const headings=base?[label('member'),label('operational')+' · '+display(head),display(id)]:[label('member'),label('revision')];
    for(const title of headings)header.append(node('th',title));
    thead.append(header);table.append(thead);const body=node('tbody','');
    for(const item of releaseRows(version.content,base?.content)){
      const row=node('tr','');row.append(node('td',label(item.kind)+' · '+item.name));
      if(base)row.append(node('td',item.current));
      row.append(node('td',item.revision));body.append(row);
    }
    table.append(body);get('summary').replaceChildren(node('h3',display(id)),table);
    reviewed=id;
    get('json').textContent=JSON.stringify(version,null,2);get('detail').hidden=false;get('detail').open=true;get('detail').scrollIntoView({block:'nearest'});
  }
  async function prepare(id){
    if(reviewed!==id)await showContents(id);
    await checkReview(id);
    if(id===state.head.releaseId){report(label('alreadyActive'));return;}
    get('target').value=id;controls();reveal(get('reason'));
    report(label('prepareSwitch',state.versions.find(v=>v.id===id).number));
  }
  function describe(){
    const target=state.versions.find(v=>v.id===reviewed);
    if(!target)return;
    const current=state.versions.find(v=>v.id===state.head.releaseId);
    if(current?.id===reviewed)report(label('alreadyActive'));
    else if(current)report(label('compared',target.number,current.number));
    else report(label('viewed',target.number));
  }
  function versionList(data){
    const table=node('table','');table.className='app-table';const head=node('thead',''),header=node('tr','');
    for(const key of ['versionName','status','createdAt','creator','actions'])header.append(node('th',label(key)));head.append(header);table.append(head);
    const body=node('tbody','');
    for(const version of data.versions){
      const row=node('tr',''),actions=node('td',''),toolbar=node('div','');toolbar.className='app-editor-actions';
      const action=(key,work)=>{const button=node('button',label(key));button.type='button';button.className='btn app-btn app-btn-quiet';button.setAttribute('aria-label',`${version.name} · ${label(key)}`);button.addEventListener('click',work);toolbar.append(button);};
      action('view',()=>run(()=>showContents(version.id)));
      action('editCopy',()=>{clearDetail();resetTarget();get('parent').value=version.id;reveal(get('load'));get('load').click();});
      if(version.id!==data.head.releaseId)action('promote',()=>run(()=>prepare(version.id)));
      actions.append(toolbar);row.append(node('td',versionLabel(version)),node('td',label(version.id===data.head.releaseId?'operational':'saved')),node('td',version.recordedAt),node('td',version.actor),actions);body.append(row);
    }
    table.append(body);get('contents').replaceChildren(data.versions.length?table:node('p',label('empty')));
  }
  function render(data){state=data;
    editing='';members=[];get('members').replaceChildren();
    clearDetail();get('reason').value='';
    options(get('target'),[['',label('target')],...data.versions.filter(v=>v.id!==data.head.releaseId).map(v=>[v.id,versionLabel(v)])]);
    options(get('parent'),data.versions.map(v=>[v.id,`${versionLabel(v)} · ${v.recordedAt}`]));
    get('initialize').hidden=data.storage!=='READY'||!!data.head.releaseId;
    get('storage-preview').hidden=data.storage!=='MISSING';

    get('current').textContent=label('current',display(data.head.releaseId),data.selected?display(data.selected):label(data.preference.selection==='LIVE'?'live':'pending'));
    versionList(data);
    get('history').replaceChildren(...(data.history.length?data.history.map(row=>{const event=JSON.parse(row.payload);const p=node('p',changeHistorySummary({actor:row.actor,at:row.recordedAt,content:`${display(event.previous)} → ${display(event.target)} · ${event.reason}`}));p.className='app-change-history-summary';return p;}):[node('p',label('historyEmpty'))]));
    get('message').textContent=data.storage==='READY'?'':label('storage');controls();
  }
  async function run(work){if(busy)return;busy=true;controls();get('message').textContent=label('processing');try{guard();await work();if(get('message').textContent===label('processing'))get('message').textContent='';}catch(e){get('message').textContent=e.message;get('message').scrollIntoView({block:'nearest'});}finally{busy=false;controls();}}
  const post=(path,data)=>api(path,assistantPost(get('csrf'),data));
  get('storage-consent').addEventListener('change',controls);
  get('storage-preview').addEventListener('click',()=>run(async()=>{
    storagePlan=null;get('storage-consent').checked=false;get('storage-panel').hidden=true;
    storagePlan=await post('/storage-preview',{});get('storage-sql').textContent=storagePlan.sql;get('storage-panel').hidden=false;
  }));
  get('storage-install').addEventListener('click',()=>run(async()=>{
    if(!storagePlan||!get('storage-consent').checked)return;
    const token=storagePlan.token;storagePlan=null;get('storage-consent').checked=false;
    const updated=await post('/storage-install',{token,confirmed:true});get('storage-panel').hidden=true;render(updated);
  }));
  get('initialize').addEventListener('click',()=>run(async()=>{if(!await confirmAction(label('confirmInitialize')))return;await post('/initialize',{confirmed:true});render(await api());get('message').textContent=label('initialized');}));
  get('load').addEventListener('click',()=>run(async()=>{
    editing='';members=[];get('members').replaceChildren();
    const parent=await snapshot(get('parent').value);
    const catalog=await api('/catalog');editing=parent.id;members=editableMembers(parent.content,catalog);
    const table=node('table','');table.className='table app-table';const header=node('tr','');
    for(const key of ['include','member','revision'])header.append(node('th',label(key)));const thead=node('thead','');thead.append(header);table.append(thead);const body=node('tbody','');
    for(const member of members){const row=node('tr',''),check=document.createElement('input'),revision=document.createElement('input');
      check.type='checkbox';check.checked=member.included;check.setAttribute('aria-label',label('include')+' '+member.label);check.addEventListener('change',()=>member.included=check.checked);
      revision.type='number';revision.min='1';revision.step='1';revision.value=member.revision;revision.className='form-control';revision.setAttribute('aria-label',label('revision')+' '+member.label);revision.addEventListener('input',()=>member.revision=Number(revision.value));
      const first=node('td',''),last=node('td','');first.append(check);last.append(revision);row.append(first,node('td',`${label(member.kind)} · ${member.label}`),last);body.append(row);
    }table.append(body);get('members').replaceChildren(table);get('name').value=parent.content.name+' (copy)';
  }));
  get('parent').addEventListener('change',()=>{editing='';members=[];get('members').replaceChildren();controls();});
  get('revise').addEventListener('click',()=>run(async()=>{
    const chosen=members.filter(m=>m.included);if(!get('name').value.trim()||chosen.some(m=>!Number.isSafeInteger(m.revision)||m.revision<1))throw new Error(label('invalidRevision'));
    if(!await confirmAction(label('confirmRevise')))return;
    await post('/revise',{parentId:editing,name:get('name').value,terms:chosen.filter(m=>m.kind==='term').map(m=>({id:m.id,revision:m.revision})),sources:chosen.filter(m=>m.kind==='source').map(m=>({table:m.id,revision:m.revision})),confirmed:true});
    editing='';members=[];get('members').replaceChildren();render(await api());
  }));
  get('create').addEventListener('click',()=>run(async()=>{if(!get('name').value.trim()||!await confirmAction(label('confirmCreate')))return;await post('/create',{name:get('name').value,confirmed:true});render(await api());}));
  get('target').addEventListener('change',()=>{
    if(reviewed!==get('target').value)clearDetail();
    get('reason').value='';controls();
  });
  get('reason').addEventListener('input',controls);
  get('deploy').addEventListener('click',()=>run(async()=>{
    const id=get('target').value,reason=get('reason').value.trim();
    if(!reason||!id||id===state.head.releaseId||!state.versions.some(v=>v.id===id))return;
    const prompt=[label('confirmDeploy'),display(state.head.releaseId)+' → '+display(id),label('reason')+' · '+reason].join('\n');
    if(!await confirmAction(prompt))return;
    const change={id,expected:state.head,reason,confirmed:true};
    get('reason').value='';get('target').value='';
    // Once submitted, the previous list cannot establish which version is operational.
    state=null;clearDetail();
    for(const key of ['current','contents','history','members','target','parent'])get(key).replaceChildren();
    try{
      await post('/deploy',change);
    }catch(error){
      if(error.status===409)render(await api());
      throw error;
    }
    let fresh;
    try{fresh=await api();}catch(error){
      throw new Error(label('reload')+' '+error.message);
    }
    render(fresh);
    if(fresh.head.releaseId!==id)throw new Error(label('reload'));
  }));
  await run(async()=>{
    render(await api());
    if(!request||state.storage!=='READY')return;
    if(request.history)get('history').closest('details').open=true;
    if(request.number===null){
      if(request.prepare)get('target').closest('details').open=true;
      return;
    }
    const matches=state.versions.filter(v=>v.number===request.number);
    if(matches.length!==1)throw new Error(label('missingVersion',request.number));
    const id=matches[0].id;
    await showContents(id);
    if(request.prepare)await prepare(id);
    else describe();
  });
  return {async follow(action){
    if(busy)throw new Error(label('processing'));
    guard();
    if(!reviewed){report(label('chooseReview'));return;}
    if(action==='confirm'){
      report(label(get('target').value===reviewed?'prepareSwitch':'viewed',state.versions.find(v=>v.id===reviewed).number));
      return;
    }
    await run(async()=>{
      if(action==='prepare')await prepare(reviewed);
      else if(action==='compare'){await showContents(reviewed);describe();}
    });
  }};
}
if(typeof document!=='undefined')document.querySelectorAll('[data-semantic-release]').forEach(root=>mountReleaseManager(root));
