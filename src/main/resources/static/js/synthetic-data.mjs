import {assistantApi,assistantPost} from './ai-assistant.mjs';
import {mountJsonView} from './json-view.mjs';
import {t} from './i18n.mjs';
import {renderQueryData} from './query-result-view.mjs';

const active=new Set();
export async function flushSyntheticDrafts(){for(const item of active)if(item.host.isConnected)await item.flush();else active.delete(item);}
export function publishSyntheticRecipe(recipe){for(const item of active)if(item.host.isConnected)item.update(recipe);else active.delete(item);}
const label=(key,fallback)=>t('synthetic.'+key,fallback);
export function mountSyntheticData(host,{csrf,recipe=null,showTitle=true}={}){
  const doc=host.ownerDocument,el=(tag,text,css)=>{const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;if(css)n.className=css;return n;};
  const api=path=>assistantApi('/db/demo-data/local'+path),post=(path,data)=>assistantApi('/db/demo-data/local'+path,assistantPost(csrf,data));
  let value=recipe||{},plan=null,busy=false,changed=0,timer=null,saved=Promise.resolve(),savedRevision=0,queuedRevision=0,destroyed=false,step=1,storageButton=null;
  host.replaceChildren();host.dataset.syntheticEditor='';const message=el('p',label('working','처리 중…'),'app-filter-message');message.setAttribute('role','status');message.setAttribute('aria-live','polite');
  const form=el('div',undefined,'app-form-sections'),review=el('section',undefined,'app-section app-form-sections'),result=el('section',undefined,'app-section app-form-sections');review.hidden=true;
  const actions=el('div',undefined,'app-editor-actions');if(showTitle)host.append(el('h2',label('title','가상 데이터 생성')));host.append(el('p',label('help','조건과 테이블 구성을 검토한 뒤 실행합니다. 기존 객체는 변경하지 않습니다. 전체 10,000행·테이블 3개까지 지원합니다.')),message,form,actions,review,result);
  const button=(parent,text,run,primary=false)=>{const b=el('button',text,'app-btn '+(primary?'app-btn-primary':'app-btn-secondary'));b.type='button';b.addEventListener('click',()=>task(run));parent.append(b);return b;};
  const link=(parent,text,href)=>{const a=el('a',text,'app-inline-link');a.href=href;parent.append(a);return a;};
  const detail=(parent,text)=>{const d=el('details',undefined,'app-disclosure');d.append(el('summary',text));parent.append(d);return d;};
  const view=(parent,title,data)=>{const d=detail(parent,title),body=el('div',undefined,'app-disclosure-body');mountJsonView(body,JSON.stringify(data,null,2));d.append(body);return d;};
  let approval=null;
  function clearReview(){
    if(approval){approval.check.checked=false;approval.apply.disabled=true;approval=null;}
    plan=null;review.hidden=true;review.replaceChildren();
  }
  async function closePreview(nextStep=1){
    if(!plan)return false;
    const token=plan.token;
    clearReview();
    // Drop screen consent immediately. Never repost a draft to revoke a preview.
    try{
      const reply=await post('/cancel',{token});
      if(reply?.cancelled!==true)throw Error();
    }catch(error){
      const reason=label('cancelUnconfirmed','화면에서 실행 동의를 해제했습니다. 서버에서 취소됐는지 확인하지 못했습니다. 다시 실행하기 전에 생성 실행 이력을 확인하세요.');
      message.textContent=reason;message.className='app-alert is-error';
      throw Object.assign(new Error(reason),{status:error.status});
    }finally{
      if(!destroyed&&host.isConnected){form.hidden=false;step=nextStep;draw();}
    }
    message.textContent=label('cancelled','미리보기를 닫고 실행 동의를 해제했습니다. 입력한 조건은 유지됩니다.');
    return true;
  }
  async function cancelPreview(){
    if(busy)throw Error(label('busy','실습 데이터 작업이 진행 중입니다. 결과를 확인한 뒤 다시 요청하세요.'));
    return closePreview();
  }
  function invalidate(){changed++;clearReview();clearTimeout(timer);timer=setTimeout(()=>flush().catch(error=>{message.textContent=error.message;}),350);}
  async function flush(){clearTimeout(timer);if(changed===queuedRevision)return saved;const revision=changed,snapshot=JSON.parse(JSON.stringify(value));queuedRevision=revision;saved=saved.catch(()=>{}).then(()=>post('/draft',snapshot)).then(result=>{savedRevision=Math.max(savedRevision,revision);for(const item of active)if(item!==handle&&item.host.isConnected)item.update(snapshot);return result;}).catch(error=>{if(queuedRevision===revision)queuedRevision=savedRevision;throw error;});await saved;}
  function update(recipe){clearTimeout(timer);value=JSON.parse(JSON.stringify(recipe));changed++;savedRevision=queuedRevision=changed;clearReview();form.hidden=false;draw();}
  const handle={host,flush,update,storageReady(){storageButton?.remove();storageButton=null;if(!plan)message.textContent=label('storageReady','이력 저장소가 준비되었습니다. 생성 조건을 확인하세요.');}};active.add(handle);
  async function task(run){if(busy||destroyed||!host.isConnected)return;busy=true;host.querySelectorAll('input,select,textarea,button').forEach(n=>{n.disabled=true;});message.className='app-filter-message';message.textContent=label('working','처리 중…');try{await run();}catch(error){message.textContent=error.message;message.className='app-alert is-error';}finally{if(message.textContent===label('working','처리 중…'))message.textContent='';busy=false;host.querySelectorAll('input,select,textarea,button').forEach(n=>{n.disabled=false;});if(approval)approval.apply.disabled=!approval.check.checked;}}
  function field(parent,title,current,change,{type='text',choices=null}={}){
    const wrap=el('label',undefined,'app-field');wrap.append(el('span',title));const control=el(choices?'select':type==='textarea'?'textarea':'input',undefined,choices?'form-select':'form-control');
    if(choices){for(const [key,text] of choices)control.add(new Option(text,key));}else if(type!=='textarea')control.type=type;
    if(type==='textarea'){control.rows=3;control.maxLength=4000;}else if(type==='number')control.step='1';else control.maxLength=2000;
    control.setAttribute('aria-label',title);control.value=current??'';control.addEventListener(choices?'change':'input',()=>{change(type==='number'?(control.value===''?null:Number(control.value)):control.value);invalidate();});wrap.append(control);parent.append(wrap);return control;
  }
  function draw(openTable=-1){
    form.replaceChildren();const basics=el('div',undefined,'app-creation-grid');form.append(basics);
    basics.hidden=step!==1;
    for(const [key,title,type] of [['scenario',label('scenario','업무 상황'),'textarea'],['questions',label('questions','대표 질문'),'textarea'],['rules',label('rules','업무 규칙·예외'),'textarea'],['startDate',label('start','시작일'),'date'],['endDate',label('end','종료일'),'date'],['prefix',label('prefix','테이블 접두어'),'text'],['seed',label('seed','재현용 숫자 (seed)'),'number']])field(basics,title,value[key],v=>{value[key]=v;},{type});
    if(step===1)button(form,label('next','다음 · 테이블 구성'),()=>{if(['scenario','questions','rules','startDate','endDate','prefix','seed'].some(k=>value[k]===null||value[k]===undefined||String(value[k]).trim()===''))throw Error(label('missing','업무 상황·질문·규칙·기간·접두어·seed를 입력하세요.'));step=2;draw();},true);
    const tables=el('section',undefined,'app-section');tables.hidden=step!==2;tables.append(el('h3',label('tables','테이블 구성')),el('p',label('idHelp','ID 기본 키는 자동 생성됩니다. 참조는 앞에서 정의한 테이블의 ID를 사용합니다. 날짜는 하루 단위이며 선택 값은 순환 배치합니다. NULL·가중 분포·기존 테이블 추가 적재는 지원하지 않습니다.')));form.append(tables);
    (value.tables||[]).forEach((table,index)=>{
      const panel=el('details',undefined,'app-disclosure');panel.open=index===openTable;panel.append(el('summary',`${index+1}. ${table.name||label('table','테이블')} · ${table.rows||0} · ${(table.columns||[]).map(c=>c.name).join(', ')}`));tables.append(panel);
      const body=el('div',undefined,'app-disclosure-body app-form-sections');panel.append(body);
      field(body,label('tableBaseName','테이블 이름 (접두어 제외)'),table.name,v=>{table.name=v;});field(body,label('rows','행 수'),table.rows,v=>{table.rows=v;},{type:'number'});
      (table.columns||[]).forEach((col,columnIndex)=>{
        const group=el('div',undefined,'app-card app-module-card app-form-sections');body.append(group);field(group,label('column','컬럼 이름'),col.name,v=>{col.name=v;});
        const kind=field(group,label('kind','생성 방식'),col.kind,v=>{col.kind=v;draw(index);},{choices:['INTEGER','DECIMAL','TEXT','CHOICE','DATE','REFERENCE'].map(k=>[k,k])});kind.setAttribute('aria-label',label('kind','생성 방식')+' '+(col.name||columnIndex+1));
        if(['INTEGER','DECIMAL'].includes(col.kind))for(const k of ['minimum','maximum'])field(group,k==='minimum'?label('min','최솟값'):label('max','최댓값'),col[k],v=>{col[k]=v;},{type:'number'});
        if(['TEXT','CHOICE'].includes(col.kind))field(group,label('values','문자 접두어 또는 선택 값 (한 줄에 하나)'),(col.values||[]).join('\n'),v=>{col.values=v.split('\n').filter(Boolean);},{type:'textarea'});
        if(col.kind==='REFERENCE')field(group,label('reference','참조 테이블 이름'),col.reference,v=>{col.reference=v;});
        button(group,label('removeColumn','컬럼 제거'),()=>{table.columns.splice(columnIndex,1);invalidate();draw(index);});
      });
      const tableActions=el('div',undefined,'app-actions');body.append(tableActions);
      button(tableActions,label('addColumn','컬럼 추가'),()=>{if((table.columns||[]).length>=12)throw Error(label('columnLimit','컬럼은 12개까지 추가할 수 있습니다.'));(table.columns??=[]).push({name:'',kind:'TEXT',values:[]});invalidate();draw(index);});
      button(tableActions,label('removeTable','테이블 제거'),()=>{value.tables.splice(index,1);invalidate();draw();});
    });
    button(tables,label('addTable','테이블 추가'),()=>{if((value.tables||[]).length>=3)throw Error(label('tableLimit','테이블은 3개까지 추가할 수 있습니다.'));(value.tables??=[]).push({name:'',rows:100,columns:[]});invalidate();draw(value.tables.length-1);});
    if(step===2)button(form,label('back','이전 · 생성 조건'),()=>{step=1;draw();});
    previewButton.hidden=step!==2;
  }
  function checks(parent,items){const host=el('div');parent.append(host);renderQueryData(host,{columns:[label('tableName','테이블 이름'),label('expected','계획 행 수'),label('actual','실제 행 수'),label('match','실제 값 대조')],rows:items.map(item=>[item.table,item.expected,item.actual,item.matches?label('matched','전체 일치'):label('mismatch','불일치')].map(value=>({value:String(value)})))});}
  function nextProfile(parent,names){const query=new URLSearchParams();for(const name of names)query.append('table',name);link(parent,label('profiles','AI 프로필 설정으로 이동'),'/ai-profiles?'+query);}
  async function history(){const runs=await api('/history');result.replaceChildren(el('h3',label('history','생성 실행 이력')));if(!runs.length)result.append(el('p',label('empty','실행 기록이 없습니다.')));for(const run of runs){const record=view(result,`${run.at} · ${run.state} · ${run.payload.input?.prefix||''} · ${run.payload.question||run.id}`,run.payload);if(run.state==='SUCCEEDED'&&Array.isArray(run.payload.checks)){checks(record,run.payload.checks);nextProfile(record,run.payload.created||[]);}}message.textContent=label('historyLoaded','생성 실행 이력을 불러왔습니다.');}
  const previewButton=button(actions,label('preview','생성 코드·샘플 확인'),async()=>{
    await flush();
    if(destroyed||!host.isConnected)return;
    const revision=changed;
    const candidate=await post('/preview',value);
    if(revision!==changed||destroyed||!host.isConnected)return;
    plan=candidate;
    review.replaceChildren(el('h3',label('review','생성안 확인')),el('p',`${candidate.database} · ${candidate.owner}`));
    view(review,label('recipe','확정한 생성 조건'),candidate.input);view(review,label('samples','테이블별 샘플 (최대 5행)'),candidate.samples);
    const codes=detail(review,label('sql','실행 SQL · 데이터는 바인드 값으로 적재'));for(const sql of candidate.sql)codes.append(el('pre',sql,'app-preview-value'));
    review.append(el('p',label('ddl','DDL은 자동 커밋됩니다. 중간 실패 시 생성된 빈 테이블이 남을 수 있으며 자동 삭제·재시도하지 않습니다. 성공 검증은 생성안과 실제 값의 일치이며 업무 질문의 정답 검증은 별도입니다.')));
    const consent=el('label',undefined,'app-check-field'),check=el('input');check.type='checkbox';consent.append(check,el('span',label('consent','대상·생성 조건·SQL을 확인했으며 새 테이블 생성과 데이터 적재에 동의합니다.')));review.append(consent);
    const apply=button(review,label('apply','검토한 생성안 실행'),async()=>{
      if(!check.checked||plan!==candidate||!review.contains(check))throw Error(label('needConsent','생성안을 다시 확인하고 동의하세요.'));
      const token=plan.token;
      clearReview();
      let response;
      try{response=await post('/apply',{token,consent:true});}
      catch(error){form.hidden=false;step=2;draw();throw error;}
      if(destroyed||!host.isConnected)return;
      result.replaceChildren(el('h3',label('verified','생성·실제 값 대조 완료')));
      checks(result,response.checks);view(result,label('checks','검증 결과'),response);
      result.append(el('p',label('businessLimit','업무 질문의 정답·DDS 적용 여부는 아직 검증하지 않았습니다.')));
      nextProfile(result,response.created);
      message.textContent=label('saved','생성 결과를 DB 실행 이력에 저장했습니다.');
    },true);
    approval={check,apply};
    check.addEventListener('change',()=>{apply.disabled=busy||plan!==candidate||!check.checked;});
    button(review,label('edit','생성 조건·구성 수정'),()=>closePreview(2));
    button(review,t('workbench.cancel','취소'),()=>closePreview());
    form.hidden=true;previewButton.hidden=true;
    review.hidden=false;message.textContent=label('previewReady','생성안을 확인하세요. 아직 테이블을 만들지 않았습니다.');review.scrollIntoView({block:'nearest'});
  },true);
  previewButton.hidden=true;
  button(actions,label('history','생성 실행 이력'),history);
  async function init(){
    const initialRevision=changed;host.setAttribute('aria-busy','true');
    try{const state=await api('');if(!recipe&&state.draft&&initialRevision===changed)value=state.draft;draw();message.textContent=`${state.owner} · ${label('storage','이력 저장소')}: ${state.storage}`;
      if(state.storage!=='READY'){
        message.textContent=label('storageHelp','먼저 생성 요청과 결과를 보관할 공통 이력 저장소가 필요합니다. 아래에서 생성 SQL을 확인하고 준비하세요.');
        storageButton=button(actions,label('prepareStorage','이력 저장소 준비'),async()=>{const setup=await post('/storage-preview',{});review.replaceChildren(el('h3',label('prepareStorage','이력 저장소 준비')),el('pre',setup.sql,'app-preview-value'));const consent=el('label',undefined,'app-check-field'),check=el('input');check.type='checkbox';consent.append(check,el('span',label('storageConsent','내 스키마에 공통 이력 테이블을 생성하는 코드를 확인했습니다.')));review.append(consent);button(review,label('install','이력 저장소 생성'),async()=>{if(!check.checked)throw Error(label('needConsent','생성안을 다시 확인하고 동의하세요.'));await post('/storage',{token:setup.token,consent:true});for(const item of active)if(item.host.isConnected)item.storageReady();review.hidden=true;});review.hidden=false;});
      }
    }catch(error){form.hidden=true;actions.replaceChildren();message.textContent=error.message;message.className='app-alert is-error';link(actions,label('accounts','DB 계정·권한 안내'),'/db/accounts');}finally{host.setAttribute('aria-busy','false');}
  }
  init();return {flush,cancelPreview,destroy(){destroyed=true;clearReview();clearTimeout(timer);active.delete(handle);}};
}
if(typeof document!=='undefined')document.querySelectorAll('[data-synthetic-data]').forEach(host=>{
  const start=()=>mountSyntheticData(host,{csrf:document.querySelector('[data-demo-csrf]')}),optional=host.closest('[data-synthetic-local]');
  if(!optional){start();return;}
  if(globalThis.location?.hash==='#synthetic-local')optional.open=true;
  const open=()=>{if(optional.open){optional.removeEventListener('toggle',open);start();}};optional.addEventListener('toggle',open);open();
});
