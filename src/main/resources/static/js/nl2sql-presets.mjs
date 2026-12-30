import {assistantApi,assistantPost} from './ai-assistant.mjs';
import {t} from './i18n.mjs';
import {showSourceSetup} from './semantic-source-setup.mjs';
import {metadataLabels,metadataNotice,metadataSummary} from './nl2sql-plan.mjs';
import {downloadSource,exportText,renderExport} from './integration-export.mjs';
import {exampleCaller} from './nl2sql-caller.mjs';
import {referenceName} from './team-fields.mjs';
import {structuredParameters,toolNames} from './object-fields.mjs';
import {msg,presets,target,readForm,assignments,hasQuestion,enabledSources,planPreset,applyPreset,sqlPreview,exampleSql,kindOf} from './nl2sql-plan.mjs';

const traceHelp=()=>msg('traceHelp','이 작업을 쓰는 모든 팀에 적용됩니다. Agent가 같은 질문으로 SHOWSQL을 먼저 요청하도록 안내합니다. 모델 비용과 시간이 늘 수 있습니다. 미리보기와 실제 실행 SQL은 다를 수 있습니다.');
const labels={
  ...metadataLabels,
  basic:msg('basic','기본 NL2SQL'),knowledge:msg('knowledge','업무 지식 기반 NL2SQL'),
  advanced:msg('advanced','고급 NL2SQL'),restricted:msg('restricted','보안 강화 NL2SQL'),custom:msg('custom','사용자 정의'),
  relations:msg('relations','키 관계 정보 포함'),source:msg('source','업무 용어 소스 연결'),
  terms:msg('terms','등록된 업무 용어와 정의 우선 사용'),grounding:msg('grounding','확인된 객체와 관계만 사용'),
  grain:msg('grain','집계 단위와 중복·누락 위험 확인'),restrict:msg('restrict','기존 객체 목록으로 SQL 생성 범위 제한'),
  clarify:msg('clarify','모호한 질문 되묻기'),steps:msg('steps','복잡한 질문을 나누어 처리하도록 작업 지침 추가'),
  traceSql:msg('traceSql','RUNSQL 전에 생성 SQL 요청 (SHOWSQL)'),
  memory:msg('memory','조회 프로필의 대화 저장 사용')
};
const nameOf=key=>[kindOf(key),key.name||key.profile,key.attribute].join(' · ');
export function mountPresets(root,api=assistantApi){
  const doc=root.ownerDocument,get=name=>root.querySelector('[data-nl-'+name+']');
  const fields=get('fields'),main=get('target'),choices=get('choices'),review=get('review'),status=get('status');
  const schema=root.dataset.schema,teamMode=root.dataset.kind==='TEAM';
  let ticket=null,questionHost,currentReasoning;
  const el=(tag,label,css)=>{const node=doc.createElement(tag);if(label!=null)node.textContent=label;if(css)node.className=css;return node;};
  const note=(host,value)=>host.append(el('p',value,'app-muted'));
  const invalidate=()=>{ticket=null;review.replaceChildren();status.textContent='';};
  async function run(fn){
    if(fields.disabled)return;
    fields.disabled=true;status.textContent=msg('busy','확인 중…');
    try{await fn();}catch(error){ticket=null;status.textContent=error.message;}
    finally{fields.disabled=false;}
  }
  const button=(host,title,fn)=>{
    const b=el('button',title,'btn app-btn app-btn-secondary');b.type='button';
    b.addEventListener('click',()=>run(fn));host?.append(b);return b;
  };
  function select(host,title,options,initial=''){
    const label=el('label',null,'app-field'),field=el('select',null,'form-select');
    for(const [value,caption] of options){
      const opt=el('option',caption);opt.value=value;field.append(opt);
    }
    field.value=initial;label.append(el('span',title),field);host.append(label);
    return field;
  }
  function checkbox(host,title){
    const label=el('label',null,'d-flex gap-2 align-items-center mb-2'),box=el('input');
    box.type='checkbox';label.append(box,el('span',title));host.append(label);return box;
  }
  const options=names=>[['',msg('select','선택하세요')],...names.map(n=>[n,n])];
  const form=(kind,name,attr)=>readForm(api,target(schema,kind,name,attr));
  const save=(url,value)=>api(url,assistantPost(get('csrf'),value));
  function showQuestion({team,agent,task},value){
    questionHost.replaceChildren();
    if(hasQuestion(value)){
      note(questionHost,msg('questionFound','작업 지시문에 사용자 질문을 받는 {query}가 있습니다.'));
      return;
    }
    questionHost.append(el('p',msg('questionMissing','작업 지시문에 {query}가 없습니다. 사용자 질문을 받아야 하는 작업이면 추가하세요. 고정 작업은 그대로 두셔도 됩니다.'),'alert alert-warning'));
    button(questionHost,msg('questionPreview','질문 전달 문구 추가 미리보기'),async()=>{
      invalidate();
      renderPlan(await planPreset({schema,team,agent,task,questionOnly:true},api));
    });
  }
  function refreshQuestion(plan){
    if(plan.input.team)showQuestion(plan.input,plan.checks.find(c=>c.key.attribute==='instruction').value);
    if(plan.input.reasoningProfile&&currentReasoning){
      const actual=plan.checks.find(c=>c.key.kind==='AGENT'&&c.key.attribute==='profile_name');
      currentReasoning.textContent=actual.value;
    }
  }
  function verifyPanel(plan){
    review.replaceChildren();
    const pending=msg('unverified','설정 재조회 일치 · 실제 호출 미검증');
    status.textContent=pending;
    if(plan.input.questionOnly)return;
    const host=el('div');review.append(host);
    if(metadataSummary(plan))host.append(el('pre',plan.input.profile+'\n'+metadataSummary(plan),'app-preview-value'));
    const sample=exampleSql(plan.input);
    note(host,teamMode?msg('resume','외부 앱에서 사용자별로 고유한 conversation_id를 사용하세요. WAITING_FOR_HUMAN이면 같은 ID로 답변을 전달하세요. 팀 호출은 SQL 실행과 비용이 발생할 수 있습니다.'):msg('show','외부 앱에서 질문을 바인딩해 SQL을 생성합니다. 모델 호출 비용이 발생합니다. 실행은 별도로 승인하세요.'));
    host.append(el('pre',sample,'app-preview-value'));
    const bar=el('div',null,'app-history-toolbar');host.append(bar);
    async function verify(){
      const active=()=>host.isConnected!==false&&main.value===(plan.input.team||plan.input.profile);
      if(!active())throw new Error(msg('changed','대상 또는 값이 바뀌었습니다. 다시 미리보기 하세요.'));
      const next=await planPreset(plan.input,api);
      if(!active()||next.edits.length||JSON.stringify(next.checks)!==JSON.stringify(plan.checks)){
        invalidate();throw new Error(msg('changed','대상 또는 값이 바뀌었습니다. 다시 미리보기 하세요.'));
      }
      status.textContent=pending;
    }
    async function download(filename,content){
      await verify();downloadSource(el,filename,content);
    }
    button(bar,msg('export','호출 SQL 내보내기'),()=>download(teamMode?'run-team.sql':'show-sql.sql',sample+';\n'));
    button(bar,msg('exportCaller','Node.js 호출 예제 내보내기'),()=>download('select-ai-caller.mjs',exampleCaller(sample,teamMode)));
    note(host,msg('caller','앱에서 확인 질문과 선택지를 지정할 수 있습니다. 사용자별 DB 연결과 호출 승인은 앱에서 처리하세요.'));
    button(bar,msg('verify','설정 재검증'),verify);
    const examples=el('details',null,'app-disclosure'),panel=el('div',null,'app-disclosure-body');
    examples.append(el('summary',exportText('exportTitle')),panel);host.append(examples);
    renderExport(panel,{el,button:(title,fn)=>button(null,title,fn),input:plan.input,verify});
    const test=el('a',msg('test','조회 프로필 테스트 열기'),'app-inline-link');
    test.href='/ai-test';test.target='_blank';test.rel='noopener';bar.append(test);
    const compare=el('a',t('baseline.compareLink','프로필 변경 전후 비교'),'app-inline-link');
    compare.href='/ai-test/problems';compare.target='_blank';compare.rel='noopener';bar.append(compare);
    note(host,t('baseline.compareGuide','문제 질문을 선택해 일괄 재시험에서 변경 전 버전을 고르세요.',plan.input.profile));
    note(host,msg('testNote','조회 화면에서 같은 프로필을 선택하세요. 팀 동작은 외부 호출 예제로 따로 확인하세요.'));
  }
  function renderPlan(plan){
    invalidate();
    const {profile,team,agent,task,tool,questionOnly}=plan.input;
    refreshQuestion(plan);
    if(!plan.edits.length){verifyPanel(plan);return;}
    ticket=plan;
    review.append(el('h3',schema+' · '+(questionOnly?task:profile)));
    const metadata=metadataSummary(plan);
    if(metadata){
      note(review,metadataNotice());
      review.append(el('pre',metadata,'app-preview-value'));
    }
    if(plan.input.flags?.includes('traceSql'))note(review,traceHelp());
    if(questionOnly)note(review,[team,agent,task].join(' → '));
    else if(team)note(review,[team,agent+' ('+plan.reasoning+')',task,tool,profile].join(' → '));
    const rows=new Map();
    for(const edit of plan.edits){
      const panel=el('details',null,'app-disclosure'),summary=el('summary',nameOf(edit.key));
      if(questionOnly)panel.open=true;
      const state=el('span',msg('waiting','대기'),'app-muted');summary.append(el('span',' · '),state);
      rows.set(nameOf(edit.key),state);panel.append(summary);
      const body=el('div',null,'app-disclosure-body');
      for(const [key,val] of [[msg('before','현재 값'),edit.before??'—'],[msg('after','변경할 값'),edit.value],['SQL',sqlPreview(edit)]]){
        body.append(el('strong',key),el('pre',val,'app-preview-value'));
      }
      panel.append(body);review.append(panel);
    }
    if(questionOnly)note(review,msg('questionImpact','이 작업의 지시문만 변경합니다. 같은 작업을 사용하는 다른 팀에도 적용됩니다.'));
    else if(plan.input.reasoningProfile)note(review,msg('splitImpact','이 Agent나 SQL 도구를 공유하는 다른 팀에도 적용됩니다. 순서대로 저장하며 중간에 실패하면 앞서 저장한 값은 남습니다.'));
    else note(review,msg('impact','같은 프로필·도구를 쓰는 다른 호출에도 영향을 줍니다. 순서대로 저장하며 실패해도 앞서 저장된 값은 남습니다. 이전 값은 해당 객체의 변경 이력에서 확인하세요.'));
    const consent=checkbox(review,msg('accept','선택한 대상과 변경 내용을 검토했고 DB에 적용하는 데 동의합니다.'));
    const apply=button(review,msg('apply','검토한 변경 적용'),async()=>{
      if(ticket!==plan||!consent.checked){invalidate();return;}
      ticket=null;consent.checked=false;consent.disabled=true;apply.disabled=true;
      const state={saving:msg('saving','저장 확인 중'),verified:msg('verified','재조회 일치')};
      let active;
      try{
        const end=await applyPreset(plan,api,save,(edit,step)=>{
          const row=rows.get(nameOf(edit.key));row.textContent=state[step];active=step==='saving'?row:null;
        });
        refreshQuestion(end);
        verifyPanel(end);
      }catch(error){
        if(active)active.textContent=msg('uncertain','저장 결과 미확인');
        throw new Error(msg('stop','중단했습니다. 실제 값과 이력을 확인한 뒤 다시 미리보기 하세요.')+' '+error.message);
      }
    });
    apply.disabled=true;consent.addEventListener('change',()=>{apply.disabled=ticket!==plan||!consent.checked;});
    button(review,msg('cancel','취소'),invalidate);
  }
  function configure(host,selection,profiles,initial){
    const profile=teamMode?select(host,msg('profile','SQL 도구의 조회 프로필'),options(profiles),initial):main;
    const modes=Object.keys(presets).map(k=>[k,labels[k]]);
    if(teamMode)modes.push(['split',msg('split','추론·조회 프로필 분리')]);
    const preset=select(host,msg('preset','프리셋'),modes,'basic');
    const standard=el('div'),splitHost=el('div');
    host.append(standard,splitHost);
    let reasoning;
    const boxes=new Map();
    for(const k of ['relations',...Object.keys(metadataLabels),'source','terms','grounding','grain','restrict',...(teamMode?['clarify','steps','traceSql']:[]),'memory']){
      const box=checkbox(standard,labels[k]);boxes.set(k,box);
      if(k==='annotations')note(standard,metadataNotice());
      if(k==='traceSql')note(standard,traceHelp());
      box.addEventListener('change',()=>{preset.value='custom';invalidate();if(k==='source')return loadSources();});
    }
    const sourceHost=el('div');standard.append(sourceHost);
    let source,setup;
    function updateSource(){
      preview.disabled=boxes.get('source').checked&&!source?.value;
      setup?.selectProfile(profile.value);
    }
    async function inspectSources(){
      invalidate();
      sourceHost.replaceChildren();source=null;setup=null;
      let names,error;
      try{names=await enabledSources(api,schema);}
      catch(ex){error=ex;}
      if(names?.length){
        source=select(sourceHost,msg('sourceName','활성 시맨틱 소스'),options(names));
        source.addEventListener('change',()=>{invalidate();updateSource();});
      }else{
        const current=showSourceSetup(sourceHost,{el,profile:profile.value,error,
          retry:label=>button(null,label,()=>{if(setup===current&&host.isConnected!==false)return inspectSources();})});
        setup=current;
      }
      updateSource();
    }
    function loadSources(){
      if(boxes.get('source').checked)return run(inspectSources);
      sourceHost.replaceChildren();source=null;setup=null;updateSource();
    }
    const reset=()=>{
      invalidate();
      const split=preset.value==='split';
      standard.hidden=split;splitHost.replaceChildren();reasoning=null;
      for(const [key,box] of boxes)box.checked=!split&&presets[preset.value].includes(key);
      if(split){
        loadSources();
        return run(async()=>{
          const current=await form('AGENT',selection.agent,'profile_name');
          note(splitHost,msg('splitGuide','위에서 시맨틱 소스가 연결된 조회 프로필을 고르세요. 추론에는 시맨틱 소스와 메모리 저장소가 없는 별도 프로필을 사용합니다. 기존 프로필의 설정과 작업 지시문은 유지합니다.'));
          currentReasoning=el('strong',current.value);
          const line=el('p',msg('currentReasoning','현재 추론 프로필')+' · ');
          line.append(currentReasoning);splitHost.append(line);
          reasoning=select(splitHost,msg('reasoning','Agent 추론 프로필'),options(current.profiles));
          reasoning.addEventListener('change',invalidate);
          status.textContent='';
        });
      }
      return loadSources();
    };
    preset.addEventListener('change',reset);
    if(teamMode)profile.addEventListener('change',()=>{invalidate();updateSource();});
    note(standard,msg('scope','체크한 항목만 추가하거나 켭니다. 기존 설정은 자동으로 끄지 않습니다. 지침과 객체 목록은 접근 권한이나 실행 승인을 강제하지 않습니다.'));
    note(standard,teamMode?msg('app','재질문에는 답변을 돌려주는 앱이 필요합니다. 단계별 처리 지침은 별도 Task를 만들지 않습니다.'):msg('direct','재질문과 실행 전 승인은 호출 앱에서 처리하세요. Agent 설정은 에이전트 목록에서 시작합니다.'));
    const preview=button(host,msg('preview','변경 내용과 SQL 미리보기'),async()=>{
      invalidate();
      const input={...selection,schema,profile:profile.value,source:source?.value||'',flags:[...boxes].filter(([,b])=>b.checked).map(([k])=>k)};
      if(preset.value==='split')input.reasoningProfile=reasoning?.value||'';
      renderPlan(await planPreset(input,api));
    });
    reset();
  }
  main.addEventListener('change',()=>run(async()=>{
    invalidate();choices.replaceChildren();
    if(!main.value)return;
    if(!teamMode){configure(choices,{});return;}
    const team=main.value,rows=assignments(await form('TEAM',team,'agents'));
    const pair=select(choices,'Agent → Task',[['',msg('select','선택하세요')],...rows.map((r,i)=>[String(i),r.agent+' → '+r.task])]);
    const next=el('div');choices.append(next);
    pair.addEventListener('change',()=>run(async()=>{
      invalidate();next.replaceChildren();if(!pair.value)return;
      const {agent,task}=rows[Number(pair.value)];
      questionHost=el('div');next.append(questionHost);
      showQuestion({team,agent,task},(await form('TASK',task,'instruction')).value);
      const list=await form('TASK',task,'tools');
      const attached=toolNames(list.value).map(referenceName);
      note(next,msg('tools','현재 작업에 연결된 도구')+' · '+(attached.join(', ')||'—'));
      const tool=select(next,'SQL Tool',options(list.tools));
      const last=el('div');next.append(last);
      tool.addEventListener('change',()=>run(async()=>{
        invalidate();last.replaceChildren();if(!tool.value)return;
        const sql=await form('TOOL',tool.value,'tool_params');
        if(sql.toolType?.toUpperCase()!=='SQL')throw new Error(msg('sqlOnly','기존 SQL 도구와 해당 도구에서 사용할 수 있는 프로필을 선택하세요.'));
        const current=referenceName(structuredParameters(sql.value).profile_name||'');
        configure(last,{team,agent,task,tool:tool.value},sql.profiles,sql.profiles.includes(current)?current:'');
      }));
    }));
  }));
}
if(typeof document!=='undefined')document.querySelectorAll('[data-nl-presets]').forEach(root=>mountPresets(root));
