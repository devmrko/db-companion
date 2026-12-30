import {t} from './i18n.mjs';
import {assistantApi} from './ai-assistant.mjs';
import {recoveryChoices} from './problem-recovery.mjs';
import {describeAccess,accessIssue} from './access-comparison.mjs';
import {mountCriteria} from './access-criteria.mjs';
import {attemptFacts,compareBusiness,compareClientSummaries,compareRetest} from './business-baseline.mjs';

const msg=key=>t('baseline.'+key,key);
const access=key=>t('accessCheck.'+key,key);
const stamp=value=>Number.isFinite(Date.parse(value))?new Date(value).toLocaleString():'—';
const matrix=rows=>rows?.map(row=>row.map(v=>v===null?'NULL':v).join('  ·  ')).join('\n')||'—';

export function panelTools(doc){
  function node(tag,value,style){
    const el=doc.createElement(tag);
    if(value!==undefined)el.textContent=value;
    if(style)el.className=style;
    return el;
  }
  function field(name,control){
    const label=node('label');label.append(node('span',msg(name)),control);return label;
  }
  function button(key,action){
    const b=node('button',msg(key),'btn app-btn app-btn-secondary');
    b.type='button';b.addEventListener('click',action);return b;
  }
  function option(label,value){
    const el=node('option',label);el.value=value;return el;
  }
  function table(host,headers,rows){
    const wrap=node('div',undefined,'table-responsive');
    const table=node('table',undefined,'app-table'),head=node('thead'),body=node('tbody'),line=node('tr');
    for(const value of headers)line.append(node('th',value));
    head.append(line);
    for(const values of rows){
      const row=node('tr');
      values.forEach((value,i)=>{
        const cell=node(i===0?'th':'td');
        if(typeof value==='string')cell.textContent=value;else cell.append(value);
        row.append(cell);
      });
      body.append(row);
    }
    table.append(head,body);wrap.append(table);host.append(wrap);
  }
  function display(output,result){
    const [a,b]=result.sides;
    output.append(node('h3',msg('change')+' · '+msg(result.change)));
    if(result.reason)output.append(node('p',msg(result.reason),'app-filter-message'));
    const cell=v=>node('pre',v,'app-preview-value');
    const observed=s=>s.observed?cell(s.observed.columns.join(' · ')+'\n'+matrix(s.observed.rows)):'—';
    const verdict=s=>[msg(s.verdict),s.reason&&msg(s.reason)].filter(Boolean).join(' · ');
    table(output,[msg('expected'),msg('before'),msg('after')],[
      [cell(matrix(result.baseline)),observed(a),observed(b)],
      [msg('generation'),msg(a.facts.generation),msg(b.facts.generation)],
      [msg('execution'),msg(a.execution),msg(b.execution)],
      [msg('account'),a.actor||'—',b.actor||'—'],
      [msg('business'),verdict(a),verdict(b)]
    ]);
  }
  return {node,field,button,option,table,display};
}

export function retestSource(detail,attemptId){
  const matches=detail?.attempts?.filter(item=>item.id===attemptId);
  return matches?.length===1?retestCandidate(detail.parent,matches[0]):null;
}

export function retestCandidate(parent,attempt){
  if(!parent?.id||!parent.question||!attempt?.id)return null;
  const facts=attemptFacts(attempt);
  if(attempt.parentId!==parent.id||attempt.input!==parent.question||facts.generation!=='generated'||
      !facts.valid||!facts.archiveId||facts.revisionSide==='BEFORE')return null;
  return {parent,attempt,facts};
}

// Rehydrate only the part of a saved confirmation that this form can round-trip.
// Unknown keys must not silently become different user-approved filters.
export function savedConditions(attempt){
  let saved;
  try{saved=JSON.parse(attempt.conditions);}catch{return null;}
  const {confirmationQuestion:question,confirmationAnswer:answer,conditions}=saved??{};
  const valid=(s,max)=>typeof s==='string'&&s.length<=max&&s===s.trim()&&!s.includes('\0');
  if(!valid(question,1000)||!valid(answer,4000)||!!question!==!!answer||
      !Array.isArray(conditions)||conditions.length>4||(!question&&!conditions.length))return null;
  const fixed={},free=[];
  for(const item of conditions){
    const {key,value}=item??{};
    if(!value||!valid(value,1000)||/[\r\n]/.test(value))return null;
    if(key==='free-'+(free.length+1))free.push(value);
    else if(['period','aggregation','scope','ordering'].includes(key)&&!Object.hasOwn(fixed,key))fixed[key]=value;
    else return null;
  }
  const lines=free.join('\n');
  return lines.length<=4000?{question,answer,fixed,free:lines}:null;
}

export function mountRetest(root,get,params,api=assistantApi,openConditions){
  const id=params.get('problem'),attemptId=params.get('attempt');
  if(!id&&!attemptId)return null;
  const {node,field,button,display}=panelTools(root.ownerDocument);
  const header=node('section',undefined,'app-inspection');
  const status=node('p',msg('loading'),'app-filter-message');
  status.setAttribute('role','status');
  const back=node('a',t('problemQuestion.title','문제 질문'),'app-link');
  back.href='/ai-test/problems?'+new URLSearchParams({id});
  header.append(node('h3',msg('retest')),status,back);
  get('profile').after(header);
  let source=null,refreshPanel=null,stored=null;
  const reuse=button('reuseConditions',()=>{
    if(!reuse.disabled&&stored&&matches()&&!get('condition-open').disabled)openConditions(stored);
  });
  reuse.hidden=true;
  header.append(reuse);
  const matches=()=>!!source&&get('question').value===source.parent.question&&
    get('profile').value===source.facts.profile.profile;
  function sync(busy){
    reuse.hidden=!stored||!matches();
    reuse.disabled=busy||reuse.hidden||get('condition-open').disabled;
    if(source){
      const setup=[source.attempt.profile,stamp(source.attempt.capturedAt),msg('retestHelp')];
      if(!matches())setup.push(msg('retestChanged'));
      status.textContent=setup.join(' · ');
      status.className=matches()?'app-filter-message':'app-alert';
    }
    refreshPanel?.(busy);
  }
  async function load(owner){
    source=null;stored=null;refreshPanel=null;reuse.hidden=true;
    try{
      if(!id||!attemptId)throw Error(msg('link'));
      const detail=await api('/ai-test/problems/detail?'+new URLSearchParams({id}));
      const selected=retestSource(detail,attemptId);
      if(!selected||selected.parent.id!==id)throw Error(msg('link'));
      if(selected.facts.profile.owner!==owner)throw Error(msg('actor'));
      source=selected;
      if(openConditions)stored=savedConditions(selected.attempt);
      get('question').value=source.parent.question;
    }catch(error){
      get('question').value='';status.className='app-alert';status.textContent=error.message;
    }
  }
  function show(host,outcome,execution){
    refreshPanel=null;
    if(!source||!matches()||!execution?.data||execution.resultId!==outcome?.id||
        outcome.question!==source.parent.question||outcome.action!=='SQL'||outcome.error)return;
    const {parent,attempt,facts}=source;
    const panel=node('section',undefined,'app-inspection');
    panel.dataset.retestComparison='';
    const baseline=node('textarea',undefined,'form-control workbench-code');
    baseline.rows=3;baseline.maxLength=32000;baseline.value=parent.expected||'';
    const dataset=node('input',undefined,'form-control');dataset.maxLength=160;
    const confirm=node('input');confirm.type='checkbox';
    const scope=node('label',undefined,'workbench-check');scope.append(confirm,node('span',msg('confirm')));
    const output=node('section'),note=node('p',undefined,'app-filter-message');
    note.setAttribute('role','status');
    let ticket=0,pending=false,loading=false;
    const compare=button('compare',async()=>{
      if(compare.disabled||!matches()||loading)return;
      const request=++ticket;
      output.replaceChildren();note.textContent=msg('loading');loading=true;controls();
      try{
        const archive=await api('/ai-executions/results/detail?'+new URLSearchParams({id:facts.archiveId}));
        if(!panel.isConnected||request!==ticket||!matches())return;
        const result=compareRetest({parent,before:{attempt,archive},outcome,execution,
          expected:baseline.value,dataset:dataset.value,scopeConfirmed:confirm.checked});
        note.textContent='';display(output,result);
      }catch{
        if(request===ticket&&panel.isConnected)note.textContent=msg('unavailable');
      }finally{loading=false;controls();}
    });
    function controls(){
      compare.disabled=pending||loading||!matches()||!confirm.checked||!dataset.value.trim()||!baseline.value.trim();
    }
    function clear(){
      ticket++;output.replaceChildren();note.textContent='';confirm.checked=false;controls();
    }
    for(const input of [baseline,dataset])input.addEventListener('input',clear);
    confirm.addEventListener('change',()=>{ticket++;output.replaceChildren();note.textContent='';controls();});
    refreshPanel=busy=>{
      pending=busy;
      panel.hidden=!matches();
      if(panel.hidden)clear();
      controls();
    };
    panel.append(node('h3',msg('retestCompare')),node('p',msg('expectation')+' · '+parent.expected,'text-break'),
      field('expected',baseline),node('p',msg('format'),'app-filter-message'),
      field('dataset',dataset),scope,compare,note,output);
    host.append(panel);controls();
  }
  return {load,sync,show,matches,parent:()=>matches()?source.parent:null};
}

export function mountBusinessBaseline(root,api=assistantApi){
  const {node,field,button,option,table,display}=panelTools(root.ownerDocument);
  const panel=node('details',undefined,'app-disclosure');panel.hidden=true;
  root.querySelector('[data-problem-detail]').after(panel);
  let revision=0;
  root.addEventListener('problem-detail',event=>{
    const detail=event.detail,session=++revision;
    panel.open=false;panel.replaceChildren();panel.hidden=!detail;
    if(!detail)return;
    const current=()=>session===revision&&panel.isConnected;
    const {parent}=detail,attempts=recoveryChoices(detail);
    const output=node('section'),status=node('p',undefined,'app-filter-message');
    status.setAttribute('role','status');
    const baseline=node('textarea',undefined,'form-control workbench-code');
    baseline.rows=3;baseline.maxLength=32000;
    baseline.value=/\t|^-?\d+(?:\.\d+)?$/.test(parent.expected)?parent.expected:'';
    const dataset=node('input',undefined,'form-control');dataset.maxLength=160;
    const versions=node('input');versions.type='checkbox';
    versions.setAttribute('data-archive-versions','');
    const mode=node('label',undefined,'workbench-check');mode.append(versions,node('span',msg('archiveVersions')));
    const hint=node('p',msg('archiveHint'),'app-filter-message');hint.hidden=true;
    const confirm=node('input');confirm.type='checkbox';
    const scope=node('label',undefined,'workbench-check');scope.append(confirm,node('span',msg('confirm')));
    const sides=node('div',undefined,'workbench-form');
    let request=0;
    function reset(){request++;output.replaceChildren();status.textContent='';}
    function changed(){reset();confirm.checked=false;}
    versions.addEventListener('change',()=>{hint.hidden=!versions.checked;changed();});
    baseline.addEventListener('input',changed);dataset.addEventListener('input',changed);confirm.addEventListener('change',reset);
    function side(title){
      const box=node('section'),select=node('select',undefined,'form-select'),info=node('p',undefined,'app-filter-message');
      const link=node('a',msg('archive'),'app-inline-link');
      link.target='_blank';link.rel='noopener';link.hidden=true;
      select.append(option(msg('choose'),''));
      for(const attempt of attempts){
        const facts=attemptFacts(attempt);
        select.append(option([stamp(attempt.capturedAt),attempt.profile,facts.valid&&facts.profile.value.slice(0,12),
          msg(facts.generation),attempt.id.slice(0,8)].filter(Boolean).join(' · '),attempt.id));
      }
      const selected=()=>{
        const matches=attempts.filter(a=>a.id===select.value);
        return matches.length===1?matches[0]:null;
      };
      select.addEventListener('change',()=>{
        changed();
        const item=selected(),facts=attemptFacts(item);
        const terms=facts.terms.map(v=>v?.term+' v'+v?.revision);
        link.hidden=!facts.archiveId;
        if(facts.archiveId)link.href='/ai-executions/results?id='+encodeURIComponent(facts.archiveId);
        else link.removeAttribute('href');
        info.textContent=item?[item.profile,item.model,facts.profile?.value?.slice?.(0,12),...terms,
          ...facts.conditions.map(c=>[c?.topic,c?.value].filter(Boolean).join(' = ')),facts.answer,
          facts.source==='BATCH_USER_SELECTED'?msg('batch'):!facts.archiveId?msg('link'):''].filter(Boolean).join(' · '):'';
      });
      box.append(node('h3',msg(title)),field('attempt',select),info,link);
      sides.append(box);
      return ()=>({attempt:selected(),archiveId:attemptFacts(selected()).archiveId});
    }
    const before=side('before'),after=side('after');
    async function compare(){
      reset();const ticket=request,inputs=[before(),after()];
      const compareVersions=versions.checked===true;
      if(compareVersions&&(!confirm.checked||!dataset.value.trim())){status.textContent=msg('scope');return;}
      if(compareVersions&&inputs.some(side=>!side.archiveId)){status.textContent=msg('link');return;}
      status.textContent=msg('loading');
      try{
        for(const side of inputs){
          if(!side.attempt||!side.archiveId)continue;
          try{side.archive=await api('/ai-executions/results/detail?'+new URLSearchParams({id:side.archiveId}));}
          catch(error){side.unavailable=error.status!==404;}
          if(!current()||ticket!==request)return;
        }
        const result=compareBusiness({parent,before:inputs[0],after:inputs[1],expected:baseline.value,
          dataset:dataset.value,scopeConfirmed:confirm.checked,compareVersions});
        status.textContent='';display(output,result);
        if(compareVersions){
          const row=(label,read)=>[label,...inputs.map(({attempt})=>node('pre',read(attempt)||'—','app-preview-value'))];
          table(output,[msg('metric'),msg('before'),msg('after')],[
            row(msg('archiveVersion'),attempt=>attemptFacts(attempt).profile?.value),
            row(msg('archiveModel'),attempt=>attempt.model),
            row('SQL',attempt=>attempt.sql)
          ]);
        }
      }catch{if(current()&&ticket===request)status.textContent=msg('unavailable');}
    }
    panel.append(node('summary',msg('title')),node('p',parent.question),node('p',msg('intro'),'app-filter-message'),
      node('p',msg('expectation')+' · '+parent.expected),field('expected',baseline),node('p',msg('format'),'app-filter-message'),
      sides,mode,hint,field('dataset',dataset),scope,button('compare',compare),status,output);
    const external=node('details',undefined,'app-disclosure'),client=node('section');
    const scopeNote=node('p',access('limit'));
    external.append(node('summary',access('externalTitle')),node('p',msg('externalNote')));
    const criteriaForFiles=mountCriteria(external,node,custom=>{
      invalidate();
      scopeNote.textContent=access(custom?'mapping':'limit');
      for(const file of files)file.value='';
    });
    external.append(scopeNote);
    const files=['before','after'].map(k=>{
      const file=node('input',undefined,'form-control');file.type='file';file.accept='.json,application/json';
      external.append(field(k,file));return file;
    });
    let reading=0;
    function invalidate(){reading++;client.replaceChildren();}
    for(const file of files)file.addEventListener('change',invalidate);
    external.append(button('compareFiles',async()=>{
      invalidate();const ticket=reading;
      try{
        const criteria=criteriaForFiles();
        const inputs=await Promise.all(files.map(async field=>{
          const file=field.files[0];if(!file)return null;
          if(file.size>32768)throw new Error();
          return JSON.parse(await file.text());
        }));
        if(!current()||reading!==ticket)return;
        const rows=compareClientSummaries(inputs,criteria);
        if(!rows.length){client.append(node('p',msg('missing')));return;}
        table(client,[msg('expected'),msg('before'),msg('after')],rows.map(({expected,observations})=>[
          (criteria?expected.id:access(expected.id))+' · '+describeAccess(expected,criteria),
          ...observations.map(o=>[o.example?access('EXAMPLE'):stamp(o.checkedAt),describeAccess(o.actual,criteria),
            msg(o.state),...o.issues.map(key=>accessIssue(key,criteria))].join(' · '))
        ]));
      }catch{if(current()&&reading===ticket)client.replaceChildren(node('p',access(criteriaForFiles()?'invalidCustom':'invalid')));}
    }),client);
    panel.append(external);
  });
}
