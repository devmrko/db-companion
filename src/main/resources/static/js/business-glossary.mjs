import {assistantApi,assistantPost} from './ai-assistant.mjs';
import {t} from './i18n.mjs';
import {renderHistory,historyStoragePresentation} from './business-glossary-history.mjs';
import {renderTextSetup} from './business-glossary-setup.mjs';
import {mountGlossaryTransfer} from './glossary-transfer.mjs';
import {mountGlossaryDocument} from './glossary-document.mjs';
import {mountGlossaryTools} from './glossary-tools.mjs';
import {mountGlossaryRdf} from './glossary-rdf.mjs';
import {confirmAction} from './confirm-action.mjs';

const label=(key,fallback,...args)=>t('businessGlossary.'+key,fallback,...args);
const el=(tag,text,css)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(css)node.className=css;return node;};
const button=(text,fn)=>{const node=el('button',text,'btn app-btn app-btn-quiet');node.type='button';node.addEventListener('click',fn);return node;};
const kind=value=>value==='TERM'?label('termMatch','대표 용어 일치'):value==='ALIAS'?label('aliasMatch','등록 별칭 일치'):label('textMatch','형태소 기반 설명 검색');
export const MAX_GLOSSARY_DEFINITIONS=30;
// Advisory only: duplicates remain allowed; this is not a uniqueness constraint.
export async function hasDuplicateTerm(loadPage,name,id){
  const filter=name.trim();if(!filter)return false;
  for(let offset=0;offset<=100000;){
    const page=await loadPage(filter,offset);
    if(page.rows.some(row=>row.id!==id&&row.term.trim().toUpperCase()===filter.toUpperCase()))return true;
    if(!page.more)return false;
    if(!page.rows.length)break;
    offset+=page.rows.length;
  }
  throw new Error(label('duplicateCheckIncomplete','중복 이름 확인을 완료하지 못했습니다. 목록에서 이름을 확인한 뒤 다시 시도해 주세요.'));
}
export const automaticSelection=search=>!search||search.more||search.hits.length>MAX_GLOSSARY_DEFINITIONS?null:search.hits.map(h=>h.term.id);
export const validSelection=(search,ids,question,profile,now=Date.now())=>Boolean(search&&!search.more&&search.question===question&&search.profile===profile&&new Date(search.expires).getTime()>now&&ids.length===search.hits.length&&ids.length<=MAX_GLOSSARY_DEFINITIONS&&new Set(ids).size===ids.length&&ids.every(id=>search.hits.some(h=>h.term.id===id)));
export const selectionRequest=(enabled,search,ids)=>({glossary:enabled?{enabled:true,searchId:search?.id,termIds:[...ids]}:{enabled:false}});
export const sameSelection=(snapshot,enabled,search,ids)=>!enabled?!snapshot:Boolean(snapshot&&search&&snapshot.question===search.question&&snapshot.profile===search.profile&&snapshot.selected.length===ids.length&&snapshot.selected.every(h=>ids.includes(h.term.id)&&search.hits.some(v=>v.term.id===h.term.id&&v.term.revision===h.term.revision)));

export function renderTokenAnalysis(host,analysis){
  host.replaceChildren();if(!analysis)return;
  if(analysis.language)host.append(el('p',t('questionAnalysis.applied','적용 언어: {0} · Lexer: {1} · 정책: {2}',analysis.language,analysis.lexer||'—',analysis.policy||'—'),'app-filter-message'));
  if(analysis.mode==='ORACLE_TEXT_UNCONFIGURED'){
    host.append(el('p',t('questionAnalysis.missing','질문 분석용 Oracle Text 설정이 없습니다. 현재 테이블명·등록 명칭의 정확 일치만 확인했으며, 설명 기반 검색은 수행하지 못했습니다. 업무 용어 사전 테이블·인덱스는 필요하지 않습니다.'),'app-alert'));
    const help=el('a',t('questionAnalysis.settingsLink','질문 분석 언어·설정 확인'),'app-link');help.href='#question-analysis-settings';host.append(help);return;
  }
  if(analysis.mode!=='ORACLE_TEXT'){host.append(el('p',label('exactOnly','정확·별칭 검색만 수행했습니다. 형태소 검색은 호출하지 않았습니다.'),'app-filter-message'));return;}
  host.append(el('h3',label('tokens','Oracle 형태소 분석 토큰')));
  const tokens=el('div',undefined,'app-glossary-chips');
  for(const text of [...new Set((analysis.tokens||[]).map(v=>v.token))])tokens.append(el('span',text,'app-glossary-chip'));
  if(!tokens.childNodes.length)tokens.append(el('p',label('noTokens','추출된 검색 토큰이 없습니다.')));
  host.append(tokens);
}

/** All database and question strings are text nodes. Never render dictionary content as HTML. */
export function renderSearch(host,search,ids=[],changed=null){
  host.replaceChildren();if(!search)return;
  const original=el('details');original.append(el('summary',label('original','검색한 원 질문')),el('pre',search.question,'app-preview-value'));host.append(original);
  host.append(el('h3',label('targets','검색 대상')));
  const targets=el('div',undefined,'app-glossary-chips');
  for(const target of search.targets||[])targets.append(el('span',`${target.expression} · ${kind(target.kind)}`,'app-glossary-chip'));
  if(!targets.childNodes.length)targets.append(el('p',label('noExact','원문에 일치하는 등록 용어·별칭이 없습니다.'),'app-filter-message'));
  host.append(targets);
  if(search.mode==='ORACLE_TEXT'){
    const tokens=el('div');renderTokenAnalysis(tokens,search);host.append(tokens);
    const query=el('details');query.append(el('summary',label('query','실제 Oracle Text 검색식')),el('pre',search.textQuery||'—','app-preview-value'));host.append(query);
  }else host.append(el('p',label('exactOnly','정확·별칭 검색만 수행했습니다. 형태소 검색은 호출하지 않았습니다.'),'app-filter-message'));
  host.append(el('h3',label('definitions','검색된 용어 정의')));
  if(search.more)host.append(el('p',label('more','후보는 최대 30개까지 표시합니다. 더 정확한 질문으로 범위를 좁힐 수 있습니다.'),'app-alert'));
  if(!search.hits?.length)host.append(el('p',label('noHits','검색된 정의가 없습니다. 용어를 등록하거나 표현을 바꿔 주세요.')));
  for(const hit of search.hits||[]){
    const card=el('section',undefined,'app-glossary-hit'),heading=el('label',undefined,'app-glossary-pick');
    if(changed){const check=el('input');check.type='checkbox';check.checked=ids.includes(hit.term.id);check.dataset.termId=hit.term.id;check.addEventListener('change',()=>changed(hit.term.id,check.checked));heading.append(check);}
    heading.append(el('strong',`${hit.term.term} · v${hit.term.revision}`));card.append(heading);
    card.append(el('p',[kind(hit.kind),...(hit.expressions||[])].join(' · '),'app-filter-message'));
    if(hit.term.aliases.length)card.append(el('p',label('aliases','별칭')+': '+hit.term.aliases.join(', ')));
    card.append(el('p',hit.term.definition,'app-glossary-definition'));
    if(hit.term.criteria){const detail=el('details');detail.append(el('summary',label('criteria','집계·필터·SQL 기준 (실행하지 않음)')),el('pre',hit.term.criteria,'app-preview-value'));card.append(detail);}
    host.append(card);
  }
}
export function renderGlossarySnapshot(host,snapshot){
  if(!snapshot)return;
  const details=el('details',undefined,'app-glossary-snapshot');details.append(el('summary',label('snapshot','이 요청에 전달한 업무 용어 정의')));
  const body=el('div');renderSearch(body,{...snapshot,hits:snapshot.selected});details.append(body);host.append(details);
}

/** Optional single-test integration. No table means disabled; lookup failure is not absence. */
export function mountBusinessGlossary(root,{csrf,question,profile,busy,setBusy,changed,message}){
  const host=root.querySelector('[data-business-glossary]');if(!host)return {load:async()=>{},controls:()=>{},invalidate:()=>{},ready:()=>true,request:()=>({}),matches:s=>!s,enabled:()=>false};
  let search=null,ids=[],status=null,sequence=0;
  const field=name=>host.querySelector(`[data-glossary-${name}]`);
  const toggle=field('enabled'),panel=field('panel'),mode=field('mode'),find=field('find');
  const result=field('results'),note=field('note'),count=field('count');
  const enabled=()=>toggle.checked;
  const ready=()=>!enabled()||validSelection(search,ids,question(),profile());

  function controls(){
    toggle.disabled=busy()||status?.table!=='READY';
    mode.disabled=busy();
    find.disabled=busy()||!question().trim()||!profile();
    for(const input of result.querySelectorAll('input,button'))input.disabled=busy();
    count.textContent=label('selected','자동 첨부 정의 {0} / {1}개',ids.length,MAX_GLOSSARY_DEFINITIONS);
  }

  function clearSearch(){
    search=null;
    ids=[];
    result.replaceChildren();
  }

  function invalidate(){
    sequence++;
    clearSearch();
    note.textContent=enabled()?label('searchAgain','현재 질문·프로필로 다시 검색해 주세요. 검색된 정의는 자동 첨부됩니다.'):'';
    changed();
  }

  async function refreshSelection(){
    panel.hidden=!enabled();
    invalidate();
    if(enabled()&&question().trim()&&profile())await findDefinitions();
  }
  toggle.addEventListener('change',refreshSelection);
  mode.addEventListener('change',refreshSelection);

  function statusText(value){
    if(value.table==='MISSING')return label('missing','업무 용어 사전이 없습니다. 사전 관리에서 생성해 주세요.');
    if(value.table!=='READY')return label('mismatch','사전 구조 확인이 필요합니다. 기존 객체는 자동 변경하지 않습니다.');
    if(value.text!=='READY')return label('textMissing','정확·별칭 검색 가능 · 형태소 검색은 사전 관리에서 별도 설정하세요.');
    return label('available','등록 용어·별칭과 Oracle 형태소 검색을 사용할 수 있습니다.');
  }

  async function load(){
    const current=++sequence;
    status=null;
    clearSearch();
    toggle.checked=false;
    panel.hidden=true;
    controls();
    try{
      const value=await assistantApi('/business-glossary/status');
      if(current!==sequence)return;
      status=value;
      mode.querySelector('[value="TEXT"]').disabled=value.text!=='READY';
      mode.value=value.text==='READY'?'TEXT':'EXACT';
      note.textContent=statusText(value);
    }catch(ex){
      if(current===sequence)note.textContent=ex.message;
    }finally{controls();}
  }

  function selectionText(matched){
    if(matched===null)return label('autoLimit','검색된 정의가 전송 한도를 초과했습니다. 일부만 첨부하지 않습니다. 질문 범위를 좁혀 다시 검색해 주세요.');
    if(!matched.length)return label('autoEmpty','일치하는 정의가 없어 용어 참고정보 없이 진행합니다.');
    return label('autoAttached','검색된 정의 {0}개를 자동 첨부합니다. 아래 내용을 확인해 주세요.',matched.length);
  }

  async function findDefinitions(){
    if(busy())return;
    clearSearch();
    const current=++sequence,q=question(),p=profile();
    const stillCurrent=()=>current===sequence&&q===question()&&p===profile()&&enabled();
    setBusy(true);
    note.textContent=label('searching','사전 검색 중… AI는 호출하지 않습니다.');
    try{
      const request=assistantPost(csrf,{question:q,profile:p,useText:mode.value==='TEXT'});
      const value=await assistantApi('/business-glossary/search',request);
      if(!stillCurrent())return;
      const matched=automaticSelection(value);
      renderSearch(result,value);
      if(value.mode==='ORACLE_TEXT'&&matched?.length===0){
        result.append(button(label('retryExact','등록 용어·별칭으로 다시 찾기'),()=>{
          if(busy()||!stillCurrent())return;
          mode.value='EXACT';
          return refreshSelection();
        }));
      }
      search=value;
      ids=matched??[];
      note.textContent=selectionText(matched);
    }catch(ex){
      if(!stillCurrent())return;
      clearSearch();
      note.textContent=ex.message;
      message(ex.message,true);
    }finally{
      setBusy(false);
      changed();
      controls();
    }
  }
  find.addEventListener('click',findDefinitions);
  function adopt(value){
    sequence++;search=value;ids=automaticSelection(search)??[];
    toggle.checked=true;mode.value='EXACT';panel.hidden=false;
    renderSearch(result,search);note.textContent='';changed();
  }
  return {load,controls,invalidate,ready,enabled,adopt,current:()=>enabled()?search:null,request:()=>selectionRequest(enabled(),search,ids),matches:s=>sameSelection(s,enabled(),search,ids)};
}

if(typeof document!=='undefined')document.querySelectorAll('[data-glossary-manager]').forEach(root=>{
  mountGlossarySetupReturn(root);
  mountGlossaryTools(root);
  const get=name=>root.querySelector(`[data-glossary-${name}]`),csrf=get('csrf'),post=(path,data)=>{if(path==='save'){try{data.value.rdf=rdfEditor.value();}catch(ex){ex.status=400;throw ex;}}return assistantApi('/business-glossary/'+path,assistantPost(csrf,data));};
  let transfer=null,documentImport=null;
  let status=null,offset=0,more=false,editing=null,setup=null,busy=false,unknownWrite=false,historyState=null,historyTerm=null,historyNext='';
  const show=(text,error=false)=>{get('message').textContent=text;get('message').className=error?'app-alert is-error':'app-filter-message';};
const lock=value=>{busy=value;for(const node of root.querySelectorAll('button,input,textarea,select'))node.disabled=value;get('create').disabled=value||status?.table!=='MISSING'||unknownWrite;get('text-setup').disabled=value||status?.table!=='READY'||status?.text!=='MISSING'||unknownWrite;get('new').disabled=value||status?.table!=='READY'||historyState!=='READY'||unknownWrite;get('previous').disabled=value||offset===0;get('next').disabled=value||!more;get('save').disabled=value||!get('save-consent').checked||historyState!=='READY'||unknownWrite;get('apply').disabled=value||!setup||!get('setup-consent').checked||unknownWrite;get('search').disabled=value||status?.table!=='READY';get('mode').querySelector('[value="TEXT"]').disabled=status?.text!=='READY';get('history-setup').disabled=value||historyState!=='MISSING'||unknownWrite;get('history-more').disabled=value||!historyNext;transfer?.controls();documentImport?.controls();rdfEditor?.controls(value);};
  async function list(){if(status?.table!=='READY'){get('rows').replaceChildren();return;}const page=await assistantApi('/business-glossary/list?'+new URLSearchParams({filter:get('filter').value,offset}));more=page.more;get('page').textContent=page.rows.length?`${offset+1}–${offset+page.rows.length}`:t('auditFixes.empty','검색 결과가 없습니다.');get('rows').replaceChildren();for(const term of page.rows){const row=el('tr');row.append(el('td',term.term),el('td',term.aliases.join(', ')),el('td',`v${term.revision}`),el('td',term.enabled?label('active','사용'):label('inactive','비활성')));const action=el('td');action.append(button(label('edit','조회·편집'),()=>edit(term)),button(label('history.title','변경 이력'),()=>openHistory(term)));row.append(action);get('rows').append(row);}}
  function historyStatus(){const view=historyStoragePresentation(historyState,status?.table);get('history-status').textContent=view.text;get('history-setup').hidden=!view.showSetup;get('history-guide').hidden=!view.showGuide;}
  async function load(){status=null;renderTextSetup(root,status);lock(true);historyState=null;historyStatus();try{status=await assistantApi('/business-glossary/status');get('status').textContent=`${status.owner} · DBC_BUSINESS_TERM: ${status.table}`;renderTextSetup(root,status);unknownWrite=false;await list();show(status.message);historyState=(await assistantApi('/business-glossary/history/status')).storage;}catch(ex){if(!status)renderTextSetup(root,{table:'UNAVAILABLE',text:'UNAVAILABLE'});historyState='UNAVAILABLE';show(ex.message,true);}finally{historyStatus();lock(false);const panel=get('storage-panel');if(panel&&(status?.table!=='READY'||historyState!=='READY'||status?.text!=='READY'))panel.open=true;}}
  async function historyPage(){lock(true);get('history-error').textContent='';try{const page=await assistantApi('/business-glossary/history?'+new URLSearchParams({id:historyTerm.id,before:historyNext}));renderHistory(get('history-entries'),page.entries);historyNext=page.next;get('history-empty').hidden=get('history-entries').childElementCount>0;}catch(ex){get('history-error').textContent=ex.message;}finally{lock(false);}}
  async function openHistory(term){historyTerm=term;historyNext='';get('history-entries').replaceChildren();get('history-empty').hidden=true;get('history-title').textContent=`${term.term} · ${label('history.title','변경 이력')}`;get('history-dialog').showModal();await historyPage();}
  get('history-close').addEventListener('click',()=>get('history-dialog').close());get('history-dialog').addEventListener('cancel',event=>{if(busy)event.preventDefault();});get('history-more').addEventListener('click',historyPage);
  function edit(term=null){editing=term;get('term').value=term?.term||'';get('aliases').value=(term?.aliases||[]).join('\n');get('definition').value=term?.definition||'';get('criteria').value=term?.criteria||'';get('enabled').checked=term?.enabled??true;get('save-consent').checked=false;get('edit-error').textContent='';get('edit-title').textContent=term?`${term.term} · v${term.revision}`:label('new','용어 등록');updateCounts();get('editor').showModal();lock(false);}
  const rdfEditor=mountGlossaryRdf(get('criteria').parentElement,csrf);
  get('editor').addEventListener('toggle',()=>{if(get('editor').open)rdfEditor.edit(editing);});
  function updateCounts(){for(const name of ['definition','criteria'])get(`${name}-count`).textContent=t('auditFixes.characters','{0} / {1}자 · 남은 {2}자',get(name).value.length,4000,4000-get(name).value.length);}
  for(const name of ['definition','criteria']){get(name).addEventListener('input',updateCounts);get(name).addEventListener('paste',event=>{const input=get(name),text=event.clipboardData?.getData('text')||'';if(input.value.length-(input.selectionEnd-input.selectionStart)+text.length>4000){event.preventDefault();get('edit-error').textContent=t('auditFixes.tooLong','입력 한도 4,000자를 초과합니다. 내용을 줄여 주세요. 원문을 잘라 저장하지 않습니다.');}});}
  get('new').addEventListener('click',()=>edit());get('edit-close').addEventListener('click',()=>get('editor').close());get('editor').addEventListener('cancel',event=>{if(busy)event.preventDefault();});get('save-consent').addEventListener('change',()=>lock(busy));
  get('save').addEventListener('click',async()=>{if(busy||!get('save-consent').checked)return;lock(true);try{const duplicate=await hasDuplicateTerm((filter,offset)=>assistantApi('/business-glossary/list?'+new URLSearchParams({filter,offset})),get('term').value,editing?.id);if(duplicate&&!await confirmAction(label('duplicateWarning','같은 대표 용어가 이미 있습니다. 계속하면 별도 항목으로 저장되며 기존 항목과 함께 검색될 수 있습니다. 기존 항목을 수정하려면 취소하고 목록에서 조회·편집을 선택하세요. 계속 저장할까요?'))){get('save-consent').checked=false;return;}await post('save',{id:editing?.id,revision:editing?.revision||0,value:{term:get('term').value,aliases:get('aliases').value.split(/\r?\n/).map(v=>v.trim()).filter(Boolean),definition:get('definition').value,criteria:get('criteria').value,enabled:get('enabled').checked},consent:true});get('editor').close();await list();get('search-result').replaceChildren();show(label('saved','용어를 저장했습니다. 이전 검색 결과는 다시 조회해 주세요.'));}catch(ex){unknownWrite=!ex.status||ex.status>=500;get('edit-error').textContent=ex.message;get('save-consent').checked=false;}finally{lock(false);}});
  async function prepare(operation){lock(true);try{setup=await post('setup-preview',{operation});get('setup-sql').textContent=setup.statements.map(sql=>sql.trim()+(sql.trim().endsWith('END;')?'\n/':';')).join('\n\n');get('setup-consent').checked=false;get('setup-dialog').showModal();}catch(ex){show(ex.message,true);}finally{lock(false);}}
  get('create').addEventListener('click',()=>prepare('TABLE'));get('text-setup').addEventListener('click',()=>prepare('TEXT'));get('history-setup').addEventListener('click',()=>prepare('HISTORY'));get('setup-close').addEventListener('click',()=>get('setup-dialog').close());get('setup-dialog').addEventListener('cancel',event=>{if(busy)event.preventDefault();});get('setup-consent').addEventListener('change',()=>lock(busy));
  get('apply').addEventListener('click',async()=>{if(busy||!setup||!get('setup-consent').checked)return;const token=setup.token;setup=null;lock(true);get('setup-dialog').close();try{status=await post('setup',{token,consent:true});await load();document.dispatchEvent(new Event('app-storage-ready'));}catch(ex){unknownWrite=true;show(ex.message,true);}finally{lock(false);}});
  get('refresh').addEventListener('click',()=>load());get('filter-run').addEventListener('click',async()=>{offset=0;lock(true);try{await list();}catch(ex){show(ex.message,true);}finally{lock(false);}});
  for(const [key,delta] of [['previous',-20],['next',20]])get(key).addEventListener('click',async()=>{offset=Math.max(0,offset+delta);lock(true);try{await list();}catch(ex){show(ex.message,true);}finally{lock(false);}});
  get('search').addEventListener('click',async()=>{lock(true);get('search-result').replaceChildren();try{const result=await post('search',{question:get('question').value,profile:'',useText:get('mode').value==='TEXT'});renderSearch(get('search-result'),result);show(label('searched','검색 완료 · AI 호출 없음'));}catch(ex){show(ex.message,true);}finally{lock(false);}});
  transfer=mountGlossaryTransfer(root,{csrf,busy:()=>busy,setBusy:lock,canRead:()=>status?.table==='READY',canWrite:()=>status?.table==='READY'&&historyState==='READY'&&!unknownWrite,reload:load});
  documentImport=mountGlossaryDocument(root,{csrf,busy:()=>busy,setBusy:lock,canWrite:()=>status?.table==='READY'&&historyState==='READY'&&!unknownWrite,reload:load});
  load();
});
import {mountGlossarySetupReturn} from './semantic-setup.mjs';
