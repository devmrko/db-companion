import test from 'node:test';
import {exampleCaller} from '../../main/resources/static/js/nl2sql-caller.mjs';
import assert from 'node:assert/strict';
import {planPreset,applyPreset,presets,exampleSql,readForm,sqlPreview} from '../../main/resources/static/js/nl2sql-plan.mjs';
import {mountPresets} from '../../main/resources/static/js/nl2sql-presets.mjs';

test('standalone caller asks before binding, needs one-time consent, and never runs returned SQL',async()=>{
  const q="지난달 울산 영향 주문 실적을 보여 줘 '";
  const options={prompt:'어떤 기준인가요?',choices:[
    {id:'count',label:'주문 건수',rule:'주문 ID별로 한 건씩 계산합니다.'},
    {id:'loss',label:'예상 손실',rule:'주문 ID별 예상 손실을 한 번만 합산합니다.'}
  ]};
  for(const team of ['','SALES']){
    const sql=exampleSql({team,profile:'ORDERS'});
    const source=exampleCaller(sql,team);
    const {prepare}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
    const calls=[],connection={async execute(...args){calls.push(args);return 'SELECT 1 FROM dual';}};
    assert.equal(prepare(q).state,'REVIEW');
    assert.throws(()=>prepare(q,{prompt:'?',choices:[]}));
    assert.throws(()=>prepare(q,{...options,choices:[options.choices[0],options.choices[0]]}));
    const custom={prompt:'Which interval?',choices:[{id:'week',label:'Weekly',rule:'Group by ISO week.'}]};
    const chosen=prepare('Compare availability',custom);custom.choices[0].rule='CHANGED';
    assert.match(chosen.choose('week').prompt,/Group by ISO week/);
    const pending=prepare(q,options);
    assert.equal(pending.state,'CHOOSE');assert.equal(pending.run,undefined);
    assert.throws(()=>pending.choose('guess'));
    assert.equal(prepare('영향 주문 예상 손실을 보여 줘').state,'REVIEW');
    const request=pending.choose(team?'count':'loss');
    await assert.rejects(request.run(connection));
    if(team)await assert.rejects(request.run(connection,{consent:true}));
    assert.equal(calls.length,0);
    const approval={consent:true,allowTeamExecution:true,conversationId:'unique-example-1'};
    const abandoned=prepare(q,options);abandoned.cancel();assert.throws(()=>abandoned.choose('loss'));
    const cancelled=prepare(q,options).choose('count');cancelled.cancel();
    await assert.rejects(cancelled.run(connection,approval));
    assert.throws(()=>pending.choose('loss'));
    await request.run(connection,approval);
    await assert.rejects(request.run(connection,approval));
    assert.equal(calls.length,1);assert.equal(calls[0][0],sql);
    assert.ok(!sql.includes(q));
    const binds=calls[0][1],prompt=team?binds.human_input:binds.question;
    assert.ok(prompt.includes(q));assert.match(prompt,team?/ID별로 한 건/:/ID별 예상 손실을 한 번/);
    if(team)assert.equal(binds.conversation_id,approval.conversationId);
  }
});

const input={schema:'APP',profile:'ORDERS',flags:presets.advanced,source:'METRICS',team:'SALES',agent:'READER',task:'LOOKUP',tool:'GET_DATA'};
function fixture(){
  const data={PROFILE:{constraints:'false',semantic_source:'["EXISTING"]',additional_instructions:'Keep dates',conversation:'false',object_list:'[{"owner":"APP","name":"ORDERS"}]',enforce_object_list:'false'},
    TEAM:{agents:'[{"name":"READER","task":"LOOKUP"}]'},AGENT:{profile_name:'REASONER'},
    TASK:{tools:'["OTHER"]',enable_human_tool:'false',instruction:'Answer {query}'},TOOL:{tool_params:'{"profile_name":"OLD"}'}};
  const writes=[],versions={PROFILE:1,TEAM:1,AGENT:1,TASK:1,TOOL:1};
  const fixture={data,writes,versions,toolType:'SQL',history:true};
  fixture.api=async(path,options)=>{
    if(options?.method==='POST')return fixture.save(path,JSON.parse(options.body));
    const url=new URL(path,'http://localhost');
    if(url.pathname==='/ai-profiles/semantic')return {editable:true,supported:true,sources:[{name:'METRICS',status:'ENABLED'},{name:'OFF',status:'DISABLED'}]};
    const q=Object.fromEntries(url.searchParams);
    const kind=q.kind||(q.team?'TEAM':'PROFILE');
    assert.equal(q.schema,'APP');
    return {target:q,value:data[kind][q.attribute],version:kind+versions[kind],maxBytes:32767,
      historyInstalled:fixture.history,toolType:fixture.toolType,profiles:['ORDERS','OLD'],tools:['OTHER','GET_DATA']};
  };
  fixture.save=async(url,body)=>{
    const kind=body.kind||'PROFILE';
    assert.equal(body.version,kind+versions[kind]);
    assert.equal(url,body.kind?'/ai-agents/object/attribute':'/ai-profiles/attribute');
    writes.push(body);versions[kind]++;
    if(fixture.fail===body.attribute)return {verified:false,message:'not verified'};
    if(fixture.mutate===body.attribute)data[kind].semantic_source='["CONCURRENT"]';
    if(!fixture.skip)data[kind][body.attribute]=body.value;
    return {verified:true};
  };
  return fixture;
}
test('agent plan preserves unrelated settings and applies each reviewed value once with fresh versions',async()=>{
  const f=fixture();
  const plan=await planPreset(input,f.api);
  assert.equal(f.writes.length,0);
  assert.equal(plan.reasoning,'REASONER');
  assert.equal(plan.edits.length,7);
  const log=[];
  const done=await applyPreset(plan,f.api,f.save,(edit,state)=>log.push(state));
  assert.equal(done.edits.length,0);
  assert.deepEqual(log,Array(7).fill(['saving','verified']).flat());
  assert.deepEqual(JSON.parse(f.data.PROFILE.semantic_source),['EXISTING','METRICS']);
  assert.match(f.data.PROFILE.additional_instructions,/Keep dates\nUse the supplied business glossary/);
  assert.match(f.data.PROFILE.additional_instructions,/Before aggregating/);
  assert.match(f.data.PROFILE.additional_instructions,/Use only objects/);
  assert.match(f.data.TASK.instruction,/Wait for the answer/);
  assert.doesNotMatch(f.data.TASK.instruction+f.data.PROFILE.additional_instructions,/deduplicate|amount|order id|count or|performance/i);
  assert.match(f.data.TASK.instruction,/already specified/);
  assert.match(f.data.TASK.instruction,/Answer \{query\}\nIf the requested/);
  assert.deepEqual(JSON.parse(f.data.TASK.tools),['OTHER','GET_DATA']);
  assert.equal(f.data.TASK.enable_human_tool,'true');
  assert.equal(JSON.parse(f.data.TOOL.tool_params).profile_name,'ORDERS');
  assert.equal(f.data.AGENT.profile_name,'REASONER');
  assert.ok(!f.writes.some(w=>w.kind==='TEAM'||w.kind==='AGENT'));
  assert.equal((await planPreset(input,f.api)).edits.length,0);
});
test('reject stale target, disabled source, wrong tool or missing history before any write',async()=>{
  const f=fixture();
  const plan=await planPreset(input,f.api);
  f.versions.TASK++;
  await assert.rejects(applyPreset(plan,f.api,f.save,()=>{}));
  await assert.rejects(planPreset({...input,source:'OFF'},f.api));
  await assert.rejects(planPreset({...input,task:'UNKNOWN'},f.api));
  f.toolType='RAG';await assert.rejects(planPreset(input,f.api));
  f.toolType='SQL';f.history=false;await assert.rejects(planPreset(input,f.api));
  await assert.rejects(readForm(async()=>({version:'v',target:{schema:'OTHER'}}),{schema:'APP',profile:'ORDERS',attribute:'constraints'}));
  assert.equal(f.writes.length,0);
});
test('stop on a concurrent sibling edit, unverified save, or readback mismatch',async()=>{
  for(const option of ['mutate','fail','skip']){
    const f=fixture();
    const plan=await planPreset(input,f.api);
    f[option]='constraints';
    await assert.rejects(applyPreset(plan,f.api,f.save,()=>{}));
    assert.equal(f.writes.length,1);
  }
});
test('user-selected principles remain independent and share one versioned profile edit',async()=>{
  for(const [key,expected] of [['grain',/Before aggregating/],['terms',/supplied business glossary/],['grounding',/Use only objects/]]){
    const f=fixture(),plan=await planPreset({schema:'APP',profile:'ORDERS',flags:[key]},f.api);
    assert.equal(plan.edits.length,1);
    assert.match(plan.edits[0].value,expected);
    assert.equal(plan.edits[0].value.split('\n').length,2);
    assert.equal(f.writes.length,0);
  }
});
test('direct profile never implies tool support or a database grant and exports only a bound call',async()=>{
  const f=fixture(),direct={schema:'APP',profile:'ORDERS',flags:presets.restricted};
  const plan=await planPreset(direct,f.api);
  assert.deepEqual(plan.edits.map(e=>e.key.attribute),['constraints','enforce_object_list']);
  assert.match(sqlPreview(plan.edits[0]),/SET_ATTRIBUTE/);
  assert.match(exampleSql(direct),/showsql/);
  assert.match(exampleSql(input),/RUN_TEAM.*conversation_id/);
  assert.doesNotMatch(exampleSql(input),/Keep dates|REASONER|GET_DATA/);
  f.data.PROFILE.object_list='[{"owner":"APP"}]';
  await assert.rejects(planPreset(direct,f.api));
  await assert.rejects(planPreset({...direct,flags:['clarify']},f.api));
  assert.equal(f.writes.length,0);
});
function panel(kind,api){
  class Node {
    constructor(tag){this.tag=tag;this.children=[];this.events={};this.dataset={};this.value='';}
    append(...nodes){this.children.push(...nodes);}
    replaceChildren(...nodes){this.children=nodes;}
    addEventListener(name,callback){(this.events[name]??=[]).push(callback);}
    async fire(event){assert.ok(!this.disabled);for(const action of this.events[event]||[])await action();}
    walk(){return [this,...this.children.flatMap(n=>n.walk())];}
  }
  const elements=Object.fromEntries(['fields','target','csrf','choices','review','status'].map(k=>[k,new Node(k)]));
  const root={ownerDocument:{createElement:tag=>new Node(tag)},dataset:{schema:'APP',kind},
    querySelector:selector=>elements[selector.slice(9,-1)]};
  const find=(tag,caption)=>elements.review.walk().concat(elements.choices.walk()).find(n=>n.tag===tag&&(!caption||n.textContent===caption));
  mountPresets(root,api);
  return {elements,find};
}
test('basic includes aggregation guidance by default and unchecking removes the proposed edit only',async()=>{
  const f=fixture(),{elements,find}=panel('PROFILE',f.api);
  elements.target.value='ORDERS';await elements.target.fire('change');
  const box=elements.choices.walk().find(n=>n.tag==='label'&&n.walk().some(v=>v.textContent?.includes('집계 단위'))).children[0];
  assert.equal(box.checked,true);
  const preview=find('button','변경 내용과 SQL 미리보기');
  await preview.fire('click');
  assert.ok(find('summary','PROFILE · ORDERS · additional_instructions'));
  assert.ok(elements.review.walk().some(n=>n.textContent?.includes('DISTINCT merges separate records')));
  box.checked=false;await box.fire('change');
  assert.equal(elements.review.children.length,0);
  await preview.fire('click');
  assert.equal(find('summary','PROFILE · ORDERS · additional_instructions'),undefined);
  assert.equal(f.writes.length,0);
  assert.equal(f.data.PROFILE.additional_instructions,'Keep dates');
});
test('the rendered profile workflow requires consent, discards a changed preview and verifies the posted setting',async()=>{
  const f=fixture(),{elements,find}=panel('PROFILE',f.api);
  elements.target.value='ORDERS';await elements.target.fire('change');
  const preview=find('button','변경 내용과 SQL 미리보기');
  await preview.fire('click');
  assert.equal(find('button','검토한 변경 적용').disabled,true);
  const old=find('input');old.checked=true;await old.fire('change');
  const oldApply=find('button','검토한 변경 적용');
  const preset=find('select');preset.value='restricted';await preset.fire('change');
  await oldApply.fire('click');assert.equal(f.writes.length,0);
  await preview.fire('click');
  const consent=find('input');consent.checked=true;await consent.fire('change');
  await find('button','검토한 변경 적용').fire('click');
  assert.equal(f.writes.length,2);
  assert.match(elements.status.textContent,/실제 호출 미검증/);
  assert.equal(find('a','프로필 변경 전후 비교').href,'/ai-test/problems');
  assert.ok(find('button','호출 SQL 내보내기'));
  assert.ok(find('button','Node.js 호출 예제 내보내기'));
});
test('team selection resolves the real task and SQL tool profile before preview and explicit save',async()=>{
  const f=fixture(),{elements,find}=panel('TEAM',f.api);
  const choose=async(index,value)=>{
    const select=elements.choices.walk().filter(n=>n.tag==='select')[index];
    assert.ok(select?.children.some(n=>n.value===value),value+' '+elements.status.textContent);
    select.value=value;await select.fire('change');
  };
  elements.target.value='SALES';await elements.target.fire('change');
  await choose(0,'0');
  await choose(1,'GET_DATA');
  await choose(2,'ORDERS');
  await choose(3,'advanced');
  await choose(4,'METRICS');
  await find('button','변경 내용과 SQL 미리보기').fire('click');
  assert.equal(f.writes.length,0);
  assert.ok(find('summary','TASK · LOOKUP · enable_human_tool'));
  const consent=find('input');consent.checked=true;await consent.fire('change');
  await find('button','검토한 변경 적용').fire('click');
  assert.equal(f.writes.length,7);
  assert.equal(f.data.TASK.enable_human_tool,'true');
  assert.equal(find('pre').textContent,exampleSql(input));
  assert.equal(find('a','프로필 변경 전후 비교').href,'/ai-test/problems');
  assert.match(elements.status.textContent,/실제 호출 미검증/);
  f.data.TASK.instruction='CHANGED';f.versions.TASK++;
  await find('button','설정 재검증').fire('click');
  assert.equal(find('button','호출 SQL 내보내기'),undefined);
  assert.equal(find('a','프로필 변경 전후 비교'),undefined);
  assert.equal(f.writes.length,7);
});
