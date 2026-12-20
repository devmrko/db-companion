import assert from 'node:assert/strict';
import {styles} from './ontology-query-fixture.mjs';

const reason='합성 데이터 검증 완료';
const actor='QC_LAB',recordedAt='2026-12-01T00:00:00Z';
const versions=['기준','후보'].map((name,i)=>({name,id:'r'+(i+1),hash:'hash'+i,number:i+1,actor,recordedAt,terms:1,tables:1}));
const before='운영 지정: v1 · 기준 · 이 세션에 고정: v1 · 기준';
const after='운영 지정: v2 · 후보 · 이 세션에 고정: v1 · 기준';
const head={revision:7,releaseId:'r1'};
const reads=['status','r2','r1'];
const prepared=[...reads,'status'];
const turns=['release-follow-up','release-stale-head','release-stale-hash','release-reset'];
export function releaseFixture(id){
  const events=[];
  function status(changed){
    const event={previous:changed?'r1':'',target:changed?'r2':'r1',reason:changed?reason:'최초 운영 지정'};
    return {storage:'READY',versions,head:changed?{revision:8,releaseId:'r2'}:head,preference:{revision:1,selection:'DEFAULT'},
      selected:'r1',history:[{actor,recordedAt,payload:JSON.stringify(event)}]};
  }
  function respond(path,args,post){
    if(post){
      assert.ok(['release-deploy','release-mismatch','release-offline'].includes(id));
      assert.equal(path,'/semantic-releases/deploy');
      assert.deepEqual(events,prepared);
      assert.deepEqual(args,{id:'r2',reason,expected:head,confirmed:true});
      events.push('deploy');return status(true);
    }
    assert.deepEqual(args,{});
    if(path==='/semantic-releases'){
      events.push('status');
      if(id==='release-offline'&&events.includes('deploy'))return null;
      if(events.filter(e=>e==='status').length===3){
        if(id==='release-stale-head')return status(true);
        if(id==='release-stale-hash')return {...status(false),versions:[versions[0],{...versions[1],hash:'replaced'}]};
      }
      return status(events.includes('deploy')&&id==='release-deploy');
    }
    const version=versions.find(v=>path==='/semantic-releases/'+v.id);
    assert.ok(version,path);events.push(version.id);
    return {...version,content:{name:version.name,owner:actor,terms:[{id:'t',term:'매출',revision:version.number+1,definition:'PRIVATE_DEFINITION'}],
      entries:[{revision:4,document:{source:{table:'ORDERS'}}}]}};
  }
  return {events,respond};
}

async function observe({page,release},chat,id){
  if(id==='release-cancel')await page.setViewportSize({width:390,height:844});
  await styles(page);
  for(const name of ['common','configuration'])await page.addStyleTag({path:'src/main/resources/static/css/'+name+'.css'});
  const root=page.locator('[data-semantic-release]'),get=key=>root.locator('[data-sr-'+key+']');
  const idle=()=>page.locator('[data-semantic-release][aria-busy=false]').waitFor();
  const {events}=release;
  async function ask(question){
    await page.locator('[data-wb-input]').fill(question);
    await page.locator('[data-wb-send]').click();
    await page.locator('[data-wb-workspace][aria-busy=false]').waitFor({state:'attached'});
  }
  if(chat){
    await page.locator('.app-assistant-launcher').click();
    const question=turns.includes(id)?'2번 버전 보여 줘':id==='release-history'?'업무 지식 배포 이력 보여 줘':
      id==='release-compare'?'업무 지식 v2를 운영 버전과 비교해 줘':'업무 지식 v2로 운영 전환해 줘';
    await ask(question);
  }
  await idle();
  assert.equal(await get('current').textContent(),before);
  assert.ok(await get('deploy').isDisabled());
  if(id==='release-history'){
    if(!chat)await root.locator('summary').filter({hasText:'운영 전환 이력'}).click();
    await get('history').waitFor();
    assert.match(await get('history').innerText(),/— → v1 · 기준 · 최초 운영 지정/);
    return {events,visible:true};
  }
  if(!chat){await root.getByRole('button',{name:'후보 · 내용 보기'}).click();await idle();}
  const rows=await get('summary').locator('tr').evaluateAll(nodes=>nodes.map(n=>Array.from(n.cells,c=>c.textContent)));
  assert.equal(JSON.parse(await get('json').textContent()).id,'r2');
  if(chat)assert.doesNotMatch(await page.locator('[data-wb-log]').innerText(),/PRIVATE_DEFINITION|ORDERS/);
  assert.deepEqual(events,chat&&!turns.includes(id)&&id!=='release-compare'?prepared:reads);
  if(turns.includes(id)){
    assert.equal(await get('target').inputValue(),'');
    if(chat)await ask('현재 운영 버전과 비교해 줘');
    else await root.getByRole('button',{name:'후보 · 내용 보기'}).click();
    await idle();
    assert.deepEqual(events,prepared);
    assert.equal(await get('target').inputValue(),'');
    const comparison=await get('summary').locator('tr').evaluateAll(nodes=>nodes.map(n=>Array.from(n.cells,c=>c.textContent)));
    assert.deepEqual(comparison,rows);
    if(chat){
      assert.match(await page.locator('[data-wb-log] article').last().innerText(),/v2.*운영 버전 v1/);
      await ask('이걸로 전환 준비해 줘');
    }else await root.getByRole('button',{name:'후보 · 운영 지정'}).click();
    await idle();
    assert.ok(await get('deploy').isDisabled());
    assert.equal(await get('reason').inputValue(),'');
    if(id.startsWith('release-stale-')){
      assert.equal(await get('target').inputValue(),'');
      assert.ok(await get('detail').isHidden());
      assert.match(await get('message').textContent(),/다시 조회/);
      if(chat){
        await ask('이걸로 전환 준비해 줘');
        assert.match(await page.locator('[data-wb-log] article').last().innerText(),/먼저 업무 지식 버전 번호/);
        assert.equal(await get('target').inputValue(),'');
      }
      return {events,blocked:true,current:await get('current').textContent()};
    }
    assert.equal(await get('target').inputValue(),'r2');
    await get('reason').fill(reason);
    if(id==='release-reset'){
      if(chat){
        await ask('취소');await root.waitFor({state:'detached'});
        await ask('이걸로 전환 준비해 줘');
        assert.match(await page.locator('[data-wb-log] article').last().innerText(),/먼저 업무 지식 버전 번호/);
        assert.equal(await root.count(),0);
      }else{
        await get('target').selectOption('');
        assert.ok(await get('deploy').isDisabled());
        assert.equal(await get('reason').inputValue(),'');
        assert.ok(await get('detail').isHidden());
      }
      return {events,reset:true};
    }
    if(chat){
      await ask('그대로 진행해');
      const log=await page.locator('[data-wb-log]').innerText();
      assert.match(log,/운영 전환 대상은 v2입니다/);
      assert.doesNotMatch(log,/PRIVATE_DEFINITION|ORDERS|합성 데이터 검증 완료/);
    }
    assert.equal(await page.getByRole('dialog',{name:'작업 확인'}).count(),0);
    return {events,rows:comparison,target:await get('target').inputValue(),current:await get('current').textContent()};
  }
  if(id==='release-compare'){
    assert.equal(await get('target').inputValue(),'');
    return {events,rows};
  }
  if(!chat){await root.getByRole('button',{name:'후보 · 운영 지정'}).click();await idle();}
  assert.equal(await get('target').inputValue(),'r2');
  if(chat){
    const overflow=await page.locator('[data-wb-workspace]').evaluate(n=>n.scrollWidth-n.clientWidth);
    assert.ok(overflow<=1,'workspace overflow '+overflow);
  }
  await get('reason').fill(reason);await get('deploy').click();
  const dialog=page.getByRole('dialog',{name:'작업 확인'});
  const summary=await dialog.locator('p').textContent();
  assert.match(summary,/v1 · 기준 → v2 · 후보/);assert.ok(summary.includes(reason));
  assert.deepEqual(events,prepared);
  await dialog.getByRole('button',{name:id==='release-cancel'?'취소':'확인 후 실행'}).click();
  await dialog.waitFor({state:'hidden'});await idle();
  if(id!=='release-cancel'){
    assert.ok(await get('detail').isHidden());
    assert.ok(await get('deploy').isDisabled());
    assert.equal(await get('target').inputValue(),'');
  }
  if(id==='release-offline'){
    assert.ok(!(await get('contents').textContent()));
    assert.ok(await get('target').isDisabled());
    assert.match(await get('message').textContent(),/다시 조회/);
    return {events,current:await get('current').textContent(),blocked:true};
  }
  return {events,current:await get('current').textContent(),message:await get('message').textContent()};
}
export function releasePairs(pair){
  const writes=[...prepared,'deploy','status'];
  const followed=[...prepared,'status'];
  const rows=[['항목','운영 · v1 · 기준','v2 · 후보'],['용어 · 매출','2','3'],['온톨로지·메타데이터 · ORDERS','4','4']];
  for(const [id,expected] of [
    ['release-compare',{events:reads,rows}],
    ['release-follow-up',{events:followed,rows,target:'r2',current:before}],
    ['release-stale-head',{events:followed,blocked:true,current:after}],
    ['release-stale-hash',{events:followed,blocked:true,current:before}],
    ['release-reset',{events:followed,reset:true}],
    ['release-history',{events:['status'],visible:true}],
    ['release-cancel',{events:prepared,current:before,message:''}],
    ['release-deploy',{events:writes,current:after,message:''}],
    ['release-offline',{events:writes,current:'',blocked:true}],
    ['release-mismatch',{events:writes,current:before,message:'운영 버전이나 저장 내용이 예상과 다릅니다. 다시 조회한 뒤 확인하세요.'}]
  ])pair(id,'/semantic-versions',(f,c)=>observe(f,c,id),expected);
}
