import {t} from './i18n.mjs';
import {mountCriteria} from './access-criteria.mjs';

const message=(key,...args)=>t('accessCheck.'+key,key,...args);
const northwind={
  tool:'get_northwind_impact_orders',route:'AgentCore-ADB',
  cases:[
    {id:'ULS',uls:5,chw:0,total:1500000,masked:0},
    {id:'CHW',uls:0,chw:5,total:null,masked:5},
    {id:'BOTH',uls:5,chw:5,total:3250000,masked:0},
    {id:'ANONYMOUS',denied:true}
  ]
};
const keys=(obj,names)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&
  Object.keys(obj).length===names.length&&names.every(name=>Object.hasOwn(obj,name));
const count=n=>Number.isSafeInteger(n)&&n>=0;
const alias=s=>typeof s==='string'&&/^[\p{L}\p{N}_-][\p{L}\p{N}_.-]{0,63}$/u.test(s);
function validMeasures({uls,chw,other=0,masked,total}){
  const size=uls+chw+other;
  return [uls,chw,other,size,masked].every(count)&&masked<=size&&
    (masked===size?total===null:count(total));
}
const names=list=>Array.isArray(list)&&list.length<=12&&new Set(list).size===list.length&&
  list.every(name=>alias(name)&&!['__proto__','prototype','constructor'].includes(name));
function validCustom(row,{scopes,columns,sumColumn},other=0){
  if(!keys(row.counts,scopes)||!keys(row.masked,columns)||!count(other))return false;
  const amounts=Object.values(row.counts);
  if(!amounts.every(count))return false;
  const size=amounts.reduce((a,b)=>a+b,other);
  if(!count(size)||!Object.values(row.masked).every(n=>count(n)&&n<=size))return false;
  if(!sumColumn)return !Object.hasOwn(row,'total');
  return row.masked[sumColumn]===size?row.total===null:Number.isSafeInteger(row.total);
}
// The AgentCore client reports this application-specific denial inside a successful HTTP exchange.
function validDenial(item,expected){
  const prefix=expected?['id','denied']:['id','status'];
  if(keys(item,[...prefix,'rpcCode']))return item.rpcCode===-32001;
  return keys(item,[...prefix,'http'])&&([401,403].includes(item.http)||(expected&&item.http===0));
}
function validateCriteria(criteria){
  const {route,tool,cases,scopes,columns,sumColumn}=criteria;
  return alias(route)&&alias(tool)&&names(scopes)&&scopes.length>0&&names(columns)&&
    (sumColumn===''||columns.includes(sumColumn))&&Array.isArray(cases)&&cases.length>0&&cases.length<=32&&
    cases.every(c=>alias(c?.id)&&(c.denied===true?validDenial(c,true):
      keys(c,['id','counts','masked',...(sumColumn?['total']:[])])&&validCustom(c,criteria)))&&
    new Set(cases.map(c=>c.id)).size===cases.length;
}
const base=['id','status'];
const fields=['identityMatch','uls','chw','other','masked','total','uniqueOrders'];
function validate(row,criteria){
  if(row.status==='ERROR')return keys(row,base);
  if(row.status==='DENIED')return validDenial(row,false)&&(criteria!==northwind||!Object.hasOwn(row,'rpcCode'));
  if(criteria!==northwind){
    const fields=['counts','other','masked','uniqueKeys','identityMatch',...(criteria.sumColumn?['total']:[])];
    return row.status==='RETURNED'&&keys(row,[...base,...fields])&&typeof row.identityMatch==='boolean'&&
      typeof row.uniqueKeys==='boolean'&&validCustom(row,criteria,row.other);
  }
  if(row.status!=='RETURNED'||!keys(row,[...base,...fields]))return false;
  return validMeasures(row)&&typeof row.identityMatch==='boolean'&&typeof row.uniqueOrders==='boolean';
}
function differences(expected,row){
  if(expected.denied){
    if(row.status!=='DENIED')return ['denial'];
    if(expected.rpcCode!==row.rpcCode)return ['httpMismatch'];
    return expected.http&&expected.http!==row.http?['httpMismatch']:[];
  }
  if(row.status==='DENIED')return ['denied'];
  const issues=[];
  if(!row.identityMatch)issues.push('identity');
  if(expected.counts){
    if(!row.uniqueKeys)issues.push('duplicates');
    if(row.other||Object.keys(expected.counts).some(k=>row.counts[k]!==expected.counts[k]))issues.push('scope');
    if(Object.keys(expected.masked).some(k=>row.masked[k]!==expected.masked[k]))issues.push('mask');
  }else{
    if(!row.uniqueOrders)issues.push('duplicates');
    if(row.uls!==expected.uls||row.chw!==expected.chw||row.other)issues.push('scope');
    if(row.masked!==expected.masked)issues.push('mask');
  }
  if(row.total!==expected.total)issues.push('amount');
  return issues;
}

// Only accept aggregate evidence. Never echo arbitrary client fields, report text or filenames.
export function compareAccess(input,criteria=northwind){
  const custom=criteria!==northwind;
  if(custom&&(!criteria||!validateCriteria(criteria)))throw new Error(message('badCriteria'));
  const {route,tool,cases}=criteria;
  const extra=custom&&criteria.sumColumn?['sumColumn']:[];
  if(!keys(input,['version','source','route','tool','checkedAt','results',...extra])||input.version!==(custom?2:1)||
    (extra.length&&input.sumColumn!==criteria.sumColumn)||
    !['EXAMPLE','EXTERNAL_SUMMARY'].includes(input.source)||
    input.route!==route||input.tool!==tool||typeof input.checkedAt!=='string'||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(input.checkedAt)||
    !Number.isFinite(Date.parse(input.checkedAt))||
    new Date(input.checkedAt).toISOString().slice(0,19)!==input.checkedAt.slice(0,19)||
    !Array.isArray(input.results)||input.results.length>cases.length||
    !input.results.every(row=>cases.some(c=>c.id===row?.id)&&validate(row,criteria))||
    new Set(input.results.map(r=>r.id)).size!==input.results.length)
    throw new Error(message('invalid'));
  const comparisons=cases.map(rule=>{
    const expected=structuredClone(rule);
    const actual=input.results.find(r=>r.id===expected.id);
    if(!actual||actual.status==='ERROR')return {expected,actual,state:'UNVERIFIED',issues:[actual?'error':'missing']};
    const issues=differences(expected,actual);
    return {expected,actual,state:issues.length?'MISMATCH':'MATCH',issues};
  });
  const report={source:input.source,route,tool,checkedAt:input.checkedAt,comparisons};
  if(custom)Object.assign(report,{version:2,scopes:[...criteria.scopes],columns:[...criteria.columns],sumColumn:criteria.sumColumn});
  return report;
}
export function describeAccess(item,criteria){
  if(!item||item.status==='ERROR')return '—';
  if(item.rpcCode!==undefined)return message('denied')+' · JSON-RPC '+item.rpcCode;
  if(item.denied||item.status==='DENIED')return message('denied')+(item.http?' · HTTP '+item.http:'');
  if(criteria)return [
    ...criteria.scopes.map(k=>message('scopeCountValue',k,item.counts[k])),
    ...(item.other?[message('otherRows',item.other)]:[]),
    ...criteria.columns.map(k=>message('columnMasked',k,item.masked[k])),
    ...(criteria.sumColumn?[message('columnSum',criteria.sumColumn,item.total?.toLocaleString()??'—')]:[])
  ].join(' · ');
  return message('observed',item.uls,item.chw,item.other??0,item.masked,item.total?.toLocaleString()??'—');
}
export function accessIssue(key,criteria){
  const terms={denial:'returned',duplicates:'duplicateKey',scope:'scopeMismatch',mask:'maskMismatch',amount:'totalMismatch'};
  return message(criteria&&Object.hasOwn(terms,key)?terms[key]:key);
}
function download(doc,data,name){
  const a=doc.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  a.download=name;a.click();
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
  for(const item of northwind.cases)expectations.append(make('p',message(item.id)+' · '+describeAccess(item)));
  let epoch=0;
  function clear(){
    epoch++;output.replaceChildren();onReport(null);
  }
  const sample=make('section'),custom=make('section');
  sample.append(make('p',northwind.route+' · '+northwind.tool),make('p',message('limit')),expectations,sources);
  custom.hidden=true;
  const readCriteria=mountCriteria(host,make,active=>{
    clear();custom.hidden=!active;sample.hidden=active;
  });
  const help=make('details',undefined,'app-disclosure');
  const stock=make('a','stock-summary.json','app-inline-link');
  stock.download='stock-summary.json';stock.href='/examples/access/stock-summary.json';
  help.append(make('summary',message('exampleTitle')),make('p',message('stockExample')),stock,make('p',message('clientFields')));
  custom.append(make('p',message('mapping'),'app-filter-message'),help);
  host.append(sample,custom,label,output);
  input.addEventListener('change',async()=>{
    clear();
    const ticket=epoch,file=input.files[0];input.value='';
    if(!file)return;
    const criteria=readCriteria();
    if(criteria&&!validateCriteria(criteria)){
      output.append(make('p',message('badCriteria'),'app-notice'));return;
    }
    try{
      if(file.size>32768)throw new Error();
      const report=compareAccess(JSON.parse(await file.text()),criteria);
      if(epoch!==ticket||!host.isConnected)return;
      const count=report.comparisons.filter(c=>c.state==='MATCH').length;
      output.append(make('strong',message(report.source)),make('p',message('totals',count,report.comparisons.length,report.checkedAt)));
      for(const {expected,actual,state,issues} of report.comparisons){
        const item=make('details',undefined,'app-config-disclosure');
        item.open=state==='MISMATCH';
        item.append(make('summary',(criteria?expected.id:message(expected.id))+' · '+message(state)),
          make('p',message('expected')+' · '+describeAccess(expected,criteria)),make('p',message('actual')+' · '+describeAccess(actual,criteria)));
        if(issues.length)item.append(make('p',issues.map(key=>accessIssue(key,criteria)).join(' · ')));
        output.append(item);
      }
      const save=make('button',message('save'),'btn app-btn');save.type='button';
      save.addEventListener('click',()=>{
        if(ticket!==epoch||!host.isConnected)return;
        download(doc,report,criteria?'mcp-comparison.json':'agentcore-comparison.json');
      });output.append(save);
      onReport(report,criteria?.cases.length??northwind.cases.length);
    }catch{if(ticket===epoch)output.replaceChildren(make('p',message(criteria?'invalidCustom':'invalid'),'app-notice'));}
  });
}
