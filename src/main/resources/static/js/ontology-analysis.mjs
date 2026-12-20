import {approvedFields} from './ontology-drill.mjs';
import {comparisonNote,orderSummary} from './order-filters.mjs';
import {hasQuestionPeriod,questionParts} from './workbench-turn.mjs';

const field=/^[가-힣a-zA-Z0-9_][가-힣a-zA-Z0-9_ ]{0,63}$/;
const numeric=/^(.{1,64}?)\s+(-?(?:0|[1-9]\d{0,37})(?:\.\d{1,37})?)\s*(이상|이하|초과|미만)$/;
const compared=/^(.{1,64}?) 기준 (지난달|지난주|어제|전년 동월) 대비 (.+) (증감률|증가율|감소율|증감분|증가분|감소분)$/;
const grouped=/^(.{1,64}?)별 (.{1,64}?) (합계|합산|평균|최댓값|최솟값)$/;
const ordered=/(?:^| )((?:(?:내림차순|오름차순) )?(?:상위|하위) [1-9]\d*개|내림차순|오름차순)$/;

// This parser only identifies the requested operations. Names remain untrusted
// until resolved against the approved columns of the current route.
export function analysisRequest(input,allowTerm=false){
  if(!input||input.length>2000||/또는|혹은|말고|제외|대신|[\r\n]/.test(input))return null;
  let text=input.trim().replace(/\s+/g,' ').replace(/[.?!]+$/,'')
    .replace(/^(?:그 ?중(?:에서)?|이 ?중|여기서|이번엔|이번에는) /,'')
    .replace(/(?:(?<!미)만|을|를)? ?(?:보여|알려|구해|정렬해) ?(?:줘요?|주세요|줄래요?)$/,'').trim();
  const predicate=numeric.exec(text);
  if(predicate){
    const [,metric,value,operator]=predicate;
    return field.test(metric)&&value.replace(/[-.]/g,'').length<=38?{metric,value,operator}:null;
  }
  let sort='';
  const suffix=ordered.exec(text);
  if(suffix){
    const edit=orderSummary(suffix[1]);
    if(!edit?.summary||edit.invalid)return null;
    sort=[edit.summary.direction,edit.summary.limit].filter(Boolean).join(' ');
    text=text.slice(0,suffix.index);
    if(!text)return {sort};
  }
  const window=compared.exec(text);
  const groups=grouped.exec(window?window[3]:text);
  if(allowTerm&&!groups&&!window&&!/대비|증감|내림차순|오름차순|상위|하위|가장|나눠|내역|상세/.test(text)){
    const pair=/^(.{1,64}?)(?:별|마다) (.{1,64})$/.exec(text);
    if(pair&&field.test(pair[1])&&field.test(pair[2]))return {dimension:pair[1],metric:pair[2],registered:true,sort};
  }
  if(!groups||!field.test(groups[1])||!field.test(groups[2]))return null;
  const [,dimension,metric,fn]=groups;
  const request={dimension,metric,fn:fn==='합산'?'합계':fn,sort};
  if(window){
    if(!field.test(window[1]))return null;
    request.date=window[1];
    request.comparison={baseline:window[2],kind:window[4]};
  }
  return request;
}

function summaryLine(resolve,request){
  const dimension=resolve(request.dimension),metric=resolve(request.metric);
  if(request.registered)return dimension?.type?['지표:',dimension.label+'별',request.metric,request.sort].filter(Boolean).join(' '):null;
  if(!dimension?.type||metric?.type!=='NUMBER'||dimension===metric)return null;
  const {comparison,fn,sort}=request;
  const date=comparison&&resolve(request.date);
  if(comparison&&!date?.date)return null;
  const line=[date&&date.label+' 기준 '+comparison.baseline+' 대비',dimension.label+'별',metric.label,
    fn,comparison?.kind,sort].filter(Boolean).join(' ');
  return '집계: '+line+(comparison?' · '+comparisonNote(comparison):'');
}

// Only replace a line we can reconstruct exactly, including the comparison
// window. Never guess which part of the user's original question to rewrite.
function rewrite(context,request,resolve){
  const {base,filters}=questionParts(context.original,context.question);
  const lines=filters.map(item=>item.text);
  const previous=lines.filter(line=>/^(?:집계|지표): /.test(line));
  if(previous.length>1)return null;
  const [old]=previous;
  const prior=old&&analysisRequest(old.slice(4).split(' · ')[0],old.startsWith('지표: '));
  if(old&&(!prior?.dimension||summaryLine(resolve,prior)!==old))return null;
  const others=[base,...lines.filter(line=>line!==old)].join('\n');
  if(/합계|합산|평균|최댓값|최솟값|내림차순|오름차순|상위|하위|대비|증감|묶음 기준/.test(others))return null;
  const predicates=new Map();
  for(const [i,text] of lines.entries()){
    if(!text.startsWith('조건: ')){
      if(request.operator&&/이상|이하|초과|미만/.test(text))return null;
      continue;
    }
    const filter=analysisRequest(text.slice(4));
    const target=filter?.operator&&resolve(filter.metric);
    if(target?.type!=='NUMBER'||predicates.has(target)||
       text!=='조건: '+target.label+' '+filter.value+' '+filter.operator)return null;
    predicates.set(target,i);
  }
  if(request.operator){
    const metric=resolve(request.metric);
    if(metric?.type!=='NUMBER'||/이상|이하|초과|미만/.test(base))return null;
    lines[predicates.get(metric)??lines.length]='조건: '+metric.label+' '+request.value+' '+request.operator;
  }else{
    if(!request.dimension){
      if(!prior||!request.sort)return null;
      const rank=prior.sort.match(/(?:상위|하위) \d+개$/)?.[0];
      if(rank&&!request.sort.includes('위 ')){
        if(!prior.sort.startsWith(request.sort+' '))return null;
        request={...prior};
      }else request={...prior,sort:request.sort};
    }
    if(request.comparison&&hasQuestionPeriod(others))return null;
    const line=summaryLine(resolve,request);
    if(!line)return null;
    lines[old?lines.indexOf(old):lines.length]=line;
  }
  const next=[base,...lines].join('\n');
  const summary=request.operator?prior:request;
  return next===context.question?null:{next,metric:summary?.registered?summary.metric:null};
}

// Resolve the whole proposed question. A formula is never interpolated into
// the question or executed here. The server checks this search ID again.
function reviewTerms(dictionary,metric,previous,allows){
  if(!dictionary?.id||dictionary.more||!dictionary.targets?.length||!dictionary.hits?.length)return null;
  const key=s=>s.normalize('NFC').trim().toUpperCase();
  const selected=new Map();
  let found=false;
  for(const target of dictionary.targets){
    const isMetric=key(target.expression)===key(metric);
    const ids=target.termIds;
    const matches=isMetric||ids.length===1?ids:ids.filter(id=>previous.some(term=>term.id===id));
    if(matches.length!==1)return null;
    const hits=dictionary.hits.filter(h=>h.term.id===matches[0]);
    if(hits.length!==1)return null;
    const term=hits[0].term;
    if(!term.enabled||!Number.isSafeInteger(term.revision)||term.revision<1||
       ![term.term,...(term.aliases??[])].some(s=>key(s)===key(target.expression))||
       !(term.rdf?.mappings??[]).every(allows))return null;
    if(isMetric){
      if(!term.criteria?.trim()&&!term.rdf?.rules?.some(rule=>rule.trim())&&!term.rdf?.mappings?.some(m=>m.aggregation))return null;
      found=true;
    }
    selected.set(term.id,term);
  }
  if(!found||previous.some(t=>selected.get(t.id)?.revision!==t.revision))return null;
  const ids=[...selected.keys()];
  if(dictionary.targets.some(t=>t.termIds.filter(id=>selected.has(id)).length!==1))return null;
  return {dictionary,ids,terms:[...selected.values()]};
}

export async function analysisPreview(context,request,read,lookup){
  if(!request)return null;
  const catalog=await approvedFields(context,read);
  if(!catalog)return null;
  const change=rewrite(context,request,catalog.resolve);
  if(!change)return null;
  const {next,metric}=change;
  if(!metric)return {next};
  const dictionary=await lookup(next);
  if(dictionary?.question!==next)return null;
  const review=reviewTerms(dictionary,metric,context.grounded.interpretation?.terms??[],catalog.allows);
  return review?{next,review}:null;
}
