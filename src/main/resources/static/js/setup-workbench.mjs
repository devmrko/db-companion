import {assistantApi,assistantPost,profileLabel,tokenValue} from './ai-assistant.mjs';
import {validateProfileValue} from './profile-editor.mjs';
import {t} from './i18n.mjs';
import {creationConversation} from './profile-creation-chat.mjs';
import {navigationRequest,navigationItems,sidebarItem} from './assistant-navigation.mjs';
import {renderQueryData} from './query-result-view.mjs';
import {renderAggregationReview} from './aggregation-review.mjs';
import {resultArchiveAction} from './select-ai-result-archive.mjs';
import {isCloneRequest,isConversationQuestion} from './conversation-turn.mjs';
import {mountSyntheticData,flushSyntheticDrafts,publishSyntheticRecipe} from './synthetic-data.mjs';
import {aiFailureSummary,renderAiFailure} from './ai-error-view.mjs';
import {mountOciIamGuide} from './oci-iam-guide.mjs';
import {localTask,scottRequest,releaseRequest,releaseFollowUp,ontologyQuestion,ontologyFollowUp,visibleChoice,correctedChoice,conditionRequest,questionHistory,questionParts,manageQuestion,questionEdit,revisedQuestion,guidanceOnly,glossaryLookup} from './workbench-turn.mjs';
import {fetchSummary} from './dashboard-readiness.mjs';
import {mountAccessComparison} from './access-comparison.mjs';
import {catalogRequest,mountMenuRead} from './workbench-catalog.mjs';
import {containsSecret,redactDiagnostic} from './diagnostic-secrets.mjs';
import {exportVersion,exportRequest,exportText,renderExport} from './integration-export.mjs';
import {equivalent} from './change-readback.mjs';
import {workbenchVerification,recoveryAdvice} from './workbench-verification.mjs';
import {workbenchSteps} from './workbench-steps.mjs';
import {reviewContext,contextRequest,matchesContext,scopeLines} from './query-context.mjs';
import {sourceUrl,checkedSources,showSourceSetup} from './semantic-source-setup.mjs';
import {metadataRequest} from './workbench-turn.mjs';
import {planPreset,applyPreset,sqlPreview,metadataNotice,metadataSummary,msg as presetText} from './nl2sql-plan.mjs';

const text=(key,fallback,...args)=>t('workbench.'+key,fallback,...args);
const attributeNames={conversation:'conversation',comments:'comments',constraints:'constraints',model:'model',provider:'provider',temperature:'temperature',max_tokens:'max_tokens',object_list:'object_list',prompt:'prompt',semantic_source:'semantic_source'};
export function requestIntent(question){
  const q=question.trim();
  if(/^(취소|그만|cancel|キャンセル|取消)$/i.test(q))return {kind:'cancel'};
  if(/권한|관리자|(?:^|\s)(?:admin|grant|privilege|permission)(?:$|[\s?])/i.test(q))return {kind:'permissions'};
  if(navigationRequest(q))return {kind:'navigation'};
  if(isCloneRequest(q))return {kind:'clone-profile'};
  if(/^(질문으로\s*확인|프로필\s*테스트|프로파일\s*테스트|test profile)$/i.test(q))return {kind:'query-profile'};
  if(!/(?:말고|하지\s*마|설명만|don't|do not)/i.test(q)&&/(?:프로파일|프로필|profile)/i.test(q)&&/(?:만들|생성|create)/i.test(q))return {kind:isConversationQuestion(q)?'help':'create-profile'};
  if(/(?:이력|history|履歴|历史)/i.test(q)&&!/(?:저장|활성|설정|enable)/i.test(q))return {kind:'history'};
  if(/(?:시멘틱|시맨틱|semantic|업무.?용어|업무.?지식|business definitions|knowledge|用語|术语|业务定义)/i.test(q)&&/(?:연결|붙|attach|connect|接続|连接)/i.test(q))return {kind:'sources'};
  if(/(?:용어|term|用語|术语)/i.test(q)&&/(?:등록|추가|수정|편집|register|create|edit|add|登録|追加|編集|编辑|注册|创建|新增)/i.test(q))return {kind:'glossary'};
  if(/(?:용어|glossary|用語|术语)/i.test(q)&&/(?:목록|검색|조회|list|search|一覧|搜索)/i.test(q))return {kind:'glossary-list'};
  let attribute=Object.keys(attributeNames).find(name=>new RegExp('(?:^|[^a-z_])'+name+'(?:$|[^a-z_])','i').test(q));
  if(!attribute&&/(?:대화|conversation|会話|对话)/i.test(q))attribute='conversation';
  if(!attribute&&/(?:테이블|컬럼|열).*(?:설명)|설명.*(?:사용|포함)/.test(q))attribute='comments';
  if(!attribute&&/제약조건/.test(q))attribute='constraints';
  if(!attribute&&/온도/.test(q))attribute='temperature';
  if(!attribute&&/모델/.test(q))attribute='model';
  if(!attribute&&/제공자/.test(q))attribute='provider';
  if(!attribute&&/최대.*토큰/.test(q))attribute='max_tokens';
  if(attribute&&!/(?:말고|하지\s*마|뭐|무엇|어떻게|what|how|是否)/i.test(q)&&/(?:켜|꺼|끄|활성|비활성|변경|수정|설정|enable|disable|turn\s+(?:on|off)|set|change|有効|無効|启用|禁用)/i.test(q)){
    const boolean=['conversation','comments','constraints'].includes(attribute);
    const disabled=/(?:비활성|꺼|끄|않|제외|disable|false|turn\s+off|無効|禁用)/i.test(q);
    return {kind:'attribute',attribute,value:boolean?String(!disabled):null};
  }
  return {kind:'assistant'};
}
export function appendSource(before,name,choices){
  const values=before==null||before===''?[]:JSON.parse(before);
  if(!Array.isArray(values)||values.some(v=>typeof v!=='string')||new Set(values).size!==values.length)throw new Error(text('invalidSources','기존 연결값을 해석하지 못했습니다. 원래 값을 유지합니다.'));
  if(!choices.some(v=>v.name===name&&v.status==='ENABLED'))throw new Error(text('invalidSource','활성 상태로 조회된 소스를 선택하세요.'));
  return JSON.stringify([...new Set([...values,name])]);
}
export function conversationRequest(turns,question){
  const prior=turns.slice(-6).map(v=>`${v.role}: ${v.content}`).join('\n');
  const value=prior?`${prior}\nuser: ${question}`:question;
  // Keep the current request intact. Never silently truncate a reviewed request.
  return value.length<=2000?value:question;
}
export function administrativeGuidanceChoices(executions=[]){
  const allowed=new Set(['/db/accounts#companion-grants','/db/accounts#semantic-access','/db/accounts#ai-network','/db/security','/tables']);
  return executions.filter(item=>item.name==='admin.advice').flatMap(item=>{
    try{const value=JSON.parse(item.result);return allowed.has(value.link)?[{label:t('adminHelp.title','ADMIN 조치 안내'),href:value.link}]:[];}catch{return [];}
  });
}

export function mountWorkbench(root,{api=assistantApi,doc=document}={}){
  if(root.dataset.workbenchMounted==='true')return;
  root.dataset.workbenchMounted='true';
  const get=name=>root.querySelector(`[data-wb-${name}]`),csrf=get('csrf');
  const profiles=Array.from(get('profiles').options).map(v=>v.value),schema=root.dataset.schema;
  let target=profiles.includes(root.dataset.initialProfile)?root.dataset.initialProfile:'',model=root.dataset.model||'';
  let busy=false,reply=null,pending=null,syntheticEditor=null,scottPanel=null,releasePanel=null,ontologyPanel=null,page=1,termDraft=null,termOriginal=null;
  let dialogue=null,lastAssistant='',expectedInput='',queuedMessage='';
  let visible=null,queryContext=null,queryInput=null,glossaryInput=null,teamExport=null;
  let conditionView=null,listedVersions=null,sourceRetry=null;
  const el=(tag,value,css)=>{const node=doc.createElement(tag);if(value!==undefined)node.textContent=value;if(css)node.className=css;return node;};
  const selected=()=>doc.querySelector?.('[data-schema-select]')?.value??root.dataset.catalogSchema??schema;
  const sensitive=()=>t('dialogue.privateInput','비밀번호나 인증 정보가 포함되어 있습니다. 비밀값을 지운 뒤 다시 입력하세요.');
  const changed=()=>Object.assign(new Error(t('dialogue.changed','계정, 모델 또는 설정이 바뀌었습니다. 다시 선택하고 승인하세요.')),{status:409});
  function checkScope(){
    checkAccount();
    if(root.dataset.allowed!=='true'||selected()!==schema)throw changed();
  }
  const post=(url,value)=>api(url,assistantPost(csrf,value));
  const button=(label,action)=>{const node=el('button',label,'btn app-btn app-btn-secondary');node.type='button';node.addEventListener('click',()=>{if(!busy&&!node.disabled)return run(action);});return node;};
  function controls(){get('send').disabled=busy||root.dataset.allowed!=='true';get('input').disabled=busy||root.dataset.allowed!=='true';get('retarget').disabled=busy;const fields=get('body').querySelector('fieldset');if(fields)fields.disabled=busy;get('workspace').setAttribute('aria-busy',String(busy));}
  async function run(work){if(busy)return;busy=true;controls();const progress=t('ui.8bf609c884ca','불러오는 중…');get('status').textContent=progress;
    try{checkAccount();await work();if(get('status').textContent===progress)get('status').textContent='';}
    catch(error){
      if(error.status===401||error.status===403)clearSession();
      disableApproval();
      const diagnostic=error.status===401||error.status===403?null:error.diagnostic;
      const message=error.status===401||error.status===403?recoveryAdvice(error):diagnostic?.code==='CONVERSATION_SENSITIVE'?sensitive():redactDiagnostic(error.message);
      const suffix=diagnostic?.code&&!containsSecret(JSON.stringify(diagnostic))?' · '+diagnostic.code+(diagnostic.tool?' · '+diagnostic.tool:'')+(diagnostic.requestId?' · '+diagnostic.requestId:''):'';
      const providerFailure=diagnostic?.code==='CONVERSATION_BACKEND'&&/ORA-20404/.test(message);
      if(providerFailure){
        const summary=aiFailureSummary({error:message});get('status').textContent=summary;say('assistant',summary);
        const body=workspace(t('firstUse.inferenceRecovery','AI 호출 설정 확인'),'result');
        renderAiFailure(body,{error:message,code:diagnostic.code,text:diagnostic.requestId});
        body.append(el('p',t('firstUse.inferencePermissionHelp','모델 목록 조회 권한과 실제 AI 호출 권한은 별개입니다. 권한뿐 아니라 선택한 모델·리전·구획과 호출 API 지원도 확인하세요.')));
        const iam=el('details',undefined,'app-disclosure'),guide=el('div',undefined,'app-disclosure-body');
        iam.append(el('summary',t('firstUse.inferenceIam','OCI 사용 시 · AI 호출 권한 준비')),guide);mountOciIamGuide(guide);body.append(iam);
        link(body,t('firstUse.profileAction','모델·리전·인증 설정 확인'),'/ai-profiles');
        body.append(el('p',t('firstUse.noRetryHelp','설정 확인 후 같은 요청을 다시 전송하세요. 자동 재시도·DB 변경은 수행하지 않았습니다.')));
      }else{
        get('status').textContent=message+suffix;
        say('assistant',message+suffix,diagnostic?.code==='CONVERSATION_INVALID_JSON'?[{label:t('firstUse.tokenAction','응답 토큰·대화 모델 확인'),action:()=>configureDialogue()}]:[]);
      }
      if(diagnostic)detail(get('body').querySelector('fieldset')||get('body'),t('setup.ai.toolResults','서비스 호출 결과'),redactDiagnostic(JSON.stringify(diagnostic,null,2)));
    }finally{busy=false;controls();}
  }
  function say(role,content,choices=[],proposal=null){
    content=redactDiagnostic(content);
    if(role==='assistant')lastAssistant=content;
    const row=el('article',undefined,'setup-chat-message setup-chat-'+role);
    row.append(el('small',role==='user'?text('you','사용자'):text('assistant','도우미')),el('p',content));
    if(proposal){const list=el('dl',undefined,'setup-chat-proposal');for(const [key,value]of Object.entries(proposal)){
      list.append(el('dt',key==='name'?t('dialogue.profileName','프로파일 이름'):key),el('dd',Array.isArray(value)?value.map(v=>typeof v==='string'?v:v.owner+'.'+v.name).join(', '):String(value)));}row.append(list);}
    if(choices.length){const actions=el('div',undefined,'setup-chat-choices');for(const choice of choices){if(choice.href){const a=el('a',choice.label,'app-inline-link');a.href=choice.href;a.target='_blank';a.rel='noopener';actions.append(a);}else actions.append(button(choice.label,choice.action));}row.append(actions);}
    get('log').append(row);get('log').scrollTop=get('log').scrollHeight;
    // Old controls cannot act on a later conversation turn.
    for(const node of get('log').querySelectorAll('article:not(:last-child) button'))node.disabled=true;
  }
  function workspace(title,step='edit'){
    syntheticEditor?.destroy();syntheticEditor=null;scottPanel=null;releasePanel=null;ontologyPanel=null;
    disableApproval();
    conditionView=null;listedVersions=null;sourceRetry=null;
    visible=null;queryContext=null;queryInput=null;glossaryInput=null;teamExport=null;
    pending=null;get('title').textContent=title;get('step').textContent=text(step,{edit:'입력',review:'변경안 확인',result:'결과',waiting:'요청 대기',select:'선택'}[step]||step);
    const fields=el('fieldset');get('body').replaceChildren(fields);
    root.dispatchEvent(new CustomEvent('setup-workspace-changed',{bubbles:true,detail:{step,title}}));return fields;
  }
  function clearSession(){
    steps.clear();verifier.clear();
    dialogue=null;reply=null;queuedMessage='';expectedInput='';creation.clear();termDraft=null;termOriginal=null;
    target='';get('target').textContent=text('noTarget','대상 미선택');
    get('log').replaceChildren();lastAssistant='';
    workspace(text('workspace','현재 작업'),'waiting');
  }
  function checkAccount(){
    const account=doc.querySelector?.('.app-topbar[data-admin-account]')?.dataset.adminAccount;
    if(!schema||root.dataset.allowed!=='true'||root.dataset.schema!==schema||account!==undefined&&account!==schema){
      clearSession();throw new Error(text('accountChanged','로그인 계정이 바뀌었습니다. 화면을 새로고침해 주세요.'));
    }
  }
  const detail=(host,label,value)=>{const item=el('details');item.append(el('summary',label),el('pre',typeof value==='string'?value:JSON.stringify(value,null,2),'app-preview-value'));host.append(item);return item;};
  const link=(host,label,url)=>{const a=el('a',label,'app-inline-link');a.href=url;a.target='_blank';a.rel='noopener';host.append(a);};
  const profileUrl=()=>'/ai-profiles/detail?'+new URLSearchParams({profile:target});
  const attributeUrl=attribute=>'/ai-profiles/attribute?'+new URLSearchParams({schema,profile:target,attribute});
  function created(name){
    if(!profiles.includes(name))profiles.push(name);
    target=name;get('target').textContent=schema+'.'+name;
  }
  const verifier=workbenchVerification({schema,api,workspace,button,el,link,say,checkAccount,created,verify:startQuery,
    body:()=>get('body').querySelector('fieldset'),
    selected});
  const creation=creationConversation({schema,api,post,workspace,field,button,ask,say,detail,link,review,el,verifier,lang:doc.documentElement.lang,
    body:()=>get('body').querySelector('fieldset'),profileNames:()=>profiles,verify:startQuery,created});
  const steps=workbenchSteps({login:schema,doc,api,post,workspace,el,say,button,link,confirmWork,checkAccount,cancel,
    selected,
    current:host=>host&&get('body').querySelector('fieldset')===host});
  async function permissions(question,explicitTopic=''){
    if(!explicitTopic&&/DBMS_VECTOR|벡터|vector/i.test(question))explicitTopic='vector';
    if(!explicitTopic&&!/프로필|프로파일|profile|시멘틱|시맨틱|semantic|소스|콜백|메타|컬럼|주석|metadata|이력|history|네트워크|acl|network|dds|보안|data grant|text|형태소|검색|agent|에이전트|credential|인증|테이블|table/i.test(question)){
      const body=workspace(t('adminHelp.title','ADMIN 조치 안내'),'select');
      for(const [label,query]of [[t('adminHelp.profile','Profile'),'프로필 권한'],[t('adminHelp.semanticTitle','Semantic Source'),'시멘틱 권한'],[t('adminHelp.historyTitle','Metadata history'),'메타데이터 이력 권한'],[t('adminHelp.profileHistoryTitle','Profile history'),'프로필 이력 권한'],[t('aiNetwork.title','Network'),'네트워크 권한'],['DDS','DDS 권한'],['Oracle Text','Oracle Text 권한']])body.append(button(label,()=>permissions(query)));
      ask(text('permissionFeature','어떤 기능의 권한이 필요한가요? 기능을 선택하거나 입력하세요.'),permissions);return;
    }
    const topic=explicitTopic||(/시멘틱|시맨틱|semantic|소스|콜백/i.test(question)?'semantic':/메타|컬럼|주석|metadata/i.test(question)?'metadata-history':/이력|history/i.test(question)?'profile-history':/네트워크|acl|network/i.test(question)?'network':/dds|보안|data grant/i.test(question)?'dds':/text|형태소|검색/i.test(question)?'text':/agent|에이전트/i.test(question)?'agent':/credential|인증/i.test(question)?'credential':/테이블|table/i.test(question)?'table':'profile');
    const display=async account=>{
      const result=await api('/db/admin-help/advice?'+new URLSearchParams({topic,target:account}));
      const body=workspace(t('adminHelp.title','ADMIN 조치 안내'),'result');
      body.append(el('p',`${result.target} · ${result.actor}`),el('h3',result.purpose),el('p',result.steps),el('p',t('adminAdvice.notChecked','{0}의 현재 권한과 계정 존재 여부는 조회하지 않았습니다. ADMIN이 같은 DB에서 확인하고 필요한 항목만 적용하세요.',result.target)));
      for(const instruction of result.instructions)detail(body,t('adminHelp.'+instruction.key,instruction.key),instruction.sql);
      detail(body,text('permissionVerify','ADMIN 확인용 조회 SQL'),result.verification);
      link(body,t('adminHelp.title','ADMIN 조치 안내'),result.link);
      say('assistant',result.purpose+'\n'+result.steps);
      if(creation.active())body.append(button(text('resumeCreation','프로파일 생성 계속'),()=>creation.resume()));
    };
    if(schema==='ADMIN')ask(text('permissionTarget','권한 안내를 받을 대상 일반 계정 이름을 입력하세요.'),async value=>{await display(value.trim().toUpperCase());reply=null;});
    else{await display(schema);reply=null;}
  }
  function navigation(items){
    const body=workspace(text('navigation','화면 안내'),'result');
    for(const item of items){const section=el('section',undefined,'setup-source-choice');link(section,item.label,item.href);section.append(el('p',item.description));body.append(section);}
    say('assistant',items.map(v=>v.label+': '+v.description).join('\n'),items);
    if(creation.active())body.append(button(text('resumeCreation','프로파일 생성 계속'),()=>creation.resume()));
  }
  function field(host,label,value='',multiline=false){const wrap=el('label',undefined,'app-field'),input=el(multiline?'textarea':'input');input.className='form-control';input.value=value;if(multiline)input.rows=3;wrap.append(el('span',label),input);host.append(wrap);return input;}
  function ask(message,handler,choices=[]){reply=handler;expectedInput=message;say('assistant',message,choices.map(value=>({label:value,action:()=>receive(value)})));}
  async function chooseTarget(continuation){
    const body=workspace(text('target','대상 프로필'),'select');
    if(!profiles.length){say('assistant',text('noProfiles','조회된 프로필이 없습니다. 프로필 생성 후 다시 시작하세요.'));link(body,text('profiles','프로필 설정'),'/ai-profiles');reply=null;return;}
    const names=profiles.slice();
    const choose=async value=>{if(!names.includes(value)){reply=choose;say('assistant',text('pickTarget','목록의 프로필 이름을 선택하세요.'));return;}setTarget(value);reply=null;say('user',target);await continuation(names);};
    showChoices(names,choose,caption=>body.append(caption),text('whichTarget','어느 프로필에서 진행할까요?'));
  }
  function setTarget(name){
    verifier.clear();target=name;get('target').textContent=schema+'.'+name;
  }
  function showChoices(names,choose,render,prompt){
    visible={names,choose};
    names.forEach((name,index)=>render(button((index+1)+'. '+name,()=>choose(name)),index));
    ask(prompt+' '+text('byNumber','이름이나 번호로 선택하세요.'),choose);
  }
  async function withTarget(action){if(target)await action();else await chooseTarget(action);}
  function disableApproval(){
    const ticket=pending;pending=null;
    if(ticket){ticket.apply.disabled=true;ticket.check.checked=false;ticket.check.disabled=true;}
    return ticket?.token;
  }
  async function discardApproval(){
    await scottPanel?.discard();
    await ontologyPanel?.discard();
    const token=disableApproval();
    if(token){
      try{
        const result=await post('/ai-test/cancel',{token});
        if(result?.cancelled!==true)throw new Error('Missing cancellation acknowledgement');
      }
      catch(error){
        workspace(text('workspace','현재 작업'),'waiting');
        throw Object.assign(new Error(text('cancelFailed','화면의 승인을 해제했습니다. 서버의 승인 취소를 확인하지 못해 중단했습니다. 다시 로그인해 주세요.')),{status:error.status});
      }
    }
  }
  function confirmWork(body,title,confirmation,label,work,token=null){
    const consent=el('label',undefined,'setup-workspace-consent'),check=el('input');check.type='checkbox';consent.append(check,el('span',confirmation));body.append(consent);
    // Bind consent to the values already displayed. Later help and evidence sections are separate.
    const reviewed=Array.from(body.querySelectorAll('pre'),node=>[node,node.textContent]);
    const ticket={check,token,target};pending=ticket;
    const apply=button(label,async()=>{if(!check.checked||pending!==ticket)return;
      if(body!==get('body').querySelector('fieldset')||ticket.target!==target||selected()!==schema||
          reviewed.some(([node,value])=>node.textContent!==value||node.isConnected===false)){
        await discardApproval();throw changed();
      }
      disableApproval();reply=null;
      try{await work();}
      catch(error){
        workspace(title,'result').append(el('p',text('actionUncertain','처리 결과를 확인하지 못했습니다. 실제 상태를 확인한 뒤 다시 진행하세요. 자동 재시도하지 않습니다.')+' '+recoveryAdvice(error,true)));
        throw error;
      }
    });
    ticket.apply=apply;apply.dataset.wbConfirmAction='';
    apply.disabled=true;check.addEventListener('change',()=>{apply.disabled=!check.checked||pending!==ticket;});body.append(apply,button(text('cancel','취소'),cancel));
  }
  function review(title,before,after,save,confirmation=''){
    const body=workspace(title,'review');
    const compare=el('div',undefined,'setup-workspace-diff');
    for(const [label,value] of [[text('before','변경 전'),before],[text('after','변경 후'),after]]){const part=el('section');part.append(el('h3',label),el('pre',typeof value==='string'?value:JSON.stringify(value,null,2),'app-preview-value'));compare.append(part);}body.append(compare);
    confirmWork(body,title,confirmation||text('confirm','표시된 대상과 변경 내용을 확인했습니다.'),text('apply','적용'),save);
    say('assistant',text('reviewHelp','오른쪽 변경안을 확인한 뒤 적용하세요. 수정 요청이나 취소를 입력하면 이 변경안은 무효화됩니다.'));
  }
  function checkProfile(profile,name){
    checkAccount();
    if(profile?.selection?.owner!==schema){
      clearSession();throw new Error(text('accountChanged','로그인 계정이 바뀌었습니다. 화면을 새로고침해 주세요.'));
    }
    if(name!==target||profile.selection.name!==name)throw new Error(text('targetChanged','프로필이 바뀌었습니다. 대상을 다시 선택하세요.'));
  }
  async function startQuery(name,initialQuestion='',choices=[],reviewMode='',history=null){
    reply=null;const panel=workspace(text('queryTest','질문으로 확인'),'edit');
    async function prepare(question){
      const context={name,question,choices,reviewMode,...(history??questionHistory(null,question))};
      queryContext=context;
      const active=()=>queryContext===context&&target===name&&get('body').querySelector('fieldset')===panel;
      await post('/ai-test/selection',{name});
      checkAccount();
      if(!reviewMode)return previewQuery(context);
      panel.append(el('p',schema+'.'+name),el('p',question));
      const label=el('label',t('queryContext.condition','확정 조건 (선택)'));
      const field=el('textarea',undefined,'form-control');
      field.maxLength=1000;field.value='';label.append(field);panel.append(label);
      function confirmation(){
        const value=field.value.trim();
        if(!value)return null;
        return {originalQuestion:question,confirmationQuestion:'',confirmationAnswer:'',
          conditions:[{key:'free-1',topic:t('aitest.condition.freeItem','자유 입력 조건 {0}',1),value}]};
      }
      panel.append(button(t('queryContext.only','조건만 적용'),()=>{
        if(!active())return;
        const answer=confirmation();
        if(!answer)throw new Error(t('aitest.condition.required','실제 값이 있는 확정 조건 또는 확인 질문·답변을 입력해 주세요.'));
        return previewQuery({...context,reviewMode:'edit'},null,answer);
      }));
      const results=el('section');
      const lookup=async()=>{
        if(!active())return;
        checkAccount();
        const list=el('div');results.replaceChildren(list);
        const current=()=>active()&&results.querySelector('div')===list;
        await reviewContext({api,post,schema,name,question,active:current,
          show:(...lines)=>{checkAccount();for(const line of lines)list.append(el('p',line));},
          choose:(caption,action)=>list.append(button(caption,async()=>{
            if(!current())return;
            checkAccount();await action();
          })),
          accept:(scope,search,snapshot)=>current()&&previewQuery({...context,reviewMode:'lookup'},{scope,search,snapshot},confirmation())
        });
      };
      panel.append(button(t('queryContext.lookup','업무 용어와 관계 확인'),lookup),results,button(text('cancel','취소'),cancel));
      if(reviewMode==='lookup')await lookup();
    }
    async function previewQuery(context,grounding,answer=null){
      checkAccount();
      const {question}=context;
      const {scope,search,snapshot}=grounding||{};
      const request=grounding?contextRequest(scope,question,search,snapshot):{useOntology:false,evidenceHash:''};
      const prepared=await post(answer?'/ai-test/condition/preview':'/ai-test/preview',{action:'SQL',question,...answer,...request});
      const preview=prepared.preview;
      checkProfile(preview?.profile,name);
      if(grounding&&!matchesContext(prepared,scope,question,search,snapshot,answer)){
        if(preview.token)await post('/ai-test/cancel',{token:preview.token});
        throw new Error(text('queryMismatch','조회 요청이 바뀌었습니다. 질문과 프로필을 다시 확인해 주세요.'));
      }
      if(!preview.token||prepared.action!=='SQL'||prepared.question!==question)throw new Error(text('queryMismatch','조회 요청이 바뀌었습니다. 질문과 프로필을 다시 확인해 주세요.'));
      if(containsSecret(preview.source)){
        await post('/ai-test/cancel',{token:preview.token});
        throw new Error(sensitive());
      }
      const body=workspace(text('queryTest','질문으로 확인'),'review');
      queryContext=context;
      body.append(el('p',profileLabel({...preview.profile,name:schema+'.'+name})),el('p',question));
      if(answer){context.confirmed=answer.conditions[0].value;body.append(el('p',context.confirmed));}
      if(grounding)for(const line of scopeLines(scope,search,snapshot))body.append(el('p',line));
      detail(body,t('setup.ai.payload','전송할 정보'),preview.source);
      body.append(button(t('queryContext.edit','조건과 업무 근거 확인'),async()=>{
        if(queryContext!==context||target!==name||get('body').querySelector('fieldset')!==body)return;
        await discardApproval();
        return startQuery(name,question,choices,'edit',questionHistory(context,question));
      }));
      confirmWork(body,text('queryTest','질문으로 확인'),t('setup.ai.consent','표시된 정보의 외부 전송과 AI 호출 1회 비용 발생에 동의합니다.'),text('generateSql','SQL 생성'),async()=>{
        const generated=await post('/ai-test/generate',{token:preview.token,consent:true});
        checkProfile(generated.profile,name);
        if(generated.error)throw new Error(recoveryAdvice(new Error(generated.text)));
        const mismatch=text('queryMismatch','조회 요청이 바뀌었습니다. 질문과 프로필을 다시 확인해 주세요.');
        if(!generated.id||generated.action!=='SQL'||generated.question!==question||generated.profile.version!==preview.profile.version)throw new Error(mismatch);
        const execution=await post('/ai-test/execute/preview',{resultId:generated.id});
        checkAccount();
        if(!execution.token||execution.resultId!==generated.id||!execution.sql)throw new Error(mismatch);
        const panel=workspace(text('sqlReview','생성 SQL 확인'),'review');
        const sqlView=el('pre',execution.sql,'app-preview-value'),checks=el('section');
        panel.append(el('p',schema+'.'+name),el('p',question),sqlView,checks);
        renderAggregationReview(checks,execution,generated,doc);
        queryContext=context;
        confirmWork(panel,text('sqlReview','생성 SQL 확인'),text('sqlConsent','표시된 SQL과 조회 대상을 확인했으며 실행에 동의합니다.'),text('executeSql','SQL 실행'),async()=>{
          if(sqlView.textContent!==execution.sql){
            await post('/ai-test/cancel',{token:execution.token});throw new Error(mismatch);
          }
          const result=await post('/ai-test/execute',{token:execution.token,consent:true});
          checkAccount();
          if(result.resultId!==execution.resultId)throw new Error(mismatch);
          if(result.error)throw new Error(recoveryAdvice(new Error([result.code,result.error].filter(Boolean).join(' · '))));
          const host=workspace(text('queryResult','조회 결과'),'result');
          queryContext=context;
          host.append(el('p',schema+'.'+name),el('p',question));
          detail(host,text('sqlReview','생성 SQL 확인'),execution.sql);const rows=el('div');host.append(rows);renderQueryData(rows,result.data,doc);resultArchiveAction(host,result.resultId,csrf,doc);
          say('assistant',text('queryExecuted','SQL 조회 결과를 받았습니다. 업무상 정답 여부는 기대값과 비교해 확인하세요.'));
          link(host,t('assistantNav.executions','질문·응답 실행 내역'),'/ai-executions?'+new URLSearchParams({profile:name}));
          host.append(button(text('queryTest','질문으로 확인'),()=>startQuery(name)));
        },execution.token);say('assistant',text('sqlReady','SQL을 생성했습니다. 표시된 SQL을 확인한 뒤 별도로 실행하세요.'));
      },preview.token);
      say('assistant',text('queryReady','전송할 질문과 정보를 준비했습니다. 동의 후 SQL 생성을 선택하세요.'));
    }
    if(initialQuestion)return prepare(initialQuestion);
    queryInput=prepare;
    ask(text('queryQuestion','{0}로 확인할 질문을 입력하세요. 전송 내용 확인 후 AI를 1회 호출하며, 생성 SQL 실행은 별도로 확인합니다.',name),prepare);
  }
  async function history(host=null){
    const body=host||workspace(text('history','프로필 변경 이력'),'result');
    const result=await api('/ai-profiles/history?'+new URLSearchParams({schema,profile:target,page,scope:'profile'}));
    if(!result.entries.length)body.append(el('p',text('noHistory','조회된 이력이 없습니다.')));
    for(const item of result.entries)detail(body,`${item.eventAt} · ${item.kind} · ${item.actor}`,item.payload);
    if(page>1)body.append(button(text('previous','이전'),async()=>{page--;await history();}));
    if(result.hasNext)body.append(button(text('next','다음'),async()=>{page++;await history();}));
  }
  function saveAttribute(form,attribute,value){
    const key=form.target;
    if(!key||key.schema!==schema||key.profile!==target||key.attribute!==attribute||!form.version)
      throw new Error(text('accountChanged','로그인 계정이 바뀌었습니다. 화면을 새로고침해 주세요.'));
    return verifier.run({kind:'edit',profile:key.profile,attribute,before:form.value,value},
      ()=>post('/ai-profiles/attribute',{...key,value,version:form.version}));
  }
  async function editAttribute(attribute,value=null){
    reply=null;const form=await api(attributeUrl(attribute));
    const body=workspace(`${target} · ${attribute}`);body.append(el('p',text('current','현재 값: {0}',form.value??'—')));
    const input=field(body,text('newValue','변경할 값'),value??form.value??'',true);input.maxLength=32767;
    const prepare=async raw=>{
      const value=raw.trim(),error=validateProfileValue(attribute,value,form.maxBytes);if(error)throw new Error(error);
      if(equivalent(attribute,value,form.value)){reply=null;say('assistant',text('unchanged','이미 같은 값으로 설정되어 있습니다.'));return;}
      reply=null;review(`${target} · ${attribute}`,form.value??'—',value,()=>saveAttribute(form,attribute,value));
    };
    body.append(button(text('review','변경안 확인'),()=>prepare(input.value)));
    if(value===null)ask(text('attributeQuestion','{0} 값을 입력하거나 오른쪽에서 수정하세요.',attribute),prepare);
    else await prepare(value);
  }
  async function reviewMetadata(flags){
    reply=null;
    const profile=target,title=schema+'.'+profile;
    const guard=()=>{checkScope();if(target!==profile)throw changed();};
    const read=async url=>{guard();const form=await api(url);guard();return form;};
    const plan=await planPreset({schema,profile,flags},read);
    const display=verified=>{
      const body=workspace(title,'result');
      body.append(el('pre',metadataSummary(verified),'app-preview-value'));
      const status=presetText('unverified','설정 재조회 일치 · 실제 호출 미검증');
      body.append(el('p',status));
      link(body,t('baseline.compareLink','프로필 변경 전후 비교'),'/ai-test/problems');
      say('assistant',status);
    };
    if(!plan.edits.length)return display(plan);
    const body=workspace(title,'review');
    body.append(el('p',metadataNotice()),el('pre',metadataSummary(plan),'app-preview-value'));
    for(const edit of plan.edits)detail(body,edit.key.attribute+' · SQL',sqlPreview(edit));
    body.append(el('p',presetText('impact','같은 프로필을 쓰는 다른 호출에도 영향을 줍니다. 실패해도 앞서 저장된 값은 남습니다.')));
    confirmWork(body,title,presetText('accept','선택한 대상과 변경 내용을 검토했고 DB에 적용하는 데 동의합니다.'),text('apply','적용'),async()=>{
      const end=await applyPreset(plan,read,(url,value)=>{guard();return post(url,value);},()=>{});
      guard();display(end);
    });
    say('assistant',text('reviewHelp','오른쪽 변경안을 확인한 뒤 적용하세요. 수정 요청이나 취소를 입력하면 이 변경안은 무효화됩니다.'));
  }
  async function attachSources(){
    checkScope();
    const profile=target;
    reply=null;
    const body=workspace(text('sources','업무 지식 연결'),'select');
    const active=()=>target===profile&&get('body').querySelector('fieldset')===body;
    const form=await api(attributeUrl('semantic_source'));
    checkScope();
    if(!active())return;
    if(form.target&&(form.target.schema!==schema||form.target.profile!==profile||form.target.attribute!=='semantic_source'))throw changed();
    let sources,problem;
    try{
      const status=await api(sourceUrl(schema));
      sources=checkedSources(status).filter(s=>s.status==='ENABLED');
    }catch(error){
      if(error.status===401||error.status===403)throw error;
      problem=Object.assign(new Error(redactDiagnostic(error.message)),{sourceAccess:error.sourceAccess});
    }
    checkScope();
    if(!active())return;
    body.append(el('p',text('current','현재 값: {0}',form.value??'[]')));
    if(!sources?.length){
      const retry=()=>{if(sourceRetry===retry&&active())return attachSources();};
      sourceRetry=retry;
      const help=showSourceSetup(body,{el,profile,error:problem,retry:label=>button(label,retry)});
      say('assistant',help.message);
      return;
    }
    const names=sources.map(s=>s.name);
    const choose=async name=>{
      if(!sources.some(v=>v.name===name))throw new Error(text('invalidSource','활성 상태로 조회된 소스를 선택하세요.'));
      const value=appendSource(form.value,name,sources);reply=null;
      if(equivalent('semantic_source',value,form.value||'[]')){
        workspace(text('sources','업무 지식 연결'),'result').append(el('p',name));
        say('assistant',text('alreadyAttached','이미 연결된 소스입니다. 변경하지 않았습니다.'));return;
      }
      review(`${target} · semantic_source`,form.value??'[]',value,()=>saveAttribute(form,'semantic_source',value));
      // Keep the exact reviewed order for corrections. Every replacement issues
      // a new confirmation ticket and still uses the original server version.
      visible={names,choose,selected:name};
      detail(get('body').querySelector('fieldset'),text('sources','업무 지식 연결'),
        names.map((value,index)=>(index+1)+'. '+value).join('\n'));
    };
    showChoices(names,choose,(caption,index)=>{
      const source=sources[index],card=el('section',undefined,'setup-source-choice');
      card.append(caption,el('p',source.type+' · '+(source.description||'')));
      detail(card,text('callback','콜백 정보'),source.callbacks||{});body.append(card);
    },text('sourceQuestion','어떤 소스를 연결할까요? 기존 연결은 유지합니다.'));
  }
  async function glossaryList(edit=false,initialFilter=''){
    reply=null;const body=workspace(text('glossary','업무 용어'),'select');
    const filter=field(body,text('termFilter','대표 용어 검색'),initialFilter);
    const rows=el('div');body.append(rows);
    async function load(offset=0){const result=await api('/business-glossary/list?'+new URLSearchParams({filter:filter.value,offset}));rows.replaceChildren();
      if(!result.rows.length)rows.append(el('p',text('noTerms','조회된 용어가 없습니다.')));
      for(const term of result.rows){const card=el('section',undefined,'setup-source-choice');card.append(button(`${term.term} · v${term.revision}`,()=>editTerm(term)),el('p',term.definition));card.append(button(text('termHistory','용어 변경 이력'),()=>termHistory(term)));rows.append(card);}
      if(result.more)rows.append(button(text('next','다음'),()=>load(offset+result.rows.length)));
      if(offset)rows.append(button(text('previous','이전'),()=>load(Math.max(0,offset-50))));
    }
    body.prepend(button(text('newTerm','용어 등록'),()=>startTerm()));body.append(button(text('find','검색'),()=>load()));await load();
    ask(edit?text('whichTerm','수정할 용어를 선택하거나 “새 용어”를 입력하세요.'):text('termFilterHelp','검색할 대표 용어를 입력하세요.'),async value=>{if(/^(새 용어|new term)$/i.test(value))await startTerm();else{filter.value=value;await load();}});
    glossaryInput=reply;
  }
  async function termHistory(term,host=null){
    const body=host||workspace(`${term.term} · ${text('termHistory','용어 변경 이력')}`,'result');
    const result=await api('/business-glossary/history?'+new URLSearchParams({id:term.id}));
    detail(body,text('termHistory','용어 변경 이력'),result);
  }
  async function startTerm(){
    const status=await api('/business-glossary/status'),history=await api('/business-glossary/history/status');
    if(status.table!=='READY'||history.storage!=='READY'){
      const body=workspace(text('glossary','업무 용어'),'result');say('assistant',text('storageRequired','용어와 이력 저장소 준비가 필요합니다. 기존 관리 화면에서 생성 SQL을 확인할 수 있습니다.'));link(body,text('glossary','업무 용어'),'/business-glossary');return;
    }
    termOriginal=null;termDraft={term:'',definition:'',aliases:[],criteria:'',enabled:true};renderTerm();
    ask(text('termNameQuestion','등록할 업무 용어는 무엇인가요?'),async name=>{
      termDraft.term=name;renderTerm();ask(text('termDefinitionQuestion','“{0}”의 업무상 의미·집계 기준을 입력하세요.',name),async definition=>{
        termDraft.definition=definition;renderTerm();ask(text('termAliasesQuestion','별칭을 쉼표로 구분해 입력하세요. 없으면 “없음”을 입력하세요.'),async aliases=>{
          termDraft.aliases=/^(없음|none|なし|无)$/i.test(aliases.trim())?[]:aliases.split(/[,\n]/).map(v=>v.trim()).filter(Boolean);renderTerm();
          ask(text('termCriteriaQuestion','참고 SQL·필터 기준을 입력하세요. 없으면 “없음”을 입력하세요. SQL은 실행하지 않습니다.'),async criteria=>{
            termDraft.criteria=/^(없음|none|なし|无)$/i.test(criteria.trim())?'':criteria;reply=null;await reviewTerm();
          },[],'content');
        });
      },[],'content');
    });
  }
  async function editTerm(term){termOriginal=term;termDraft={term:term.term,definition:term.definition,aliases:[...term.aliases],criteria:term.criteria||'',enabled:term.enabled,rdf:term.rdf};reply=null;renderTerm();say('assistant',text('editTermHelp','오른쪽에서 용어를 수정한 뒤 변경안을 확인하세요. “취소”로 종료할 수 있습니다.'));}
  function renderTerm(){
    const body=workspace(text('glossary','업무 용어'));
    const inputs={term:field(body,text('termName','업무 용어'),termDraft.term),definition:field(body,text('termDefinition','업무 정의'),termDraft.definition,true),aliases:field(body,text('termAliases','별칭 (쉼표 구분)'),termDraft.aliases.join(', ')),criteria:field(body,text('termCriteria','참고 SQL·기준 (실행하지 않음)'),termDraft.criteria,true)};
    inputs.term.maxLength=256;inputs.definition.maxLength=4000;inputs.criteria.maxLength=4000;
    for(const [name,input] of Object.entries(inputs))input.addEventListener('input',()=>{termDraft[name]=name==='aliases'?input.value.split(/[,\n]/).map(v=>v.trim()).filter(Boolean):input.value;});
    const enabled=el('label'),toggle=el('input');toggle.type='checkbox';toggle.checked=termDraft.enabled;toggle.dataset.wbTermEnabled='';toggle.addEventListener('change',()=>{termDraft.enabled=toggle.checked;});enabled.append(toggle,el('span',t('businessGlossary.active','사용')));body.append(enabled);
    body.append(button(text('review','변경안 확인'),async()=>{reply=null;await reviewTerm();}));
  }
  async function reviewTerm(){
    if(!termDraft.term.trim()||!termDraft.definition.trim())throw new Error(text('termRequired','용어와 업무 정의를 모두 입력하세요.'));
    if(termDraft.term.length>256||termDraft.definition.length>4000||termDraft.criteria.length>4000||termDraft.aliases.length>20)throw new Error(text('termLimit','용어 256자, 정의·기준 각 4,000자, 별칭 20개 한도를 확인하세요.'));
    const draft=structuredClone(termDraft),original=termOriginal;
    const duplicates=await api('/business-glossary/list?'+new URLSearchParams({filter:draft.term,offset:0}));
    if(duplicates.rows.some(row=>row.id!==original?.id&&row.term.trim().toUpperCase()===draft.term.trim().toUpperCase())||duplicates.more)throw new Error(text('duplicateTerm','같은 이름 또는 추가 후보가 있습니다. 용어 목록에서 기존 항목을 확인하고 수정하세요.'));
    review(text('glossary','업무 용어'),original||text('newTerm','용어 등록'),draft,()=>
      verifier.run({kind:'term',original,draft},()=>post('/business-glossary/save',
        {id:original?.id,revision:original?.revision||0,value:draft,consent:true})));
  }
  async function cancel(){
    if(syntheticEditor&&await syntheticEditor.cancelPreview()){
      say('assistant',t('synthetic.cancelled','미리보기를 닫고 실행 동의를 해제했습니다. 입력한 조건은 유지됩니다.'));
      return;
    }
    verifier.clear();reply=null;queuedMessage='';expectedInput='';creation.clear();await discardApproval();
    if(steps.stop())return;
    workspace(text('workspace','현재 작업'),'waiting');
    say('assistant',text('cancelled','진행 중인 입력·변경안을 취소했습니다. 새 요청을 입력하세요.'));
  }
  async function configureDialogue(question=''){
    checkScope();
    dialogue=null;queuedMessage=question;
    const options=await api('/ai-assistant/options?refresh=true');
    checkScope();
    if(options?.owner!==schema)throw changed();
    const body=workspace(t('dialogue.title','AI 대화 설정'),'select');
    body.append(el('p',t('dialogue.modelHelp','대화를 처리할 모델입니다. 생성·수정 대상 프로파일과는 별개입니다.')));
    detail(body,t('dialogue.capabilities','메뉴·서비스 역할·입출력'),await api('/ai-setup/conversation/catalogue'));
    const select=el('select');select.className='form-control';select.setAttribute('data-wb-dialogue-model','');
    const placeholder=el('option',t('dialogue.selectModel','대화용 프로필 선택'));placeholder.value='';select.append(placeholder);
    for(const item of options.profiles){const option=el('option',profileLabel(item));option.value=item.name;option.selected=item.name===options.selected?.name;select.append(option);}body.append(select);
    select.disabled=!options.profiles.length;
    if(!options.profiles.length)body.append(el('p',t('dialogue.noModels','현재 계정에 ENABLED 상태인 AI 프로필이 없습니다. 프로필을 생성하거나 상태를 ENABLED로 변경한 뒤 모델 목록을 새로고침하세요.'),'app-notice'));
    const tokenLabel=el('label',undefined,'app-field'),tokens=el('input');tokens.type='number';tokens.min='1';tokens.step='1';tokens.className='form-control';tokens.setAttribute('data-wb-dialogue-tokens','');tokens.value=options.tokens?.sessionMaxTokens??'';tokenLabel.append(el('span',t('assistant.tokens.title','최대 응답 토큰')),tokens);body.append(tokenLabel,el('p',t('firstUse.tokensHelp','비워 두면 프로필·제공자 값을 사용합니다. 복잡한 테이블 생성안은 긴 응답이 필요할 수 있습니다. 값은 이 로그인 세션에만 적용하며 모델별 허용 한도와 비용을 확인하세요.')));
    select.addEventListener('change',()=>{tokens.value=select.value===options.selected?.name?(options.tokens?.sessionMaxTokens??''):'';});
    const consent=el('label',undefined,'setup-workspace-consent'),check=el('input');check.type='checkbox';check.setAttribute('data-wb-dialogue-consent','');
    consent.append(check,el('span',t('dialogue.consent','이 창에서 보내는 질문·최근 대화·설정 초안과 조회한 메타데이터를 선택한 AI 모델에 전송합니다. 메시지당 최대 7회 호출과 비용 발생에 동의합니다. DB 변경·SQL 실행은 별도로 확인합니다.')));body.append(consent);
    const start=button(t('dialogue.start','대화 시작'),async()=>{
      if(!check.checked||!select.value||get('body').querySelector('fieldset')!==body||dialogue)return;
      checkScope();
      const requested=options.profiles.find(p=>p.name===select.value),limit=tokenValue(tokens.value);
      if(!requested)throw changed();
      const name=requested.name;
      check.checked=false;start.disabled=true;
      const selection=await post('/ai-assistant/selection',{name});
      checkScope();
      if(selection?.saved!==true)throw changed();
      const fresh=await api('/ai-assistant/options?refresh=true');
      checkScope();
      const current=fresh?.profiles?.find(p=>p.name===name);
      if(fresh?.owner!==schema||fresh.selected?.owner!==schema||fresh.selected?.name!==name||
         !current||current.provider!==requested.provider||current.model!==requested.model||
         fresh.tokens?.profile!==name||!fresh.tokens.version||
         (options.selected?.name===name&&options.tokens?.version!==fresh.tokens.version))throw changed();
      const version=fresh.tokens.version;
      const result=await post('/ai-assistant/tokens',{name,version,maxTokens:limit,persistent:false,consent:false});
      checkScope();
      if(result?.saved!==true||get('body').querySelector('fieldset')!==body||select.value!==name||tokenValue(tokens.value)!==limit)throw changed();
      model=name;
      dialogue={helper:model,version,consent:true};
      const queued=queuedMessage;queuedMessage='';
      workspace(t('dialogue.title','AI 대화 설정'),'result').append(el('p',profileLabel(current)));
      if(queued)await converse(queued);else{if(creation.active())await creation.resume();say('assistant',t('dialogue.ready','AI 대화를 시작했습니다. 요청을 입력하세요.'));}
    });start.setAttribute('data-wb-dialogue-start','');start.disabled=true;
    const updateStart=()=>{start.disabled=!check.checked||!select.value||!!dialogue;};
    const invalidate=()=>{check.checked=false;updateStart();};
    check.addEventListener('change',updateStart);select.addEventListener('change',invalidate);tokens.addEventListener('input',invalidate);body.append(start);
    link(body,t('firstUse.createHelper','새 탭에서 대화용 프로필 준비'),'/ai-profiles');
    body.append(button(t('firstUse.refreshHelper','준비 후 모델 목록 새로고침'),()=>configureDialogue(queuedMessage)));
    if(!options.profiles.length){say('assistant',t('dialogue.noModels','현재 계정에 ENABLED 상태인 AI 프로필이 없습니다. 프로필을 생성하거나 상태를 ENABLED로 변경한 뒤 모델 목록을 새로고침하세요.'));}
    else say('assistant',t('dialogue.choose','처음 한 번 대화 모델과 전송 동의를 선택하세요. 이후 입력은 AI가 대화 내용에 따라 처리합니다.'));
  }
  async function applyDialogue(result){
    const args=result.arguments||{},action=result.action;
    if(!action||action==='suggest')return;
    if(action==='demo-prompt'){
      if(args.path!=='/db/demo-data')throw new Error('Unregistered practice-data route');
      location.assign(args.path);return;
    }
    // Invalidate pending Apply only when a new workspace action is actually requested.
    disableApproval();
    if(['create','clone','draft','tables','models','review','resume'].includes(action)){reply=null;await creation.operate(action,args);return;}
    if(action==='cancel')return cancel();
    if(action==='demo-data'){publishSyntheticRecipe(args.recipe);const body=workspace(t('synthetic.title','가상 데이터 생성'),'select');syntheticEditor=mountSyntheticData(body,{csrf:get('csrf'),recipe:args.recipe,showTitle:false});return;}
    if(action==='input'){
      const handler=reply;if(!handler||creation.ownsReply(handler)||typeof args.value!=='string')throw new Error(t('dialogue.noInput','현재 값을 받을 입력 단계가 없습니다. 요청을 구체적으로 입력하세요.'));
      reply=null;await handler(args.value);return;
    }
    reply=null;expectedInput='';
    if(action==='target'){if(!profiles.includes(args.profile))throw new Error('Unknown profile');target=args.profile;get('target').textContent=schema+'.'+target;workspace(text('workspace','현재 작업'),'waiting');return;}
    if(action==='permissions'){await permissions('',args.topic);return;}
    if(action==='navigate'){
      const body=workspace(text('navigation','화면 안내'),'result');link(body,result.answer,args.path);return;
    }
    if(action==='glossary'){await startTerm();return;}if(action==='glossary-list'){await glossaryList(args.edit!==false,args.filter||'');return;}
    await withTarget(async()=>{switch(action){case 'history':page=1;await history();break;case 'sources':await attachSources();break;case 'attribute':await editAttribute(args.attribute,args.value??null);break;case 'query':await startQuery(target);break;default:throw new Error('Unknown AI action');}});
  }
  async function converse(question){
    await flushSyntheticDrafts();
    const context={target,workspace:get('title').textContent,creation:creation.context(),lastAssistant,expectedInput:reply?expectedInput:''};
    checkScope();
    if(!dialogue?.consent||dialogue.helper!==model)throw changed();
    if(containsSecret(question)||containsSecret(JSON.stringify(context)))throw new Error(sensitive());
    let result;try{result=await post('/ai-setup/conversation/message',{question,...dialogue,context});checkScope();}
    catch(error){if(error.status===409)dialogue=null;throw error;}
    if(containsSecret(JSON.stringify(result)))throw new Error(sensitive());
    const choices=administrativeGuidanceChoices(result.executions);
    if(result.action==='suggest')choices.push({label:t('dialogue.accept','제안 반영'),action:async()=>{say('user',t('dialogue.accept','제안 반영'));await creation.operate('draft',result.arguments);}});
    say('assistant',result.answer,choices,result.action==='suggest'?result.arguments:null);await applyDialogue(result);
    if(result.executions?.length){const body=get('body').querySelector('fieldset');if(body){body.querySelector('[data-wb-evidence]')?.remove();const evidence=detail(body,t('dialogue.evidence','사용한 서비스·조회 결과'),result.executions);evidence.setAttribute('data-wb-evidence','');}}
  }
  const ownPrivileges=text('ownPrivileges','내 세션의 시스템 권한');
  async function showPrivileges(){
    const body=workspace(ownPrivileges,'result');
    const result=await api('/ai-setup/conversation/session-privileges');
    if(!schema||result?.owner!==schema||!Array.isArray(result.privileges)||!result.privileges.every(p=>typeof p==='string'&&p.trim())){
      throw new Error(text('privilegesInvalid','현재 계정의 권한 목록을 확인하지 못했습니다. 다시 로그인해 주세요.'));
    }
    body.append(el('h3',schema));
    const list=el('ul');
    for(const privilege of result.privileges)list.append(el('li',privilege));
    body.append(result.privileges.length?list:el('p',text('privilegesEmpty','현재 세션에서 활성화된 시스템 권한이 없습니다.')));
    // The next conversation includes lastAssistant. Keep the actual list in the panel only.
    say('assistant',text('privilegesScope','현재 로그인한 계정의 세션에서 활성화된 시스템 권한입니다. 테이블별 권한과 역할 목록은 포함하지 않습니다.'));
  }
  function showAccess(){
    const body=workspace(text('access','MCP 접근 결과 비교'),'select');
    mountAccessComparison(body,doc);
    say('assistant',text('accessHelp','외부 클라이언트의 검증 요약 파일을 선택하세요. 인증과 MCP 호출은 외부에서 진행합니다.'));
  }
  async function exportExamples(request){
    reply=null;queuedMessage='';expectedInput='';
    checkScope();
    async function show(input){
      const current=()=>get('body').querySelector('fieldset');
      const selectedTarget=target;
      let host=current();
      const read=async()=>{
        checkScope();
        const version=await exportVersion(api,schema,input);
        checkScope();
        if(target!==selectedTarget||current()!==host)throw changed();
        return version;
      };
      const version=await read();
      host=workspace(exportText('exportTitle'),'result');
      host.append(el('h3',schema+'.'+(input.team||input.profile)));
      renderExport(host,{el,button,input,stateless:!input.team,initial:request.file,verify:async()=>{
        if(version!==await read())throw changed();
      }});
      say('assistant',exportText('exportReady'));
    }
    if(request.team){
      const panel=workspace(exportText('exportTitle'),'select');
      const name=field(panel,exportText('exportTeamName'),'');
      name.maxLength=125;
      const choose=value=>{
        if(teamExport!==choose||get('body').querySelector('fieldset')!==panel)return;
        return show({team:value.trim()});
      };
      teamExport=choose;
      panel.append(button(exportText('exportCheck'),()=>choose(name.value)));
      link(panel,'Select AI Agent','/ai-agents');say('assistant',exportText('exportTeam'));return;
    }
    await withTarget(()=>show({profile:target}));
  }
  function clarifyLookup(){
    const prompt=text('lookupPrompt','무엇을 확인할까요?');
    const body=workspace(prompt,'select');
    const actions=new Map([
      [ownPrivileges,showPrivileges],
      [text('lookupData','업무 데이터 조회'),()=>withTarget(names=>startQuery(target,'',names))],
      [text('access','MCP 접근 결과 비교'),showAccess]
    ]);
    showChoices([...actions.keys()],name=>{
      if(!actions.has(name))return;
      reply=null;say('user',name);return actions.get(name)();
    },node=>body.append(node),prompt);
    // Only a user's explicit choice can dispatch a lookup.
    reply=null;
  }
  function explainRequest(question){
    const body=workspace(text('navigation','화면 안내'),'result');
    const help=/프로필|프로파일/.test(question)
      ?text('profileSteps','프로필 설정에서 대상 프로필을 선택하거나 새로 만들기를 누르세요. 입력값과 변경안을 검토한 뒤 적용할 수 있습니다.')
      :/용어|시맨틱|시멘틱/.test(question)
        ?text('sourceSteps','업무 용어를 등록한 뒤 프로필 설정에서 연결할 시맨틱 소스를 선택하고 변경안을 검토하세요.')
        :text('lookupSteps','내 권한은 현재 세션에서 확인합니다. 업무 데이터는 질문과 SQL을 검토한 뒤 조회하고, MCP 결과는 외부 검증 파일로 비교합니다.');
    body.append(el('p',help));
    if(/프로필|프로파일|용어|시맨틱|시멘틱/.test(question)){
      for(const item of navigationItems(question,target))link(body,item.label,item.href);
    }
    say('assistant',text('noAction','요청을 실행하지 않았습니다.')+' '+help);
  }
  function menuPanel(title,templateName,selector){
    reply=null;expectedInput='';queuedMessage='';creation.clear();
    const host=workspace(title,'result');
    const template=root.querySelector('[data-wb-'+templateName+']');
    const panel=template.content.querySelector(selector).cloneNode(true);
    panel.querySelectorAll('script').forEach(script=>script.remove());
    // The menu and the assistant can coexist on the same document.
    for(const node of panel.querySelectorAll('[id]'))node.id='wb-'+node.id;
    for(const attr of ['for','aria-labelledby']){
      for(const node of panel.querySelectorAll('['+attr+']'))node.setAttribute(attr,'wb-'+node.getAttribute(attr));
    }
    return {host,panel,show(announce=true){
      host.append(panel);
      if(announce)say('assistant',t('menuRead.panel','현재 작업 영역에서 확인하세요.'));
    }};
  }
  async function scottSetup(request){
    const {host,panel,show}=menuPanel(t('menu.item.scott-demo','예제 스키마 설치'),'scott','[data-scott-setup]');
    const guard=()=>{
      checkScope();
      if(!host.isConnected||panel.dataset.owner!==schema||root.dataset.database!==panel.dataset.database)throw changed();
    };
    const {mountScottSetup}=await import('./scott-demo.mjs');
    guard();show(false);
    scottPanel=await mountScottSetup(panel,{request,guard,report:message=>say('assistant',message)});
  }
  async function findRelease(request){
    const {host,panel,show}=menuPanel(t('menu.item.semantic-versions','업무 지식 배포'),'release','[data-semantic-release]');
    const guard=()=>{
      checkScope();
      if(!host.isConnected||root.dataset.catalogSchema!==schema)throw changed();
    };
    const {mountReleaseManager}=await import('./semantic-release.mjs');
    guard();show();
    releasePanel=await mountReleaseManager(panel,{request,guard,report:message=>say('assistant',message)});
  }
  async function findOntology(question){
    const {host,panel,show}=menuPanel(t('menu.item.ontology-query','온톨로지 기반 질의'),'ontology','[data-ontology-query]');
    const guard=()=>{
      checkAccount();
      if(!host.isConnected||selected()!==panel.dataset.schema||root.dataset.catalogSchema!==panel.dataset.schema)throw changed();
    };
    const {mountOntologyQuery}=await import('./ontology-query.mjs');
    guard();show();
    ontologyPanel=await mountOntologyQuery(panel,{question,guard,runTurn:run,onChange:hideConditions,report:message=>say('assistant',message)});
  }
  function hideConditions(){
    listedVersions=null;
    if(conditionView){conditionView.hidden=true;conditionView.replaceChildren();}
  }
  get('body').addEventListener('input',event=>{
    if(!conditionView?.contains(event.target))hideConditions();
  });
  function renderConditions(title,parts,other){
    const block=el('div',undefined,'mb-2');
    const line=(tag,value,changed)=>{
      const row=el(tag,undefined,'text-wrap');
      if(changed)row.append(el('mark',value));else row.textContent=value;
      return row;
    };
    block.append(el('strong',title),line('p',parts.base,other&&parts.base!==other.base));
    if(parts.filters.length){
      const list=el('ol');
      const unmatched=other?.filters.map(item=>item.value);
      for(const {value} of parts.filters){
        const index=unmatched?.indexOf(value);
        list.append(line('li',value,index===-1));
        if(index>=0)unmatched.splice(index,1);
      }
      block.append(el('strong',t('ontology.query.paths.addedFilters','대화로 추가한 조건')),list);
    }
    return block;
  }
  function openConditions(){
    listedVersions=null;

    if(!conditionView){
      conditionView=el('section',undefined,'border rounded p-3 mb-2');
      conditionView.dataset.wbConditions='';
      get('body').querySelector('fieldset').prepend(conditionView);
    }
    conditionView.hidden=false;
  }
  function historyItem(key,items){
    return key==='현재'?items.at(-1):visibleChoice(key,items)?.name;
  }
  function historyComparison(context,pair){
    const versions=context.versions;
    const items=versions.map((value,i)=>({value,number:i+1,label:t('ontology.query.paths.position','{0}번',i+1)}));
    const chosen=pair?.map(key=>historyItem(key,items))??[];
    const controls=el('div',undefined,'d-flex flex-wrap align-items-end gap-2 my-2');
    controls.dataset.wbCompareControls='';
    const selectors=[t('ontology.query.paths.leftVersion','첫 번째 이력'),t('ontology.query.paths.rightVersion','두 번째 이력')].map((caption,i)=>{
      const label=el('label',caption);
      const select=el('select',undefined,'form-select form-select-sm mt-1');
      const empty=el('option',t('ontology.query.paths.pickVersion','번호 선택'));empty.value='';select.append(empty);
      for(const item of items){
        const option=el('option',item.label);option.value=String(item.number);select.append(option);
      }
      select.value=String(chosen[i]?.number??'');
      label.append(select);controls.append(label);return select;
    });
    controls.append(button(t('ontology.query.paths.compareVersions','이력 비교'),()=>{
      if(listedVersions!==versions||!controls.isConnected)return;
      return handleConditions({pair:selectors.map(select=>select.value+'번')});
    }));
    conditionView.append(controls);
    if(!pair)return;
    const [left,right]=chosen;
    if(!left||!right||left===right)return t('ontology.query.paths.pickTwo','목록에서 서로 다른 번호 두 개를 선택하세요.');
    const first=questionParts(context.original,left.value),second=questionParts(context.original,right.value);
    const grid=el('div',undefined,'setup-workspace-diff');
    grid.dataset.wbVersionDiff='';
    for(const [item,parts,other] of [[left,first,second],[right,second,first]]){
      const section=el('section',undefined,'text-break');
      section.append(renderConditions(item.label,parts,other));grid.append(section);
    }
    conditionView.append(grid);
    for(const select of selectors)select.addEventListener('change',()=>grid.remove());
    if(first.base===second.base&&first.filters.length===second.filters.length&&first.filters.every((item,i)=>item.value===second.filters[i].value))return t('ontology.query.paths.sameVersions','두 이력의 질문과 조건이 같습니다.');
    return t('ontology.query.paths.versionDiff','{0}번과 {1}번 이력에서 달라진 부분을 강조했습니다.',left.number,right.number);
  }
  function showHistory(context,notice,pair){
    openConditions();
    const versions=context.versions;
    listedVersions=versions;
    conditionView.replaceChildren(el('strong',t('ontology.query.paths.timeline','조회 조건 변경 이력')));
    if(versions.length>1)notice=historyComparison(context,pair)??notice;
    else if(pair)notice=t('ontology.query.paths.pickTwo','목록에서 서로 다른 번호 두 개를 선택하세요.');
    versions.forEach((value,index)=>{
      const {base,filters}=questionParts(context.original,value);
      const number=index+1,current=number===versions.length;
      const row=el('details',undefined,'mt-2');
      row.dataset.wbVersion=String(number);
      const title=el('summary',undefined,'text-wrap text-break');
      const label=t('ontology.query.paths.position','{0}번',number);
      title.append(el('strong',label+' · '));
      if(current)title.append(el('span',t('ontology.query.paths.current','현재'),'badge text-bg-primary me-2'));
      const lines=[base,...filters.map(item=>item.value)];
      const brief=lines.join(' · ').replace(/\s+/g,' ');
      title.append(el('span',brief.length>90?brief.slice(0,90)+'…':brief));
      row.append(title,el('pre',lines.join('\n'),'app-preview-value'));
      if(!current&&value!==context.question){
        row.append(button(t('ontology.query.paths.restore','{0}번으로 복원',number),()=>{
          if(listedVersions===versions&&row.isConnected)return handleConditions({restore:number+'번'},label);
        }));
      }
      conditionView.append(row);
    });
    conditionView.scrollIntoView?.({block:'nearest'});
    say('assistant',notice||t('ontology.query.paths.listed','작업 영역에서 이력을 펼쳐 보거나 “2번 이력으로 돌아가자”처럼 번호를 지정하세요.'));
  }
  function showConditions(context,notice,compare=false){
    const current=questionParts(context.original,context.question);
    openConditions();
    if(compare){
      const before=questionParts(context.original,context.previous.at(-1));
      conditionView.replaceChildren(
        renderConditions(t('ontology.query.paths.before','변경 전'),before,current),
        renderConditions(t('ontology.query.paths.after','변경 후'),current,before));
    }else{
      conditionView.replaceChildren(renderConditions(t('ontology.query.paths.currentQuestion','현재 질문'),current));
      if(context.confirmed)conditionView.append(el('strong',t('queryContext.condition','확정 조건 (선택)')),el('p',context.confirmed));
    }
    conditionView.scrollIntoView?.({block:'nearest'});
    say('assistant',notice||t('ontology.query.paths.filtersShown','작업 영역에 현재 질문과 조건을 표시했습니다.'));
  }
  async function handleConditions(request,question){
    checkAccount();
    const context=ontologyPanel?.currentQuestion()??(queryContext?.name===target?queryContext:null);
    if(!context?.question.trim())return say('assistant',text('noQuery','이어갈 조회가 없습니다. 조회 대상과 조건을 함께 입력하세요.'));
    if(request.list||request.pair)return showHistory(context,null,request.pair);
    if(request.show)return showConditions(context);
    if((request.compare||request.undo)&&!context.previous.length)
      return say('assistant',t('ontology.query.paths.noHistory','이 질문에서 아직 변경한 조건이 없습니다.'));
    if(request.compare)return showConditions(context,t('ontology.query.paths.compared','작업 영역에서 변경 전후의 조건을 확인하세요.'),true);
    let next;
    if(request.restore||request.transfer){
      if((request.restore||request.transfer.numbered)&&(listedVersions!==context.versions||conditionView?.hidden!==false))
        return showHistory(context,t('ontology.query.paths.reviewList','현재 이력을 확인하고 복원할 번호를 다시 지정하세요.'));
      const items=context.versions.map(value=>({value}));
      const choice=historyItem(request.restore??request.transfer.base,items);
      if(!choice)return showHistory(context,t('ontology.query.paths.badNumber','목록에 있는 번호를 지정하세요. 질문은 그대로 유지했습니다.'));
      if(request.transfer){
        const source=historyItem(request.transfer.source,items);
        if(!source)return showHistory(context,t('ontology.query.paths.badNumber','목록에 있는 번호를 지정하세요. 질문은 그대로 유지했습니다.'));
        if(source===choice&&items.length>1)return showHistory(context,t('ontology.query.paths.pickTwo','목록에서 서로 다른 번호 두 개를 선택하세요.'));
        const labels=ontologyPanel?.filterLabels(request.transfer.field);
        next=manageQuestion(context.original,choice.value,{...request,source:source.value,labels});
        if(!next)return showHistory(context,t('ontology.query.paths.transferMissing','옮길 조건을 하나로 정할 수 없습니다. 같은 항목은 한 번만 쓰고 이름과 값을 한 줄에 입력하세요. 온톨로지에서는 현재 질문에 적용한 용어와 승인된 열의 이름·별칭을 확인하세요.'));
      }else next=choice.value;
      if(next===context.question)return showHistory(context,t('ontology.query.paths.unchanged','현재 질문과 같은 내용입니다.'));

    }else next=request.undo?context.previous.at(-1):manageQuestion(context.original,context.question,request);
    if(!next){
      await discardApproval();
      return showConditions(context,t('ontology.query.paths.filterMissing','제거할 조건을 하나로 정할 수 없습니다. 추가한 조건의 번호나 원래 표현을 지정하세요.'));
    }
    if(next===context.question&&!context.confirmed)return showConditions(context);
    hideConditions();
    if(ontologyPanel)return ontologyPanel.follow({refine:question,replacement:next,undo:request.undo});
    await discardApproval();
    return startQuery(target,next,context.choices,context.reviewMode,questionHistory(context,next,request.undo));
  }
  async function receive(raw,shortcut){const question=raw.trim();if(!question||root.dataset.allowed!=='true')return;
    if(containsSecret(question)){
      queuedMessage='';await discardApproval();say('assistant',sensitive());return;
    }
    say('user',question);
    const mapping=ontologyPanel?.mappingTurn(shortcut?'':question);
    if(mapping)return mapping();
    const task=shortcut||localTask(question);
    if(sourceRetry&&!shortcut&&/^(?:준비(?:했어|됐어|했습니다)[.! ,]*)?(?:다시\s*확인|재확인)(?:해\s*(?:줘|주세요))?[.!]?$/u.test(question))return sourceRetry();
    if(task==='cancel'||scottPanel&&/^(?:SCOTT\s*)?(?:설치(?:\s*미리보기)?|미리보기)(?:를)?\s*취소(?:해\s*(?:줘|주세요))?[.!]?$/i.test(question))return cancel();
    if(!shortcut&&scottPanel?.reviewing()&&/^(?:네|예|좋아|그대로)?(?:진행|실행|승인|설치)(?:해(?:줘|주세요)?)?[.!]?$/u.test(question.replace(/\s+/g,''))){
      checkScope();
      say('assistant',t('scottSetup.reviewPrompt','설치 SQL을 확인하고 동의한 뒤 EMP·DEPT 설치 버튼을 누르세요.'));
      return;
    }
    const conditions=!shortcut&&conditionRequest(question,!!listedVersions,!!ontologyPanel);
    if(conditions)return handleConditions(conditions,question);
    const ontologyAction=!shortcut&&(ontologyFollowUp(question,!!ontologyPanel)||ontologyPanel?.meaning(question));
    if(ontologyAction&&ontologyPanel)return ontologyPanel.follow(ontologyAction);
    const inquiry=!shortcut&&ontologyQuestion(question);
    const edit=!shortcut&&!inquiry&&(ontologyPanel||queryContext)?questionEdit(question,!!ontologyPanel):null;
    if(!shortcut&&!inquiry&&ontologyPanel&&!guidanceOnly(question)&&ontologyPanel.offerAnalysis(question,edit))return;
    if(!shortcut&&!inquiry&&(!edit||edit.compound?.invalid)&&ontologyPanel&&/^(?:그\s*중|이\s*중|여기서|이번엔|이번에는|(?:이|방금|조회한)\s*결과)/.test(question)&&
       !guidanceOnly(question)&&!/(?:실행|승인|설정|권한|삭제|저장|연결|등록|메뉴|취소|SQL)/i.test(question)&&
       ontologyPanel.offerInterpretation(question))return;
    if(!shortcut&&!inquiry&&ontologyPanel&&(edit||task==='refine')){
      return ontologyPanel.follow({refine:question,edit,onChange:hideConditions});
    }
    // A correction invalidates the old approval even if a later network call fails.
    await discardApproval();
    const metadata=!shortcut&&!creation.active()&&!reply&&metadataRequest(question);
    if(metadata)return withTarget(()=>reviewMetadata(metadata));
    if(ontologyAction==='missing')return say('assistant',t('ontology.query.paths.choose','연결을 선택해 주세요.'));
    const destination=!shortcut&&sidebarItem(question,doc);
    if(destination){
      reply=null;expectedInput='';queuedMessage='';
      return navigation([destination]);
    }
    if(guidanceOnly(question)){
      reply=null;queuedMessage='';return explainRequest(question);
    }
    const currentScott=scottPanel?.active();
    const scott=!shortcut&&scottRequest(question,currentScott);
    if(scott&&currentScott)return scottPanel.respond(scott);
    if(scott)return scottSetup(scott);
    const release=!shortcut&&releaseRequest(question);
    if(release)return findRelease(release);
    if(!shortcut&&!visible&&!reply&&!creation.active()){
      const follow=releaseFollowUp(question,!!releasePanel);
      if(follow==='missing'){
        say('assistant',t('semantic.chooseReview','먼저 업무 지식 버전 번호를 지정해 내용을 확인하세요.'));
        return;
      }
      if(follow&&typeof follow==='object')return findRelease(follow);
      if(follow&&releasePanel)return releasePanel.follow(follow);
    }

    if(inquiry)return findOntology(inquiry);
    if(!shortcut&&teamExport&&/^[A-Za-z][A-Za-z0-9_$#]{0,124}$/.test(question))return teamExport(question);
    const examples=shortcut==='export'?{file:'sql'}:!shortcut&&exportRequest(question);
    if(examples)return exportExamples(examples);
    if(!shortcut&&await verifier.handle(question))return;
    if((!shortcut||shortcut==='sequence')&&await steps.handle(question,shortcut==='sequence')){
      reply=null;expectedInput='';queuedMessage='';creation.clear();return;
    }
    const filter=shortcut?null:glossaryLookup(question,!!glossaryInput&&reply===glossaryInput);
    if(filter!==null){
      reply=null;expectedInput='';queuedMessage='';creation.clear();
      const status=await api('/business-glossary/status');
      checkAccount();
      if(status.owner!==schema)throw changed();
      if(status.table!=='READY'){
        const body=workspace(text('glossary','업무 용어'),'result');
        say('assistant',text('storageRequired','용어와 이력 저장소 준비가 필요합니다. 기존 관리 화면에서 생성 SQL을 확인할 수 있습니다.'));
        link(body,text('glossary','업무 용어'),'/business-glossary');return;
      }
      return glossaryList(false,filter);
    }
    const menu=shortcut==='menu-read'?{kind:'picker'}:!shortcut&&catalogRequest(question);
    if(menu&&!(menu.kind==='account'&&schema!=='ADMIN'&&task==='clarify')){
      reply=null;queuedMessage='';creation.clear();
      return mountMenuRead(menu,{workspace,el,link,button,say,checkAccount,doc,profile:()=>target,withTarget,login:schema,database:root.dataset.database,catalogSchema:root.dataset.catalogSchema,api,post});
    }
    if(visible){
      const selection=correctedChoice(question,visible.names,visible.selected)||visibleChoice(question,visible.names);
      if(selection?.name)return visible.choose(selection.name);
      if(selection||(!task&&/\d+\s*번|번째/.test(question))){
        say('assistant',text('byNumber','이름이나 번호로 선택하세요.'));return;
      }
    }
    if(task==='correct-choice'){
      const current=queryContext;
      const choice=current&&correctedChoice(question,current.choices,current.name);
      if(!choice?.name||current.name!==target){
        say('assistant',text('choiceMissing','이전 선택과 일치하는 번호를 찾지 못했습니다. 목록에서 대상을 다시 선택하세요.'));return;
      }
      setTarget(choice.name);
      return startQuery(target,current.question,current.choices);
    }
    if(['access','privileges','clarify'].includes(task)){
      reply=null;queuedMessage='';
      if(task==='privileges')return showPrivileges();
      if(task==='clarify')return clarifyLookup();
      return showAccess();
    }
    if(task==='readiness'){
      reply=null;
      const body=workspace(text('ready','AI 조회 준비 상태'),'result');
      const summary=await fetchSummary('/ai-setup/summary');
      if(!summary)throw new Error(text('noSummary','현재 설정을 확인하지 못했습니다. 대시보드에서 다시 확인하세요.'));
      body.append(summary);
      const missing=Array.from(summary.querySelectorAll('.app-setup-ACTION,.app-setup-UNKNOWN'),
        node=>node.closest('div')?.querySelector('dt')?.textContent+' · '+node.textContent);
      say('assistant',[summary.querySelector('p')?.textContent,...missing,t('dashboard.ready.help','SQL 조회 준비 요약입니다. 실행 성공 여부는 별도로 확인하세요.')].filter(Boolean).join('\n'));
      return;
    }
    if(task==='query'&&queryInput&&reply===queryInput){
      const prepare=queryInput;reply=null;queryInput=null;
      return prepare(question);
    }
    if(!creation.active()&&(!reply||visible)){
      if(task==='sources')return withTarget(attachSources);
      if(edit||task==='refine'){
        if(queryContext?.name!==target){
          say('assistant',text('noQuery','이어갈 조회가 없습니다. 조회 대상과 조건을 함께 입력하세요.'));return;
        }
        // The SQL review already distinguishes a short follow-up from an explicit addition.
        const next=revisedQuestion(queryContext.question,question,edit?.implicit?null:edit);
        if(!next)return say('assistant',t('ontology.query.paths.refineConflict','질문에서 바꿀 조건을 한 곳만 찾을 수 있도록 원래 표현을 정확히 입력하세요.'));
        return startQuery(target,next,queryContext.choices,queryContext.reviewMode,questionHistory(queryContext,next));
      }
      if(task==='query')return withTarget(names=>startQuery(target,question,names));
    }
    if(!dialogue){await configureDialogue(question);return;}
    await converse(question);
  }
  get('form').addEventListener('submit',event=>{event.preventDefault();const question=get('input').value;if(!question.trim()||busy)return;get('input').value='';run(()=>receive(question));});
  get('input').addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();get('form').requestSubmit();}});
  get('retarget').addEventListener('click',()=>run(async()=>{await discardApproval();reply=null;queuedMessage='';creation.clear();await chooseTarget(async()=>{workspace(text('workspace','현재 작업'),'waiting');say('assistant',text('targetChosen','{0}에서 진행합니다. 요청을 입력하세요.',target));});}));
  get('target').textContent=target?schema+'.'+target:text('noTarget','대상 미선택');
  get('retarget').parentElement.append(button(t('dialogue.settings','대화 모델·동의'),async()=>{await discardApproval();dialogue=null;await configureDialogue();}));
  workspace(text('workspace','현재 작업'),'waiting').append(el('p',text('workspaceHelp','요청에 맞는 설정·변경안·결과를 이곳에 표시합니다.')));
  say('assistant',text('welcome','무엇을 설정할까요? 필요한 정보는 대화에서 확인합니다.'),[
    {label:t('menuRead.picker','DB 설정 조회'),action:()=>receive(t('menuRead.picker','DB 설정 조회'),'menu-read')},
    {label:t('sequence.title','단계별 작업'),action:()=>receive(t('sequence.title','단계별 작업'),'sequence')},
    {label:text('ready','AI 조회 준비 상태'),action:()=>receive(text('ready','AI 조회 준비 상태'),'readiness')},
    {label:text('access','MCP 접근 결과 비교'),action:()=>receive(text('access','MCP 접근 결과 비교'),'access')},
    {label:text('exampleCreate','프로파일 만들기'),action:()=>receive(text('exampleCreate','프로파일 만들기'))},
    {label:t('creationChat.cloneTitle','기존 프로파일 복제'),action:()=>receive(t('creationChat.cloneTitle','기존 프로파일 복제'))},
    {label:text('examplePermissions','필요한 권한 안내'),action:()=>receive(text('examplePermissions','필요한 권한 안내'))},
    {label:text('exampleConversation','대화 저장 켜기'),action:()=>receive(text('exampleConversation','대화 저장 켜기'))},
    {label:text('exampleTerm','업무 용어 등록'),action:()=>receive(text('exampleTerm','업무 용어 등록'))},
    {label:text('exampleSource','업무 용어 연결'),action:()=>receive(text('exampleSource','업무 용어 연결'))},
    {label:exportText('exportTitle'),action:()=>receive(exportText('exportTitle'),'export')},
    {label:text('exampleHistory','변경 이력 조회'),action:()=>receive(text('exampleHistory','변경 이력 조회'))}
  ]);controls();
  return {receive:value=>run(()=>receive(value)),cancel,selectedTarget:()=>target};
}
if(typeof document!=='undefined')document.querySelectorAll('[data-setup-workbench]').forEach(root=>mountWorkbench(root));
