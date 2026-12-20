import {t} from './i18n.mjs';
import {assistantApi,profileLabel} from './ai-assistant.mjs';
import {baselineRows,compareRetest,inspectBaseline,normalizeSql} from './business-baseline.mjs';
import {panelTools,retestCandidate} from './business-baseline-panel.mjs';
import {renderAggregationReview} from './aggregation-review.mjs';
import {drawProfileMetrics,reviewSql,versionLabel} from './profile-comparison.mjs';

const msg=(key,...args)=>t('baseline.'+key,key,...args);
const verdicts=new Set(['MATCH','MISMATCH']);
export function retestSummary(items){
  let compared=0,wrong=0,improved=0,regressed=0,remaining=0;
  for(const item of items){
    if(item.state==='waiting'||item.state==='running')remaining++;
    if(item.state!=='compared')continue;
    const [before,after]=item.result.sides.map(side=>side.verdict);
    if(!verdicts.has(before)||!verdicts.has(after))continue;
    compared++;
    if(before==='MISMATCH'){
      wrong++;
      if(after==='MATCH')improved++;
    }else if(after==='MISMATCH')regressed++;
  }
  return {compared,wrong,improved,regressed,remaining,excluded:items.length-compared-remaining,
    rate:wrong?Math.round(1000*improved/wrong)/10:null};
}

// Pick one saved execution per question, never the previous unexecuted SQL.
function candidates(detail,owner,name){
  const unique=new Map();
  for(const attempt of detail.attempts||[])unique.set(attempt.id,unique.has(attempt.id)?null:attempt);
  const versions=new Map();
  for(const attempt of unique.values()){
    const candidate=retestCandidate(detail.parent,attempt);
    if(!candidate||candidate.facts.profile.owner!==owner||candidate.facts.profile.profile!==name)continue;
    const key=candidate.facts.profile.value,stamp=Date.parse(attempt.capturedAt);
    if(!Number.isFinite(stamp))continue;
    if(!versions.has(key)||stamp>Date.parse(versions.get(key).attempt.capturedAt))versions.set(key,candidate);
  }
  return [...versions.values()].sort((a,b)=>Date.parse(b.attempt.capturedAt)-Date.parse(a.attempt.capturedAt));
}

export function batchSource(detail,owner,name,version){
  return candidates(detail,owner,name).find(row=>!version||row.facts.profile.value===version)??null;
}

const hasFilters=facts=>facts.filters!==JSON.stringify(['','',[]]);
const sameProfile=(profile,reference)=>profile?.selection?.owner===reference.owner&&
  profile.selection.name===reference.profile&&profile.version===reference.value;
const cancel=(post,token)=>post('cancel',{token});
class UnchangedVersion extends Error {}

async function runOne(item,{post,api,approve,stopped,dataset,baselineVersion},batch){
  const {parent,attempt,facts}=item.source;
  if(hasFilters(facts))return {state:'UNVERIFIED',reason:'filters'};
  if(baselineVersion&&(facts.terms.length||facts.revisionSide))return {state:'UNVERIFIED',reason:'contextChanged'};
  const archive=await api('/ai-executions/results/detail?'+new URLSearchParams({id:facts.archiveId}));
  const before={attempt,archive};
  const reference=inspectBaseline(parent,before,baselineRows(parent.expected));
  if(!verdicts.has(reference.verdict))return {state:'UNVERIFIED',reason:reference.reason};
  if(baselineVersion&&archive.conversationId)return {state:'UNVERIFIED',reason:'contextChanged'};
  if(stopped())return {state:'stopped'};
  // Only the question is input to generation. Never include the saved SQL, answer or rows.
  const prepared=await post('preview',{action:'SQL',question:parent.question,useOntology:false,evidenceHash:null,glossary:null});
  const preview=prepared?.preview;
  if(!preview?.token)throw Error(msg('stale'));
  const version=preview.profile?.version;
  const wanted=baselineVersion?{...facts.profile,value:batch.pair?.after??version}:facts.profile;
  if(stopped()||typeof preview.source!=='string'||!preview.source.trim()||prepared.action!=='SQL'||
      prepared.question!==parent.question||!sameProfile(preview.profile,wanted)||
      (baselineVersion&&(!/^[a-f0-9]{64}$/.test(version)||version===baselineVersion||
        prepared.confirmation||prepared.glossary||prepared.evidence))){
    await cancel(post,preview.token);
    if(baselineVersion&&!stopped()){
      if(!batch.pair&&version===baselineVersion&&sameProfile(preview.profile,facts.profile))
        throw new UnchangedVersion(msg('unchanged'));
      throw Error(msg('version'));
    }
    return stopped()?{state:'stopped'}:{state:'UNVERIFIED',reason:'version'};
  }
  if(baselineVersion){
    // Pin the first reviewed destination for the entire batch, even if a question is skipped.
    batch.pair??=Object.freeze({owner:wanted.owner,profile:wanted.profile,before:baselineVersion,after:version});
    item.versionPair=batch.pair;
  }
  if(!await approve('generate',preview,item)||stopped()){
    await cancel(post,preview.token);
    return {state:'skipped'};
  }
  const outcome=await post('generate',{token:preview.token,consent:true});
  if(outcome.error)return {state:'failed',reason:'noSql'};
  if(!outcome.id||outcome.action!=='SQL'||outcome.question!==parent.question||!sameProfile(outcome.profile,wanted)
      ||outcome.id===facts.resultId)throw Error(msg('stale'));
  if(baselineVersion&&(outcome.confirmation||outcome.glossary||outcome.evidence||outcome.memory?.conversationId))
    return {state:'UNVERIFIED',reason:'contextChanged'};
  if(stopped())return {state:'stopped'};
  const execution=await post('execute/preview',{resultId:outcome.id});
  if(!execution?.token)throw Error(msg('stale'));
  if(stopped()||execution.resultId!==outcome.id||!execution.sql||execution.sql!==normalizeSql(outcome.text)||
      !/^[a-f0-9]{64}$/.test(execution.hash)){
    await cancel(post,execution.token);
    if(stopped())return {state:'stopped'};
    throw Error(msg('stale'));
  }
  if(!await approve('execute',execution,item,outcome,reference.observed.columns)||stopped()){
    await cancel(post,execution.token);
    return {state:'skipped'};
  }
  const current=await post('execute',{token:execution.token,consent:true});
  if(current.error)return {state:'failed',reason:'missing'};
  if(!execution.hash||execution.hash!==current.data?.hash||execution.sql!==current.data?.sql||
     current.resultId!==outcome.id||current.data?.searchId!==outcome.id)throw Error(msg('stale'));
  const result=compareRetest({parent,before,outcome,execution:current,expected:parent.expected,scopeConfirmed:true,dataset,versionPair:batch.pair});
  return {state:result.change==='UNVERIFIED'?'UNVERIFIED':'compared',result,sql:execution.sql,
    generated:[attempt.elapsedMillis,outcome.elapsedMillis],elapsed:[archive.elapsedMillis,current.elapsedMillis]};
}

export async function runRetests(items,options){
  if(!options.scopeConfirmed||!options.dataset?.trim()||!items.length||items.length>20||
      items.some(item=>!item.id||item.state==='running'||(item.state==='waiting'&&item.source?.parent.id!==item.id))||
      new Set(items.map(item=>item.id)).size!==items.length)throw Error(msg('scope'));
  const {changed,stopped}=options;
  const batch={};
  if(options.baselineVersion){
    const waiting=items.filter(item=>item.state==='waiting');
    const profile=waiting[0]?.source.facts.profile;
    if(!/^[a-f0-9]{64}$/.test(options.baselineVersion)||items.some(item=>item.versionPair||item.state==='compared')||
        waiting.some(({source:{facts}})=>facts.profile.value!==options.baselineVersion||
          facts.profile.owner!==profile.owner||facts.profile.profile!==profile.profile))throw Error(msg('version'));
  }
  let failure;
  for(const item of items){
    if(item.state!=='waiting')continue;
    if(failure||stopped()){item.state='stopped';continue;}
    item.state='running';changed(item);
    try{Object.assign(item,await runOne(item,options,batch));}
    catch(error){
      item.state='UNVERIFIED';
      failure=error;
    }
    changed(item);
  }
  changed();
  if(failure)throw failure;
}

// Each prompt and each SQL statement uses a fresh, unchecked consent dialog.
function approval(get,step,value,item,outcome,columns,stop){
  const prefix=step==='execute'?'execution-':'';
  const dialog=get(prefix+'dialog'),check=get(prefix+'consent'),run=get(prefix+'run'),close=get(prefix+'close');
  const halt=dialog.ownerDocument.createElement('button');
  halt.type='button';halt.className='btn app-btn app-btn-quiet';halt.textContent=msg('batchStop');
  halt.dataset.batchDialogStop='';run.after(halt);
  close.textContent=msg('batchSkip');
  if(step==='execute'){
    get('execution-sql').textContent=value.sql;
    const checks=dialog.ownerDocument.createElement('section');
    checks.dataset.batchChecks='';
    dialog.querySelector('[data-batch-checks]')?.remove();
    get('execution-sql').after(checks);
    renderAggregationReview(checks,value,outcome);
    let question=dialog.querySelector('[data-batch-input]');
    if(!question){
      question=dialog.ownerDocument.createElement('strong');question.dataset.batchInput='';
      get('execution-sql').before(question);
    }
    question.textContent=item.source.parent.question+' · '+msg('before')+' · '+columns.join(' / ');
  }else{
    get('preview-meta').textContent=[item.source.attempt.profile,value.profile.provider,value.profile.model,
      item.versionPair&&versionLabel(item.versionPair)].filter(Boolean).join(' · ');
    get('prompt').textContent=value.source;
  }
  check.checked=false;run.disabled=true;
  return new Promise(resolve=>{
    const controller=new AbortController(),options={signal:controller.signal};
    const finish=accepted=>{
      controller.abort();halt.remove();check.checked=false;run.disabled=true;dialog.close();resolve(accepted);
    };
    check.addEventListener('change',()=>{run.disabled=!check.checked;},options);
    run.addEventListener('click',()=>{
      if(check.checked&&!run.disabled)finish(get(step==='execute'?'execution-sql':'prompt').textContent===(step==='execute'?value.sql:value.source));
    },options);
    close.addEventListener('click',()=>finish(false),options);
    halt.addEventListener('click',()=>{stop();finish(false);},options);
    dialog.addEventListener('cancel',event=>{event.preventDefault();stop();finish(false);},options);
    dialog.showModal();
  });
}

export async function mountBatchRetest(root,get,ids,post,api=assistantApi){
  const ui=panelTools(root.ownerDocument);
  const {node,field,button,table,display}=ui;
  const panel=node('section',undefined,'app-card app-test-card');
  panel.dataset.batchTrials='';
  const profile=get('profile'),status=node('p','','app-filter-message');
  status.setAttribute('role','status');
  for(const child of root.children){
    if(child!==get('progress')&&child.tagName!=='DIALOG'&&!child.classList.contains('app-page-heading'))child.hidden=true;
  }
  const back=node('a',t('problemQuestion.title','문제 질문'),'app-link');
  back.href='/ai-test/problems';
  const dataset=node('input',undefined,'form-control');dataset.maxLength=160;
  const baseline=node('select',undefined,'form-select'),metrics=node('section');
  baseline.dataset.batchVersion='';metrics.dataset.batchMetrics='';
  const hint=node('p',msg('compareHint'),'app-filter-message');
  const check=node('input');check.type='checkbox';
  const scope=node('label',undefined,'workbench-check');scope.append(check,node('span',msg('confirm')));
  const summary=node('p',undefined,'app-filter-message'),list=node('section');
  summary.dataset.batchSummary='';summary.setAttribute('role','status');
  const items=ids.map(id=>({id,state:'waiting'}));
  let owner='',selected='',locked=true,started=false,stop=false;
  const start=button('batchStart',run),halt=button('batchStop',()=>{stop=true;controls();});
  start.dataset.batchStart='';halt.dataset.batchStop='';
  const actions=node('div',undefined,'workbench-actions');actions.append(start,halt,back);
  panel.append(node('h2',msg('batchTitle')),node('p',msg('batchHelp'),'app-filter-message'),
    field('batchProfile',profile),field('versionChoice',baseline),hint,field('dataset',dataset),scope,actions,status,summary,metrics,list);
  root.append(panel);
  function controls(){
    profile.disabled=dataset.disabled=locked||started;
    baseline.disabled=locked||started||!selected||baseline.options.length<2;
    hint.hidden=!baseline.value;
    check.disabled=locked||started||!dataset.value.trim()||!selected;
    start.disabled=check.disabled||!check.checked||!items.some(item=>item.state==='waiting');
    halt.disabled=!started||!locked||stop;
  }
  function updateMetrics(){
    metrics.replaceChildren();
    if(baseline.value)drawProfileMetrics(ui,metrics,items);
  }
  function draw(){
    const counts=retestSummary(items);
    summary.textContent=msg('batchTotals',counts.compared,items.length,counts.rate===null?'—':counts.rate+'%',
      counts.improved,counts.wrong,counts.regressed,counts.excluded,counts.remaining);
    updateMetrics();list.replaceChildren();
    table(list,[msg('batchQuestion'),msg('before'),msg('after'),msg('change')],items.map(item=>{
      const title=item.detail?.parent?.question||item.id;
      const disclosure=node('details');
      disclosure.append(node('summary',title));
      if(item.source){
        const {attempt,parent}=item.source;
        disclosure.append(node('p',attempt.profile+' · '+new Date(attempt.capturedAt).toLocaleString()),
          node('strong',msg('expected')),node('pre',parent.expected,'app-preview-value'),
          node('strong',msg('before')),node('pre',attempt.sql,'app-preview-value'));
      }
      if(item.sql)disclosure.append(node('strong',msg('after')),node('pre',item.sql,'app-preview-value'));
      if(item.result)display(disclosure,item.result);
      if(!locked&&item.versionPair&&item.state==='compared')reviewSql(ui,disclosure,item,updateMetrics);
      const state=item.state==='compared'?item.result.change:item.state;
      const notes=[msg(state),item.reason&&msg(item.reason)].filter(Boolean).join(' · ');
      const badge=node('span',notes,state==='regressed'||state==='failed'?'text-danger':state==='improved'?'text-success':'');
      return [disclosure,...(item.result?.sides.map(side=>msg(side.verdict))??['—','—']),badge];
    }));
    controls();
  }
  function refreshVersions(){
    const versions=new Map();
    for(const item of items){
      if(!item.detail)continue;
      for(const {facts,attempt} of candidates(item.detail,owner,selected)){
        const {value}=facts.profile;
        const group=versions.get(value)??{last:-Infinity,count:0};
        group.last=Math.max(group.last,Date.parse(attempt.capturedAt));group.count++;
        versions.set(value,group);
      }
    }
    baseline.replaceChildren(new Option(msg('sameVersion'),''));
    for(const [value,group] of [...versions].sort((a,b)=>b[1].last-a[1].last)){
      const option=new Option(msg('compareVersion',new Date(group.last).toLocaleString(),value.slice(0,12),group.count),value);
      option.title=value;baseline.append(option);
    }
    choose();
  }
  function choose(){
    check.checked=false;
    for(const item of items){
      item.source=item.detail&&batchSource(item.detail,owner,selected,baseline.value);
      item.reason=!item.detail?'unavailable':!item.source?(baseline.value?'versionMissing':'batchMissing'):!baselineRows(item.source.parent.expected)?'baseline':
        baseline.value&&(item.source.facts.terms.length||item.source.facts.revisionSide)?'contextChanged':
        hasFilters(item.source.facts)?'filters':'';
      item.state=item.reason?'UNVERIFIED':'waiting';
    }
    draw();
  }
  dataset.addEventListener('input',()=>{check.checked=false;controls();});
  baseline.addEventListener('change',choose);
  check.addEventListener('change',controls);
  profile.addEventListener('change',async()=>{
    if(locked||started)return;
    locked=true;controls();status.textContent='';
    try{await post('selection',{name:profile.value});selected=profile.value;}
    catch(error){profile.value=selected;status.textContent=error.message;}
    finally{locked=false;refreshVersions();}
  });
  async function run(){
    if(start.disabled||locked||started||!check.checked)return;
    locked=true;started=true;controls();status.textContent='';
    try{
      await runRetests(items,{api,post,baselineVersion:baseline.value,dataset:dataset.value,scopeConfirmed:check.checked,stopped:()=>stop,changed:draw,
        approve:(step,value,item,outcome,columns)=>approval(get,step,value,item,outcome,columns,()=>{stop=true;})});
      status.textContent=msg(stop?'stopped':'batchDone');
    }catch(error){
      if(error instanceof UnchangedVersion){
        // The first preview was cancelled without a model call. Let the user choose another baseline.
        started=false;refreshVersions();status.textContent=error.message;
      }else{status.textContent=error.message+' '+msg('batchHalted');status.className='app-alert';}
    }
    finally{locked=false;draw();}
  }
  controls();status.textContent=msg('loading');
  try{
    if(!ids.length||ids.length>20||ids.some(id=>!id)||new Set(ids).size!==ids.length)throw Error(msg('link'));
    const options=await api('/ai-test/options?refresh=false');
    if(options.running)throw Error(t('aitest.busy','요청 처리 중입니다.'));
    owner=options.owner;selected=options.selected?.name||'';
    profile.replaceChildren(new Option(t('assistant.select','프로필 선택'),''));
    for(const value of options.profiles)profile.append(new Option(profileLabel(value),value.name));
    profile.value=selected;selected=profile.value;
    for(const item of items){
      try{
        const detail=await api('/ai-test/problems/detail?'+new URLSearchParams({id:item.id}));
        if(detail?.parent?.id===item.id)item.detail=detail;
      }catch(error){if(error.status===401)throw error;}
    }
    locked=false;status.textContent='';refreshVersions();
  }catch(error){status.textContent=error.message;status.className='app-alert';}
}
