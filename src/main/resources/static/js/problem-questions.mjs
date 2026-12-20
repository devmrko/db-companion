import {redactDiagnostic} from './diagnostic-secrets.mjs';
export {redactDiagnostic};
import {assistantApi,assistantPost} from './ai-assistant.mjs';
import {t} from './i18n.mjs';
import './select-ai-batch.mjs';
import {mountProblemEvaluation} from './problem-evaluation.mjs';
import {mountRecovery} from './problem-recovery.mjs';
import {attemptFacts} from './business-baseline.mjs';
import {mountBusinessBaseline,retestSource} from './business-baseline-panel.mjs';

import {problemStatusLabel,problemStatusClass,problemStorageView} from './problem-status.mjs';
export {problemStatusLabel,problemStatusClass,problemStorageView};
const uiElement=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};


export const diagnosticMarkdown=(detail,include={question:true,sql:true,error:true,options:true,prompt:true,metadata:true,feedback:true})=>{
  const p=detail.parent, lines=[`# Select AI problem question`, '', `- Status: ${p.status}`, `- Created: ${p.createdAt}`, '', '## Question', redactDiagnostic(p.question), '', '## Problem description', redactDiagnostic(p.description), '', '## Expected behavior', redactDiagnostic(p.expected)];
  if(!include.question)lines.splice(4);if(include.sql&&p.expectedSql)lines.push('','## Expected SQL (user supplied)','```sql',redactDiagnostic(p.expectedSql),'```');
  for(const a of detail.attempts){
    lines.push('','## Attempt',`- Captured: ${a.capturedAt}`,`- Record source: ${a.snapshotKind||'not recorded'}`,`- Availability: ${a.availability||'not recorded'}`);
    if(include.options)lines.push('','### Profile and timing',redactDiagnostic(`Profile: ${a.profile||'not recorded'}\nModel: ${a.model||'not recorded'}\nElapsed (ms): ${a.elapsedMillis??'not recorded'}`));
    if(include.question){lines.push('','### Input',redactDiagnostic(a.input));if(a.conditions)lines.push('','### Confirmed conditions',redactDiagnostic(a.conditions));}
    if(include.sql&&a.sql)lines.push('','### SQL','```sql',redactDiagnostic(a.sql),'```');
    if(include.error&&a.error){lines.push('','### Error',redactDiagnostic(a.error));if(a.response)lines.push('','### Generation response (unverified)',redactDiagnostic(a.response));}
    for(const [enabled,title,snapshot,legacy] of [[include.options,'Options',a.optionSnapshot,a.options],[include.prompt,'Full PROMPT',a.promptSnapshot,a.prompt],[include.metadata,'Metadata',a.metadataSnapshot,a.metadata],[include.feedback,'Feedback',a.feedbackSnapshot,a.feedback]])if(enabled&&(snapshot||legacy)){lines.push('',`### ${title}`,`- Source/status: ${snapshot?.availability||a.availability||'not recorded'}`,`- Checked: ${snapshot?.checkedAt||'not recorded'}`,redactDiagnostic(snapshot?.value??legacy));}
  }
  return lines.join('\n')+'\n';
};
export const attemptObservation=(attempt,name)=>{
  const key={options:'optionSnapshot',prompt:'promptSnapshot',metadata:'metadataSnapshot',feedback:'feedbackSnapshot'}[name];
  const snapshot=key?attempt[key]:null;
  return {value:snapshot?.value??attempt[name]??'',availability:snapshot?.availability??(attempt[name]?'LEGACY':'NOT_RECORDED'),checkedAt:snapshot?.checkedAt??null};
};
export const clearSavedComparison=host=>{host.hidden=true;host.replaceChildren();};
export const exportDetail=(detail,ids)=>({...detail,attempts:detail.attempts.filter(attempt=>ids.includes(attempt.id))});

if(typeof document!=='undefined')document.querySelectorAll('[data-problem-questions]').forEach(root=>{
  const get=name=>root.querySelector(`[data-problem-${name}]`),csrf=get('csrf');let selected=null,storageReady=false,checkingStorage=false;
  mountProblemEvaluation(root,csrf);
  mountRecovery(root,csrf);
  mountBusinessBaseline(root);
  root.addEventListener('problem-reload',async event=>{try{const id=event.detail.id;if(selected?.parent.id!==id)return;renderDetail(await assistantApi('/ai-test/problems/detail?'+new URLSearchParams({id})));await list();}catch(ex){message(ex.message,true);}});
  const post=(path,data)=>assistantApi('/ai-test/problems'+path,assistantPost(csrf,data));
  const message=(value,error=false)=>{get('message').textContent=value;get('message').className=error?'app-alert is-error':'app-filter-message';};
  const field=name=>root.querySelector(`[data-attempt-${name}]`);
  function renderDetail(value){clearSavedComparison(get('comparison'));selected=value;const host=get('detail');host.hidden=false;host.replaceChildren();const heading=document.createElement('h3');heading.textContent=value.parent.question;host.append(heading);const editor=document.createElement('div'),status=document.createElement('select'),retained=document.createElement('input'),save=document.createElement('button');for(const name of ['RECEIVED','UNDER_REVIEW','REVIEWED','ON_HOLD'])status.append(new Option(problemStatusLabel(name),name));status.value=value.parent.status;retained.type='checkbox';retained.checked=value.parent.retained;save.type='button';save.className='btn app-btn app-btn-quiet';save.textContent=t('problemQuestion.saveState','상태·보존 저장');save.addEventListener('click',async()=>{try{const parent=await post('/update?id='+encodeURIComponent(value.parent.id),{status:status.value,retained:retained.checked,expectedUpdatedAt:value.parent.updatedAt});renderDetail({...value,parent});await list();}catch(ex){message(ex.message,true);}});editor.className='workbench-actions';status.className='form-select';status.setAttribute('aria-label',t('problemQuestion.status','상태'));const retainedLabel=uiElement('label',undefined,'workbench-check');retainedLabel.append(retained,document.createTextNode(t('problemQuestion.retained','보존')));const statusLabel=uiElement('label');statusLabel.append(status);editor.append(statusLabel,retainedLabel,save);host.append(heading,editor);
    if(value.attempts.some(item=>attemptFacts(item).revisionSide==='AFTER')){
      host.append(uiElement('strong',t('problemQuestion.description','문제 설명')),
        uiElement('p',value.parent.description,'text-break'),
        uiElement('strong',t('baseline.expected','기준값')),
        uiElement('pre',value.parent.expected,'app-preview-value'));
    }
    const meta=document.createElement('p');meta.className='app-filter-message';meta.textContent=t('workbench.attemptSummary','{0} · 실행 기록 {1}건',problemStatusLabel(value.parent.status),value.attempts.filter(a=>a.snapshotKind!=="MANUAL_RECOVERY").length);host.append(meta);for(const attempt of value.attempts.filter(a=>a.snapshotKind!=="MANUAL_RECOVERY")){const block=document.createElement('details'),summary=document.createElement('summary'),pick=document.createElement('input');pick.type='checkbox';pick.dataset.attemptId=attempt.id;pick.setAttribute('aria-label',t('problemQuestion.pickCompare','비교할 실행 기록 선택'));summary.append(pick,document.createTextNode(` ${new Date(attempt.capturedAt).toLocaleString()} · ${attempt.profile||t('problemQuestion.profileMissing','profile not recorded')}`));block.append(summary);
      const facts=attemptFacts(attempt);
      if(retestSource(value,attempt.id)){
        const run=uiElement('a',t('baseline.retest','이 질문 다시 시험'),'btn app-btn app-btn-secondary');
        run.href='/ai-test?'+new URLSearchParams({problem:value.parent.id,attempt:attempt.id});
        run.dataset.retestAttempt=attempt.id;
        block.append(run);
      }
      if(facts.revisionSide){
        const key=facts.revisionSide==='BEFORE'?'before':'after';
        summary.append(document.createTextNode(' · '+t('ontology.query.checks.'+key,key)));
        if(facts.revisionSide==='AFTER'&&facts.archiveId){
          const link=uiElement('a',t('baseline.archive','보관 결과 확인 ↗'),'app-link');
          link.href='/ai-executions/results?id='+encodeURIComponent(facts.archiveId);
          block.append(link);
        }
      }
      const pre=document.createElement('pre');pre.className='app-preview-value';const snapshot=name=>attemptObservation(attempt,name).value;const status=name=>{const v=attemptObservation(attempt,name);return `${v.availability} · ${v.checkedAt||t('problemQuestion.timeUnknown','조회 시각 미확인')}`;};pre.textContent=[attempt.input,attempt.conditions&&`confirmed conditions:\n${attempt.conditions}`,attempt.sql,attempt.error,...['options','prompt','metadata','feedback'].flatMap(name=>[`${name}: ${status(name)}`,snapshot(name)])].filter(Boolean).join('\n\n');block.append(pre);host.append(block);}field('parent').value=value.parent.id;get('attempt-card').hidden=false;get('actions').hidden=false;root.dispatchEvent(new CustomEvent('problem-detail',{detail:value}));}
  async function list(before=''){
    try{
      const page=await assistantApi('/ai-test/problems/list?'+new URLSearchParams({before}));
      const host=get('list');host.replaceChildren();
      if(!page.rows.length){
        host.append(uiElement('p',t('problemQuestion.empty','저장된 문제 질문이 없습니다.'),'workbench-empty'));
      }else{
        const table=uiElement('table',undefined,'workbench-table'),head=uiElement('thead'),headers=uiElement('tr');
        table.setAttribute('aria-label',t('problemQuestion.savedList','저장된 문제 질문'));
        for(const [key,fallback,cls]of [['workbench.pick','선택','workbench-pick'],['problemQuestion.status','상태',''],['problemQuestion.question','질문',''],['workbench.attempts','실행 기록','workbench-count']]){
          const th=uiElement('th',t(key,fallback),cls);th.scope='col';headers.append(th);
        }
        head.append(headers);table.append(head);const body=uiElement('tbody');
        for(const item of page.rows){
          const row=uiElement('tr'),pickCell=uiElement('td',undefined,'workbench-pick'),pick=uiElement('input');
          pick.type='checkbox';pick.dataset.batchParent=item.id;pick.dataset.batchQuestion=item.question;
          pick.setAttribute('aria-label',t('problemQuestion.batchPick','일괄 테스트 질문 선택: {0}',item.question));pickCell.append(pick);
          const statusCell=uiElement('td'),badge=uiElement('span',problemStatusLabel(item.status),'workbench-badge '+problemStatusClass(item.status));statusCell.append(badge);
          const questionCell=uiElement('td'),button=uiElement('button',item.question,'workbench-question-link');button.type='button';
          button.addEventListener('click',async()=>{
            try{renderDetail(await assistantApi('/ai-test/problems/detail?'+new URLSearchParams({id:item.id})));get('detail').scrollIntoView({block:'start'});}
            catch(ex){message(ex.message,true);}
          });
          questionCell.append(button);row.append(pickCell,statusCell,questionCell,uiElement('td',String(item.attempts),'workbench-count'));body.append(row);
        }
        table.append(body);host.append(table);
      }
      if(page.next){
        const footer=uiElement('div',undefined,'app-pagination'),more=uiElement('button',t('problemQuestion.more','더 보기'),'btn app-btn app-btn-secondary');
        more.type='button';more.addEventListener('click',()=>list(page.next));footer.append(more);host.append(footer);
      }
      root.dispatchEvent(new Event('problem-list-rendered'));
    }catch(ex){message(ex.message,true);}
  }
  async function status(){
    if(checkingStorage)return;checkingStorage=true;storageReady=false;get('save').disabled=true;get('storage-refresh').disabled=true;
    get('storage').textContent=t('problemQuestion.storageChecking','문제 질문 저장소 확인 중…');get('storage-setup').hidden=true;get('storage-guide').hidden=true;
    root.querySelector('[data-batch-panel]').hidden=true;get('batch-link').hidden=true;
    selected=null;root.dispatchEvent(new CustomEvent('problem-detail',{detail:null}));get('detail').hidden=true;get('attempt-card').hidden=true;get('actions').hidden=true;clearSavedComparison(get('comparison'));get('list').replaceChildren();message('');
    root.dispatchEvent(new Event('problem-list-rendered'));
    try{
      const data=await assistantApi('/ai-test/problems/status'),view=problemStorageView(data.storage);
      get('storage').textContent=view.message;get('storage-setup').hidden=!view.canSetup;get('storage-guide').hidden=!view.canSetup;
      storageReady=view.ready;get('save').disabled=!storageReady;root.querySelector('[data-batch-panel]').hidden=!storageReady;get('batch-link').hidden=!storageReady;
      if(storageReady)await list();
      else get('list').append(uiElement('p',view.message,'workbench-empty'));
    }catch(ex){get('storage').textContent=ex.message;get('list').append(uiElement('p',ex.message,'workbench-empty'));}
    finally{checkingStorage=false;get('storage-refresh').disabled=false;}
  }
  get('storage-refresh').addEventListener('click',status);
  get('create').addEventListener('submit',async event=>{event.preventDefault();if(!storageReady)return;const question=get('question').value,description=get('description').value,expected=get('expected').value;if(!question.trim()||!description.trim()||!expected.trim())return;try{const result=await post('',{question,description,expected,expectedSql:get('expected-sql').value,status:get('status').value});message(t('problemQuestion.created','저장했습니다: {0}',result.id));event.target.reset();await list();}catch(ex){message(ex.message,true);}});
  get('attempt').addEventListener('submit',async event=>{event.preventDefault();if(!selected||!field('input').value.trim())return;try{await post('/attempt',{parentId:selected.parent.id,input:field('input').value,conditions:field('conditions').value,response:field('response').value,sql:field('sql').value,error:field('error').value,profile:'',model:'',options:'',prompt:'',metadata:field('metadata').value,feedback:'',snapshotKind:'USER_SELECTED',availability:'CAPTURED',elapsedMillis:0});message(t('problemQuestion.attemptSaved','실행 기록을 저장했습니다.'));event.target.reset();renderDetail(await assistantApi('/ai-test/problems/detail?'+new URLSearchParams({id:selected.parent.id})));await list();}catch(ex){message(ex.message,true);}});
  const exportDialog=get('export-dialog'),exportFields=['question','sql','error','options','prompt','metadata','feedback'];
  const exportOptions=()=>Object.fromEntries(exportFields.map(name=>[name,get(`export-${name}`).checked]));
  let exporting=null;const refreshExport=()=>{if(exporting)get('export-preview').value=redactDiagnostic(diagnosticMarkdown(exporting,exportOptions()));};
  get('export').addEventListener('click',()=>{if(!selected)return;const ids=[...get('detail').querySelectorAll('[data-attempt-id]:checked')].map(node=>node.dataset.attemptId);if(!ids.length){message(t('problemQuestion.exportSelect','내보낼 실행 기록을 선택해 주세요.'),true);return;}exporting=exportDetail(selected,ids);refreshExport();exportDialog.showModal();});
  for(const name of exportFields)get(`export-${name}`).addEventListener('change',refreshExport);
  get('export-close').addEventListener('click',()=>exportDialog.close());
  get('export-download').addEventListener('click',()=>{if(!selected)return;const safe=redactDiagnostic(get('export-preview').value),blob=new Blob([safe],{type:'text/markdown;charset=utf-8'}),link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=`select-ai-problem-${selected.parent.id}.md`;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),0);});
  get('compare').addEventListener('click',async()=>{if(!selected)return;const ids=[...get('detail').querySelectorAll('[data-attempt-id]:checked')].map(node=>node.dataset.attemptId);if(ids.length!==2){message(t('problemQuestion.compareSelect','비교할 실행 기록 두 건을 선택해 주세요.'),true);return;}try{const parentId=selected.parent.id;const result=await post('/compare',{parentId,leftId:ids[0],rightId:ids[1]}),host=get('comparison');if(selected?.parent.id!==parentId)return;host.hidden=false;host.textContent=JSON.stringify(result,null,2);}catch(ex){message(ex.message,true);}});
  get('delete').addEventListener('click',async()=>{if(!selected)return;try{const preview=await post('/delete-preview',{ids:[selected.parent.id],confirmed:false,records:0,attempts:0,fingerprint:''});if(!confirm(`문제 ${preview.records}건과 실행 기록 ${preview.attempts}건, 평가 ${preview.evaluations??0}건을 삭제하시겠습니까?`))return;await post('/delete',{ids:preview.ids,confirmed:true,records:preview.records,attempts:preview.attempts,fingerprint:preview.fingerprint});selected=null;root.dispatchEvent(new CustomEvent('problem-detail',{detail:null}));clearSavedComparison(get('comparison'));get('detail').hidden=true;get('attempt-card').hidden=true;get('actions').hidden=true;message('선택 자료를 삭제했습니다.');await list();}catch(ex){message(ex.message,true);}});
  status().then(async()=>{
    const id=new URLSearchParams(location.search).get('id');
    if(!storageReady||!id||selected)return;
    try{
      const value=await assistantApi('/ai-test/problems/detail?'+new URLSearchParams({id}));
      if(storageReady&&!selected&&value.parent.id===id){
        renderDetail(value);get('detail').scrollIntoView({block:'start'});
      }
    }catch(ex){message(ex.message,true);}
  });
});
