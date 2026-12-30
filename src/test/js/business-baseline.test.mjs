import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {baselineRows,compareRows,compareBusiness,compareRetest,compareClientSummaries,saveProblemPair} from '../../main/resources/static/js/business-baseline.mjs';
import {mountBusinessBaseline,mountRetest,retestSource,savedConditions} from '../../main/resources/static/js/business-baseline-panel.mjs';
import {mountCriteria} from '../../main/resources/static/js/access-criteria.mjs';
import {conditionFixture} from './condition-fixture.mjs';

const parent={id:'p',question:'합계',expected:'3250000'};
const values=rows=>({columns:rows[0].map((_,i)=>'C'+i),rows:rows.map(row=>row.map(value=>({value,truncated:false}))),truncated:false});
function side(n,amount){
  const resultId='generated-'+n,archiveId='archive-'+n,sql='SELECT x FROM t';
  const meta={resultId,archiveId,profileVersion:{scheme:'AI_PROFILE_SHA256_V1',owner:'APP',profile:'P',value:'a'.repeat(64)},
    businessGlossary:{owner:'APP',profile:'P',question:parent.question,selected:[{term:{id:'t',term:'용어',revision:n}}]},
    conditions:[{key:'filter',topic:'조건',value:'v'}]};
  const attempt={parentId:parent.id,input:parent.question,profile:'APP.P',sql:'```sql\n'+sql+';\n```',conditions:JSON.stringify(meta),
    id:'id'+n,snapshotKind:'USER_SELECTED',capturedAt:'2026-01-0'+n+'T00:00:00Z'};
  const archive={version:1,id:archiveId,question:parent.question,schema:'APP',profile:'P',resultId,
    data:{searchId:resultId,actor:'APP',hash:'b'.repeat(64),sql,executedAt:'2026-01-0'+n+'T00:01:00Z',...values([[amount]])}};
  return {attempt,archive};
}
const sample=()=>({parent,before:side(1,'3350000'),after:side(2,'3250000'),dataset:'v1',scopeConfirmed:true,expected:parent.expected});
function versionTrial(){
  const input={...sample(),compareVersions:true};
  for(const [index,{attempt}] of [input.before,input.after].entries()){
    const meta=JSON.parse(attempt.conditions);
    delete meta.businessGlossary;
    meta.profileVersion.value=(index?'d':'a').repeat(64);
    attempt.conditions=JSON.stringify(meta);
    attempt.model='fixture';
  }
  return input;
}
test('archived results require explicit version comparison and preserve the original baseline',()=>{
  const input=versionTrial();
  for(const compareVersions of [undefined,false,'true'])assert.equal(compareBusiness({...input,compareVersions}).reason,'version');
  const result=compareBusiness(input);
  assert.equal(result.change,'improved');
  assert.deepEqual(result.versionPair,{owner:'APP',profile:'P',before:'a'.repeat(64),after:'d'.repeat(64)});
  assert.equal(compareBusiness({...input,expected:'3350000'}).change,'regressed');
  assert.equal(compareBusiness({...input,expected:'1'}).change,'same');
});
test('archive comparisons reject unlike models, context, ambiguous links, different filters and incomplete rows',()=>{
  function meta(side,edit){
    const value=JSON.parse(side.attempt.conditions);edit(value);side.attempt.conditions=JSON.stringify(value);
  }
  for(const [reason,edit] of [
    ['modelChanged',v=>v.before.attempt.model='another'],['modelChanged',v=>delete v.after.attempt.model],
    ['contextChanged',v=>v.before.archive.conversationId='previous'],
    ['contextChanged',v=>meta(v.after,m=>m.ontologyRevision='AFTER')],
    ['contextChanged',v=>meta(v.before,m=>m.businessGlossary=JSON.parse(sample().before.attempt.conditions).businessGlossary)],
    ['filters',v=>meta(v.after,m=>m.conditions[0].value='other')],
    ['distinctVersions',v=>meta(v.after,m=>m.profileVersion.value='a'.repeat(64))],
    ['version',v=>meta(v.before,m=>m.profileVersion.value=['a'.repeat(64)])],
    ['actor',v=>v.after.archive.data.actor='OTHER'],
    ['link',v=>{v.after.archive.id=v.before.archive.id;meta(v.after,m=>m.archiveId=v.before.archive.id);}],
    ['time',v=>[v.before,v.after]=[v.after,v.before]],['example',v=>v.after.archive.example=true],
    ['clipped',v=>v.after.archive.data.truncated=true],['scope',v=>v.scopeConfirmed=false]
  ]){
    const input=versionTrial();edit(input);
    const result=compareBusiness(input);
    assert.equal(result.change,'UNVERIFIED',reason);
    assert.ok(result.sides.some(s=>s.reason===reason),reason);
    assert.equal(result.versionPair,undefined);
  }
});
test('retesting requires an unambiguous generated attempt with a linked execution of the saved question',()=>{
  const {attempt}=sample().before;
  const read=attempts=>retestSource({parent,attempts},attempt.id);
  assert.equal(read([attempt]).facts.archiveId,'archive-1');
  for(const invalid of [{parentId:'other'},{input:'different'},{snapshotKind:'MANUAL_ENTRY'},
      {snapshotKind:'BATCH_USER_SELECTED'},{conditions:'{}'},{availability:'FAILED'}]){
    assert.equal(read([{...attempt,...invalid}]),null);
  }
  assert.equal(read([attempt,attempt]),null);
  assert.equal(read([]),null);
});

test('a separately executed current result can improve, regress or stay unchanged without saving it',()=>{
  const trial=()=>{
    const {before,after,expected,dataset,scopeConfirmed}=sample();
    const outcome={id:'fresh',action:'SQL',text:after.attempt.sql,question:parent.question,requestedAt:after.attempt.capturedAt,
      profile:{selection:{owner:'APP',name:'P'},version:'a'.repeat(64)},confirmation:{conditions:[{key:'filter',value:'v'}]}};
    return {parent,before,expected,dataset,scopeConfirmed,outcome,
      execution:{resultId:outcome.id,data:{...after.archive.data,searchId:outcome.id}}};
  };
  const input=trial();
  assert.equal(compareRetest(input).change,'improved');
  input.expected='3350000';
  assert.equal(compareRetest(input).change,'regressed');
  input.expected='999';
  assert.equal(compareRetest(input).change,'same');
  for(const edit of [
    v=>v.scopeConfirmed=false,v=>v.dataset='',v=>v.before.archive=null,v=>v.execution=null,v=>v.execution.error='failed',
    v=>v.outcome.question='unrelated',v=>v.outcome.action='CHAT',v=>v.outcome.error='failure',v=>v.outcome.example=true,
    v=>v.outcome.profile.version='b'.repeat(64),v=>v.outcome.profile.selection.name='OTHER',v=>v.outcome.confirmation=null,
    v=>v.execution.data.sql='SELECT y FROM t',v=>v.execution.data.actor='OTHER',v=>v.execution.data.truncated=true,
    v=>v.execution.data.searchId='other',v=>v.execution.resultId='earlier',v=>v.outcome.requestedAt='2024-01-01T00:00:00Z',
    v=>v.execution.data.executedAt='2025-01-01T00:00:00Z',v=>v.outcome.id=v.execution.resultId=v.execution.data.searchId='generated-1'
  ]){
    const value=trial();edit(value);
    assert.equal(compareRetest(value).change,'UNVERIFIED',String(edit));
  }
});

test('Q1 preserves line counts, missing rows, duplicates, literal precision and NULL',()=>{
  const rows=baselineRows('울산\t5\t6\r\n창원\t5\t5\n');
  assert.equal(compareRows(rows,values([['창원','5','5'],['울산','5','6']])),'MATCH');
  assert.equal(compareRows(rows,values([['울산','6','6'],['창원','5','5']])),'MISMATCH');
  assert.equal(compareRows(rows,values([['울산','5','6']])),'MISMATCH');
  assert.equal(compareRows(baselineRows('x\nx'),values([['x']])),'MISMATCH');
  assert.equal(compareRows(baselineRows('9007199254740993'),values([['9007199254740992']])),'MISMATCH');
  assert.equal(compareRows(baselineRows('\\N'),values([[null]])),'MATCH');
  assert.equal(compareRows(baselineRows('\\N'),values([['0']])),'MISMATCH');
  for(const input of ['','a\t','a\tb\nc','\n','a\n'.repeat(201)])assert.equal(baselineRows(input),null);
});
test('Q2 distinguishes generation, execution and correctness under different term revisions',()=>{
  for(const wrong of ['3350000','2250000']){
    const input=sample();input.before=side(1,wrong);
    const {change,sides}=compareBusiness(input);
    assert.equal(change,'improved');
    assert.deepEqual(sides.map(s=>[s.facts.generation,s.execution,s.verdict]),
      [['generated','executed','MISMATCH'],['generated','executed','MATCH']]);
    input.after=side(2,wrong);input.before=side(1,'3250000');
    assert.equal(compareBusiness(input).change,'regressed');
  }
});
test('incomplete, ambiguous or incompatible evidence never establishes a change',()=>{
  for(const [reason,edit] of [
    ['scope',v=>v.scopeConfirmed=false],['scope',v=>v.dataset=''],['example',v=>v.example=true],
    ['question',v=>v.after.attempt.input='other'],['time',v=>v.after=v.before],
    ['actor',v=>v.after.archive.data.actor='DBA'],['version',v=>v.after.attempt.conditions=v.after.attempt.conditions.replace('a'.repeat(64),'c'.repeat(64))],
    ['filters',v=>v.after.attempt.conditions=v.after.attempt.conditions.replace('"v"','"b"')],
    ['link',v=>v.after.attempt.conditions='{}'],['link',v=>v.after.archive.resultId='unrelated'],
    ['missing',v=>delete v.after.archive],['example',v=>v.after.archive.source='EXAMPLE'],
    ['clipped',v=>v.after.archive.data.truncated=true],['clipped',v=>v.after.archive.data.rows[0][0].truncated=true],
    ['noSql',v=>v.after.attempt.sql='unable to generate'],['batch',v=>v.after.attempt.snapshotKind='BATCH_USER_SELECTED']
  ]){
    const input=sample();edit(input);
    const result=compareBusiness(input);
    assert.equal(result.change,'UNVERIFIED',reason);
    assert.equal(result.sides[1].reason,reason);
    assert.equal(result.sides[1].verdict,'UNVERIFIED');
  }
  const input=sample();input.after.archive.id='rerun-of-the-same-generation';
  assert.equal(compareBusiness(input).change,'UNVERIFIED');
});
test('Q4 compares summary files only and keeps examples, masked totals, zero, and missing scope distinct',()=>{
  const path='src/main/resources/static/examples/access/';
  const example=JSON.parse(execFileSync(process.execPath,[path+'summarize.mjs'],{input:readFileSync(path+'example.json')}));
  const fixture={...structuredClone(example),source:'EXTERNAL_SUMMARY'};
  const rows=compareClientSummaries([example,fixture]);
  assert.deepEqual(rows.map(r=>r.observations[0].state),Array(4).fill('UNVERIFIED'));
  assert.deepEqual(rows.map(r=>r.observations[1].state),['MATCH','MATCH','UNVERIFIED','MATCH']);
  Object.assign(fixture.results.find(r=>r.id==='CHW'),{masked:0,total:0});
  const [a,b]=compareClientSummaries([null,fixture])[1].observations;
  assert.equal(a.state,'UNVERIFIED');assert.equal(b.state,'MISMATCH');assert.deepEqual(b.issues,['mask','amount']);
  assert.throws(()=>compareClientSummaries([null,{...fixture,rows:[]}]));
});
test('explicit pair save checks the same execution, posts no rows and confirms the saved attempt',async()=>{
  const {archive,attempt}=sample().after,events=[];
  const api=async url=>{
    if(url.includes('options'))return {execution:archive};
    if(url.includes('results/detail'))return archive;
    return {attempts:[attempt]};
  };
  const post=async(path,payload)=>{events.push([path,payload]);return {id:archive.id};};
  const save=async()=>{events.push('question');return {id:parent.id};};
  const run=()=>saveProblemPair(archive.resultId,archive,post,api,save);
  await assert.rejects(saveProblemPair(archive.resultId,archive,post,async()=>({execution:sample().before.archive}),save));
  assert.equal(events.length,0);
  assert.deepEqual(await run(),{id:parent.id});
  assert.deepEqual(events,[['results/save',{resultId:archive.resultId,consent:true}],'question']);
  attempt.conditions='{}';
  await assert.rejects(run(),/보관됐습니다/);
  await assert.rejects(saveProblemPair(archive.resultId,archive,post,api,async()=>{throw new Error('conflict');}),/conflict/);
  events.length=0;
  await assert.rejects(saveProblemPair(archive.resultId,archive,async()=>{throw new Error('denied');},api,save),/denied/);
  assert.deepEqual(events,[]);
});
class Element{
  children=[];events={};isConnected=true;value='';
  constructor(tag){this.tag=tag;}
  setAttribute(k,v){this[k]=v;}
  removeAttribute(k){delete this[k];}
  append(...items){this.children.push(...items);}
  replaceChildren(...items){this.children=items;}
  addEventListener(k,fn){this.events[k]=fn;}
  all(){return [this,...this.children.flatMap(c=>c.all())];}
}
test('reused conditions reject a mismatched profile before preview and retire stale returned tickets',async()=>{
  const f=conditionFixture();
  f.context.reusing=true;f.context.retest={matches:()=>true};
  f.node('profile').value='OTHER';
  await f.click();assert.deepEqual(f.calls,[]);
  f.node('profile').value='P';f.context.testOwner='OTHER';
  await f.click();
  assert.deepEqual(f.calls.map(r=>r.path),['condition/preview','cancel']);
  assert.equal(f.shown(),0);assert.equal(f.context.prepared,null);
});
test('saved confirmations must round trip without dropping conditions or inventing answers',()=>{
  const read=(conditions,confirmationQuestion='',confirmationAnswer='')=>
    savedConditions({conditions:JSON.stringify({conditions,confirmationQuestion,confirmationAnswer})});
  const fixed={key:'aggregation',value:'invoice'},free={key:'free-1',value:'exclude refunds'};
  assert.deepEqual(read([fixed,free,{key:'free-2',value:'KST'}]),{
    question:'',answer:'',fixed:{aggregation:'invoice'},free:'exclude refunds\nKST'
  });
  assert.deepEqual(read([],'date?','paid'),{question:'date?',answer:'paid',fixed:{},free:''});
  for(const rows of [[],[fixed,fixed],[{...fixed,key:'unknown'}],[{...free,key:'free-3'}],[null],
    [{...fixed,value:'x\ny'}],[{...free,value:'x'.repeat(1001)}],[{...fixed,value:''}]]){
    assert.equal(read(rows),null);
  }
  assert.equal(read([fixed],'date?',''),null);
  assert.equal(savedConditions({conditions:'legacy note'}),null);
});
test('only explicit reuse on the same owner, saved question and profile restores confirmed filters',async()=>{
  const {attempt}=side(1,'12');
  attempt.conditions=JSON.stringify({...JSON.parse(attempt.conditions),confirmationQuestion:'date?',confirmationAnswer:'paid',
    conditions:[{key:'period',value:'January'}]});
  const fields={profile:new Element('select'),question:new Element('textarea'),'condition-open':new Element('button')};
  let header;fields.profile.after=node=>{header=node;};
  const root={ownerDocument:{createElement:tag=>new Element(tag)}},opened=[];
  const panel=mountRetest(root,key=>fields[key],new URLSearchParams({problem:'p',attempt:attempt.id}),
    async()=>({parent,attempts:[attempt]}),data=>opened.push(data));
  const button=header.all().find(n=>n.tag==='button');
  await panel.load('APP');panel.sync(false);
  assert.equal(button.hidden,true);
  fields.profile.value='P';panel.sync(false);
  assert.equal(button.hidden,false);assert.equal(opened.length,0);
  panel.sync(true);button.events.click();assert.equal(opened.length,0);
  panel.sync(false);button.events.click();
  assert.deepEqual(opened,[{question:'date?',answer:'paid',fixed:{period:'January'},free:''}]);
  fields.question.value='changed';button.events.click();panel.sync(false);assert.equal(button.hidden,true);
  fields.question.value=parent.question;fields.profile.value='OTHER';button.events.click();panel.sync(false);
  assert.equal(button.hidden,true);
  fields.profile.value='P';await panel.load('OTHER');panel.sync(false);
  assert.equal(button.hidden,true);button.events.click();assert.equal(opened.length,1);
});
test('leaving the last edited field after comparison keeps the report until a value changes',()=>{
  const host=new Element('root'),make=tag=>Object.assign(new Element(tag),{dataset:{}});
  let invalidations=0;
  const read=mountCriteria(host,make,()=>invalidations++);
  const mode=host.all().find(e=>e.tag==='select');
  mode.value='custom';mode.events.change();
  const editor=host.children[1],field=name=>host.all().find(e=>e.dataset?.accessField===name);
  const columns=field('columns');
  columns.value='amount';editor.events.input({target:columns});
  const sum=field('sum');
  sum.value='amount';editor.events.change({target:sum});
  const total=field('total');
  total.value='-5';editor.events.input({target:total});
  assert.equal(read().cases[0].total,-5);
  const displayed=invalidations;
  editor.events.change({target:total});
  assert.equal(invalidations,displayed);
  total.value='-6';editor.events.input({target:total});
  assert.equal(invalidations,displayed+1);
  assert.equal(read().cases[0].total,-6);
  columns.value='';editor.events.input({target:columns});
  assert.equal(read().sumColumn,'');
  columns.value='amount';editor.events.input({target:columns});
  sum.value='amount';editor.events.change({target:sum});
  assert.equal(read().cases[0].total,null);
});
test('changing archive modes withdraws consent and discards pending rows without reading the other archive',async()=>{
  const root=new Element('root'),{before,after}=versionTrial(),requests=[];
  root.ownerDocument={createElement:t=>new Element(t)};
  root.querySelector=()=>({after:panel=>root.append(panel)});
  mountBusinessBaseline(root,async url=>{
    requests.push(url);
    return url.endsWith('archive-1')?before.archive:after.archive;
  });
  root.events['problem-detail']({detail:{parent,attempts:[before.attempt,after.attempt]}});
  const controls=tag=>root.all().filter(e=>e.tag===tag);
  const compare=controls('button')[0].events.click;
  controls('select').slice(0,2).forEach((s,i)=>{s.value='id'+(i+1);s.events.change();});
  const [mode,dataset,confirm]=controls('input');
  dataset.value='orders-v1';confirm.checked=true;
  mode.checked=true;mode.events.change();assert.equal(confirm.checked,false);
  await compare();assert.equal(requests.length,0);
  confirm.checked=true;
  const pending=compare();
  mode.checked=false;mode.events.change();await pending;
  assert.equal(requests.length,1);assert.equal(controls('table').length,0);
  mode.checked=true;mode.events.change();confirm.checked=true;
  await compare();
  assert.ok(root.all().some(e=>e.textContent?.includes('improved')));
  assert.deepEqual(controls('pre').filter(e=>e.textContent?.includes('SELECT')).map(e=>e.textContent),[before.attempt.sql,after.attempt.sql]);
  assert.deepEqual(requests.map(v=>v.split('=')[1]),['archive-1','archive-1','archive-2']);
  mode.checked=false;mode.events.change();
  assert.equal(controls('table').length,0);
});
test('question panel reads only paired archive IDs on click and discards a late response after switching',async()=>{
  const root=new Element('root'),{before,after}=sample(),calls=[];
  root.ownerDocument={createElement:t=>new Element(t)};
  root.querySelector=()=>({after:panel=>root.append(panel)});
  mountBusinessBaseline(root,async url=>{
    calls.push(url);return url.endsWith('archive-1')?before.archive:after.archive;
  });
  const select=detail=>root.events['problem-detail']({detail});
  select({parent,attempts:[before.attempt,after.attempt]});
  const controls=tag=>root.all().filter(e=>e.tag===tag);
  controls('select').forEach((s,i)=>{s.value='id'+(i+1);s.events.change();});
  const [,dataset,confirm]=controls('input');
  dataset.value='v1';confirm.checked=true;
  const compare=controls('button')[0].events.click;
  assert.deepEqual(calls,[]);
  await compare();
  assert.deepEqual(calls,['/ai-executions/results/detail?id=archive-1','/ai-executions/results/detail?id=archive-2']);
  assert.ok(root.all().some(e=>e.textContent?.includes('improved')));
  dataset.events.input();assert.equal(controls('table').length,0);assert.equal(confirm.checked,false);
  const pending=compare();select(null);await pending;
  assert.equal(calls.length,3);assert.equal(root.children[0].hidden,true);assert.equal(controls('table').length,0);
});
