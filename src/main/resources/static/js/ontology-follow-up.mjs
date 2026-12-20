import {containsSecret} from './diagnostic-secrets.mjs';
import {guidanceOnly,orderPlaces,questionEdit} from './workbench-turn.mjs';
import {analysisRequest} from './ontology-analysis.mjs';
import {renderTermRules} from './ontology-grounding.mjs';

const unsafe=question=>!question||question.length>2000||containsSecret(question)||guidanceOnly(question)||
  /[\r\n]|실행|삭제|취소|등록|부여|승인|설치|배포|비밀번호|권한|프로필|설정|저장|제외|말고|빼고|하지\s*마|SQL/i.test(question);

// Compare explicit constraints in both directions. Dropping a limit or
// switching from an increase to a rate is as significant as inventing one.
const places=new RegExp(orderPlaces.join('|'),'g');
function orderEvidence(text,place){
  const compact=text.replace(/이번\s*주문/g,'주문').replace(/(?<=\d),(?=\d{3}(?!\d))|\s/g,'')
    .replace(/전월/g,'지난달').replace(/전일/g,'어제').replace(/전주대비/g,'지난주대비')
    .replace(/높은순|큰순|많은순|내림차순|상위/g,'내림차순')
    .replace(/낮은순|작은순|적은순|오름차순|하위/g,'오름차순')
    .replace(/합산|합쳐|더해|총액/g,m=>m==='총액'?'금액합계':'합계')
    .replace(/최대/g,'최댓값').replace(/최소/g,'최솟값')
    .replace(/넘는|넘게/g,'초과').replace(/안되는/g,'미만')
    .replace(/(지역|상품|고객|월|일)(?:마다|단위로)/g,'$1별');
  const values=compact.match(/-?\d+(?:\.\d+)?(?:(?:만|억)?원|개|건|명|곳|위)?/g)??[];
  const terms=compact.match(/지난달|지난주|어제|전년동월|이번달|이번주|오늘|올해|작년|지역|상품|고객|월별|일별|금액|수량|건수|합계|평균|최댓값|최솟값|오름차순|내림차순|증감률|증가율|감소율|(?:증감|증가|감소)[액분]?|이상|이하|초과|미만/g)??[];
  if(terms.some(t=>/이상|이하|초과|미만/.test(t))&&values.length===1)
    terms.push(values[0].endsWith('개')?'수량':'금액');
  return JSON.stringify([values,compact.match(places),[...new Set(terms.filter(t=>!place||t!=='지역'))].sort()]);
}

function reviewedOrder(question,answer,compound){
  // Only a single, named scope can replace an existing filter. 전주 can
  // mean either the city or last week, so don't infer a city from it.
  const scope=/^([가-힣A-Z]+) 주문만 보여 줘$/.exec(answer)?.[1];
  if(scope&&orderPlaces.includes(scope)&&scope!=='전주')compound={place:scope};
  else if(scope&&/^(?:지난달|이번달|지난주|이번주|어제|오늘|작년|올해)$/.test(scope))compound={period:scope};
  else if(!compound||compound.invalid||compound.customer||compound.period||compound.place||
          (!compound.summary&&!compound.numbers)||compound.numbers?.join)return null;
  if(/또는|혹은|아닌|아니라|대신|빼\s*줘|이전|이후|부터|까지|전체|최근|지난해|지난\s*분기|[<>~～]|[-.]\d/.test(question))return null;
  if(orderEvidence(question,compound.place)!==orderEvidence(answer,compound.place))return null;
  return {compound};
}

// Never route model text back through the general workbench dispatcher.
export function reviewedFollowUp(question,response){
  if(unsafe(question)||response?.action!==''||response.modelCalls!==1||response.executions?.length!==0||
     !response.arguments||Object.keys(response.arguments).length||typeof response.answer!=='string'||unsafe(response.answer))return null;
  if(/^(집계|조건): /.test(response.answer)){
    const analysis=analysisRequest(response.answer.slice(4));
    if(!analysis?.metric||!!analysis.operator!==response.answer.startsWith('조건: ')||
       /또는|혹은|아닌|아니라|대신|부터|까지|최근|전체|[<>~～]/.test(question)||
       orderEvidence(question)!==orderEvidence(response.answer))return null;
    const names=[analysis.metric,analysis.dimension,analysis.date].filter(Boolean);
    if(names.some(name=>!question.includes(name))||new Set(names).size!==names.length)return null;
    if(analysis.operator&&/(?:\d\s*(?:만원|억원|원|개|명|건|곳|위|%|시간|분|초|일|개월))/.test(question))return null;
    if(analysis.date&&!question.replace(/\s/g,'').includes(analysis.date.replace(/\s/g,'')+'기준'))return null;
    if(analysis.dimension&&!['별','마다','단위','기준'].some(s=>question.replace(/\s/g,'').includes(analysis.dimension.replace(/\s/g,'')+s)))return null;
    return {analysis};
  }
  const edit=questionEdit(response.answer,true);
  if(!edit?.breakdown)return reviewedOrder(question,response.answer,edit?.compound);
  const {metric,dimension,target,lowest}=edit.breakdown;
  const compact=question.replace(/\s/g,'');
  const names=[metric,dimension,target];
  if(new Set(names.map(s=>s.toUpperCase())).size!==3||names.some(name=>!compact.includes(name)))return null;
  const min=/최저|최소|꼴찌|최하위|(?:가장|제일)(?:낮|작|적|짧|뒤처진)/.test(compact);
  const max=/최고|최대|최상위|(?:가장|제일)(?:높|크|큰|많|긴|앞선)/.test(compact);
  if((min&&!lowest)||(max&&lowest))return null;
  return edit;
}

export function mountFollowUp({host,node,button,q,runTurn,guard,send,preview,apply,localEdit}){
  const panel=node('details',null,'border rounded p-3 mt-3');
  const input=node('textarea',null,'form-control mt-2');
  input.rows=2;input.maxLength=2000;input.placeholder=q('paths.paraphraseExample');
  input.setAttribute('aria-label',q('paths.paraphrase'));
  const check=node('input');check.type='checkbox';
  const consent=node('label',null,'d-flex gap-2 align-items-start my-2');
  const notice=node('span');consent.append(check,notice);
  const status=node('p',null,'app-filter-message mt-2');status.setAttribute('role','status');
  const rules=node('div');
  let profile=null,proposal=null,serial=0;
  const local=button(q('paths.definitionCheck'),()=>runTurn(()=>interpret(true)));
  const request=button(q('paths.paraphraseSend'),()=>runTurn(()=>interpret(false)));
  async function interpret(byDefinition){
    const question=input.value.trim();
    if(unsafe(question)||(byDefinition?local.disabled:request.disabled||!check.checked||!profile))return;
    guard();
    const ticket=++serial;
    check.checked=false;proposal=null;status.textContent=q('paths.paraphraseWait');controls(true);
    try{
      const response=byDefinition?null:await send({question,...profile,consent:true,context:{workspace:'ontology-follow-up'}});
      guard();
      if(serial!==ticket)return;
      const edit=byDefinition?localEdit(question):reviewedFollowUp(question,response);
      const change=edit?.breakdown?{next:response.answer}:edit&&await preview(edit);
      guard();
      if(serial!==ticket)return;
      if(edit&&change)proposal={edit,question,...change};
      const missing=edit?.analysis?.registered?'paths.metricMissing':byDefinition||edit?.analysis?'paths.definitionMissing':'paths.paraphraseUnknown';
      status.textContent=proposal?proposal.next:q(missing);
      renderTermRules(rules,proposal?.review?.terms);
      use.textContent=q(edit?.breakdown?'paths.paraphraseUse':'paths.paraphraseApply');
    }catch(error){
      if(error.status===401||error.status===403)throw error;
      if(serial===ticket)status.textContent=q('paths.paraphraseFailed');
    }finally{if(serial===ticket)controls(false);}
  }
  const use=button(q('paths.paraphraseUse'),()=>runTurn(async()=>{
    if(!proposal||input.value.trim()!==proposal.question)return;
    guard();
    const {edit,question,next,review}=proposal;
    let confirmed;
    if(!edit.breakdown){
      const ticket=++serial;
      controls(true);
      try{confirmed=await preview(edit);}
      catch(error){if(error.status===401||error.status===403)throw error;}
      finally{if(ticket===serial)controls(false);}
      guard();
      if(serial!==ticket)return;
      if(confirmed?.next!==next||JSON.stringify(confirmed.review?.terms)!==JSON.stringify(review?.terms)){
        reset();status.textContent=q(review?'paths.metricChanged':'paths.definitionMissing');return;
      }
    }
    clear();
    await apply(edit.breakdown?{refine:question,edit}:{refine:question,replacement:next,review:confirmed.review});
  }));
  const cancel=button(q('paths.paraphraseCancel'),()=>clear());
  function controls(busy){
    input.disabled=busy;check.disabled=busy||!profile||!!proposal||unsafe(input.value.trim());
    local.hidden=!!proposal||!localEdit(input.value.trim());local.disabled=busy||local.hidden||unsafe(input.value.trim());
    request.hidden=!!proposal;request.disabled=check.disabled||!check.checked;
    use.hidden=!proposal;use.disabled=busy||!proposal;
  }
  function reset(){
    serial++;check.checked=false;proposal=null;rules.replaceChildren();status.textContent='';controls(false);
  }
  function clear(){input.value='';panel.open=false;reset();}
  function open(text){
    if(panel.hidden)return false;
    input.value=text;reset();panel.open=true;panel.scrollIntoView({block:'nearest'});
    return true;
  }
  input.addEventListener('input',reset);
  check.addEventListener('change',()=>controls(false));
  panel.addEventListener('toggle',()=>{if(!panel.open)reset();});
  panel.dataset.oqFollowUp='';
  status.style.whiteSpace='pre-line';
  panel.append(node('summary',q('paths.paraphrase')),input,local,consent,request,status,rules,use,cancel);
  host.append(panel);panel.hidden=true;clear();
  return {controls,open,clear,
    show(options,enabled){
      clear();
      const {selected,tokens}=options??{};
      profile=selected?.name&&tokens?.version&&tokens.profile===selected.name&&selected.owner===options.owner?
        {helper:selected.name,version:tokens.version}:null;
      notice.textContent=profile?q('paths.paraphraseConsent',profile.helper):q('paths.paraphraseProfile');
      panel.hidden=!enabled;controls(false);
    }
  };
}
