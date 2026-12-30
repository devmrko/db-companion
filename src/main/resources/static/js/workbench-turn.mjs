import {orderNumbers,mergeOrderNumbers,orderSummary,mergeOrderSummary,comparisonConflict,productComparison} from './order-filters.mjs';

// Resolve only explicit references to a currently visible list. No model-generated
// selection is trusted as an ordinal, and no selection is an approval.
export function visibleChoice(raw,names){
  const value=raw.trim();
  if(names.includes(value))return {name:value};
  const match=/^(?:(\d+)\s*(?:번(?:째)?)?|(첫|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*번째)\s*(?:것|거|걸)?\s*(?:으로|로|을|를)?\s*(?:(?:선택|연결)?해\s*(?:줘|주세요)?|선택|연결)?[.!]?$/u.exec(value);
  if(!match)return null;
  const index=match[1]?Number(match[1])-1:['첫','두','세','네','다섯','여섯','일곱','여덟','아홉','열'].indexOf(match[2]);
  return {name:names[index]??null};
}

// Resolve both sides against the same displayed list. A stale or ambiguous
// reference must not silently pick the right-hand item from a different list.
export function correctedChoice(raw,names,selected){
  const parts=raw.trim().replace(/^아니[,，]?\s*/,'').split(/\s*말고\s*/);
  if(parts.length!==2)return null;
  const [from,to]=parts.map(part=>visibleChoice(part,names));
  if(!from&&!to)return null;
  return {name:from?.name&&to?.name&&from.name!==to.name&&(!selected||from.name===selected)?to.name:null};
}

const shortFilter=/^(?:아니[,，]?\s*)?(?:[\p{L}\d_-]+\s+말고\s*)?[\p{L}\d_-]+만(?:\s*(?:보여|조회해|뽑아)\s*(?:줘|주세요))?$/u;
const ordinalCorrection=/(?:\d+\s*번|번째).*말고|말고.*(?:\d+\s*번|번째)/;

// Keep explicit refusals and requests for instructions out of action dispatch,
// including the fallback to a model that could propose a new workflow.
export function guidanceOnly(q){
  return /지\s*(?:마(?:라|세요|요)?|말(?:고|아|아줘|아주세요)|않)|(?:생성|변경|수정|삭제|적용|실행|연결|등록|부여)\s*(?:금지|없이|안\s*해)|설명만|방법만|안내만|(?:do not|don't|explain only)\b/i.test(q)
    || /(?:생성|변경|수정|삭제|만들|등록|적용|추가|부여|연결|실행|조회|복제)/.test(q)&&/설명|방법|절차|어떻게/.test(q);
}

const readRequest=/(?:(?:조회|확인|검증|점검|비교|정리)(?:해|해봐|부탁해요?|부탁드립니다)?|보여|뽑아|알려|찾아|가져와)(?:줘요?|주세요|주시겠어요|주십시오|줄래요?|줄수있나요)?$/;
const ownSubject=/^(?:내|제|나의|저의|본인|현재|지금|이|로그인한)(?:로그인한|접속한)?(?:DB)?(?:사용자|계정|세션)?(?:의|에|이|가)?(?:가진|가지고있는|보유한|활성화된|어떤)?(?:시스템)?권한/i;
function lookupTask(q){
  const compact=q.replace(/\s+/g,'');
  if(ownSubject.test(compact)){
    const rest=compact.replace(ownSubject,'').replace(/^(?:목록)?(?:을|를|좀|은|이)?(?:좀)?/,'');
    if(/^(?:뭐야|뭔가요|(?:뭐가)?(?:있어|있나요))?$/.test(rest)
       || /^(?:확인|조회|보여|알려|뽑아)/.test(rest)&&rest.match(readRequest)?.index===0)return 'privileges';
  }
  if(!readRequest.test(compact))return '';
  const comparison=/비교|확인|검증|점검/.test(q);
  const multiple=/두\s*(?:명|사용자|계정)|사용자별|계정별|사용자\s*간|계정\s*간/.test(q);
  if(comparison&&(
    /MCP/i.test(q)&&/접근|결과|요약|파일|마스킹|권한/i.test(q)
    || /DDS/i.test(q)&&/접근\s*결과|마스킹|검증\s*결과/.test(q)
    || multiple&&(/보이는지|마스킹|접근\s*결과/.test(q)||/비교/.test(q)&&/접근|권한/.test(q))
  ))return 'access';
  if(/권한|접근|마스킹|MCP|DDS/i.test(q))return /필요|설정|프로필|프로파일|DBMS_|벡터|테이블|역할/i.test(q)?'':'clarify';
  // Classify the request, never infer the business meaning of its nouns.
  if(/프로필|프로파일|메타데이터|가상데이터|데이터베이스|업무용어|용어사전|시맨틱|온톨로지|설정|이력|실행내역|메뉴|도움말|사용법|테이블목록|스키마|접속|네트워크|인증|모델|지갑|에이전트|DBMS_|SQL|profile|agent|wallet/i.test(compact))return '';
  if(/^(?:사용자별|계정별)\s*\S+\s+(?:확인|비교)/.test(q))return 'clarify';
  if(/^(?:현재|로그인한|내|제)?(?:사용자|계정|세션)(?:정보|목록|상태)?(?:을|를)?(?:조회|확인|보여|알려)/.test(compact))return '';
  return compact.search(readRequest)>0?'query':'';
}

// Installing by name can open a review, never approve the SQL.
export function scottRequest(raw,inScott=false){
  if(guidanceOnly(raw))return '';
  const q=raw.trim().replace(/[?!。？.]+$/u,'').replace(/[\s·,]/g,'').toUpperCase()
    .replace(/^(?:그럼|그러면|이번엔|이번에는)/,'');
  const named=/^(?:기존|현재|지금|(?:이미)?설치된)?(?:SCOTT|스콧|EMP(?:와|과|랑|\/|및)?DEPT|예제스키마)/.exec(q);
  if(!named&&!inScott)return '';
  const subject=q.slice(named?.[0].length??0);
  const intent=subject.replace(/^(?:의|에)?(?:예제|샘플|데모|실습|기존|스키마|테이블|데이터)*(?:을|를|이(?!미)|가)?/,'')
    .replace(/(?:해(?:봐|줘요?|주세요|줄래요?|주시겠어요|주십시오)?|부탁해요?|(?:보여|알려)(?:줘요?|주세요|줄래요?))$/,'')
    .replace(/좀(?=(?:다시)?(?:재검증|검증|확인|점검|조회|미리보기)?$)/,'');
  if(/^(?:다시)?(?:설치)?(?:상태|여부|가능여부|준비상태)(?:만|를|가|는)?(?:확인|조회|점검)?$/.test(intent)
    ||/^(?:설치확인|설치가능한지확인|설치(?:됐|되어있|돼있)(?:어|나요|는지확인)|(?:이미)?있(?:어|나요|는지확인))$/.test(intent)
    ||/^(?:설치권한|권한)(?:확인|조회)?$/.test(intent)&&!!named)return 'status';
  if(/^(?:다시|맞는지|정상인지)?(?:재검증|검증|점검|확인)$/.test(intent)
    &&(named||intent!=='확인'||subject.includes('데이터')))return 'verify';
  if(/^(?:설치(?:를|준비|미리보기|미리)?|설치SQL(?:을|만)?(?:미리보기|미리|준비|확인)?|SQL미리보기)$/.test(intent))return 'preview';
  return '';
}

// Only an explicit version-management request opens the manager. Writes require its controls.
export function releaseRequest(raw){
  if(guidanceOnly(raw))return null;
  const q=raw.toLowerCase().replace(/[.?!。？]+$/u,'').replace(/\s+/g,'');
  const subject=q.match(/^(?:현재|지금)?(?:업무지식|시맨틱|시멘틱)(?:의|에서)?(.+)$/)?.[1];
  if(!subject||!/버전|배포|운영전환|롤백|v\d/.test(subject))return null;
  const intent=subject.replace(readRequest,'').replace(/(?:준비|전환|적용|배포|롤백)(?:해|해줘|해주세요|해줘요)$/,'');
  const number=subject.match(/(?:v|버전)(\d+)|(\d+)번?버전/);
  const rest=intent.replace(/(?:v\d+|버전\d+|\d+번?버전)/,'');
  if(!/^(?:현재|지금|운영|중인|중|배포|된|저장|전환|적용|롤백|버전|관리|목록|이력|내역|정보|상세|내용|원문|차이|와|과|의|을|를|이|가|으로|로|좀|뭐야|뭔가요)*$/.test(rest))return null;
  return {number:number?Number(number[1]??number[2]):null,history:/이력|내역/.test(subject),
    prepare:/(?:운영(?:으로)?(?:전환|적용)|롤백|배포)(?:해|준비)/.test(subject)};
}

// Only a named version can start a review. Pronouns refer to the visible manager's reviewed item.
export function releaseFollowUp(raw,active=false){
  if(guidanceOnly(raw))return null;
  const q=raw.trim().toLowerCase().replace(/[.?!。？]+$/u,'').replace(/\s+/g,'')
    .replace(/^(?:그럼|그러면|이번엔|이번에는)/,'');
  const view=q.replace(readRequest,'');
  const match=/^(?:(\d+)번?버전|버전(\d+)|v(\d+))(?:의)?(?:상세|내용|원문)?(?:을|를)?$/.exec(view);
  if(match&&(active||!match[3]&&view!==q)){
    const number=Number(match[1]??match[2]??match[3]);
    return Number.isSafeInteger(number)&&number>0?{number,history:false,prepare:false}:null;
  }
  if(/^(?:현재|지금)?운영(?:중인)?(?:버전|본)(?:이랑|하고|과|랑)(?:의)?(?:차이(?:점)?(?:를)?)?$/.test(view)
    &&/비교|차이/.test(q))return active?'compare':'missing';
  if(/^(?:이걸로|이것으로|이버전으로|선택한버전으로)(?:운영(?:으로)?)?(?:전환|적용|배포|롤백)(?:준비)?(?:해(?:줘요?|주세요|줄래요?)?)?$/.test(q))
    return active?'prepare':'missing';
  if(active&&/^(?:그대로|네|예)?(?:진행|실행|승인)(?:해(?:줘|주세요)?)?$/.test(q))return 'confirm';
  return null;
}

// Resolve a meaning only against the choices for this question. Never infer a business definition.
export function ontologyMeaning(raw,groups=[]){
  if(guidanceOnly(raw))return null;
  const text=raw.trim().replace(/[.?!。？]+$/u,'').replace(/\s+/g,' ');
  const compact=text.replace(/\s/g,'');
  if(/^(?:용어)?(?:의미|뜻|정의)(?:후보|목록)(?:을|를)?(?:보여|알려)(?:줘요?|주세요)?$/.test(compact))return {meaning:'list'};
  if(/^(?:(?:선택한|이)?(?:용어)?(?:정의|의미|뜻)(?:를|을)?적용(?:해|하고)?(?:관계(?:를)?(?:찾아|탐색해?))?|(?:선택한|이)(?:뜻|의미|정의)(?:으로|로)관계(?:를)?(?:찾아|탐색해?))(?:줘요?|주세요)?$/.test(compact))return {meaning:'apply'};
  const match=/^(.+?)\s*(?:선택해?|바꿔|변경해?)(?:\s*(?:줘요?|주세요|줄래요?))?$/.exec(text);
  if(!match||/경로|연결\s*후보/.test(match[1]))return null;
  const reference=match[1].replace(/^아니[,，]?\s*/,'').trim();
  const parts=reference.split(/\s*말고\s*/);
  const explicit=/(?:의미|뜻|정의)/.test(reference);
  const matches=[];
  let recognized=explicit;
  for(const group of groups){
    const prefix=[group.expression+'은 ',group.expression+'는 ',group.expression+'의 '].find(p=>reference.startsWith(p));
    if(prefix)recognized=true;
    const resolve=part=>{
      const value=part.trim();
      const bare=value.replace(/(?:으로|로|을|를)$/,'').trim();
      const named=group.options.filter(o=>o.name===value||o.name===bare);
      if(named.length){recognized=true;return named.length===1?named[0]:null;}
      if(!prefix&&!explicit)return null;
      const ordinal=bare.replace(/^(?:의미|뜻|정의)\s*|\s*(?:의미|뜻|정의)$/g,'');
      return visibleChoice(ordinal,group.options)?.name??null;
    };
    if(parts.length>2)continue;
    const first=resolve(parts[0].slice(prefix?.length??0));
    if(!first)continue;
    const next=parts.length===1?first:resolve(parts[1]);
    if(!next||parts.length===2&&(group.selected!==first.id||next.id===first.id))continue;
    matches.push({meaning:'select',group,id:next.id});
  }
  if(matches.length===1)return matches[0];
  return recognized?{meaning:'invalid'}:null;
}

// Keep candidate numbers aligned with the rendered list, including disabled entries.
export function ontologyChoice(action,items){
  const current=items.filter(item=>item.selected);
  if(action.choice.includes('말고')){
    if(current.length!==1)return null;
    return correctedChoice(action.choice,items,current[0])?.name??null;
  }
  return visibleChoice(action.choice,items)?.name??null;
}

// These requests may open a preview or show an existing result, never grant consent.
export function ontologyFollowUp(raw,active=false){
  if(guidanceOnly(raw))return null;
  const q=raw.trim().replace(/[.?!。？]+$/u,'').replace(/\s+/g,'').replace(/^(?:그럼|그러면)/,'');
  if(/^(?:연결|관계|경로)(?:후보|목록)(?:를|을)?(?:보여|알려|찾아)(?:줘요?|주세요|줄래요?)?$/.test(q))return active?'paths':'missing';
  const sql=/(?:로|으로)(?:sql|쿼리)(?:을|를)?(?:만들어|생성해)(?:줘요?|주세요|줄래요?)?$/i;
  const preview=sql.test(q);
  const reference=q.replace(sql,'').replace(/(?:을|를)?선택(?:해(?:줘요?|주세요|줄래요?)?)?$/,'');
  if(/(?:경로|관계|연결후보)/.test(reference)){
    const choice=reference.replace(/^(?:아니[,，]?)/,'').replace(/경로|관계|연결후보/g,'');
    const parts=choice.split('말고');
    if(parts.length<=2&&parts.every(part=>/^(?:\d+번(?:째)?|[가-힣]+번째)(?:로|으로)?$/.test(part)))
      return active?{choice,preview}:'missing';
  }
  if(preview&&/^(?:이|해당|선택한|방금선택한)(?:경로|관계|연결)$/.test(reference))return active?'preview':'missing';
  if(active&&/^(?:(?:조회|실행)?결과(?:를)?(?:확인해|보여|알려)|(?:이sql을?|그대로)?(?:실행|진행|승인)해)(?:줘요?|주세요|줄래요?)?$/i.test(q))return 'result';
  return null;
}

// A named knowledge lookup is distinct from ordinary Select AI SQL or a menu request.
export function ontologyQuestion(raw){
  if(guidanceOnly(raw))return '';
  if(/^[\p{L}\d_$#]+(?:와|과|랑|하고)\s+[\p{L}\d_$#]+(?:\s+사이의|\s+간의|의)?\s+(?:연결\s*경로|(?:연결\s*)?관계)(?:를|가|는)?\s*(?:찾아|알려|보여|확인해)(?:\s*(?:줘요?|주세요|줄래요?|주시겠어요))?[.?!。？]*$/u.test(raw.trim()))return raw.trim();
  const match=/^(?:온톨로지|업무\s*지식)(?:에서|로|를\s*(?:사용해|활용해)|\s*기반으로)\s+([\s\S]+)$/i.exec(raw.trim());
  if(!match)return '';
  const question=match[1].trim();
  if(/(?:메뉴|화면|사용법|어떻게|배포|설치|생성|변경|삭제|등록|추가|수정|실행|저장해|열어|연결해)/.test(question))return '';
  const compact=question.replace(/[.?!。？]+$/u,'').replace(/\s+/g,'');
  return compact.search(readRequest)>0||/[?？]$/.test(question)?question:'';
}

export function localTask(raw){
  const q=raw.trim().replace(/[.?!。？]+$/u,'').replace(/\s+/g,' ');
  if(/^(?:(?:(?:이|지금|현재|이번|방금)\s*)?(?:작업|요청|조회|선택|변경안|실행|미리보기|생성안)?(?:을|를)?\s*취소(?:해\s*(?:줘|주세요))?|그만|그만할래|cancel|キャンセル|取消)$/i.test(q))return 'cancel';
  if(guidanceOnly(q)||/취소|빼고|삭제|수정|생성|변경|만들|등록|적용|추가|부여|허용|차단|해제|실행해|안\s*보이/.test(q))return '';
  if(ordinalCorrection.test(q))return 'correct-choice';
  if(shortFilter.test(q)&&!/권한|접근|프로필|프로파일|계정|MCP|DDS|설정|연결|실행|설명|안내|방법|도움|결과|SQL/i.test(q))return 'refine';
  if(/말고/.test(q))return '';
  if(/^(?:(?:이|현재|선택한)\s*프로(?:필|파일)에\s*)?(?:업무\s*(?:용어|지식)|시맨틱\s*소스)(?:를|을)?\s*(?:연결|붙여)(?:해)?\s*(?:줘|주세요)?$/.test(q))return 'sources';
  if(/(?:AI|Select AI|자연어\s*조회)/i.test(q)&&/(?:뭐|무엇|어떤|더|준비).*(?:필요|부족|준비|확인|점검)|준비\s*상태|누락된\s*설정/.test(q))return 'readiness';
  if(/^(?:이번에?는|이번엔|그럼|그러면|같은 조건으로|대신|아까처럼)\s*.+(?:(?:보여|조회해)\s*(?:줘|주세요)|만)$/.test(q)&&!/권한|접근|프로필|프로파일|계정|MCP|DDS/i.test(q))return 'refine';
  return lookupTask(q);
}

const followUpNote='조건 변경 요청 (이전 조건과 충돌하면 새 조건을 사용)';

// Resolve "current" at display time, including after an undo or restore.
const historyReference=String.raw`(\d+번(?:째)?|[가-힣]+번째|처음|원래|최초|현재|지금)`;
const historySide=historyReference+`(?:(?:조회|검색)?조건|이력|질문)?`;
const transferField='([가-힣A-Za-z0-9_]{1,64}?)(?:조건)?만';
const takeRequest=new RegExp('^'+historySide+'에서'+transferField+'가져와(?:줘요?|주세요|줄래요?)?$');
const transferRequest=new RegExp('^'+historySide+'에서'+transferField+historySide+
  '(?:으로|로)(?:바꿔|변경해|교체해)(?:줘요?|주세요|줄래요?)?$');
const historyPair=new RegExp('^(?:(?:조회)?조건(?:변경)?이력|이력)?'+historySide+
  '(?:과|와|하고|이랑|랑|,|，)'+historySide+'(?:을|를|의)?(?:비교해?|차이(?:점)?(?:를)?(?:알려|보여))(?:줘요?|주세요|줄래요?)?$');
function historyKey(value){
  if(['처음','원래','최초'].includes(value))return '1번';
  return value==='지금'?'현재':value;
}

export function conditionRequest(raw,historyVisible=false,ontology=false){
  if(guidanceOnly(raw)||/[\r\n]/.test(raw))return null;
  const q=raw.trim().replace(/[.?!。？]+$/u,'').replace(/\s+/g,' ');
  const compact=q.replace(/\s/g,'');
  if(/^(?:지금까지(?:의)?)?(?:변경한(?:조회|검색)?조건(?:들)?|(?:조회|검색)?조건(?:변경)?(?:이력|내역|기록|히스토리))(?:목록)?(?:을|를)?(?:보여|알려|확인해)?(?:줘요?|주세요|줄래요?)?$/.test(compact))
    return {list:true};
  const take=takeRequest.exec(compact);
  const transfer=transferRequest.exec(compact);
  if(take||transfer){
    const [base,field,source]=take?['현재',take[2],take[1]]:transfer.slice(1);
    if(!ontology&&!/^(지역|기간|날짜|상품명?|고객등급|주문상태)$/.test(field))return null;
    return {transfer:{base:historyKey(base),source:historyKey(source),field:field==='날짜'?'기간':field==='상품명'?'상품':field,
      numbered:[base,source].some(key=>key.endsWith('번')||key.endsWith('번째'))}};
  }
  const pair=historyPair.exec(compact);
  if(pair&&(historyVisible||/조건|이력|질문/.test(compact)))return {pair:pair.slice(1).map(historyKey)};
  const restore=/^(?:(?:조건(?:변경)?)?이력)?(\d+번(?:째)?|[가-힣]+번째)(?:조회|검색)?(?:조건(?:상태)?|상태|이력|질문)?(?:으로|로|을|를)?(?:복원해?|돌아가자|돌아가|되돌려|돌려)(?:줘요?|주세요|줄래요?)?$/.exec(compact);
  if(restore&&(historyVisible||/조건|이력|상태|질문/.test(compact)))return {restore:restore[1]};
  if(/^(?:다시)?직전으로(?:되돌리기|되돌려(?:줘요?|주세요)?)$/.test(compact))return {undo:true};
  if(/^(?:(?:조회|검색)?조건(?:의)?)?(?:변경전후|변경전(?:과|이랑|하고)(?:변경)?후|(?:직전|이전)조건(?:과|이랑|하고)현재)(?:조회|검색)?(?:조건)?(?:을|를)?비교(?:해(?:줘요?|주세요|줄래요?)?)?$/.test(compact))
    return {compare:true};
  if(/^(?:(?:직전|이전|바로전)(?:조회|검색)?(?:조건|질문)(?:으로|로)(?:되돌려|돌려|돌아가자|돌아가|복원해)|(?:직전|마지막|방금)(?:의)?조건변경(?:을)?(?:되돌려|취소해))(?:줘요?|주세요|줄래요?)?$/.test(compact))
    return {undo:true};
  if(/^(?:(?:현재|지금|적용된|추가한)(?:의)?)?(?:조회|검색|질문)?조건(?:목록)?(?:을|들|들을)?(?:보여|알려|확인해)(?:줘요?|주세요|줄래요?)?$/.test(compact))
    return {show:true};
  if(/^(?:처음|최초|원래)질문(?:으로|로)(?:돌아가자|돌아가|돌려|되돌려|복원해)(?:줘요?|주세요|줄래요?)?$/.test(compact))
    return {reset:true};
  const remove=/^(.+?)\s*조건(?:을|은|만|은요)?\s*(?:빼|제거해|지워)(?:\s*(?:줘요?|주세요|줄래요?))?$/.exec(q);
  return remove?{remove:remove[1].trim()}:null;
}

// Only question text belongs to the active conversation. Never restore a response or an approval.
export function questionHistory(context,question,undo=false){
  if(!context)return {original:question,previous:[],versions:[question]};
  const {original,previous,versions}=context;
  if(question===context.question)return {original,previous,versions};
  // Positions in the displayed list stay stable, even after an undo.
  const stack=undo?previous.slice(0,-1):[...previous,context.question];
  return {original,previous:stack,versions:[...versions,question]};
}

// Only lines added by a follow-up get numbers. A multiline original remains a single question.
export function questionParts(original,current){
  const lines=current.split('\n'),base=lines.splice(0,original.split('\n').length).join('\n');
  const filters=[];
  for(let i=0;i<lines.length;i++){
    const note=lines[i]===followUpNote&&i+1<lines.length;
    const value=lines[note?++i:i];
    filters.push({value,text:note?followUpNote+'\n'+value:value});
  }
  return {base,filters};
}

const period=/(?<!\S)(?:(?:최근|지난|이번|전년)\s*(?:\d+\s*)?(?:개월|달|년|분기|주일|주|일|월)|전년\s*동월|오늘|어제|올해|작년|\d{4}년(?:\s*\d{1,2}월)?)(?:만)?(?=\s|$)/gu;
export const hasQuestionPeriod=text=>!!text.match(period);

// Only a complete, unambiguous condition can be moved. A bare word ending in
// "만" could just as easily be a customer segment or an order status.
export const orderPlaces='서울|부산|대구|인천|광주|대전|울산|세종|창원|수원|성남|용인|고양|안양|전주|청주|춘천|제주|경기|강원|경북|경남|전북|전남|충북|충남|APAC|EMEA|EU|US'.split('|');
const region=new RegExp(String.raw`(?<!\S)(?:(?:주문 지역: )?\([가-힣A-Za-z]{2,12}(?: OR [가-힣A-Za-z]{2,12})+\)|주문 지역: [가-힣A-Za-z]{2,12}|지역(?:은|이)\s+[가-힣A-Za-z]{2,12}|[가-힣A-Za-z]{2,12}\s+지역|${orderPlaces.join('|')})(?:만)?(?=\s|$)`,'gu');

function transferablePart(parts,pattern){
  const {base,filters}=parts;
  const inline=Array.from(base.matchAll(pattern));
  const added=filters.filter(item=>item.value.match(pattern));
  if(inline.length+added.length>1)return null;
  if(added.length){
    const item=added[0];
    // SQL review retains the full follow-up sentence. Copy only its filter.
    const value=item.text===item.value?item.value:questionEdit(item.value.replace(/^이번(?:엔|에는)\s+/,''))?.add;
    return value&&value.match(pattern)?.[0]===value?{item,value}:null;
  }
  if(!inline.length)return {};
  const [{index,0:value}]=inline;
  const prefix=base.slice(0,index).trim();
  const rest=base.slice(index+value.length).trimStart();
  const other=pattern===period?region:period;
  if(prefix&&prefix.match(other)?.[0]!==prefix)return null;
  if(!rest||/^(?:제외(?:한|하고)?|빼고|말고|부터|까지|대비|대신|이상|이하|이전|이후|미만|초과|전|후)(?:\s|$)/.test(rest))return null;
  return {value,index};
}

// Business values are not a fixed vocabulary. Match a whole labelled line
// so that an instruction, a second filter or an unlabelled value cannot move with it.
const businessLabels={
  상품:/상품명?/u,
  고객등급:/고객\s*등급/u,
  주문상태:/주문\s*상태/u
};
const businessValue=/^(?:[\p{L}\d][\p{L}\d._+-]*|"[^"\r\n]+"|'[^'\r\n]+')(?:만)?$/u;
const statusValue=/^[가-힣]+\s+(?:대기|완료|준비|진행|중|요청|확정|보류|취소|실패)(?:만)?$/u;

function businessPart({base,filters},field,label){
  const mention=new RegExp('(?:^|[\\s,])'+label+'(?=[은는이가\\s:=]|$)','iu');
  const clause=new RegExp('^'+label+'([은는이가]\\s+|\\s*[:=]\\s*|\\s+)(.+)$','iu');
  let found;
  const lines=Array.from(base.matchAll(/[^\n]+/g),match=>({index:match.index,value:match[0]}));
  for(const line of [...lines,...filters.map(item=>({item,value:item.value}))]){
    if(!mention.test(line.value))continue;
    if(found)return null;
    const value=line.item&&line.item.text!==line.value?questionEdit(line.value)?.add:line.value;
    // A short subject such as "상품 매출" can be the query itself.
    const match=value&&clause.exec(value);
    if(!match||(line.index===0&&!match[1].trim()))return null;
    const data=match[2];
    if(!businessValue.test(data)&&!(field==='주문상태'&&statusValue.test(data)))return null;
    found={...line,value};
  }
  return found??{};
}

function transferFilter(target,source,field,labels=[],mapped=false){
  if(labels===null)return null;
  // An explicitly mapped column can itself be named 지역 or 기간.
  const pattern=mapped?null:field==='지역'?region:field==='기간'?period:null;
  const names=labels.filter(name=>/^[가-힣A-Z0-9_]{1,64}$/.test(name)).map(name=>[...name].join('\\s*'));
  if(Object.hasOwn(businessLabels,field))names.push(businessLabels[field].source);
  if(!pattern&&!names.length)return null;
  const label='(?:'+names.join('|')+')';
  const part=parts=>pattern?transferablePart(parts,pattern):businessPart(parts,field,label);
  const from=part(source),to=part(target);
  if(!from?.value||!to)return null;
  // A different unrecognized place in the original sentence must not get a second region.
  if(pattern===region&&from.index!==undefined&&!to.value)return null;
  let {base}=target;
  const lines=target.filters.map(item=>item===to.item&&from.value!==to.value?from.value:item.text);
  if(to.index!==undefined){
    const replacement=pattern===region?from.value.replace(/^주문 지역: /,''):from.value;
    base=base.slice(0,to.index)+replacement+base.slice(to.index+to.value.length);
  }
  else if(!to.value)lines.push(from.value);
  return [base,...lines].join('\n');
}

// Accept only complete order clauses. A leftover range, alternative or qualifier
// must never be dropped while applying the other parts of the sentence.
function orderConditions(filter){
  const end=filter.match(/\s+주문(?:한\s*(?:건|내역|것)|\s*내역)?(?:만|을|를)?$/u);
  const subject=end?filter.slice(0,end.index):filter;
  const numbers=orderNumbers(subject);
  if(numbers?.invalid)return {invalid:true};
  if(!end&&!numbers)return null;
  let rest=(numbers?.prefix??subject).trim().replace(/[,，]\s*/g,' ');
  const group=rest.match(/^(.{1,64}?)\s+고객\s*중(?:에서)?\s+/u);
  if(group)rest=rest.slice(group[0].length);
  const times=Array.from(rest.matchAll(period));
  if(!group&&!times.length&&!numbers&&!/(?:또는|혹은|\bOR\b)/i.test(rest))return null;
  const invalid={invalid:true};
  if(times.length>1||/제외|말고|대신|아닌|이상|이하|부터|까지|미만|초과/.test(rest))return invalid;
  const duration=times[0]?.[0]??'';
  if(duration){
    const start=times[0].index;
    rest=(rest.slice(0,start)+rest.slice(start+duration.length).replace(/^\s+동안(?=\s|$)/,'')).trim();
  }
  const places=rest?rest.split(/\s+(?:또는|혹은|OR)\s+/i).map(s=>s.replace(/(?:에서|만)$/u,'').trim()):[];
  const place=places.length>1?'('+places.join(' OR ')+')':places[0]??'';
  if(places.some(p=>!p||p.match(region)?.[0]!==p)||new Set(places).size!==places.length)return invalid;
  if(!group&&!place&&!numbers)return null;
  const compound={customer:group?.[1].trim()??'',period:duration,place};
  if(numbers)compound.numbers=numbers.tree;
  return compound;
}

export function productQuestion(original,current,place,rate){
  if(!original.includes('주문')||!place||place.match(region)?.[0]!==place||!/^[가-힣A-Z]+$/.test(place)||place.endsWith('만'))return null;
  const parts=questionParts(original,current);
  const existing=transferablePart(parts,region);
  if(!existing)return null;
  if(existing.value){
    const allowed=existing.value.replace(/^주문 지역: /,'').replace(/만$/,'').replace(/^\((.+)\)$/,'$1').split(' OR ');
    if(!allowed.includes(place))return null;
  }
  const next=productComparison(parts,rate,period);
  return next&&applyOrderConditions(original,next,{place});
}

function applyOrderConditions(original,current,compound,mapped){
  if(compound.invalid||!original.includes('주문')||(compound.customer&&!mapped))return null;
  if(compound.summary)return mergeOrderSummary(questionParts(original,current),compound.summary,period);
  let next=mapped?manageQuestion(original,current,{mapped}):current;
  for(const [field,value] of [['기간',compound.period],['지역',compound.place]]){
    if(!next||!value)continue;
    const parts=questionParts(original,next);
    const text=field==='지역'?'주문 지역: '+value:value;
    next=transferFilter(parts,{base:'',filters:[{value:text,text}]},field);
  }
  if(next&&compound.numbers)return mergeOrderNumbers(questionParts(original,next),compound.numbers);
  return next;
}

export function manageQuestion(original,current,request){
  if(request.compound)return applyOrderConditions(original,current,request.compound,request.mapped);
  if(request.reset)return original;
  if(request.mapped){
    const {field,labels,value}=request.mapped;
    if(!/^[가-힣A-Za-z0-9_ ]{1,128}$/.test(field)||/["\r\n]/.test(value))return null;
    const text=field+': '+(businessValue.test(value)?value:'"'+value+'"');
    const source={base:'',filters:[{value:text,text}]};
    return transferFilter(questionParts(original,current),source,field,labels,true);
  }
  if(request.transfer){
    if(!request.source)return null;
    return transferFilter(questionParts(original,current),questionParts(original,request.source),request.transfer.field,request.labels);
  }
  const {base,filters}=questionParts(original,current);
  const key=request.remove;
  if(!key)return null;
  const numbered=/^(?:\d+\s*번(?:째)?|[가-힣]+\s*번째)$/.test(key);
  const byPeriod=key==='기간'||key==='날짜';
  const periods=byPeriod?Array.from(base.matchAll(period)):[];
  const matches=numbered?[visibleChoice(key,filters)?.name].filter(Boolean):filters.filter(({value})=>
    byPeriod?value.match(period):value===key||(!/\d$/.test(key)&&value===key+'만'));
  if(periods.length){
    // A leading period can be dropped without guessing how to rewrite the rest of the sentence.
    if(periods.length!==1||periods[0].index!==0||matches.length)return null;
    const rest=base.slice(periods[0][0].length).trimStart();
    if(!rest||/^(?:부터|까지|대비|대신|이상|이하|이전|이후|미만|초과|전|후)(?:\s|$)/.test(rest))return null;
    return [rest,...filters.map(f=>f.text)].join('\n');
  }
  if(matches.length!==1)return null;
  if(byPeriod&&matches[0].value.match(period)?.[0]!==matches[0].value)return null;
  return [base,...filters.filter(item=>item!==matches[0]).map(item=>item.text)].join('\n');
}

// Filter edits are scoped to a current question. Keep menu, dictionary and approval commands separate.
export function questionEdit(raw,ontology=false){
  const q=raw.trim().replace(/[.?!。？]+$/u,'').replace(/^(?:아니[,，]?\s*)/,'');
  if(ontology&&!/[\r\n]/.test(q)){
    const drill=/^(?:그중(?:에서)?|이결과에서|조회결과에서)((?:주문금액이)?가장많이증가한|증가액이가장큰|증가율이가장높은|증감률이가장높은)지역의?상품별(?:주문)?(?:내역|상세|금액)?[을를]?(?:보여|조회해|알려)(?:줘요?|주세요|줄래요?)?$/.exec(q.replace(/\s+/g,''));
    if(drill)return {drill:true,rate:/율|률/.test(drill[1])};
    const breakdown=/^(?:그중(?:에서)?|이결과에서|조회결과에서)([가-힣A-Za-z0-9_]{1,64})[이가]가장(높은|낮은|큰|작은|많은|적은|긴|짧은)([가-힣A-Za-z0-9_]{1,64})의([가-힣A-Za-z0-9_]{1,64})별(?:내역|상세|현황)?[을를]?(?:보여|조회해|알려)(?:줘요?|주세요|줄래요?)?$/.exec(q.replace(/\s+/g,''));
    if(breakdown){
      const [,metric,order,dimension,target]=breakdown;
      return {breakdown:{metric,dimension,target,lowest:['낮은','작은','적은','짧은'].includes(order)}};
    }
  }
  if(!q||/[\r\n]|(?:경로|후보|의미|뜻|정의|용어|권한|접근|프로필|프로파일|계정|MCP|DDS|설정|연결|실행|설명|안내|방법|도움|결과|SQL|취소|삭제|등록|생성|부여|승인|설치|배포)/i.test(q)
    ||guidanceOnly(q)||ordinalCorrection.test(q))return null;
  const add=/^(.+?)\s+조건(?:을|도)?\s*추가(?:해(?:\s*(?:줘요?|주세요|줄래요?))?)?$/.exec(q);
  const filter=add?add[1].trim():q.replace(/\s*(?:보여|조회해|뽑아)\s*(?:줘요?|주세요|줄래요?)$/,'');
  if(ontology){
    const compound=orderSummary(filter)??orderConditions(filter);
    if(compound)return {compound};
  }
  if(add)return {add:filter};
  const pair=/^(.+?)\s+(?:말고|대신)\s+(.+)$/.exec(filter);
  if(pair){
    const from=pair[1];
    const replacement=/^(.+?)(?:으로|로)\s*(?:바꿔|변경해)(?:\s*(?:줘요?|주세요|줄래요?))?$/.exec(pair[2]);
    if(!replacement&&!pair[2].endsWith('만'))return null;
    const to=replacement?replacement[1].trim():pair[2].replace(/([^\d])만$/u,'$1').trim();
    if(/말고|대신|바꿔|변경|추가/.test(to))return {invalid:true};
    return {from,to};
  }
  if(/^(?:이번엔|이번에는|그럼|그러면|같은 조건으로|대신|아까처럼)\s/.test(q))return null;
  if(/[^\d\s]만$/u.test(filter)||/^[A-Za-z][A-Za-z0-9_-]*\d만$/.test(filter))return {add:filter,implicit:true};
  return null;
}

export function comparisonEditConflict(previous,next){
  return comparisonConflict(previous,next,period);
}

export function revisedQuestion(previous,change,edit=questionEdit(change)){
  if(!previous.trim()||edit?.invalid)return null;
  if(edit?.add){
    if(previous.split('\n').some(line=>line.trim()===edit.add))return previous;
    return previous.trimEnd()+'\n'+edit.add;
  }
  if(edit){
    // Replace a single complete occurrence, including in a condition added on an earlier turn.
    const {from,to}=edit;
    if(!from||!to||from===to)return null;
    let found=-1;
    for(let i=previous.indexOf(from);i!==-1;i=previous.indexOf(from,i+1)){
      if(i>0&&!/\s/u.test(previous[i-1]))continue;
      const rest=previous.slice(i+from.length);
      const end=/^(?:[.?!。？]+)?(?:$|\s)/u;
      const restrictive=!/\d$/u.test(from)&&rest.startsWith('만')&&end.test(rest.slice(1));
      if(!end.test(rest)&&!restrictive)continue;
      if(found!==-1)return null;
      found=i;
    }
    return found===-1?null:previous.slice(0,found)+to+previous.slice(found+from.length);
  }
  return previous+'\n'+followUpNote+'\n'+change;
}

// A list or a single search term, never a registration or an edit.
export function glossaryLookup(raw,inGlossary=false){
  const q=raw.trim().replace(/[.?!。？]+$/u,'').replace(/\s+/g,' ');
  if(/^(?:업무\s*용어|용어\s*사전)\s*목록(?:을)?(?:\s*(?:조회해?|보여)(?:\s*(?:줘|주세요))?)?$/.test(q))return '';
  const subject=inGlossary?q.replace(/^(?:이번엔|이번에는|그럼)\s+/,'업무 용어에서 '):q;
  const match=/^(?:업무\s*용어|용어\s*사전)에서\s+([\p{L}\d_ -]{1,256}?)(?:을|를)?\s+(?:검색해|찾아|조회해)\s*(?:줘|주세요)$/u.exec(subject);
  if(!match||/말고|하지|등록|생성|삭제|수정|추가|변경|해\s*줘/.test(match[1]))return null;
  return match[1];
}
// Only explicit requests about the active profile can enter this local review.
export function metadataRequest(question){
  const q=question.trim().toLowerCase().replace(/\s+/g,'');
  const match=/^(?:(?:이|현재|선택한)?프로필(?:에|에서)?|selectai에서)?((?:테이블|컬럼|열)설명|업무주석|annotations|comments)(?:(?:과|와|및|,)(테이블설명|컬럼설명|열설명|업무주석|annotations|comments))?(?:을|를|도)?(?:참고해서sql을생성하도록설정|포함하도록설정|사용하도록설정|포함|사용|활성화|켜)(?:해)?(?:줘|주세요)?[.!]?$/.exec(q);
  if(!match)return null;
  return [...new Set(match.slice(1).filter(Boolean).map(v=>/^(업무주석|annotations)$/.test(v)?'annotations':'comments'))];
}
