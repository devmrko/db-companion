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
for (const [kind, selection, count] of [
  ['PROFILE', {schema:'APP', profile:'ORDERS', flags:presets.basic}, 2],
  ['TEAM', input, 7],
]) {
  for (const persisted of [false, true]) {
    test(kind + ' stops after a lost response ' + (persisted ? 'after' : 'before') + ' persistence at every edit', async () => {
      for (let at = 0; at < count; at++) {
        const f = fixture();
        const plan = await planPreset(selection, f.api);
        assert.equal(plan.edits.length, count);
        const attempts = [], verified = [];
        const save = async (url, body) => {
          const index = attempts.push(body.attribute) - 1;
          if (index !== at) return f.save(url, body);
          if (persisted) await f.save(url, body);
          throw new TypeError('Synthetic connection lost');
        };
        const progress = (edit, state) => {
          if (state === 'verified') verified.push(edit.key.attribute);
        };
        await assert.rejects(applyPreset(plan, f.api, save, progress), /Synthetic connection lost/);
        const attrs = plan.edits.map(e => e.key.attribute);
        assert.deepEqual(attempts, attrs.slice(0, at + 1));
        assert.deepEqual(verified, attrs.slice(0, at));
        const confirmed = at + Number(persisted);
        const fresh = await planPreset(selection, f.api);
        const changes = edits => edits.map(({key,before,value}) => ({key,before,value}));
        assert.deepEqual(changes(fresh.edits), changes(plan.edits.slice(confirmed)));
        assert.equal(f.writes.length, confirmed);
      }
    });
  }
}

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
const question={schema:'APP',team:'SALES',agent:'READER',task:'LOOKUP',questionOnly:true};
test('question preview never overwrites unreadable instructions or applies a stale assignment',async()=>{
  const f=fixture();
  for(const value of ['{query}','질문은 {query}입니다.','{query}\n{query}']){
    f.data.TASK.instruction=value;
    assert.deepEqual((await planPreset(question,f.api)).edits,[]);
  }
  for(const value of [null,undefined,42]){
    f.data.TASK.instruction=value;
    await assert.rejects(planPreset(question,f.api));
  }
  f.data.TASK.instruction='고정 작업';
  assert.ok(!(await planPreset(input,f.api)).edits.some(edit=>edit.value.includes('{query}')));
  f.history=false;
  await assert.rejects(planPreset(question,f.api),/이력/);
  f.history=true;
  f.data.TASK.instruction='가'.repeat(10922);
  await assert.rejects(planPreset(question,f.api),/UTF-8/);
  f.data.TASK.instruction='고정 작업';
  const plan=await planPreset(question,f.api);
  const apply=()=>applyPreset(plan,f.api,f.save,()=>{});
  f.data.TEAM.agents='[{"name":"READER","task":"OTHER"}]';
  await assert.rejects(apply);
  f.data.TEAM.agents='[{"name":"READER","task":"LOOKUP"}]';
  f.data.TASK.instruction='Updated {query}';
  await assert.rejects(apply);
  assert.deepEqual(f.writes,[]);
});
test('question fix is optional and saves only the reviewed task before choosing a tool',async()=>{
  const f=fixture(),{elements,find}=panel('TEAM',f.api);
  f.data.TASK.instruction='Preserve this.\n기존 지시문';
  elements.target.value='SALES';await elements.target.fire('change');
  const pair=find('select');pair.value='0';await pair.fire('change');
  const preview=()=>find('button','질문 전달 문구 추가 미리보기');
  await preview().fire('click');
  const value=f.data.TASK.instruction+'\nUser question: {query}';
  assert.ok(find('pre',value));
  assert.ok(find('pre',f.data.TASK.instruction));
  assert.ok(elements.review.walk().some(n=>n.textContent?.includes('DBMS_CLOUD_AI_AGENT.SET_ATTRIBUTE')));
  assert.equal(find('button','검토한 변경 적용').disabled,true);
  await find('button','취소').fire('click');
  assert.equal(elements.review.children.length,0);
  await preview().fire('click');
  assert.deepEqual(f.writes,[]);
  const consent=find('input');consent.checked=true;await consent.fire('change');
  await find('button','검토한 변경 적용').fire('click');
  assert.deepEqual(f.writes,[{schema:'APP',kind:'TASK',name:'LOOKUP',attribute:'instruction',value,version:'TASK1'}]);
  assert.ok(find('p','작업 지시문에 사용자 질문을 받는 {query}가 있습니다.'));
  assert.equal(preview(),undefined);
  assert.equal(find('button','호출 SQL 내보내기'),undefined);
  assert.match(elements.status.textContent,/실제 호출 미검증/);
});
for (const [condition, response, hint, destination] of [
  ['access denied', {status:403}, 'DBMS_AI_SEM', '/db/admin-help#semantic-access'],
  ['package not confirmed', {supported:false, reason:'api', editable:true}, 'API', '/db/admin-help#semantic-access'],
  ['cannot inspect', {supported:false, reason:'unavailable', editable:true}, '확인하지 못', null],
  ['unsupported version', {supported:false, reason:'version', editable:true}, '버전', null],
  ['another owner', {supported:true, editable:false, sources:[]}, '소유자', null],
  ['read failed', {status:503}, 'Synthetic error', null],
  ['malformed', {supported:true, editable:true}, '확인하지 못', null],
  ['no active source', {supported:true, editable:true, sources:[{name:'OFF',status:'DISABLED'}]},
    '활성 소스가 없습니다', '/ai-profiles/detail?profile=ORDERS#semantic-context'],
]) {
  test('source setup distinguishes ' + condition + ' and rechecks without writing', async () => {
    const f=fixture();
    let reads=0;
    const api=async (url,options)=>{
      if(url.startsWith('/ai-profiles/semantic?') && ++reads===1){
        if(response.status) throw Object.assign(new Error('Synthetic error'),response);
        return response;
      }
      return f.api(url,options);
    };
    const {elements,find}=panel('PROFILE',api);
    elements.target.value='ORDERS';await elements.target.fire('change');
    const preset=find('select'), preview=find('button','변경 내용과 SQL 미리보기');
    await preview.fire('click');
    assert.ok(find('button','검토한 변경 적용'));
    preset.value='knowledge';await preset.fire('change');
    assert.equal(find('button','검토한 변경 적용'),undefined);
    assert.equal(preview.disabled,true);
    const text=elements.choices.walk().map(n=>n.textContent).join(' ');
    assert.ok(text.includes(hint), text);
    if(condition!=='no active source')assert.doesNotMatch(text,/활성 소스가 없습니다/);
    assert.equal(find('a')?.href??null,destination);
    if(destination)assert.equal(find('a').rel,'noopener noreferrer');
    assert.equal(reads,1);
    await find('button','다시 확인').fire('click');
    assert.equal(reads,2);
    assert.equal(find('a'),undefined);
    assert.equal(elements.target.value,'ORDERS');
    assert.equal(preview.disabled,true);
    const source=elements.choices.walk().filter(n=>n.tag==='select')[1];
    source.value='METRICS';await source.fire('change');
    assert.equal(preview.disabled,false);
    await preview.fire('click');
    assert.ok(find('button','검토한 변경 적용').disabled);
    assert.equal(f.writes.length,0);
  });
}
for(const kind of ['PROFILE','TEAM'])test(kind+' metadata is opt-in, invalidates consent and only updates the selected SQL profile',async()=>{
  const f=fixture(),{elements,find}=panel(kind,f.api);
  Object.assign(f.data.PROFILE,{comments:null,annotations:'FALSE',constraints:'true'});
  f.data.TASK.tools='["GET_DATA"]';f.data.TOOL.tool_params='{"profile_name":"ORDERS"}';
  elements.target.value=kind==='PROFILE'?'ORDERS':'SALES';await elements.target.fire('change');
  const choose=async(i,value)=>{
    const select=elements.choices.walk().filter(n=>n.tag==='select')[i];
    select.value=value;await select.fire('change');
  };
  if(kind==='TEAM'){await choose(0,'0');await choose(1,'GET_DATA');await choose(2,'ORDERS');}
  const box=title=>elements.choices.walk().find(n=>n.tag==='label'&&n.walk().some(v=>v.textContent?.includes(title))).children[0];
  const comments=box('테이블·컬럼 설명'),annotations=box('업무 주석');
  assert.equal(comments.checked,false);assert.equal(annotations.checked,false);
  await choose(kind==='TEAM'?3:0,'custom');
  const preview=find('button','변경 내용과 SQL 미리보기');
  comments.checked=true;await comments.fire('change');await preview.fire('click');
  assert.ok(find('summary','PROFILE · ORDERS · comments'));
  assert.equal(find('summary','PROFILE · ORDERS · annotations'),undefined);
  const old=find('input');old.checked=true;await old.fire('change');
  const oldApply=find('button','검토한 변경 적용');
  annotations.checked=true;await annotations.fire('change');await oldApply.fire('click');
  assert.deepEqual(f.writes,[]);await preview.fire('click');
  assert.ok(elements.review.walk().some(n=>n.textContent?.includes('모델에 전달')));
  assert.ok(find('summary','PROFILE · ORDERS · annotations'));
  assert.equal(find('button','검토한 변경 적용').disabled,true);
  const consent=find('input');consent.checked=true;await consent.fire('change');
  await find('button','검토한 변경 적용').fire('click');
  assert.deepEqual(f.writes.map(w=>[w.profile,w.attribute,w.value]),[['ORDERS','comments','true'],['ORDERS','annotations','true']]);
  assert.match(elements.status.textContent,/실제 호출 미검증/);
});

test('metadata skips enabled settings and rejects stale or unknown states',async()=>{
  const f=fixture(),data=f.data.PROFILE,request={schema:'APP',profile:'ORDERS',flags:['comments','annotations']};
  Object.assign(data,{comments:'TRUE',annotations:'false'});
  const plan=await planPreset(request,f.api);
  assert.deepEqual(plan.edits.map(e=>e.key.attribute),['annotations']);
  data.comments='false';
  await assert.rejects(applyPreset(plan,f.api,f.save,()=>{}));
  for(const v of [undefined,'unknown',42]){
    data.comments=v;await assert.rejects(planPreset(request,f.api));
  }
  assert.deepEqual(f.writes,[]);
});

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
function splitFixture(){
  const f=fixture();
  f.data.TASK.tools='["GET_DATA"]';
  f.data.AGENT.profile_name='ORDERS';
  f.data.TOOL.tool_params='{"profile_name":"ORDERS"}';
  Object.assign(f.data.PROFILE,{status:'ENABLED',semantic_source:'["METRICS"]'});
  f.reason={status:'ENABLED',semantic_source:'[]',memory_store_name:null};
  const base=f.api;
  f.api=async(path,options)=>{
    const form=await base(path,options);
    if(form.target?.kind==='AGENT')form.profiles=['REASONER','ORDERS'];
    if(form.target?.profile==='REASONER')form.value=f.reason[form.target.attribute];
    return form;
  };
  return f;
}
test('requesting SHOWSQL is opt-in for Agent tasks and only changes the instruction on a configured tool',async()=>{
  assert.ok(Object.values(presets).every(flags=>!flags.includes('traceSql')));
  const f=splitFixture(),request={...input,flags:['traceSql']};
  await assert.rejects(planPreset({...request,team:''},f.api));
  const plan=await planPreset(request,f.api);
  assert.deepEqual(plan.edits.map(edit=>[edit.key.kind,edit.key.attribute]),[['TASK','instruction']]);
  assert.equal(f.writes.length,0);
  const text=plan.edits[0].value;
  assert.ok(text.startsWith(f.data.TASK.instruction+'\n'));
  assert.match(text,/SHOWSQL once.*same SQL tool.*same natural-language prompt/);
  assert.match(text,/Never treat the preview as proof/);
  await applyPreset(plan,f.api,f.save,()=>{});
  assert.equal(f.data.TASK.instruction,text);
  assert.equal((await planPreset(request,f.api)).edits.length,0);
  assert.equal(f.writes.length,1);
});
test('split preset checks both profiles and blocks changed links before saving',async()=>{
  const f=splitFixture(),planInput={...input,flags:[],reasoningProfile:'REASONER'};
  const preview=(extra={})=>planPreset({...planInput,...extra},f.api);
  const plan=await preview();
  assert.deepEqual(plan.edits.map(e=>e.key.kind),['AGENT']);
  await assert.rejects(preview({reasoningProfile:'ORDERS'}),/다르게/);
  await assert.rejects(preview({reasoningProfile:'UNKNOWN'}));
  await assert.rejects(preview({flags:['grain']}));
  f.reason.memory_store_name='LINKED';
  await assert.rejects(applyPreset(plan,f.api,f.save,()=>{}),/메모리/);
  f.reason.memory_store_name=null;f.reason.semantic_source='["METRICS"]';
  await assert.rejects(preview(),/시맨틱/);
  f.reason.semantic_source='[]';f.reason.status='DISABLED';
  await assert.rejects(preview(),/활성/);
  f.reason.status='ENABLED';
  for(const value of ['[]','["OFF"]','["METRICS","OFF"]']){
    f.data.PROFILE.semantic_source=value;
    await assert.rejects(preview(),/시맨틱/);
  }
  f.data.PROFILE.semantic_source='["METRICS"]';
  f.data.TASK.tools='["OTHER"]';
  await assert.rejects(preview(),/연결된 SQL/);
  f.data.TASK.tools='["GET_DATA"]';
  f.data.TOOL.tool_params='{"profile_name":"OLD"}';
  await assert.rejects(applyPreset(plan,f.api,f.save,()=>{}));
  assert.equal(f.writes.length,0);
  const both=await preview();
  assert.deepEqual(both.edits.map(e=>e.key.kind),['AGENT','TOOL']);
  await applyPreset(both,f.api,f.save,()=>{});
  assert.equal(f.writes.length,2);
  assert.equal(f.data.AGENT.profile_name,'REASONER');
  assert.equal(JSON.parse(f.data.TOOL.tool_params).profile_name,'ORDERS');
});
test('split selection reviews only the changed assignment and rechecks before export',async()=>{
  const f=splitFixture(),{elements,find}=panel('TEAM',f.api);
  elements.target.value='SALES';await elements.target.fire('change');
  const choose=async(index,value)=>{
    const field=elements.choices.walk().filter(n=>n.tag==='select')[index];
    assert.ok(field.children.some(n=>n.value===value));
    field.value=value;await field.fire('change');
  };
  await choose(0,'0');await choose(1,'GET_DATA');await choose(3,'split');
  const preview=find('button','변경 내용과 SQL 미리보기');
  await preview.fire('click');
  assert.equal(find('button','검토한 변경 적용'),undefined);
  await choose(4,'REASONER');await preview.fire('click');
  assert.ok(find('summary','AGENT · READER · profile_name'));
  assert.equal(find('button','검토한 변경 적용').disabled,true);
  await choose(3,'basic');
  assert.equal(elements.review.children.length,0);
  await choose(3,'split');await choose(4,'REASONER');await preview.fire('click');
  assert.equal(f.writes.length,0);
  const consent=find('input');consent.checked=true;await consent.fire('change');
  await find('button','검토한 변경 적용').fire('click');
  assert.deepEqual(f.writes.map(w=>w.attribute),['profile_name']);
  assert.ok(find('strong','REASONER'));
  assert.ok(find('button','호출 SQL 내보내기'));
  f.versions.PROFILE++;
  await find('button','설정 재검증').fire('click');
  assert.equal(find('button','호출 SQL 내보내기'),undefined);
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
