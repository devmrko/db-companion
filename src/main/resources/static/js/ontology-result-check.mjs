import {t} from './i18n.mjs';
import {attemptFacts,baselineRows,compareRows} from './business-baseline.mjs';
import {assistantApi,assistantPost} from './ai-assistant.mjs';

const msg=key=>t('baseline.'+key,key);

const label=key=>t('ontology.query.pair.'+key,key);

export function matchesRevision({draft,result,search,schema},receipt,detail,snapshot){
  const attempts=detail?.attempts;
  if(!receipt?.id||!receipt.archiveId||!snapshot?.data||detail?.parent?.id!==receipt.id||
      detail.parent.question!==search.question||snapshot.question!==search.question||
      snapshot.id!==receipt.archiveId||snapshot.schema!==schema||!Array.isArray(attempts))return false;
  const bySide=side=>attempts.filter(item=>item.parentId===receipt.id&&attemptFacts(item).revisionSide===side);
  const before=bySide('BEFORE'),after=bySide('AFTER');
  if(before.length!==1||after.length!==1||before[0].sql!==draft.previousSql||after[0].sql!==draft.sql||
      attemptFacts(before[0]).archiveId||[before[0],after[0]].some(x=>x.input!==search.question||x.profile!==draft.profile))return false;
  const facts=attemptFacts(after[0]),data=snapshot.data;
  return facts.archiveId===snapshot.id&&!!facts.resultId&&snapshot.resultId===facts.resultId&&data.searchId===facts.resultId&&
    schema+'.'+snapshot.profile===draft.profile&&data.actor===schema&&data.actor===result.actor&&data.executedAt===result.executedAt&&
    data.sql===result.sql&&data.hash===result.hash&&data.truncated===result.truncated&&
    JSON.stringify(data.columns)===JSON.stringify(result.columns)&&JSON.stringify(data.rows)===JSON.stringify(result.rows);
}

// Comparison is local. Saving the expected values and the fetched rows needs separate consent.
export function attachResultCheck(host,context,{work,guard,csrf,current}){
  const {result,draft,search}=context;
  function add(parent,tag,text='',style=''){
    const el=host.ownerDocument.createElement(tag);
    el.className=style;el.textContent=text;parent.append(el);
    return el;
  }
  const panel=add(host,'details','','border rounded p-3 mt-3');
  panel.dataset.oqResultCheck='';
  add(panel,'summary',label('title'));
  const field=add(panel,'label','','d-block mt-2');
  add(field,'span',msg('expected'));
  const expected=add(field,'textarea','','form-control workbench-code');
  expected.rows=3;expected.maxLength=32000;expected.autocomplete='off';
  expected.dataset.oqExpected='';
  add(panel,'p',msg('format'),'app-muted');
  const compare=add(panel,'button',msg('compare'),'btn app-btn app-btn-secondary');
  compare.type='button';compare.dataset.oqCompare='';
  const verdict=add(panel,'p');
  verdict.setAttribute('role','status');verdict.dataset.oqVerdict='';
  expected.addEventListener('input',()=>{verdict.textContent='';verdict.className='';});
  compare.addEventListener('click',()=>{
    const check=compareRows(baselineRows(expected.value),result);
    const state=['MATCH','MISMATCH'].includes(check)?msg(check):msg('UNVERIFIED')+' · '+msg(check);
    verdict.className=check==='MATCH'?'app-filter-message':'app-alert';
    verdict.textContent=msg('expected')+' · '+state;
  });
  const section=add(panel,'details','','mt-2');
  add(section,'summary',label('save'));
  add(section,'p',search.question,'text-break mt-2');
  const note=add(section,'label','','d-block');
  add(note,'span',t('problemQuestion.description','문제 설명'));
  const description=add(note,'textarea','','form-control');
  description.rows=2;description.maxLength=32000;description.dataset.oqDescription='';
  const choice=add(section,'label','','app-ontology-consent');
  const consent=add(choice,'input');consent.type='checkbox';consent.dataset.oqPairConsent='';
  add(choice,'span',label('consent'));
  const save=add(section,'button',label('save'),'btn app-btn app-btn-primary');
  save.type='button';save.dataset.oqSavePair='';
  const message=add(section,'p','','app-filter-message');
  message.setAttribute('role','status');message.dataset.oqPairStatus='';
  const links=add(section,'div','','d-flex gap-3');
  const link=(href,text)=>{const a=add(links,'a',text,'app-link');a.href=href;};
  let locked=false,finished=false;
  function controls(busy){
    locked=busy;
    const disabled=busy||finished;
    consent.disabled=disabled||!description.value.trim()||!expected.value.trim();
    save.disabled=consent.disabled||!consent.checked;
    description.disabled=disabled;
    expected.disabled=disabled;
  }
  function reset(){consent.checked=false;message.textContent='';controls(locked);}
  for(const input of [expected,description])input.addEventListener('input',reset);
  consent.addEventListener('change',()=>controls(locked));
  save.addEventListener('click',()=>{
    if(locked||finished||save.disabled||!consent.checked)return;
    work(async()=>{
      if(!current()||!consent.checked||finished)return;
      const payload={token:draft.token,description:description.value,expected:expected.value,consent:true};
      consent.checked=false;
      try{
        const receipt=await assistantApi('/ai-test/problems/ontology-revision',assistantPost(csrf,payload));
        finished=true;
        guard();if(!current())return;
        const id=encodeURIComponent(receipt.id),archive=encodeURIComponent(receipt.archiveId);
        link('/ai-test/problems?id='+id,t('problemQuestion.title','문제 질문'));
        link('/ai-executions/results?id='+archive,msg('archive'));
        const detail=await assistantApi('/ai-test/problems/detail?id='+id);
        guard();if(!current())return;
        const snapshot=await assistantApi('/ai-executions/results/detail?id='+archive);
        guard();if(!current())return;
        if(!matchesRevision(context,receipt,detail,snapshot))throw Error(msg('link'));
        message.textContent=msg('paired');
      }catch(ex){
        if(!current())return;
        if(finished)throw Error(label('unchecked'));
        if(!ex.status||ex.status>=500){
          finished=true;
          link('/ai-test/problems',t('problemQuestion.title','문제 질문'));
          throw Error(label('uncertain'));
        }
        throw ex;
      }
    },'pair-status');
  });
  controls(false);
  return {controls,remove:()=>panel.remove()};
}
