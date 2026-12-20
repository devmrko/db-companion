import {t} from './i18n.mjs';
export function navigationRequest(question){
  return /(?:실행|질문|응답|SQL|에이전트|agent|execution).*(?:내역|이력|기록|history)/i.test(question)||
    /(?:어디|메뉴|화면|where)/i.test(question)&&/(?:프로필|프로파일|profile|용어|glossary|테이블|table|시멘틱|semantic|설정|이력)/i.test(question);
}
export function navigationItems(question,profile=''){
  if(/실행|질문|응답|SQL|에이전트|agent|execution/i.test(question))return [
    {label:t('assistantNav.executions','질문·응답 실행 내역'),href:'/ai-executions'+(profile?'?'+new URLSearchParams({profile}):''),description:t('assistantNav.executionsHelp','실행 내역에서 기간·프로파일·질문으로 찾고, 항목을 열어 질문·응답·생성 SQL을 확인합니다. 조회 가능한 정보는 DB 기록과 권한에 따라 다릅니다.')},
    {label:t('assistantNav.agents','Agent 실행 내역'),href:'/ai-executions/agents',description:t('assistantNav.agentsHelp','Agent의 Run·Task·Tool 실행 내역을 확인합니다.')},
    {label:t('assistantNav.sql','SQL 실행 기록의 출처'),href:'/ai-executions/sql/sources',description:t('assistantNav.sqlHelp','SQL 기록의 출처와 수집·조회 준비 상태를 확인합니다. 설정 변경 이력과는 별도입니다.')}
  ];
  const item=/용어|glossary/i.test(question)?['glossary','업무 용어','/business-glossary']:/테이블|table/i.test(question)?['tables','테이블·컬럼','/tables']:
    /시멘틱|semantic/i.test(question)?['semantic','시멘틱 소스','/ai-profiles']:['profiles','프로파일 설정','/ai-profiles'];
  return [{label:t('assistantNav.'+item[0],item[1]),href:item[2],description:t('assistantNav.readOnly','이동할 화면 안내입니다. AI 호출이나 설정 변경은 실행하지 않습니다.')}];
}

// Resolve a location question only against entries in the current sidebar.
// Never take a URL from the question or invoke the action named by a menu.
const aliases={
  '/':['접속정보','연결정보'], '/db/demo-data':['가상데이터','샘플데이터'],
  '/ai-setup':['준비상태'], '/ai-setup/assistant':['설정도우미'],
  '/ai-test':['자연어조회','NL2SQL'], '/vector-search':['벡터검색'],
  '/ai-profiles':['프로필설정','프로파일설정'], '/ai-assistant':['도우미설정'],
  '/ai-feedback':['피드백'], '/ai-agents':['에이전트설정'], '/ai-memory':['에이전트기억'],
  '/ai-agent-engine':['워크플로우','워크플로'], '/business-glossary':['용어사전','업무용어사전'],
  '/ontology-query':['온톨로지질의'], '/semantic-versions':['업무지식배포'],
  '/db/accounts':['계정관리','계정권한'], '/db/security':['DDS'], '/db/vpd':['VPD'],
  '/tables':['테이블목록','테이블'], '/db/credentials':['인증정보','자격증명'],
  '/db/external-sources':['외부연결'], '/db/ords':['ORDS','REST API'],
  '/db/scheduler':['스케줄러','예약작업'], '/db/functions':['함수관리'],
  '/db/scott-demo':['예제스키마'], '/ai-executions':['실행내역'],
  '/ai-test/problems':['문제질문','실패기록'], '/db/audit':['감사이력','감사로그']
};
const compact=value=>value.replace(/[\s·]/g,'').toLowerCase();
export function sidebarItem(question,doc){
  const q=compact(question).replace(/[?？!.]+$/u,'');
  const match=/^(.+?)(?:메뉴|화면|페이지)?(?:은|는|이|가|을|를|으로|로)?(?:어디(?:에|서|에서)?(?:있(?:어|어요|나요|습니까)|야|예요|인가요|봐|보나요|볼수있나요|찾나요)?|(?:열어|보여|알려|찾아|이동해)(?:줘|줘요|주세요|주시겠어요)|열기)$/.exec(q);
  if(!match)return null;
  const subject=match[1];
  // A data lookup such as "테이블 목록 보여 줘" must keep its own handler.
  if(!/메뉴|화면|페이지|어디|열어|열기|이동해/.test(q.slice(subject.length)))return null;
  const results=[];
  for(const a of doc.querySelectorAll?.('#app-sidebar a.app-nav-item[href]')??[]){
    const href=a.getAttribute('href');
    if(!/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/.test(href)||a.closest('[hidden],[aria-hidden="true"]'))continue;
    const label=a.getAttribute('aria-label')||a.querySelector('.app-nav-text')?.textContent.trim();
    const term=a.querySelector('.app-nav-term')?.textContent;
    if(!label||![label,term,...aliases[href]??[]].some(value=>value&&compact(value)===subject))continue;
    results.push({label,href,description:t('assistantNav.readOnly','이동할 화면 안내입니다. AI 호출이나 설정 변경은 실행하지 않습니다.')});
  }
  return results.length===1?results[0]:null;
}
