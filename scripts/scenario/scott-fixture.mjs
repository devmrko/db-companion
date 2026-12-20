import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {styles} from './ontology-query-fixture.mjs';

const source=await readFile('demos/scott/fixture.sql','utf8');
const statements=source.slice(source.indexOf('CREATE TABLE DEPT (')).split(';').map(s=>s.trim()).filter(s=>s&&s!=='COMMIT');
const owner='QC_LAB',token='fixture-scott';
const result={owner,departments:4,employees:14,salary:29025,compensation:31225,verified:true};
const objects=['EMP:TABLE','DEPT:TABLE','PK_EMP:CONSTRAINT','PK_DEPT:CONSTRAINT','FK_EMP_DEPT:CONSTRAINT'];
const existing=id=>['scott-existing','scott-rephrase','scott-follow-up','scott-mismatch'].includes(id);
const recovery=['scott-lost','scott-partial','scott-empty','scott-unknown'];
const grant='GRANT CREATE TABLE TO "QC_LAB";';

export function scottFixture(id){
  const events=[];
  let installed=existing(id),pending=false;
  function respond(path,args,post){
    const action=path.split('/').pop();
    events.push(action);
    if(!post){
      assert.deepEqual(args,{});
      if(action==='verify'){
        assert.ok(installed);
        return {json:{...result,verified:id!=='scott-mismatch'}};
      }
      assert.equal(action,'status');
      if(events.includes('install')&&id==='scott-unknown')return {status:503,json:{error:'OFFLINE'}};
      if(events.includes('install')&&id==='scott-partial')return {json:{owner,objects:['DEPT:TABLE'],missing:[],adminSql:[],canInstall:false}};
      const denied=id==='scott-denied';
      return {json:{owner,objects:installed?objects:id==='scott-conflict'?['EMP:VIEW']:[],
        missing:denied?['CREATE TABLE']:[],adminSql:denied?[grant]:[],canInstall:!installed&&!denied&&id!=='scott-conflict'}};
    }
    if(action==='preview'){
      assert.deepEqual(args,{});assert.equal(pending,false);assert.equal(installed,false);
      pending=true;
      return {json:{token,owner,statements,expires:'2099-01-01T00:00:00Z'}};
    }
    assert.ok(pending);assert.equal(args.token,token);
    if(action==='cancel'){
      assert.deepEqual(args,{token});
      if(id==='scott-offline'&&events.filter(e=>e==='cancel').length===1)return {status:503,json:{error:'OFFLINE'}};
      pending=false;
      return {json:{cancelled:id!=='scott-stale'}};
    }
    assert.equal(action,'install');assert.ok(id==='scott-install'||recovery.includes(id));
    assert.deepEqual(args,{token,confirmed:true});pending=false;
    installed=id==='scott-install'||id==='scott-lost';
    if(recovery.includes(id))return {status:503,json:{error:'OFFLINE'}};
    return {json:result};
  }
  return {events,respond};
}

async function observe({page,scott},chat,id){
  if(id==='scott-cancel')await page.setViewportSize({width:390,height:844});
  await styles(page);
  for(const name of ['common','configuration'])await page.addStyleTag({path:'src/main/resources/static/css/'+name+'.css'});
  const root=page.locator('[data-scott-setup]'),get=k=>root.locator('[data-sc-'+k+']');
  const idle=()=>page.locator('[data-scott-setup][aria-busy=false]').waitFor();
  const {events}=scott;
  async function ask(question){
    await page.locator('[data-wb-input]').fill(question);
    await page.locator('[data-wb-send]').click();
    // Cancelling collapses the workspace. Wait for the request, then assert the expected UI state.
    await page.locator('[data-wb-workspace][aria-busy=false]').waitFor({state:'attached'});
  }
  if(chat){
    await page.locator('.app-assistant-launcher').click();
    const question={
      'scott-rephrase':'기존 SCOTT 데이터 재검증해 줘',
      'scott-follow-up':'스콧에 예제 데이터가 이미 있나요?',
      'scott-review-turns':'SCOTT 설치 확인해 줘',
    }[id]??(existing(id)?'SCOTT 기존 데이터 재검증해 줘':'SCOTT 예제 스키마 설치해 줘');
    await ask(question);
  }
  await idle();
  assert.equal(await root.getAttribute('data-owner'),owner);
  if(id==='scott-follow-up'||id==='scott-review-turns'){
    assert.deepEqual(events,['status']);
    assert.ok(await get('review').isHidden());
    if(id==='scott-follow-up'){
      assert.match(await get('message').textContent(),/EMP와 DEPT 테이블이 모두 있습니다/);
      if(chat)assert.match(await page.locator('[data-wb-log]').innerText(),/EMP와 DEPT 테이블이 모두 있습니다/);
    }
    if(chat){
      await ask(id==='scott-follow-up'?'그럼 다시 검증해 줘':'설치 SQL만 보여 줘');
      await idle();
    }
  }
  if(existing(id)){
    assert.ok(await get('preview').isDisabled());
    if(!chat){await get('verify').click();await idle();}
    if(id==='scott-follow-up'){
      assert.deepEqual(events,['status','verify']);
      if(chat)await ask('기존 데이터가 맞는지 확인해 주세요');
      else await get('verify').click();
      await idle();
    }
    if(chat)assert.match(await page.locator('[data-wb-log]').innerText(),id==='scott-mismatch'?/연결 관계가 다릅니다/:/예제와 일치합니다/);
    const verified=JSON.parse(await get('result').textContent());
    assert.match(await get('message').textContent(),verified.verified?/예제와 일치/:/연결 관계가 다릅니다/);
    return {events,verified};
  }
  if(id==='scott-denied'||id==='scott-conflict'){
    assert.ok(await get('preview').isDisabled());assert.ok(await get('verify').isDisabled());
    assert.ok(await get('review').isHidden());
    assert.match(await get('message').textContent(),id==='scott-denied'?/CREATE TABLE/:/동명 객체/);
    return {events,admin:await get('admin').isVisible(),sql:await get('admin-sql').textContent()};
  }
  if(!chat){await get('preview').click();await idle();}
  await get('review').waitFor();
  assert.deepEqual(events,['status','preview']);
  assert.ok(await get('install').isDisabled());
  assert.equal(await get('sql').textContent(),statements.join(';\n\n')+';');
  assert.equal(statements.filter(s=>s.startsWith('INSERT INTO EMP')).length,14);
  assert.equal(statements.filter(s=>s.startsWith('INSERT INTO DEPT')).length,4);
  assert.ok(!statements.some(s=>/^(?:DROP|DELETE|TRUNCATE|ALTER|GRANT)\b/i.test(s)));
  if(chat){
    assert.doesNotMatch(await page.locator('[data-wb-log]').innerText(),/fixture-scott|INSERT INTO|GRANT /);
    const overflow=await page.locator('[data-wb-workspace]').evaluate(n=>n.scrollWidth-n.clientWidth);
    assert.ok(overflow<=1,'workspace overflow '+overflow);
  }
  if(id==='scott-review-turns'&&chat){
    await ask('그대로 진행해');
    assert.deepEqual(events,['status','preview']);
    assert.ok(await get('install').isDisabled());
    assert.ok(!await get('consent').isChecked());
    assert.match(await page.locator('[data-wb-log] article').last().innerText(),/EMP·DEPT 설치 버튼/);
  }
  await get('consent').check();assert.ok(await get('install').isEnabled());
  if(recovery.includes(id)){
    await get('install').click();await idle();
    assert.ok(await get('review').isHidden());assert.ok(!await get('consent').isChecked());
    assert.ok(await get('install').isDisabled());
    const message=await get('message').textContent();
    const outcome=message.includes('현재 EMP·DEPT')?'matched':message.includes('일부 객체가 있거나')?'partial':
      message.includes('예제 객체가 없습니다')?'absent':message.includes('다시 확인하지 못했습니다')?'unknown':'unexpected';
    return {events,outcome,preview:await get('preview').isEnabled(),verify:await get('verify').isEnabled()};
  }
  if(id==='scott-install'){
    await get('install').click();await idle();
    assert.ok(await get('preview').isDisabled());assert.ok(await get('verify').isEnabled());
    assert.ok(await get('review').isHidden());assert.ok(!await get('consent').isChecked());
    return {events,verified:JSON.parse(await get('result').textContent())};
  }
  if(chat&&['scott-stale','scott-review-turns'].includes(id)){
    await ask('설치 미리보기 취소해 줘');
    await root.waitFor({state:'detached'});
    assert.ok(await page.locator('[data-wb-workspace]').isHidden());
    assert.match(await page.locator('[data-wb-log] article').last().innerText(),/취소했습니다/);
  }else{
    await get('cancel').click();await idle();
    if(id==='scott-offline'){
      assert.ok(await get('install').isDisabled());assert.ok(await get('consent').isDisabled());
      assert.match(await get('message').textContent(),/취소를 확인하지 못했습니다/);
      await get('cancel').click();await idle();
    }
    assert.ok(await get('review').isHidden());assert.ok(await get('install').isDisabled());
    assert.ok(!await get('consent').isChecked());assert.equal(await get('sql').textContent(),'');
    if(id==='scott-stale')assert.match(await get('message').textContent(),/만료/);
  }
  return {events};
}

export function scottPairs(pair){
  const cancelled=['status','preview','cancel'];
  const lost=['status','preview','install','status'];
  for(const [id,expected] of [
    ['scott-lost',{events:[...lost,'verify'],outcome:'matched',preview:false,verify:true}],
    ['scott-partial',{events:lost,outcome:'partial',preview:false,verify:false}],
    ['scott-empty',{events:lost,outcome:'absent',preview:true,verify:false}],
    ['scott-unknown',{events:lost,outcome:'unknown',preview:false,verify:false}],
    ['scott-rephrase',{events:['status','verify'],verified:result}],
    ['scott-follow-up',{events:['status','verify','verify'],verified:result}],
    ['scott-review-turns',{events:cancelled}],
    ['scott-existing',{events:['status','verify'],verified:result}],
    ['scott-mismatch',{events:['status','verify'],verified:{...result,verified:false}}],
    ['scott-install',{events:['status','preview','install','status','verify'],verified:result}],
    ['scott-denied',{events:['status'],admin:true,sql:grant}],
    ['scott-conflict',{events:['status'],admin:false,sql:''}],
    ['scott-cancel',{events:cancelled}],
    ['scott-stale',{events:cancelled}],
    ['scott-offline',{events:[...cancelled,'cancel']}]
  ])pair(id,'/db/scott-demo',(f,c)=>observe(f,c,id),expected);
}
