import {t} from './i18n.mjs';

const message=(key,...args)=>t('accessCheck.'+key,key,...args);
const tool='get_northwind_impact_orders';
const route='AgentCore-ADB';
const cases=[
  {id:'ULS',uls:5,chw:0,total:1500000,masked:0},
  {id:'CHW',uls:0,chw:5,total:null,masked:5},
  {id:'BOTH',uls:5,chw:5,total:3250000,masked:0},
  {id:'ANONYMOUS',denied:true}
];
const keys=(obj,names)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&
  Object.keys(obj).length===names.length&&names.every(name=>Object.hasOwn(obj,name));
const count=n=>Number.isSafeInteger(n)&&n>=0;
const base=['id','status'];
const fields=['identityMatch','uls','chw','other','masked','total','uniqueOrders'];
function validate(row){
  if(!cases.some(c=>c.id===row?.id))return false;
  if(row.status==='ERROR')return keys(row,base);
  if(row.status==='DENIED')return keys(row,[...base,'http'])&&[401,403].includes(row.http);
  if(row.status!=='RETURNED'||!keys(row,[...base,...fields]))return false;
  const size=row.uls+row.chw+row.other;
  return [row.uls,row.chw,row.other,size,row.masked].every(count)&&row.masked<=size&&
    typeof row.identityMatch==='boolean'&&typeof row.uniqueOrders==='boolean'&&
    (row.masked===size?row.total===null:count(row.total));
}
function differences(expected,row){
  if(expected.denied)return row.status==='DENIED'?[]:['denial'];
  if(row.status==='DENIED')return ['denied'];
  const issues=[];
  if(!row.identityMatch)issues.push('identity');
  if(!row.uniqueOrders)issues.push('duplicates');
  if(row.uls!==expected.uls||row.chw!==expected.chw||row.other)issues.push('scope');
  if(row.masked!==expected.masked)issues.push('mask');
  if(row.total!==expected.total)issues.push('amount');
  return issues;
}

// Only accept aggregate evidence. Never echo arbitrary client fields, report text or filenames.
export function compareAccess(input){
  if(!keys(input,['version','source','route','tool','checkedAt','results'])||input.version!==1||
    !['EXAMPLE','EXTERNAL_SUMMARY'].includes(input.source)||
    input.route!==route||input.tool!==tool||typeof input.checkedAt!=='string'||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(input.checkedAt)||
    !Number.isFinite(Date.parse(input.checkedAt))||
    !Array.isArray(input.results)||input.results.length>cases.length||
    !input.results.every(validate)||new Set(input.results.map(r=>r.id)).size!==input.results.length)
    throw new Error(message('invalid'));
  const comparisons=cases.map(expected=>{
    const actual=input.results.find(r=>r.id===expected.id);
    if(!actual||actual.status==='ERROR')return {expected,actual,state:'UNVERIFIED',issues:[actual?'error':'missing']};
    const issues=differences(expected,actual);
    return {expected,actual,state:issues.length?'MISMATCH':'MATCH',issues};
  });
  return {source:input.source,route,tool,checkedAt:input.checkedAt,comparisons};
}
export function describeAccess(item){
  if(!item||item.status==='ERROR')return '—';
  if(item.denied||item.status==='DENIED')return message('denied')+(item.http?' · HTTP '+item.http:'');
  return message('observed',item.uls,item.chw,item.other??0,item.masked,item.total?.toLocaleString()??'—');
}
function download(doc,data){
  const a=doc.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  a.download='agentcore-comparison.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
export function mountAccessComparison(host,doc,onReport=()=>{}){
  const make=(tag,value,css)=>{
    const node=doc.createElement(tag);
    if(value!==undefined)node.textContent=value;
    if(css)node.className=css;
    return node;
  };
  const input=make('input',undefined,'form-control');
  input.type='file';input.accept='.json,application/json';
  const label=make('label',message('file'),'app-field');label.append(input);
  const sources=make('details',undefined,'app-disclosure');
  sources.append(make('summary',message('examples')),make('p',message('format')),make('p',message('input')));
  for(const file of ['summarize.py','summarize.mjs','Summarize.java','identity.sql','example.json']){
    const link=make('a',file,'app-inline-link');link.download=file;link.href='/examples/access/'+file;
    sources.append(link,make('br'));
  }
  const output=make('div');output.setAttribute('role','status');
  const expectations=make('details',undefined,'app-disclosure');
  expectations.append(make('summary',message('expected')));
  for(const item of cases)expectations.append(make('p',message(item.id)+' · '+describeAccess(item)));
  host.append(make('p',route+' · '+tool),make('p',message('limit')),expectations,label,sources,output);
  let epoch=0;
  input.addEventListener('change',async()=>{
    const ticket=++epoch,file=input.files[0];input.value='';output.replaceChildren();
    onReport(null);
    if(!file)return;
    try{
      if(file.size>32768)throw new Error();
      const report=compareAccess(JSON.parse(await file.text()));
      if(epoch!==ticket||!host.isConnected)return;
      const count=report.comparisons.filter(c=>c.state==='MATCH').length;
      output.append(make('strong',message(report.source)),make('p',message('summary',count,report.checkedAt)));
      for(const {expected,actual,state,issues} of report.comparisons){
        const item=make('details',undefined,'app-config-disclosure');
        item.open=state==='MISMATCH';
        item.append(make('summary',message(expected.id)+' · '+message(state)),
          make('p',message('expected')+' · '+describeAccess(expected)),make('p',message('actual')+' · '+describeAccess(actual)));
        if(issues.length)item.append(make('p',issues.map(key=>message(key)).join(' · ')));
        output.append(item);
      }
      const save=make('button',message('save'),'btn app-btn');save.type='button';
      save.addEventListener('click',()=>download(doc,report));output.append(save);
      onReport(report);
    }catch{if(ticket===epoch)output.replaceChildren(make('p',message('invalid'),'app-notice'));}
  });
}
