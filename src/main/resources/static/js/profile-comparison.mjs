import {t} from './i18n.mjs';

const msg=(key,...args)=>t('baseline.'+key,key,...args);
const checks=['aggregationError','extraJoin'];
const validTime=value=>Number.isSafeInteger(value)&&value>=0;
const percent=(correct,total)=>total?Math.round(1000*correct/total)/10+'%':'—';
export const versionLabel=pair=>msg('versionPair',pair.before.slice(0,12),pair.after.slice(0,12));

// Every metric uses the same questions on both sides. Missing reviews never count as clean SQL.
export function profileMetrics(items){
  const compared=items.filter(item=>item.state==='compared'&&item.versionPair);
  const pair=compared[0]?.versionPair;
  if(!pair)return null;
  for(const {versionPair:p,result} of compared){
    if(['owner','profile','before','after'].some(key=>p[key]!==pair[key])||p.before===p.after||
       result.sides.length!==2||result.sides.some((side,i)=>!['MATCH','MISMATCH'].includes(side.verdict)||
          side.facts.profile.value!==(i?p.after:p.before)||side.facts.profile.owner!==p.owner||
          side.facts.profile.profile!==p.profile))throw Error(msg('version'));
  }
  function paired(read,valid,measure){
    const rows=compared.map(read).filter(row=>Array.isArray(row)&&row.length===2&&valid(row[0])&&valid(row[1]));
    const values=[0,1].map(i=>rows.length?measure(rows.map(row=>row[i])):'—');
    return {count:rows.length,values};
  }
  const times=key=>paired(item=>item[key],validTime,values=>Math.round(values.reduce((sum,v)=>sum+v,0)/values.length)+' ms');
  const accuracy=paired(item=>item.result.sides.map(s=>s.verdict),()=>true,
    values=>percent(values.filter(v=>v==='MATCH').length,values.length));
  const reviews=checks.map(key=>paired(item=>item.review?.[key],v=>v==='yes'||v==='no',
    values=>String(values.filter(v=>v==='yes').length)));
  return {pair,accuracy,generated:times('generated'),elapsed:times('elapsed'),reviews};
}

export function drawProfileMetrics({node,table},host,items){
  const metrics=profileMetrics(items);
  if(!metrics)return;
  const {pair,accuracy,generated,elapsed,reviews}=metrics;
  const versions=node('details');
  versions.append(node('summary',versionLabel(pair)),node('pre',pair.before+'\n'+pair.after,'app-preview-value'));
  host.append(versions);
  const row=(key,metric)=>[msg(key),...metric.values,String(metric.count)];
  table(host,[msg('metric'),msg('before'),msg('after'),msg('pairedCount')],[
    row('accuracy',accuracy),row('generationTime',generated),row('executionTime',elapsed),
    ...checks.map((key,i)=>row(key,reviews[i]))
  ]);
  host.append(node('p',msg('reviewHelp'),'app-filter-message'));
}

export function reviewSql({node,table},host,item,changed){
  item.review??={};
  function choice(key,index){
    const select=node('select',undefined,'form-select');
    select.setAttribute('aria-label',msg(key)+' · '+msg(index?'after':'before'));
    select.dataset.review=key;
    select.add(new Option(msg('unrated'),''));
    select.add(new Option(msg('issuePresent'),'yes'));
    select.add(new Option(msg('issueAbsent'),'no'));
    const values=item.review[key]??=['',''];
    select.value=values[index];
    select.addEventListener('change',()=>{values[index]=select.value;changed();});
    return select;
  }
  const timing=(key,values)=>[msg(key),...values.map(v=>validTime(v)?v+' ms':'—')];
  table(host,[msg('metric'),msg('before'),msg('after')],[
    timing('generationMs',item.generated),timing('executionMs',item.elapsed),
    ...checks.map(key=>[msg(key),choice(key,0),choice(key,1)])
  ]);
}
