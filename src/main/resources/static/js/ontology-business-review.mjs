import {t} from './i18n.mjs';
import {diffHistoryText} from './history-compare.mjs';

const label=(key,...args)=>t('ontology.query.checks.'+key,key,...args);
const warning=row=>['NOT_FOUND','DIFFERENT'].includes(row.status);

// Reordering is harmless. Missing or ambiguous matches need manual review.
export function comparedChecks({businessChecks,checkNumbers},checks){
  const key=row=>JSON.stringify([row.term,row.revision,row.kind,row.expected]);
  const index=rows=>{
    const entries=new Map();
    for(const row of rows)entries.set(key(row),entries.has(key(row))?null:row);
    return entries;
  };
  const before=index(businessChecks),after=index(checks);
  return checkNumbers.map(number=>{
    const row=businessChecks[number-1],id=key(row);
    const match=before.get(id)&&after.get(id);
    return {row,status:match?.status??'MANUAL'};
  });
}

function renderComparison(host,add,comparison,sql,checks){
  const panel=add(host,'section','','mb-3');
  panel.dataset.oqComparison='';
  add(panel,'h3',label('comparison'),'h5');
  const list=add(panel,'ul');
  for(const {row,status} of comparedChecks(comparison,checks)){
    const item=add(list,'li',row.term+' · '+label(row.kind)+' · '+row.expected,'text-break');
    add(item,'div',label(row.status)+' → '+label(status));
  }
  if(comparison.sql===sql){
    add(panel,'p',label('unchanged'),'app-alert');
    return;
  }
  const diff=diffHistoryText(comparison.sql,sql);
  const columns=add(panel,'div','','app-history-comparison');
  for(const side of ['before','after']){
    const column=add(columns,'div','','app-history-version');
    add(column,'h4',label(side),'h6');
    const text=add(column,'pre','','app-history-diff');
    for(const part of diff.parts){
      if(part.kind===(side==='before'?'added':'removed'))continue;
      add(text,part.kind==='removed'?'del':part.kind==='added'?'ins':'span',part.text);
    }
  }
  if(diff.coarse)add(panel,'p',t('ui.b1cea0877269','큰 변경은 교체 구간 단위로 표시합니다.'),'app-muted');
}

export function renderBusinessChecks(host,checks=[],{revise,changed,comparison,sql}={}){
  host.replaceChildren();
  if(!Array.isArray(checks))checks=[];
  host.hidden=!comparison&&checks.length===0;
  if(host.hidden)return;
  function add(parent,tag,text='',style){
    const el=host.ownerDocument.createElement(tag);
    el.textContent=text;
    if(style)el.className=style;
    parent.append(el);
    return el;
  }
  if(comparison)renderComparison(host,add,comparison,sql,checks);
  const groups=new Map(),boxes=[];
  for(const [index,row] of checks.entries()){
    const key=row.term+' · v'+row.revision;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push({...row,number:index+1});
  }
  const warnings=checks.filter(warning).length;
  const manual=checks.filter(row=>row.status==='MANUAL').length;
  add(host,'h3',label('title'),'h5');
  add(host,'p',label('counts',warnings,manual,checks.length-warnings-manual),warnings?'app-alert':'app-filter-message');
  for(const [name,items] of groups){
    const detail=add(host,'details','','mb-2');
    detail.open=items.some(warning);
    add(detail,'summary',name);
    const list=add(detail,'ul','','mt-2');
    for(const item of items){
      const line=add(list,'li','','mb-2');
      add(line,'strong',label(item.kind)+' · '+label(item.status),warning(item)?'text-danger':'');
      if(item.expected)add(line,'div',item.expected,'text-break');
      if(item.observed&&item.observed!==item.expected)add(line,'div',label('observed',item.observed),'text-break');
      if(revise&&warning(item)){
        const option=add(line,'label','','d-inline-flex align-items-center gap-2');
        const box=add(option,'input');
        box.type='checkbox';
        box.dataset.oqCheckNumber=String(item.number);
        box.addEventListener('change',changed);
        add(option,'span',label('select',item.number));
        boxes.push(box);
      }
    }
  }
  add(host,'p',label('note'),'app-muted mb-0');
  if(!boxes.length)return;
  const notice=add(host,'p',label('notice'),'app-filter-message mt-2 mb-0');
  notice.hidden=true;
  const selected=()=>boxes.filter(box=>box.checked).map(box=>Number(box.dataset.oqCheckNumber)).sort((a,b)=>a-b);
  const button=add(host,'button',label('revise'),'btn btn-outline-primary mt-2');
  button.type='button';
  button.dataset.oqRevise='';
  button.disabled=true;
  button.addEventListener('click',()=>revise(selected()));
  return {controls(busy,available){
    const any=boxes.some(box=>box.checked);
    notice.hidden=!available||!any;
    for(const box of boxes)box.disabled=busy||!available;
    button.disabled=busy||!available||!any;
    return any;
  }};
}
