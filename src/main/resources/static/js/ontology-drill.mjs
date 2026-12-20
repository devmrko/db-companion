import {valueType} from './ontology-values.mjs';
import {manageQuestion} from './workbench-turn.mjs';

export function sameQueryRows({result,draft,search,schema,question}){
  return !!search?.id&&search.schema===schema&&search.question===question&&!!draft?.hash&&!!draft.sql&&
    draft.searchId===search.id&&result?.searchId===search.id&&result.hash===draft.hash&&result.sql===draft.sql;
}

export function currentRows(context){
  const {result}=context;
  if(!sameQueryRows(context)||result.truncated!==false||!Array.isArray(result.columns)||!Array.isArray(result.rows)||!result.rows.length)return false;
  return result.rows.every(row=>Array.isArray(row)&&row.length===result.columns.length&&row.every(cell=>cell?.truncated===false));
}

// Compare JDBC decimal strings exactly, including negative values and ties.
function changeValue(raw){
  if(typeof raw!=='string'||!/^[-+]?\d{1,128}(?:\.\d{1,128})?$/.test(raw))return null;
  const [integer,fraction='']=raw.split('.');
  return BigInt(integer+fraction.padEnd(128,'0'));
}

export function rankedChoices(rows,dimension,metric,option,{lowest=false,positive=false}={}){
  const seen=new Set();
  let best=null,choices=[];
  for(const row of rows){
    const raw=row[dimension].value;
    const amount=changeValue(row[metric].value);
    if(typeof raw!=='string'||amount===null)return [];
    const choice=option(raw);
    if(!choice||seen.has(choice.value))return [];
    seen.add(choice.value);
    if(positive&&amount<=0n)continue;
    if(best!==null&&amount!==best&&(lowest?amount>best:amount<best))continue;
    if(amount!==best){best=amount;choices=[];}
    choices.push(choice);
  }
  return choices;
}

export async function approvedMeaning(table,schema,read){
  if(table.state!=='APPROVED'||(table.schema&&table.schema!==schema)||!Number.isInteger(table.revision)||table.revision<1)return null;
  const entry=await read(table.name);
  const {source,meaning}=entry?.document??{};
  return entry?.state==='APPROVED'&&entry.revision===table.revision&&source?.schema===schema&&
    source.table===table.name?meaning:null;
}

const key=name=>typeof name==='string'?name.normalize('NFC').replace(/\s/g,'').toUpperCase():'';
const safeName=name=>typeof name==='string'&&/^[가-힣A-Za-z0-9_][가-힣A-Za-z0-9_ ]{0,63}$/.test(name);
function unique(list,predicate){
  const matches=list.filter(predicate);
  return matches.length===1?matches[0]:null;
}

// Only the selected route is eligible. RDF summaries omit column aliases, so
// resolve them from the same approved revision as the evidence shown to the user.
async function routeFields({search,route,grounded,schema,question},read){
  const context=grounded?.search;
  if(!context||context.schema!==schema||context.question!==question||context.limited||search.limited||
     grounded.rdf?.limited||!route?.tables?.length||!search.routes?.includes(route))return null;
  const tables=search.tables?.length?search.tables:context.tables?.length?context.tables:grounded.summary?.sources??[];
  const fields=[],bindings=[];
  for(const name of route.tables){
    const table=unique(tables,t=>t.name===name);
    const meaning=table&&await approvedMeaning(table,schema,read);
    if(!meaning||!table.columns?.length)return null;
    const mappings=meaning.valueMappings??[];
    bindings.push(...mappings);
    for(const column of table.columns){
      const meta=meaning.columns?.[column.name],def=meta?.definition;
      const label=def?.label||column.label||column.name;
      const names=[column.name,column.label,...(column.aliases??[]),label,...(def?.aliases??[])];
      fields.push({table:name,column:column.name,label,keys:[...new Set(names.filter(safeName).map(key))],date:/^(?:DATE|TIMESTAMP(?:\(\d+\))?(?: WITH (?:LOCAL )?TIME ZONE)?)$/i.test(column.type),
        approved:meta?.sensitivity==='NON_SENSITIVE'&&safeName(label),type:valueType(column.type),
        values:mappings.filter(m=>m.column===column.name)});
    }
  }
  return {fields,bindings};
}

export async function approvedFields(context,read){
  if(!currentRows(context))return null;
  const catalog=await routeFields(context,read);
  if(!catalog)return null;
  const resolve=name=>unique(catalog.fields,f=>f.keys.includes(key(name)));
  return {bindings:catalog.bindings,allows(mapping){
    if(mapping.schema!==context.schema)return false;
    const field=unique(catalog.fields,f=>f.table===mapping.table&&f.column===mapping.column);
    return !!(field?.approved&&(field.type||field.date));
  },resolve(name){
    const field=resolve(name);
    return field?.approved&&field.keys.every(k=>resolve(k)===field)?field:null;
  }};
}

export async function breakdownChoices(context,request,read){
  const catalog=await approvedFields(context,read);
  if(!catalog)return [];
  const {resolve,bindings}=catalog;
  const {result,original,question}=context;
  const dimension=resolve(request.dimension),metric=resolve(request.metric),target=resolve(request.target);
  const used=[dimension,metric,target];
  if(new Set(used).size!==3||used.some(f=>!f)||
     metric.type!=='NUMBER'||!dimension.type||!target.type)return [];
  const positions=result.columns.map((name,index)=>({name,index}));
  const indexOf=field=>unique(positions,c=>field.keys.includes(key(c.name)))?.index;
  const group=indexOf(dimension),number=indexOf(metric);
  if(group===undefined||number===undefined)return [];

  // A returned cell can identify an approved mapping, never supply free text.
  return rankedChoices(result.rows,group,number,raw=>{
    const binding=unique(dimension.values,b=>b.type===dimension.type&&
      [b.value,b.label,...(b.aliases??[])].includes(raw));
    const value=binding?.label;
    if(!raw.trim()||!safeName(value)||!key(binding.value)||key(binding.value)===key(value)||bindings.some(b=>b!==binding&&
       [b.value,b.label,...(b.aliases??[])].some(v=>key(v)&&key(value).includes(key(v)))))return null;
    const mapped={field:dimension.label,labels:dimension.keys,value};
    const next=manageQuestion(original,question,{mapped});
    if(!next||(next!==question&&!next.startsWith(question+'\n')))return null;
    return {field:dimension.label,value,next:next+'\n기존 필터와 집계 방식을 유지하고 묶음 기준을 '+target.label+'별로 변경하여 '+metric.label+' 조회'};
  },{lowest:request.lowest});
}
