import {t} from './i18n.mjs';
import {valueType} from './ontology-values.mjs';
import {approvedMeaning,breakdownChoices,currentRows,rankedChoices,sameQueryRows} from './ontology-drill.mjs';
import {mountFollowUp} from './ontology-follow-up.mjs';
import {analysisPreview,analysisRequest} from './ontology-analysis.mjs';
import {renderBusinessChecks} from './ontology-business-review.mjs';
import {attachResultCheck} from './ontology-result-check.mjs';
import {assistantApi,assistantPost} from './ai-assistant.mjs';
import {pageOf} from './table-list.mjs';
import {attachArchive} from './ontology-archive.mjs';
import {renderTokenAnalysis} from './business-glossary.mjs';
import {mountQuestionAnalysis,analysisEndpoint} from './question-analysis.mjs';
import {routeCoverage,coverageLabel,unmatchedLabel} from './ontology-route-coverage.mjs';
import {renderDictionaryChoices,renderGroundedResult,automaticTermIds} from './ontology-grounding.mjs';
import {renderPlan,blockedSources} from './ontology-plan.mjs';
import {renderRdfWorkflow} from './ontology-rdf-workflow.mjs';
import {ontologyChoice,ontologyMeaning,questionHistory,manageQuestion,revisedQuestion,visibleChoice,comparisonEditConflict,productQuestion} from './workbench-turn.mjs';

export const selectedRoute=(search,id)=>search?.routes?.find(r=>r.id===id)??null;
export const groupedTables=(search,route)=>(route?.tables??[]).map(name=>search.tables.find(t=>t.name===name)).filter(Boolean);
export const columnPage=(items,filter,page)=>pageOf(items.map(c=>({...c,description:`${c.description} ${c.label} ${(c.aliases??[]).join(' ')}`})),filter,page);
export const routeArrow=(search,route,index)=>search.evidence.find(e=>e.id===route.relations[index])?.source===route.tables[index]?'→':'←';
export const resultPage=(rows,page)=>pageOf(rows.map((cells,i)=>({name:String(i),cells})),'',page);

export function productChoices(context){
  if(!currentRows(context))return [];
  const {result,original,question,rate}=context;
  const region=/^(?:지역|주문지역|지역명|(?:ORDER_)?REGION(?:_NAME)?|CITY)$/;
  const measure=rate?/^(?:(?:(?:주문)?금액)?(?:증가율|증감률)|(?:(?:ORDER_)?AMOUNT_)?(?:GROWTH_RATE|INCREASE_RATE|CHANGE_PCT))$/:
    /^(?:(?:(?:주문)?금액)?(?:증가액|증감액|증가분|증감분)|(?:주문)?금액(?:증가|증감)|(?:ORDER_)?AMOUNT_(?:INCREASE|CHANGE|DIFF|DELTA))$/;
  const indices=pattern=>result.columns.flatMap((label,i)=>{
    const name=typeof label==='string'?label.replace(/\s/g,'').toUpperCase():'';
    return pattern.test(name)?[i]:[];
  });
  const places=indices(region),values=indices(measure);
  if(places.length!==1||values.length!==1)return [];
  return rankedChoices(result.rows,places[0],values[0],value=>{
    const next=productQuestion(original,question,value,rate);
    return next?{value,next}:null;
  },{positive:true});
}
export const analysisMissing=search=>search?.analysis?.mode==='ORACLE_TEXT_UNCONFIGURED';
const q=(key,...args)=>t('ontology.query.'+key,key,...args);
const node=(tag,text,css)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;if(css)el.className=css;return el;};
const button=(text,fn)=>{const el=node('button',text,'btn app-btn app-btn-quiet');el.type='button';el.addEventListener('click',fn);return el;};
const timestamp=value=>{const d=new Date(value);return Number.isNaN(d.valueOf())?value:d.toLocaleString(document.documentElement.lang);};

// Use only evidence already resolved for this question. Never infer field names
// from definitions, SQL, values, or a dictionary hit the user did not select.
export function ontologyFilterLabels(result,schema,question,field){
  const search=result?.search;
  if(!search||search.schema!==schema||search.question!==question||search.limited||result.rdf?.limited)return [];
  const key=value=>value.replace(/\s+/g,'').toUpperCase();
  const groups=new Map();
  function add(names){
    const labels=[...new Set(names.filter(name=>typeof name==='string'&&/^[가-힣A-Za-z0-9_ ]{1,128}$/.test(name))
      .map(key).filter(name=>name&&name.length<=64))];
    for(const name of labels)groups.set(name,groups.has(name)?null:labels);
  }
  if(result.interpretation?.original===question){
    for(const term of result.interpretation.terms??[]){
      if(term.enabled===true)add([term.term,...(term.aliases??[])]);
    }
  }
  const tables=search.tables?.length?search.tables:result.summary?.sources??[];
  for(const table of tables){
    if(table.state!=='APPROVED'||(table.schema&&table.schema!==schema))continue;
    for(const column of table.columns??[])add([column.name,column.label,...(column.aliases??[])]);
  }
  const labels=groups.get(key(field));
  // Even a unique requested name may have a shared alias in the source text.
  if(labels===null||labels?.some(name=>groups.get(name)===null))return null;
  return labels??[];
}

// Recheck the current definition rather than using an older revision or data samples.
// Offer only approved display names or aliases. Never copy stored codes or descriptions into choices.
export async function mappedFilter(result,schema,question,value,read,alternative){
  const search=result?.search;
  if(!search)return;
  const stale={error:'stale'},ambiguous={error:'ambiguous'};
  if(search.schema!==schema||search.question!==question||search.limited||result.rdf?.limited)return stale;
  const normalize=text=>text.trim().normalize('NFC').toLowerCase();
  const tables=search.tables?.length?search.tables:result.summary?.sources??[];
  const matches=[],terms=[];
  for(const table of tables){
    if(table.state!=='APPROVED')continue;
    const meaning=await approvedMeaning(table,schema,read);
    if(!meaning)return stale;
    for(const binding of meaning.valueMappings??[]){
      const names=[binding.label,...(binding.aliases??[])].filter(v=>typeof v==='string'&&v.trim());
      const keys=[binding.value,...names].filter(v=>typeof v==='string'&&v.trim()).map(normalize);
      terms.push(keys);
      const expression=[value,alternative].find(v=>v&&keys.includes(normalize(v)));
      if(!expression)continue;
      const column=table.columns?.find(c=>c.name===binding.column);
      const meta=meaning.columns?.[binding.column];
      if(!column||!meta||meta.sensitivity==='SENSITIVE'||valueType(column.type)!==binding.type)return ambiguous;
      const labels=ontologyFilterLabels(result,schema,question,column.name);
      if(!labels?.length)return ambiguous;
      const field=column.label?.trim()||column.name;
      if(!labels.includes(field.replace(/\s+/g,'').toUpperCase()))return ambiguous;
      matches.push({field,labels,names,keys,expression});
    }
  }
  if(!matches.length)return;
  if(matches.length===1)return {field:matches[0].field,labels:matches[0].labels,value:matches[0].expression};
  // The server checks the whole question for competing mapping terms. Retaining
  // the shared expression after a field selection would still be ambiguous.
  const choices=[];
  for(const match of matches){
    const name=match.names.map(v=>v.trim()).find(v=>
      /^[\p{L}\p{N} _.-]+$/u.test(v)&&
      !terms.some(keys=>keys!==match.keys&&keys.some(term=>normalize(v).includes(term))));
    if(!name)return ambiguous;
    choices.push({field:match.field,labels:match.labels,value:name});
  }
  return {choices};
}

export async function mountOntologyQuery(root,{question:initial='',guard=()=>{},report=()=>{},runTurn=fn=>fn(),onChange}={}){
  const get=name=>root.querySelector(`[data-oq-${name}]`);
  const post=async(path,data={})=>{
    guard();
    const response=await assistantApi(root.dataset.base+'/'+path,assistantPost(get('csrf'),data));
    guard();
    return response;
  };
  const readDefinition=async(schema,table)=>{
    guard();
    const entry=await assistantApi('/ontology/detail?'+new URLSearchParams({schema,table}));
    guard();return entry;
  };
  let search=null,routeId='',draft=null,preview=null,result=null,busy=false,rp=1,optionsReady=false;
  let reviewControls;
  let resultCheck;
  let invalidation=Promise.resolve();
  let pathPreview=null,paths=null;
  let history=questionHistory(null,initial);
  get('question').addEventListener('input',()=>{history=questionHistory(null,get('question').value);});
  let archiveUi=null;
  let groundedResult=null,availableSources=[];
  let mappingPrompt=null;
  function closeMappings(){
    mappingPrompt?.panel.remove();
    mappingPrompt=null;
  }
  function showMappings(choices,select,hint=q('paths.mappingChoose')){
    const panel=node('section',null,'border rounded p-3 my-2');
    panel.dataset.oqValueChoices='';
    const list=node('div',null,'d-flex flex-wrap gap-2 mt-2');
    const prompt={panel,choices,hint,choose(item){
      guard();
      if(mappingPrompt!==prompt||!panel.isConnected||busy)return;
      closeMappings();
      if(!item)return report(q('paths.mappingCancelled'));
      return select(choices.indexOf(item));
    }};
    mappingPrompt=prompt;
    choices.forEach((item,index)=>{
      const caption=q('paths.position',index+1)+' · '+item.field+' · '+item.value;
      list.append(button(caption,()=>runTurn(()=>prompt.choose(item))));
    });
    list.append(button(q('paths.mappingCancel'),()=>runTurn(()=>prompt.choose(null))));
    panel.append(node('strong',hint),list);
    get('form').after(panel);panel.scrollIntoView({block:'nearest'});
    report(hint);
  }
  function mappingTurn(raw){
    const prompt=mappingPrompt;
    if(!prompt)return null;
    if(/^(?:조건\s*)?선택\s*취소(?:해\s*(?:줘|주세요))?[.!]?$/.test(raw))return ()=>prompt.choose(null);
    const choice=visibleChoice(raw,prompt.choices);
    if(choice)return choice.name?()=>prompt.choose(choice.name):()=>report(prompt.hint);
    closeMappings();
    return null;
  }

  const grounding=node('section',null,'border rounded p-3 mt-3');grounding.hidden=true;get('form').after(grounding);
  const dictionaryPanel=node('section',null,'border rounded p-3 mt-3');dictionaryPanel.hidden=true;grounding.before(dictionaryPanel);
  let meanings=null;
  function clearMeanings(){meanings=null;dictionaryPanel.hidden=true;dictionaryPanel.replaceChildren();}
  const planPanel=node('section',null,'border rounded p-3 mt-3');planPanel.hidden=true;grounding.after(planPanel);
  let assistantSelection=null,assistantOptions=null;
  function localEdit(text){
    const analysis=analysisRequest(text,true);
    if(!analysis)return null;
    return {analysis};
  }
  const followUp=initial?mountFollowUp({host:get('result-panel'),node,button,q,runTurn,guard,
    send:data=>assistantApi('/ai-setup/conversation/message',assistantPost(get('csrf'),data)),
    localEdit,
    preview:async edit=>{
      const field=get('question');
      const schema=root.dataset.schema,route=selectedRoute(search,routeId);
      const context={result,draft,search,schema,question:field.value,original:history.original,grounded:groundedResult,route};
      if(!groundedResult||!currentRows(context))return null;
      const summary=edit.compound?.summary;
      const analysis=edit.analysis??(summary&&!summary.measure&&/\n(?:집계|지표): /.test(field.value)?
        {sort:[summary.direction,summary.limit].filter(Boolean).join(' ')}:null);
      const change=analysis?await analysisPreview(context,analysis,table=>readDefinition(schema,table),
        question=>post('interpret',{schema,question,anchor:get('anchor').value})):
        {next:manageQuestion(history.original,field.value,edit)};
      if(context.result!==result||context.draft!==draft||context.search!==search||schema!==root.dataset.schema||
         context.grounded!==groundedResult||field.value!==context.question||selectedRoute(search,routeId)!==route)return null;
      return change?.next&&change.next!==field.value&&change.next.length<=field.maxLength?change:null;
    },
    apply:action=>controller.follow({...action,onChange})}):null;
  const automatic=node('input');automatic.type='checkbox';automatic.checked=false;
  const automaticLabel=node('label');automaticLabel.append(automatic,node('span',q('plan.auto')));get('form').append(automaticLabel);
  const assistantHint=node('p',null,'app-filter-message');assistantHint.setAttribute('role','status');automaticLabel.after(assistantHint);
  const graphSelect=node('select',null,'form-select app-select'),graphLabel=node('label',q('grounding.graph'));
  graphSelect.setAttribute('aria-label',q('grounding.graph'));graphLabel.append(graphSelect);get('form').append(graphLabel);graphSelect.addEventListener('change',()=>invalidate(true));
  graphLabel.hidden=automatic.checked;automatic.addEventListener('change',()=>{graphLabel.hidden=automatic.checked;invalidate(true);});
  const analysis=mountQuestionAnalysis(root,{changed:()=>invalidate(true),isBusy:()=>busy});
  const message=(value,error=false,target='message')=>{get(target).textContent=value;get(target).className=error?'app-alert is-error':'app-filter-message';};
  function controls(){
    for(const el of root.querySelectorAll('button,input:not([type="hidden"]),select,textarea'))el.disabled=busy;
    get('find').disabled=busy||!optionsReady;
    if(meanings)meanings.run.disabled=busy||!!search;
    automatic.disabled=busy||!assistantSelection;
    const route=selectedRoute(search,routeId);get('selected').textContent=route?route.id==='INDEPENDENT'?q('plan.INDEPENDENT'):q('paths.selected',route.tables.length,route.relations.length):search?.routes.length?q('paths.choose'):'';
    get('route-guidance').hidden=!search?.routes.length||route?.id==='INDEPENDENT';
    get('answer').disabled=busy||!route;get('sql').disabled=busy||!route;
    get('generate').disabled=busy||!preview||!get('consent').checked;
    const selected=reviewControls?.controls(busy,draft?.executable||draft?.revisionOnly);
    get('reviewed').disabled=busy||!draft?.executable||!!selected;
    get('execute').disabled=get('reviewed').disabled||!get('reviewed').checked;
    root.querySelectorAll('[data-local-disabled]').forEach(el=>el.disabled=true);
    const pr=resultPage(result?.rows??[],rp);get('result-prev').disabled=busy||pr.page<=1;get('result-next').disabled=busy||pr.page>=pr.pages;
    root.setAttribute('aria-busy',String(busy));
    archiveUi?.controls(busy,!!route);
    resultCheck?.controls(busy);
    analysis.controls(busy);
    followUp?.controls(busy);
  }
  function clearOutput(){
    resultCheck?.remove();resultCheck=null;
    followUp?.clear();reviewControls=null;renderBusinessChecks(get('business-checks'),[]);
    draft=null;result=null;preview=null;get('reviewed').checked=false;get('consent').checked=false;
    for(const name of ['answer-panel','sql-panel','result-panel'])get(name).hidden=true;
  }
  function invalidate(clearSearch=false,keepMeanings=false){
    closeMappings();
    if(clearSearch&&!keepMeanings)clearMeanings();
    pathPreview=null;
    const needsServer=!!search||!!draft||!!preview;
    clearOutput();if(clearSearch){paths=null;search=null;routeId='';groundedResult=null;planPanel.hidden=true;planPanel.replaceChildren();get('evidence').hidden=true;grounding.hidden=true;grounding.replaceChildren();}
    if(needsServer){invalidation=invalidation.catch(()=>{}).then(()=>post('invalidate'));invalidation.catch(ex=>message(ex.message,true));}controls();
  }
  async function work(fn,target='message'){
    closeMappings();
    if(busy)return;busy=true;controls();message(t('ui.8bf609c884ca','불러오는 중…'),false,target);
    try{await invalidation;guard();await fn();}catch(ex){message(ex.message,true,target);}finally{busy=false;controls();}
  }
  async function load(refresh=false){await work(async()=>{
    clearMeanings();
    optionsReady=false;paths=null;pathPreview=null;clearOutput();search=null;routeId='';get('evidence').hidden=true;grounding.hidden=true;grounding.replaceChildren();
    const data=await assistantApi(root.dataset.base+'/options?'+new URLSearchParams({schema:root.dataset.schema,refresh}));
    if(data.schema!==root.dataset.schema)throw Error(q('stale'));
    availableSources=data.tables;planPanel.hidden=true;groundedResult=null;
    get('anchor').replaceChildren();const empty=node('option',q('automatic'));empty.value='';get('anchor').append(empty);
    for(const item of data.tables){const o=node('option',item.concept&&item.concept!==item.name?`${item.name} · ${item.concept}`:item.name);o.value=item.name;get('anchor').append(o);}
    optionsReady=data.tables.length>0;get('checked').textContent=q('checked',timestamp(data.checkedAt));message(optionsReady?'':q('noTables'));await analysis.load();
    try{assistantOptions=await assistantApi('/ai-assistant/options');}catch{assistantOptions=null;}
    assistantSelection=assistantOptions?.selected??null;
    automatic.checked=!initial&&!!assistantSelection;graphLabel.hidden=automatic.checked;
    assistantHint.textContent=assistantSelection?t('auditFixes.query.profile','AI 도우미: {0}',`${assistantSelection.owner}.${assistantSelection.name}`):t('auditFixes.query.noProfile','AI 도우미가 선택되지 않아 AI 없이 RDF 근거를 검색합니다. AI를 사용하려면 위 설정에서 프로필을 선택하세요.');
    graphSelect.replaceChildren(new Option(q('grounding.catalog'),''));
    try{const graphs=await assistantApi(root.dataset.base+'/graphs?'+new URLSearchParams({schema:root.dataset.schema}));for(const graph of graphs)graphSelect.append(new Option(graph.name,graph.name));}catch(ex){message(ex.message,true);}
  });}
  function tableDetails(info){
    const section=node('details',null,'app-query-table-details');section.append(node('summary',`${info.name} · v${info.revision} · ${q('status.'+info.state)}`));
    if(info.concept)section.append(node('strong',info.concept));if(info.description)section.append(node('p',info.description));
    const evidence=search.evidence.find(e=>e.source===info.name&&e.kind==='DEFINITION');if(evidence)section.append(button(q('rdf'),()=>showEvidence(evidence.id)));
    const filter=node('input',null,'form-control');filter.type='search';filter.placeholder=q('paths.columnFilter');filter.setAttribute('aria-label',`${info.name} · ${q('paths.columnFilter')}`);
    const scroll=node('div',null,'app-query-scroll'),pages=node('div',null,'app-dds-pages'),count=node('span');let cp=1;
    const previous=button(t('ui.da7e61c67cc5','이전'),()=>{cp--;render();}),next=button(t('ui.aef613c6612d','다음'),()=>{cp++;render();});pages.append(count,previous,next);section.append(filter,scroll,pages);
    function render(){const page=columnPage(info.columns,filter.value,cp);cp=page.page;const table=node('table',null,'table app-table'),head=node('thead'),hr=node('tr');
      for(const label of ['column','type','definition'])hr.append(node('th',q('paths.'+label)));head.append(hr);table.append(head);const body=node('tbody');
      for(const c of page.items){const row=node('tr');row.append(node('td',c.name),node('td',c.type),node('td',c.description));body.append(row);}table.append(body);scroll.replaceChildren(table);
      count.textContent=t('ui.f32c9f13d498','{0}–{1} / {2}개',page.from,page.to,page.total);
      for(const [el,off]of [[previous,page.page<=1],[next,page.page>=page.pages]]){el.disabled=busy||off;if(off)el.dataset.localDisabled='';else delete el.dataset.localDisabled;}
    }
    filter.addEventListener('input',()=>{cp=1;render();});render();return section;
  }
  function routeCard(route,index,items){
    const card=node('article',null,'app-query-route');card.dataset.routeId=route.id;
    const label=node('label',null,'app-query-route-select'),radio=node('input');radio.type='radio';radio.name='ontology-route';radio.value=route.id;radio.checked=routeId===route.id;
    const chooseRoute=()=>{
      radio.checked=true;routeId=route.id;invalidate();pathPreview=()=>prepare('SQL');
      root.querySelectorAll('[data-route-id]').forEach(el=>el.classList.toggle('is-selected',el.dataset.routeId===routeId));
    };
    radio.addEventListener('change',chooseRoute);
    items.push({
      get selected(){return radio.checked;},
      select(){
        if(get('evidence').hidden||index>0&&!get('alternatives').open||route.id==='INDEPENDENT')return false;
        chooseRoute();card.scrollIntoView({block:'nearest'});return true;
      }
    });
    label.append(radio,node('strong',route.id==='INDEPENDENT'?q('plan.INDEPENDENT'):q(route.relations.length?'paths.route':'paths.table',index+1)),node('span',q('paths.count',route.tables.length,route.relations.length),'app-filter-message'));card.append(label);
    const coverage=routeCoverage(search,route);
    if(coverage.total)card.append(node('p',coverageLabel(coverage),'app-filter-message'));
    if(coverage.unmatched.length)card.append(node('p',unmatchedLabel(coverage),'app-filter-message'));
    const chain=node('div',null,'app-query-route-chain');groupedTables(search,route).forEach((item,i)=>{
      if(i)chain.append(node('span',route.id==='INDEPENDENT'?'+':routeArrow(search,route,i-1),'app-query-arrow'));
      const box=node('div',null,'app-query-route-node');box.append(node('strong',item.name));if(item.concept&&item.concept!==item.name)box.append(node('span',item.concept));chain.append(box);
    });card.append(chain);
    const matches=search.concepts.flatMap(c=>c.targets.filter(t=>route.tables.includes(t.table)).map(t=>`${c.term} → ${t.table} (${q('paths.basis.'+t.basis)})`));card.append(node('p',matches.join(' · '),'app-filter-message'));
    const detail=node('details',null,'app-query-route-details');detail.append(node('summary',q('paths.details')));
    for(const id of route.relations){const e=search.evidence.find(v=>v.id===id);if(!e)continue;const row=node('div',null,'app-query-mapping');row.append(node('code',`${e.source}.${e.from.join(', ')} → ${e.target}.${e.to.join(', ')}`),button(`${q('kind.RELATION')} · ${e.title}`,()=>showEvidence(id)));detail.append(row);}
    groupedTables(search,route).forEach(info=>detail.append(tableDetails(info)));card.append(detail);return card;
  }
  function renderRoutes(){
    pathPreview=null;
    renderTokenAnalysis(get('tokens'),search.analysis);
    get('routes').replaceChildren();get('other-routes').replaceChildren();get('alternatives').open=false;get('alternatives').hidden=search.routes.length<2;
    const items=[];
    search.routes.forEach((route,index)=>(index?get('other-routes'):get('routes')).append(routeCard(route,index,items)));
    paths={
      items:()=>items,
      show(){get('alternatives').open=true;get('routes').scrollIntoView({block:'nearest'});}
    };
    get('path-note').textContent=search.limited?q('paths.limited'):search.routes.length||analysisMissing(search)?'':q('paths.noRoute');
    get('matches').textContent=search.concepts.length?q('paths.terms',search.concepts.map(c=>c.term).join(' · ')):get('anchor').value;
    controls();
  }
  async function showEvidence(id){
    const e=search?.evidence.find(v=>v.id===id);if(!e)return;const body=get('detail-body');body.replaceChildren();body.append(node('h3',`${e.id} · ${e.title||e.source}`),node('p',e.description));
    if(e.kind==='RELATION')body.append(node('pre',`${e.source} (${e.from.join(', ')}) → ${e.target} (${e.to.join(', ')})`,'app-query-code'));
    body.append(node('p',`${q('status.'+e.status)} · ${e.basis.map(v=>q('basis.'+v)).join(' · ')}`),node('p',q('captured',timestamp(e.capturedAt)),'app-filter-message'));
    for(const ref of e.references){const block=node('section',null,'app-query-reference');block.append(node('p',`${ref.schema}.${ref.table} · v${ref.revision} · ${q('status.'+ref.state)}`));
      const show=button(q('rdf'),async()=>{show.disabled=true;const output=node('pre',t('ui.8bf609c884ca','불러오는 중…'),'app-preview-source');block.append(output);
        try{const data=await assistantApi(root.dataset.rdf+'?'+new URLSearchParams({schema:ref.schema,table:ref.table,revision:ref.revision}));output.textContent=data.text;}catch(ex){output.textContent=ex.message;show.disabled=false;}
      });block.append(show);body.append(block);
    }
    get('detail').showModal();
  }
  function renderAnswer(value){
    const body=get('answer-body');body.replaceChildren();for(const sentence of value.sentences){const row=node('p',sentence.text);for(const id of sentence.evidence)row.append(button(`[${id}]`,()=>showEvidence(id)));body.append(row);}
    if(value.limitation)body.append(node('p',value.limitation,'app-filter-message'));
    get('answer-meta').textContent=`${value.profile} · ${timestamp(value.generatedAt)}`;get('answer-panel').hidden=false;
  }
  function renderSql(value,previewToken,comparison){
    draft={...value,previewToken,previousSql:comparison?.sql};get('reviewed').checked=false;get('sql-text').textContent=value.sql;
    reviewControls=renderBusinessChecks(get('business-checks'),value.businessChecks,{
      sql:value.sql,comparison,revise:value.executable?revise:null,
      changed:()=>{get('reviewed').checked=false;controls();}
    });
    get('sql-meta').textContent=`${value.profile} · ${timestamp(value.generatedAt)} · SHA-256 ${value.hash}`;
    message(value.executable?q('sqlReady'):value.reason,!value.executable,'sql-status');get('sql-panel').hidden=false;
  }
  async function prepare(mode){await work(async()=>{
    clearOutput();const data=await post('preview',{id:search.id,mode,route:routeId});showPreview(data);
  });}
  function revise(checkNumbers){
    if(!checkNumbers.length||!(draft?.executable||draft?.revisionOnly))return;
    return work(async()=>{
      const original={...draft,executable:false,revisionOnly:true};
      draft=original;
      get('reviewed').checked=false;
      message(q('checks.retired'),false,'sql-status');
      const data=await post('preview',{id:search.id,mode:'SQL',route:routeId,previousToken:original.token,checkNumbers});
      if(draft!==original)return;
      showPreview(data,{sql:original.sql,businessChecks:original.businessChecks,checkNumbers});
    });
  }
  function showPreview(data,comparison){preview={...data,comparison};const mode=data.mode;
    const p=data.request.profile;get('profile').textContent=`${p.selection.owner}.${p.selection.name} · ${p.provider} / ${p.model||t('assistant.defaultModel','제공자 기본 모델')}`;
    get('payload').textContent=JSON.stringify(JSON.parse(data.request.source),null,2);get('transmission').textContent=q(['INTERPRET','RECOMMEND','PLAN'].includes(mode)?'grounding.aiTransmission':mode==='SQL'?'sqlTransmission':'answerTransmission');
    if(comparison)get('transmission').textContent=q('checks.transmission')+' '+q('sqlTransmission');
    get('consent').checked=false;message('',false,'preview-status');get('preview').showModal();message('');
  }
  async function showAiOutcome(value){
    paths=null;
    pathPreview=null;
    if(value.mode==='PLAN'){
      routeId='';
      renderRoutes();
      renderPlan(planPanel,value.plan,search,groundedResult?.proposals??[],availableSources,selection=>work(async()=>{
        clearOutput();search=await post('plan-selection',{id:search.id,...selection});routeId=selection.mode==='INDEPENDENT'?'INDEPENDENT':selection.route;
        renderRoutes();message(q('plan.applied'));
      }),()=>{routeId='';invalidate();});
      // Render the recommendation first, including blocked sources. Never discard it on selection failure.
      if(value.plan.mode!=='REVIEW'&&!value.plan.questions.length&&!blockedSources(value.plan,availableSources).length){
        search=await post('plan-selection',{id:search.id,mode:value.plan.mode,route:value.plan.routeId,tables:value.plan.tables,candidates:value.plan.candidates.filter(c=>c.selected).map(c=>c.id)});
        routeId=value.plan.mode==='INDEPENDENT'?'INDEPENDENT':value.plan.routeId;renderRoutes();
      }return;
    }
    if(value.mode==='RECOMMEND'){
      const r=value.recommendation;grounding.append(node('h3',q('grounding.recommendation'),'h5'),node('p',`${r.routeId} · ${r.reason}`),node('p',r.evidence.join(', ')));
      r.questions.forEach(v=>grounding.append(node('p',v)));return;
    }
    if(value.result){groundedResult=value.result;search=value.result.search;routeId='';renderGroundedResult(grounding,value.result);get('evidence').hidden=!!value.result.rdf;if(!value.result.rdf)renderRoutes();}
    else {grounding.replaceChildren();grounding.hidden=false;}
    if(value.generatedByAi!==false){
      if(value.result?.summary){const interpreted=node('details');interpreted.append(node('summary',q('grounding.aiInterpretation')),node('p',value.interpretation.summary));grounding.append(interpreted);}
      else grounding.prepend(node('h3',q('grounding.aiInterpretation'),'h5'),node('p',value.interpretation.summary));
    }
    if(value.result?.summary){
      const raw=Array.from(grounding.children);grounding.replaceChildren();const summary=node('section');grounding.append(summary);
      const generate=selection=>work(async()=>{
        clearOutput();search=await post('rdf-selection',{id:search.id,...selection});routeId=selection.mode==='JOIN'?'RDF_JOIN':'INDEPENDENT';
        showPreview(await post('preview',{id:search.id,mode:'SQL',route:routeId}));
      });
      const evidence=renderRdfWorkflow(summary,value.result.summary,generate,selection=>{
        routeId='';invalidate();
        if(selection?.mode==='JOIN')pathPreview=()=>generate(selection);
      },undefined,choices=>{paths=choices;});
      evidence.append(...raw);
    }
    value.interpretation.questions.forEach(v=>grounding.append(node('p',v)));
    if(value.interpretation.questions.length)grounding.append(node('p',q('grounding.clarify')));
  }
  async function closePreview(){
    if(busy)return;
    get('consent').checked=false;
    await work(async()=>{
      if(preview)await post('cancel',{token:preview.request.token});
      preview=null;get('preview').close();message('');
    },'preview-status');
  }
  function renderRows(){
    const page=resultPage(result.rows,rp);rp=page.page;const table=node('table',null,'table app-table'),head=node('thead'),header=node('tr');for(const title of result.columns)header.append(node('th',title));head.append(header);table.append(head);const body=node('tbody');
    for(const item of page.items){const row=node('tr');for(const cell of item.cells){const td=node('td',cell.value??'—');if(cell.truncated){td.append(node('span',q('clipped'),'app-query-clipped'));}row.append(td);}body.append(row);}table.append(body);get('result-table').replaceChildren(table);
    get('result-count').textContent=t('ui.f32c9f13d498','{0}–{1} / {2}개',page.from,page.to,page.total);get('result-page').textContent=`${page.pages?page.page:0} / ${page.pages}`;controls();
  }
  const find=review=>work(async()=>{
    clearMeanings();
    paths=null;
    pathPreview=null;
    grounding.hidden=true;grounding.replaceChildren();
    clearOutput();search=null;routeId='';planPanel.hidden=true;planPanel.replaceChildren();groundedResult=null;get('evidence').hidden=true;
    const question=get('question').value,anchor=get('anchor').value;
    if(review&&review.dictionary.question!==question)throw Error(q('stale'));
    const dictionary=review?.dictionary??await post('interpret',{schema:root.dataset.schema,question,anchor});
    const findRelations=async termIds=>{
      const request={schema:root.dataset.schema,question,anchor,dictionaryId:dictionary.id,termIds,graph:graphSelect.value};
      if(automatic.checked){showPreview(await post(analysisEndpoint('ai-interpret-preview',analysis.language()),request));return;}
      const value=await post(analysisEndpoint('grounded-search',analysis.language()),request);
      await showAiOutcome({result:value,interpretation:{summary:question,questions:[]},generatedByAi:false});
      grounding.append(button(q('grounding.continue'),()=>work(async()=>{
        clearOutput();showPreview(await post(analysisEndpoint('ai-interpret-preview',analysis.language()),request));
      })));
      message('');
    };
    const ids=review?.ids??automaticTermIds(dictionary);
    if(ids!==null)await findRelations(ids);
    else meanings=renderDictionaryChoices(dictionaryPanel,dictionary,termIds=>work(()=>findRelations(termIds)),()=>{
      invalidate(true,true);message('');
    });
    message('');
  });
  get('form').addEventListener('submit',event=>{event.preventDefault();find();});
  get('question').addEventListener('input',()=>invalidate(true));get('anchor').addEventListener('change',()=>invalidate(true));
  get('refresh').addEventListener('click',()=>load(true));
  get('answer').addEventListener('click',()=>prepare('ANSWER'));get('sql').addEventListener('click',()=>prepare('SQL'));get('consent').addEventListener('change',controls);get('reviewed').addEventListener('change',controls);
  get('close-preview').addEventListener('click',closePreview);get('preview').addEventListener('cancel',event=>{event.preventDefault();closePreview();});get('close-detail').addEventListener('click',()=>get('detail').close());
  get('generate').addEventListener('click',()=>work(async()=>{
    if(['INTERPRET','RECOMMEND','PLAN'].includes(preview?.mode)){const token=preview.request.token;preview=null;const value=await post('assistant-generate',{token,consent:get('consent').checked});get('preview').close();await showAiOutcome(value);message('');return;}
    const current=preview,token=current.request.token;
    if(current.comparison){draft.revisionOnly=false;message(q('checks.expired'),false,'sql-status');}
    try{
      const value=await post('generate',{token,consent:get('consent').checked});
      if(preview!==current)return;
      get('preview').close();
      value.mode==='SQL'?renderSql(value.sql,token,current.comparison):renderAnswer(value.answer);
      message('');
    }finally{
      if(preview===current)preview=null;
      get('consent').checked=false;
    }
  },'preview-status'));
  get('execute').addEventListener('click',()=>work(async()=>{
    const token=draft.token;draft={...draft,executable:false};get('reviewed').checked=false;result=null;get('result-panel').hidden=true;
    try{
      const executed=await post('execute',{token,confirmed:true});
      if(draft?.token!==token)return;
      result=executed;rp=1;get('result-meta').textContent=`${result.actor} · ${timestamp(result.executedAt)} · SHA-256 ${result.hash}`;
      const context={result,draft,search,schema:root.dataset.schema,question:get('question').value};
      followUp?.show(assistantOptions?.owner===root.dataset.schema?assistantOptions:null,currentRows(context));
      if(draft.previousSql&&sameQueryRows(context)){
        resultCheck=attachResultCheck(get('result-panel'),context,{
          work,guard,csrf:get('csrf'),current:()=>draft===context.draft&&result===executed&&search===context.search
        });
      }
      get('result-note').textContent=result.truncated?q('rowLimit'):result.rows.length?'':q('empty');renderRows();get('result-panel').hidden=false;message(q('executed'),false,'sql-status');message('');
    }catch(ex){message(q('oneUse'),false,'sql-status');throw ex;}
  }));
  get('result-prev').addEventListener('click',()=>{rp--;renderRows();});get('result-next').addEventListener('click',()=>{rp++;renderRows();});
  archiveUi=attachArchive(root,{work,post,selection:()=>search&&selectedRoute(search,routeId)?{id:search.id,route:routeId}:null});
  if(initial)get('question').value=initial;
  await load();
  if(initial&&optionsReady){
    // Same local graph library as the menu. Evidence remains readable if it cannot load.
    if(!globalThis.cytoscape)await import('/webjars/cytoscape/3.34.1/dist/cytoscape.min.js').catch(()=>{});
    guard();
    await find();
  }
  const controller={
    mappingTurn,
    offerAnalysis(text,edit){
      if(history.original.includes('주문')&&edit?.compound&&!edit.compound.invalid&&!/\n(?:집계|지표): /.test(get('question').value))return false;
      if(!localEdit(text)||busy||!result||get('result-panel').hidden||!followUp?.open(text))return false;
      report(q('paths.definitionReview'));
      return true;
    },
    offerInterpretation(text){
      guard();
      if(busy||!result||get('result-panel').hidden||!followUp?.open(text))return false;
      report(q('paths.paraphraseReview'));
      return true;
    },
    currentQuestion(){guard();return {...history,question:get('question').value};},
    filterLabels(field){
      guard();
      return ontologyFilterLabels(groundedResult,root.dataset.schema,get('question').value,field);
    },
    meaning:raw=>ontologyMeaning(raw,meanings?.groups),
    async discard(){
      closeMappings();
      // The server cancels by the preview token, which also owns the generated draft.
      const token=preview?.request.token??(draft?.executable?draft.previewToken:null);
      if(!token)return;
      clearOutput();controls();
      if(!(await post('cancel',{token})).cancelled)throw Error(q('stale'));
    },
    async follow(action){
      guard();
      if(busy)return report(t('ui.8bf609c884ca','불러오는 중…'));
      if(action.refine){
        const field=get('question');
        const breakdown=action.edit?.breakdown;
        if(action.edit?.drill||breakdown){
          if(!result||get('result-panel').hidden)return report(breakdown?q('paths.breakdownMissing'):q('paths.drillMissing'));
          const question=field.value,schema=root.dataset.schema;
          const context={result,draft,search,schema,original:history.original,question,rate:action.edit.rate,
            grounded:groundedResult,route:selectedRoute(search,routeId)};
          const current=()=>result===context.result&&search===context.search&&draft===context.draft&&groundedResult===context.grounded&&
            root.dataset.schema===schema&&field.value===question&&!get('result-panel').hidden;
          let choices;
          if(breakdown){
            busy=true;controls();
            try{choices=await breakdownChoices(context,breakdown,table=>readDefinition(schema,table));}
            catch{guard();return report(q('paths.mappingUnavailable'));}
            finally{busy=false;controls();}
            guard();
            if(!current())return report(q('stale'));
          }else choices=productChoices(context);
          if(action.picked){
            if(JSON.stringify(choices)!==JSON.stringify(action.picked.choices))return report(q('stale'));
            return this.follow({refine:action.refine,replacement:choices[action.picked.index].next,onChange:action.onChange});
          }
          if(!choices.length)return report(breakdown?q('paths.breakdownConflict'):q('paths.drillConflict'));
          if(choices.some(c=>c.next.length>field.maxLength))return report(q('paths.refineLimit',field.maxLength));
          const options=choices.map(({field,value})=>({field:field??q('paths.drillRegion'),value}));
          return showMappings(options,index=>{
            if(!current())return report(q('stale'));
            if(breakdown)return this.follow({...action,picked:{choices,index}});
            return this.follow({refine:action.refine,replacement:choices[index].next,onChange:action.onChange});
          },breakdown?q('paths.breakdownChoose'):q(choices.length>1?'paths.drillTie':'paths.drillChoose'));
        }
        let next=action.replacement;
        if(action.selection&&action.selection.context!==groundedResult)return report(q('stale'));
        const compound=action.edit?.compound;
        const conflict=()=>compound?.summary?.comparison?q('paths.comparisonConflict'):
          compound?.summary?q('paths.summaryConflict'):q('paths.compoundConflict');
        if(compound?.invalid||(compound&&!groundedResult))return report(conflict());
        const expression=compound?.customer||(action.edit?.implicit?action.edit.add.slice(0,-1):'');
        let match;
        if(expression&&groundedResult){
          const context=groundedResult,current=field.value,schema=root.dataset.schema;
          busy=true;controls();
          try{
            match=await mappedFilter(context,schema,current,expression,table=>readDefinition(schema,table),compound?expression+' 고객':undefined);
          }catch{
            guard();return report(q('paths.mappingUnavailable'));
          }finally{busy=false;controls();}
          guard();
          if(groundedResult!==context||field.value!==current||match?.error==='stale')return report(q('stale'));
          if(action.selection){
            const {choices,index}=action.selection;
            if(!match?.choices||JSON.stringify(match.choices)!==JSON.stringify(choices))return report(q('stale'));
            match=match.choices[index];
          }else if(match?.choices){
            const {choices}=match;
            return showMappings(choices,index=>this.follow({...action,selection:{context,choices,index}}));
          }
          if(match?.error)return report(q('paths.mappingConflict'));
        }
        if(compound||match){
          next=manageQuestion(history.original,field.value,{compound,mapped:match});
          if(!next)return report(compound?conflict():q('paths.mappingConflict'));
          if(next.length>field.maxLength)return report(q('paths.refineLimit',field.maxLength));
          if(next===field.value)return report(q('paths.unchanged'));
        }
        if(next==null){
          next=revisedQuestion(field.value,action.refine,action.edit);
          if(next&&comparisonEditConflict(field.value,next))return report(q('paths.comparisonConflict'));
        }
        if(!optionsReady||!next||next.length>field.maxLength){
          await this.discard();
          return report(q(!optionsReady?'noTables':!next?'paths.refineConflict':'paths.refineLimit',field.maxLength));
        }
        action.onChange?.();
        history=questionHistory({...history,question:field.value},next,action.undo);
        field.value=next;
        invalidate(true);
        field.scrollIntoView({block:'nearest'});
        await find(action.review);
        guard();
        if(meanings)report(q('paths.pickMeaning'));
        else if(search)report(q('paths.refined'));
        return;
      }
      if(action.meaning){
        if(!meanings?.groups.length)return report(q('paths.noMeanings'));
        if(action.meaning==='apply'&&meanings.ready()){
          if(search)return report(q('paths.choose'));
          return meanings.apply();
        }
        if(action.meaning==='select'){
          action.group.choose(action.id);
          if(search)return report(q('paths.choose'));
          if(meanings.ready())return report(q('paths.applyMeaning'));
        }
        dictionaryPanel.scrollIntoView({block:'nearest'});
        return report(q('paths.pickMeaning'));
      }
      if(action==='paths'||typeof action==='object'){
        const items=search&&paths?.items();
        if(!items?.length)return report(q('paths.choose'));
        if(action==='paths'){paths.show();return report(q('paths.pickNumber'));}
        const item=ontologyChoice(action,items);
        if(!item?.select()){
          paths.show();return report(q('paths.unavailable'));
        }
        if(!action.preview)return report(q('paths.chosen',items.indexOf(item)+1));
        action='preview';
      }
      if(action==='preview'){
        if(!search||!pathPreview)return report(q('paths.choose'));
        return pathPreview();
      }
      if(result&&!get('result-panel').hidden){
        get('result-panel').scrollIntoView({block:'nearest'});
        return report(result.truncated?q('rowLimit'):result.rows.length?q('paths.rows',result.rows.length):q('empty'));
      }
      if(draft){
        get('sql-panel').scrollIntoView({block:'nearest'});
        return report(draft.executable?q('paths.reviewFirst'):q('paths.noResult'));
      }
      report(pathPreview?q('paths.generateFirst'):q('paths.choose'));
    }
  };
  return controller;
}

if(typeof document!=='undefined')document.querySelectorAll('[data-ontology-query]').forEach(root=>mountOntologyQuery(root));
