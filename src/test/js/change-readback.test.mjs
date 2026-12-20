import test from 'node:test';
import assert from 'node:assert/strict';
import {workbenchVerification} from '../../main/resources/static/js/workbench-verification.mjs';
import {diagnose,equivalent,historyBoundary,inspectChange} from '../../main/resources/static/js/change-readback.mjs';

const target={schema:'DEMO',profile:'P'};
const request=()=>({...target,kind:'edit',attribute:'temperature',before:'1',value:'0.5',acknowledged:true,floor:4});
const snapshot=(attributes,id='7')=>({exists:true,profile:{PROFILE_NAME:'P',PROFILE_ID:id,STATUS:'ENABLED'},attributes});
const entry=(seq=5,changes={})=>({seq,actor:'DEMO',profile:'P',eventAt:'now',kind:'EDIT',payload:JSON.stringify({
  outcome:'VERIFIED',attribute:'temperature',before:snapshot({temperature:'1.0'}),after:snapshot({temperature:'.5'}),...changes
})});
function profileApi(entries,attrs={temperature:'.50'},form=x=>x){
  return async (path,options)=>{
    assert.equal(options,undefined);
    const {pathname,searchParams:p}=new URL(path,'http://localhost');
    assert.equal(p.get('profile'),'P');assert.equal(p.get('schema'),'DEMO');
    if(pathname==='/ai-profiles/history'){
      assert.equal(p.get('scope'),'profile');assert.equal(p.get('page'),'1');
      return {entries};
    }
    assert.equal(pathname,'/ai-profiles/attribute');
    const attribute=p.get('attribute');
    return form({target:{...target,attribute},value:attrs[attribute],version:'v1'});
  };
}
test('profile readback needs one new matching verified record, and pins its identity on later checks',async()=>{
  const change=request();
  await historyBoundary(change,profileApi([entry(6),entry(4)]));
  assert.equal(change.floor,6);
  const state=async entries=>(await inspectChange(change,profileApi(entries))).state;
  for(const entries of [[],[entry(6)],[entry(7),entry(8)],[{...entry(7),profile:'OTHER'}],
    [{...entry(7),actor:'OTHER'}],[entry(7,{before:snapshot({temperature:'0'})})],
    [entry(Number.MAX_SAFE_INTEGER+1)],[{...entry(7),payload:'{'}]])
    assert.equal(await state(entries),'unknown');
  assert.equal(await state([entry(7),entry(6)]),'success');
  assert.equal(await state([entry(8)]),'unknown');
  for(const record of [entry(7,{after:null,outcome:'BEFORE_SAVED'}),entry(7,{outcome:'UNCERTAIN'}),
    entry(7,{after:snapshot({temperature:'.5'},'9')}),entry(7,{after:snapshot({temperature:'0'})})])
    assert.equal(await state([record]),'unknown');
});
test('incomplete baseline, missing version, wrong target, and a rejected save cannot pass on a matching value',async()=>{
  const change=request();
  await historyBoundary(change,async()=>{throw Object.assign(new Error(),{status:403});});
  const incomplete=await inspectChange(change,profileApi([entry()]));
  assert.equal(incomplete.state,'unknown');assert.equal(incomplete.problem.reason,'denied');
  for(const form of [x=>({...x,version:null}),x=>({...x,target:{...x.target,schema:'OTHER'}}),x=>({...x,value:undefined})])
    assert.equal((await inspectChange(request(),profileApi([entry()],undefined,form))).state,'unknown');
  assert.equal((await inspectChange({...request(),acknowledged:false},profileApi([entry()]))).state,'unknown');
  assert.equal((await inspectChange(request(),profileApi([entry()],{temperature:'1'}))).state,'mismatch');
});
test('profile creation checks request, full numeric precision, and a stable profile version across reads',async()=>{
  const seed='9007199254740993',attributes='{"seed":'+seed+',"object_list":[{"owner":"DEMO","name":"T"}]}';
  const input={schema:'DEMO',kind:'PROFILE',source:'',sourceVersion:'',name:'P',description:'',status:'ENABLED',attributes,copyFeedback:false};
  const change={kind:'create',...target,input,acknowledged:true,floor:0};
  const attrs={seed,object_list:'[{"name":"T", "owner":"DEMO"}]'};
  const create=r=>entry(1,{attribute:'CREATE_PROFILE',before:{exists:false,operation:'CREATE_PROFILE',request:r},after:snapshot(attrs)});
  const api=(r=input,values=attrs,form)=>profileApi([create(r)],{...values,status:'ENABLED'},form);
  assert.equal((await inspectChange(change,api())).state,'success');
  assert.equal((await inspectChange(change,api({...input,source:'OTHER'}))).state,'unknown');
  assert.equal((await inspectChange(change,api(input,{...attrs,seed:'9007199254740992'}))).state,'mismatch');
  let index=0;
  const changed=await inspectChange(change,api(input,attrs,x=>({...x,version:'v'+(++index)})));
  assert.equal(changed.state,'unknown');assert.equal(changed.problem.reason,'stale');
  assert.equal(equivalent('object_list','[1,2]','[2,1]'),false);
  assert.equal(equivalent('temperature','-0.0100','-1e-2'),true);
  assert.equal(equivalent('comments','true','TRUE'),true);
  assert.equal(equivalent('additional_instructions',' A','A'),false);
});
test('term updates bind the id, old revision, approved content including RDF, actor and new revision',async()=>{
  const original={id:'abc',revision:2,term:'매출',aliases:[],definition:'OLD',criteria:'',enabled:true,rdf:{uri:'local'}};
  const draft={term:'매출',definition:' NEW ',aliases:[' a ','a'],criteria:'',enabled:true};
  const next={...original,revision:3,aliases:['a'],definition:'NEW'};
  const change={kind:'term',schema:'DEMO',original,draft,id:'abc',acknowledged:true};
  const event={format:1,operation:'UPDATE',termId:'abc',before:original,after:next};
  const record={actor:'DEMO',seq:'7',recordedAt:'now',change:event};
  const api=(rows=[next],entries=[record])=>async (path,options)=>{
    assert.equal(options,undefined);
    if(path.startsWith('/business-glossary/list?'))return {rows};
    assert.equal(path,'/business-glossary/history?id=abc');return {entries};
  };
  const state=async (...args)=>(await inspectChange(change,api(...args))).state;
  assert.equal(await state(),'success');
  for(const entries of [[],[record,record],[{...record,actor:'OTHER'}],[{...record,change:{...event,before:{...original,revision:1}}}],
    [{...record,change:{...event,after:{...next,rdf:null}}}]])assert.equal(await state([next],entries),'unknown');
  assert.equal(await state([{...next,revision:4}]),'mismatch');
  assert.equal(await state([{...next,id:'different'}]),'unknown');
  const after={...next,revision:1,rdf:null};
  const create={...change,original:null};
  const read=api([after],[{...record,change:{...event,operation:'CREATE',before:null,after}}]);
  assert.equal((await inspectChange(create,read)).state,'success');
  assert.equal((await inspectChange({...create,id:undefined,acknowledged:false,failure:{reason:'lost'}},read)).state,'unknown');
});
test('safe diagnosis exposes only a code and recovery category',()=>{
  for(const [status,message,reason] of [[401,'','session'],[403,'','denied'],[409,'','stale'],[404,'','missing'],
    [409,'이력 저장소 준비 필요','missing'],[500,'Oracle 오류 1031','denied'],[400,'ORA-00904','execution'],
    [undefined,'ORA-03113','lost'],[504,'','lost'],[undefined,'connection lost','lost'],[undefined,'invalid statement','execution'],
    [409,'변경 이력에서 공통 보관 테이블을 준비해 주세요. 설정 변경은 실행하지 않았습니다.','missing']]){
    const result=diagnose({status,message:message.startsWith('변경 이력')?message:message+' PRIVATE'},true);
    assert.equal(result.reason,reason);assert.doesNotMatch(JSON.stringify(result),/PRIVATE/);
  }
});
function panel(api){
  const el=()=>({append(){},setAttribute(){}});
  let host=el();
  const messages=[],created=[];
  const verifier=workbenchVerification({api,schema:'DEMO',button:el,link(){},el,
    body:()=>host,workspace:()=>host=el(),say:(_,m)=>messages.push(m),created:name=>created.push(name)});
  return {messages,created,verifier,leave:()=>host=el()};
}
test('an approved term stays unconfirmed until history is readable, then checks without submitting again',async()=>{
  const draft={term:'매출',definition:'PRIVATE_DEFINITION',aliases:[],enabled:true,criteria:''};
  const after={...draft,id:'t',revision:1};
  let reads=0,writes=0,installed=false;
  const {verifier,messages}=panel(async path=>{
    reads++;
    if(path.startsWith('/business-glossary/list?'))return {rows:[after]};
    assert.equal(path,'/business-glossary/history?id=t');
    if(!installed)throw Object.assign(new Error('변경 이력 저장소를 준비해 주세요.'),{status:409});
    return {entries:[{actor:'DEMO',seq:'12',recordedAt:'now',change:{format:1,termId:'t',operation:'CREATE',before:null,after}}]};
  });
  await verifier.run({kind:'term',draft,original:null},async()=>{writes++;return after;});
  assert.match(messages.at(-1),/미확인/);
  installed=true;
  assert.equal(await verifier.handle('결과 다시 확인해 줘'),true);
  assert.match(messages.at(-1),/성공/);
  assert.doesNotMatch(messages.join(' '),/PRIVATE_DEFINITION/);
  verifier.clear();
  assert.equal(await verifier.handle('결과 다시 확인해 줘'),false);
  assert.deepEqual([reads,writes],[4,1]);
});
test('late creation evidence selects the new profile only once, and a stale panel cannot submit',async()=>{
  const input={schema:'DEMO',kind:'PROFILE',source:'',sourceVersion:'',name:'P',description:'',status:'ENABLED',attributes:'{"model":"M"}',copyFeedback:false};
  const entries=[];
  let writes=0;
  const {verifier,created,messages}=panel(profileApi(entries,{status:'ENABLED',model:'M'}));
  await verifier.run({kind:'create',profile:'P',input},async()=>{writes++;throw new TypeError('network');});
  assert.match(messages.at(-1),/미확인/);
  assert.deepEqual(created,[]);
  entries.push(entry(1,{attribute:'CREATE_PROFILE',before:{exists:false,operation:'CREATE_PROFILE',request:input},after:snapshot({model:'M'})}));
  for(let i=0;i<2;i++)assert.equal(await verifier.handle('변경 결과 다시 확인'),true);
  assert.match(messages.at(-1),/성공/);assert.deepEqual(created,['P']);
  const stale=panel(async()=>{stale.leave();return {entries:[]};});
  await stale.verifier.run(request(),async()=>{writes++;});
  assert.equal(writes,1);
});
test('an expired login before approval processing prevents the write and discards retry state',async()=>{
  const {verifier}=panel(async()=>{throw new Error('로그인 세션이 만료되었습니다. 다시 로그인해 주세요.');});
  let writes=0;
  await assert.rejects(verifier.run(request(),async()=>{writes++;}),{status:401});
  assert.equal(writes,0);
  assert.equal(await verifier.handle('결과 다시 확인'),false);
});
