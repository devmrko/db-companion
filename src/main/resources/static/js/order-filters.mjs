// Numeric predicates belong to an order question. Keep the entire expression
// together in the question history; no SQL or model request is produced here.
const literal=String.raw`(\d{1,3}(?:,\d{3})+|\d+)\s*(만\s*원|억\s*원|원|개)`;
const comparison='(이상|이하|초과|미만)';
const predicate=new RegExp('^(?:주문\\s*)?(?:(금액|수량)(?:이|가|은|는)?)?\\s*'+literal+
  '\\s*(?:'+comparison+'(?:\\s*'+literal+'\\s*'+comparison+')?|(?:부터|~|～)\\s*'+literal+'\\s*(?:까지)?)$');
const starts=/(?:^|[\s,，])(?=\(*\s*(?:(?:주문\s*)?(?:금액|수량)|\d[\d,]*\s*(?:(?:만|억)?\s*원|개(?!월))))/u;
const fields=['주문 금액','주문 수량'];
const units=['원','개'];
const hasComparison=/이상|이하|초과|미만|부터|까지|[~～<>]/;

function numberOf(digits,unit){
  const n=digits.replaceAll(',','');
  const scale=unit.startsWith('억')?8:unit.startsWith('만')?4:0;
  if(n.length+scale>38)return null;
  return BigInt(n)*10n**BigInt(scale);
}

function atom(input){
  const m=predicate.exec(input);
  if(!m||(input.includes('부터')&&!input.endsWith('까지')))return null;
  const [,label,first,u,op,second,v,endOp,until,w]=m;
  const field=u==='개'?1:0;
  if(label&&!fields[field].endsWith(label))return null;
  const a=numberOf(first,u),b=(second||until)?numberOf(second||until,v||w):undefined;
  if(a===null||b===null||(b!==undefined&&((v||w)==='개')!==Boolean(field)))return null;
  const lower=op||'이상',upper=endOp||'이하';
  if(b!==undefined&&(!['이상','초과'].includes(lower)||!['미만','이하'].includes(upper)))return null;
  const labelOf=n=>n.toLocaleString('en-US')+units[field];
  const text=fields[field]+' '+labelOf(a)+' '+lower+(b===undefined?'':' '+labelOf(b)+' '+upper);
  const min=lower==='이상'?a:lower==='초과'?a+1n:0n;
  const max=b!==undefined?(upper==='이하'?b:b-1n):lower==='이하'?a:lower==='미만'?a-1n:null;
  if(max!==null&&max<min)return null;
  return {text,mask:1<<field};
}

// Each level has a single connective. Never choose a precedence for a mixed request.
function parse(input){
  const tokens=input.replace(/(이상|이하|초과|미만|까지)(?:이고|이면서|이며)\s+/g,'$1 AND ')
    .replace(/(이상|이하|초과|미만|까지)이거나\s+/g,'$1 OR ')
    .split(/(\(|\)|\bAND\b|\bOR\b|그리고|또는|혹은|및)/i).map(s=>s.trim()).filter(Boolean);
  if(tokens.length>63)return null;
  let i=0;
  function group(){
    const children=[];
    let join='',mask=0;
    while(i<tokens.length){
      const token=tokens[i++];
      const child=token==='('?group():atom(token);
      if(!child||(token==='('&&tokens[i++]!==')'))return null;
      if(join==='AND'&&(mask&child.mask)){
        const index=children.findIndex(c=>c.mask===child.mask);
        const prior=children[index];
        if(!prior||prior.join||child.join)return null;
        const field=fields[child.mask-1];
        const range=atom(prior.text+child.text.slice(field.length))||atom(child.text+prior.text.slice(field.length));
        if(!range)return null;
        children[index]=range;
      }else{
        children.push(child);mask|=child.mask;
      }
      if(i===tokens.length||tokens[i]===')')break;
      const op=tokens[i++].toUpperCase();
      const next=['OR','또는','혹은'].includes(op)?'OR':['AND','그리고','및'].includes(op)?'AND':'';
      if(!next||(join&&join!==next)||i===tokens.length)return null;
      join=next;
    }
    if(!children.length)return null;
    if(children.length===1)return children[0];
    return {text:'('+children.map(c=>c.text).join(' '+join+' ')+')',mask,join,children};
  }
  const tree=group();
  return tree&&i===tokens.length?tree:null;
}

export function orderNumbers(input){
  if(!hasComparison.test(input))return null;
  const start=starts.exec(input);
  if(!start)return /금액|수량|\d\s*(?:(?:만|억)?\s*원|개(?!월))/.test(input)?{invalid:true}:null;
  const tail=input.slice(start.index+start[0].length).replace(/(?:인(?:\s*것만?)?|(?<!미)만)$/u,'').trim();
  const tree=parse(tail);
  if(!tree)return {invalid:true};
  const leading=input.slice(0,start.index).trim();
  if(/(?:\bAND\b|그리고|및)/i.test(leading)&&/(?:\bOR\b|또는|혹은)/i.test(leading))return {invalid:true};
  const prefix=leading.replace(/\s+(?:그리고|AND|및)$/i,'').trim();
  return {prefix,tree};
}

// A partial edit of an OR group could silently remove an alternative.
export function mergeOrderNumbers({base,filters},tree){
  const pieces=node=>node.join==='AND'?node.children:[node];
  const lines=[];
  let replaced=0;
  for(const item of filters){
    const old=parse(item.value);
    if(!old){
      if(starts.test(item.value)&&hasComparison.test(item.value)&&!readSummary(item))return null;
      lines.push(item.text);continue;
    }
    if(old.text===tree.text&&!replaced){
      lines.push(item.text);replaced=tree.mask;continue;
    }
    for(const part of pieces(old)){
      if(!(part.mask&tree.mask)){lines.push(part.text);continue;}
      if((part.mask&tree.mask)!==part.mask||(part.mask&replaced))return null;
      if(!replaced)lines.push(tree.text);
      replaced|=part.mask;
    }
  }
  if(starts.test(base)&&hasComparison.test(base))return null;
  if(!replaced)lines.push(tree.text);
  return [base,...lines].join('\n');
}

// One line per summary keeps the grouping, measure and ordering together on undo.
const summaryWords=/상위|하위|오름차순|내림차순|정렬|순위|합계|합산|평균|최댓값|최솟값|최대|최소|주문\s*건수|(?:지역|고객|상품|월|일)별/;
const summaryMetric=/^(?:(지역|고객|상품|월|일)별\s*)?(?:주문\s*)?(?:건수|(금액|수량)(?:을|를)?\s*(합계|합산|평균|최대|최소|최댓값|최솟값))$/;
const measureNames={합산:'합계',최대:'최댓값',최소:'최솟값'};
const summaryOrder=/(오름차순|내림차순)(?:으로)?(?:\s*정렬(?:해서|해|한\s*뒤)?)?$/;
const summaryRank=/(상위|하위)\s*([1-9]\d*)\s*(개|건|명|곳|위)(?:만|을|를)?$/;
const comparisonWords=/대비|(?:달|월|주|어제|년)\s*보다|증감|증가|감소/;
const windows={
  지난달:{current:'이번달',scope:'이번 달과 지난달 같은 일시 기준 누계(말일 한도)'},
  지난주:{current:'이번주',scope:'이번 주와 지난주 월요일부터 같은 요일·시각 기준 누계'},
  어제:{current:'오늘',scope:'오늘과 어제 자정부터 같은 시각 기준 누계'},
  '전년 동월':{current:'이번달',scope:'이번 달과 전년 동월 같은 일시 기준 누계(말일 한도)'}
};
const changeKind=/(증감률|증가율|감소율|증감액|증가액|감소액|증감분|증가분|감소분)$/;

function measureOf(text){
  const metric=summaryMetric.exec(text);
  if(!metric)return null;
  const [,group='',field,fn]=metric;
  return {group,measure:field?field+' '+(measureNames[fn]??fn):'건수'};
}

export function comparisonNote({baseline,kind}){
  const rate=kind.endsWith('률')||kind.endsWith('율');
  const difference=kind.startsWith('감소')?'기준−현재':'현재−기준';
  const formula=rate?'('+difference+')÷기준×100, 기준 0 또는 누락은 계산 불가 및 순위 제외':difference;
  return windows[baseline].scope+', '+formula+(kind.startsWith('증감')?'':', 양수만');
}

function comparisonSummary(rest,direction,limit){
  const invalid={summary:{comparison:true},invalid:true};
  const prefix=/^(지난\s*달|전월|지난\s*주|전주|어제|전일|전년\s*동월)\s*(?:보다|대비)\s*/.exec(rest);
  if(!prefix){
    if(rest.match(changeKind)?.[0]!==rest)return invalid;
    return {summary:{comparison:{kind:rest},direction,limit}};
  }
  const name=prefix[1].replace(/\s/g,'');
  const baseline=({전월:'지난달',전주:'지난주',전일:'어제',전년동월:'전년 동월'})[name]??name;
  rest=rest.slice(prefix[0].length);
  const natural=/^(?:주문\s*)?(금액|건수|수량)(?:이|가)?\s*(많이\s*)?(증가|감소)한\s*(지역|상품|고객)$/.exec(rest);
  if(natural){
    const [,field,much,trend,group]=natural;
    if(much&&direction==='오름차순')return invalid;
    const measure=field==='건수'?field:field+' 합계';
    const kind=trend+(field==='금액'?'액':'분');
    return {summary:{group,measure,direction:direction||(much?'내림차순':''),limit,comparison:{baseline,kind}}};
  }
  const change=changeKind.exec(rest);
  if(!change)return invalid;
  const comparison={baseline,kind:change[1]};
  const subject=rest.slice(0,change.index).trim();
  if(!subject)return {summary:{comparison,direction,limit}};
  const metric=measureOf(subject.replace(/(금액|수량)$/,'$1 합계'));
  if(!metric)return invalid;
  return {summary:{...metric,comparison,direction,limit}};
}

export function orderSummary(input){
  const comparing=comparisonWords.test(input);
  if(!comparing&&!summaryWords.test(input))return null;
  const invalid={summary:{comparison:comparing},invalid:true};
  let rest=input.replace(/(?:알려|(정렬|합산)해|(?:으)?로\s*바꿔)\s*(?:줘요?|주세요|줄래요?)$/,'$1').trim();
  const rank=summaryRank.exec(rest);
  if(rank){
    if(!Number.isSafeInteger(Number(rank[2])))return invalid;
    rest=rest.slice(0,rank.index).trim();
  }
  const sort=summaryOrder.exec(rest);
  if(sort)rest=rest.slice(0,sort.index).trim();
  const direction=rank?(rank[1]==='상위'?'내림차순':'오름차순'):sort?.[1];
  if(sort&&direction!==sort[1])return invalid;
  const limit=rank?rank[1]+' '+rank[2]+rank[3]:'';
  const all=rest==='전체'||rest==='전체를';
  if(all&&(!sort||rank))return invalid;
  if((!rest||all)&&direction)return {summary:{direction,limit,all}};
  if(direction)rest=rest.replace(/(?:기준으로|으로|로)$/,'').replace(/(합산)(?:해서|하여|한\s*뒤)$/,'$1');
  rest=rest.trim().replace(/[을를]$/,'').trim();
  if(comparing)return comparisonSummary(rest,direction,limit);
  const metric=measureOf(rest);
  if(!metric||(!metric.group&&direction))return invalid;
  return {summary:{...metric,direction,limit}};
}

function readSummary(item){
  if(item.value!==item.text)return null;
  const [text,...notes]=item.value.split(' · ');
  const edit=orderSummary(text);
  if(!edit||edit.invalid||!edit.summary.measure)return null;
  const {comparison}=edit.summary;
  if(notes.length!==(comparison?1:0))return null;
  if(comparison&&notes[0]!==comparisonNote(comparison))return null;
  return edit.summary;
}

// Free-text edits must not change just one part of the comparison or add a
// separate date restriction which would exclude the baseline.
export function comparisonConflict(previous,next,period){
  const line=previous.split('\n').find(text=>text.includes(' 대비 ')&&readSummary({text,value:text})?.comparison);
  if(!line)return false;
  const lines=next.split('\n');
  return !lines.includes(line)||lines.some(text=>text!==line&&text.match(period));
}

// A product breakdown compares all products in the chosen region. A regional
// top-N limit or positive-only filter must not exclude products that fell.
export function productComparison(parts,rate,period){
  const summaries=parts.filters.map(readSummary).filter(Boolean);
  const [prior]=summaries;
  if(summaries.length!==1||prior.group!=='지역'||prior.measure!=='금액 합계')return null;
  const kinds=rate?['증가율','증감률']:['증가액','증감액','증가분','증감분'];
  if(!kinds.includes(prior.comparison?.kind))return null;
  const comparison={baseline:prior.comparison.baseline,kind:rate?'증감률':'증감액'};
  return mergeOrderSummary(parts,{group:'상품',measure:prior.measure,comparison,limit:'',direction:'내림차순'},period);
}

export function mergeOrderSummary({base,filters},summary,period){
  // Leave free-form or conflicting instructions intact instead of appending a second ranking.
  if(summaryWords.test(base)||comparisonWords.test(base))return null;
  const matches=filters.filter(item=>summaryWords.test(item.value)||comparisonWords.test(item.value));
  if(matches.length>1)return null;
  const [item]=matches;
  const prior=item&&readSummary(item);
  if(item&&!prior)return null;
  let {group,measure,direction,limit,comparison}=summary;
  if(!measure){
    if(!prior?.group)return null;
    group=prior.group;
    measure=prior.measure;
    if(comparison){
      comparison={...comparison,baseline:comparison.baseline??prior.comparison?.baseline};
      if(!direction)direction=prior.direction;
    }else comparison=prior.comparison;
    if(!limit&&!summary.all&&prior.limit){
      if(direction!==prior.direction)return null;
      limit=prior.limit;
    }
  }
  if((limit.endsWith('명')&&group!=='고객')||(limit.endsWith('곳')&&group!=='지역'))return null;
  if(comparison){
    const {baseline,kind}=comparison;
    if(!baseline||!['지역','상품','고객'].includes(group)||base.match(period))return null;
    if(kind.endsWith('액')&&!measure.startsWith('금액'))return null;
    const dates=filters.filter(f=>f!==item&&f.value.match(period));
    if(dates.length>1)return null;
    if(dates.length){
      const [date]=dates;
      if(date.text!==date.value||![baseline.replace(' ',''),windows[baseline].current].includes(date.value.replace(/\s/g,'')))return null;
      filters=filters.filter(f=>f!==date);
    }
  }
  let line=[comparison&&comparison.baseline+' 대비',group&&group+'별','주문',measure,comparison?.kind,direction,limit].filter(Boolean).join(' ');
  if(comparison)line+=' · '+comparisonNote(comparison);
  const lines=filters.map(f=>f===item?line:f.text);
  if(!item)lines.push(line);
  return [base,...lines].join('\n');
}
