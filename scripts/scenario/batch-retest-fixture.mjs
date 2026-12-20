import assert from 'node:assert/strict';

const owner='QC_LAB',name='QC_PROFILE',version='a'.repeat(64);
const profile={selection:{owner,name},version,provider:'fixture',model:'local'};
const sql='SELECT COUNT(*) FROM QC_ORDERS';
const rows=['Q1','Q2','Q3','Q4'].map(id=>({id,question:'합성 건수 '+id,attempts:1,status:'UNDER_REVIEW'}));

export function trial(row=rows[0]){
  const {id,question}=row,resultId='old-'+id,archiveId='saved-'+id;
  const conditions=JSON.stringify({profileVersion:{scheme:'AI_PROFILE_SHA256_V1',owner,profile:name,value:version},resultId,archiveId});
  const detail={parent:{id,question,expected:'3'},attempts:[{id:'A'+id,parentId:id,input:question,profile:owner+'.'+name,
    elapsedMillis:1500,capturedAt:'2026-01-01T00:00:00Z',sql,snapshotKind:'USER_SELECTED',conditions}]};
  function data(searchId,value,day,hash){
    return {searchId,sql,actor:owner,hash,executedAt:'2026-01-0'+day+'T00:01:00Z',columns:['N'],
      rows:[[{value,truncated:false}]],truncated:false};
  }
  const archive={id:archiveId,version:1,schema:owner,profile:name,question,resultId,
    data:data(resultId,id==='Q1'?'2':'3',1,'b'.repeat(64))};
  const preview={action:'SQL',question,preview:{token:'send-'+id,profile,source:question}};
  const generate={profile,action:'SQL',question,text:sql,id:'new-'+id,requestedAt:'2026-01-02T00:00:00Z'};
  const read={token:'read-'+id,sql,resultId:generate.id,hash:'c'.repeat(64)};
  const execute={resultId:generate.id,data:data(generate.id,id==='Q1'?'3':'4',2,read.hash)};
  return {detail,archive,preview,generate,'execute/preview':read,execute};
}

export function batchRetestFixture(compare=false){
  const events=[];
  let active;
  function respond(path,args,post){
    if(!post){
      if(path==='/ai-test/problems/list')return {rows};
      if(path==='/ai-test/problems/detail')return trial(rows.find(r=>r.id===args.id)).detail;
      if(path==='/ai-executions/results/detail'){
        active=trial(rows.find(r=>'saved-'+r.id===args.id));
        if(compare){
          const target={...profile,version:'d'.repeat(64)};
          active.preview.preview.profile=target;
          active.generate.profile=target;
          active.archive.elapsedMillis=80;
          active.execute.elapsedMillis=60;
          active.generate.elapsedMillis=1200;
        }
        assert.equal(active.archive.id,args.id);
        return active.archive;
      }
      return;
    }
    if(!active)return;
    const action=path.slice('/ai-test/'.length);
    assert.equal(path,'/ai-test/'+action);
    const {question,id}=active.detail.parent;
    const payloads={preview:{action:'SQL',question,useOntology:false,evidenceHash:null,glossary:null},
      generate:{token:'send-'+id,consent:true},'execute/preview':{resultId:'new-'+id},
      execute:{token:'read-'+id,consent:true},cancel:{token:'send-'+id}};
    assert.deepEqual(args,payloads[action]);
    events.push(id+' '+action);
    return action==='cancel'?{cancelled:true}:active[action];
  }
  return {events,respond};
}

export const batchExpected={
  summary:'비교 2/4건 · 개선율 100% (이전 불일치 1건 중 1건 개선) · 회귀 1건 · 제외 2건 · 남은 질문 0건',
  events:['Q1 preview','Q1 generate','Q1 execute/preview','Q1 execute','Q2 preview','Q2 generate','Q2 execute/preview','Q2 execute','Q3 preview','Q3 cancel']
};

export async function observeBatch({page,batch},chat,compare=false){
  if(chat){
    await page.locator('[data-wb-input]').fill('실패·복구 기록 메뉴는 어디에 있나요?');
    await page.locator('[data-wb-send]').click();
    // Keep the target in the intercepted page. The real link opens another tab.
    const link=page.locator('[data-wb-body] a[href="/ai-test/problems"]').last();
    await page.goto(await link.evaluate(anchor=>anchor.href));
  }
  for(const row of rows)await page.locator('[data-batch-parent="'+row.id+'"]').check();
  await page.locator('[data-batch-retest]').click();
  const panel=page.locator('[data-batch-trials]');
  await panel.locator('input.form-control').fill('QC-V1');
  const start=panel.locator('[data-batch-start]');
  assert.ok(await start.isDisabled());
  await panel.locator('input[type=checkbox]').check();
  if(compare){
    await panel.locator('[data-batch-version]').selectOption(version);
    assert.ok(await start.isDisabled());
    await panel.locator('input[type=checkbox]').check();
  }
  await start.click();
  for(const row of rows.slice(0,2)){
    for(const prefix of ['','execution-']){
      const control=key=>page.locator('[data-test-'+prefix+key+']');
      await control('dialog').waitFor();
      if(compare&&!prefix)assert.match(await control('preview-meta').textContent(),/aaaaaaaaaaaa → dddddddddddd/);
      assert.equal(await control(prefix?'sql':'prompt').textContent(),prefix?sql:row.question);
      assert.ok(await control('run').isDisabled());
      assert.ok(!await control('consent').isChecked());
      await control('consent').check();
      await control('run').click();
    }
  }
  await page.locator('[data-test-dialog] [data-batch-dialog-stop]').click();
  const summary=panel.locator('[data-batch-summary]').filter({hasText:'남은 질문 0건'});
  await summary.waitFor();
  const result={summary:await summary.textContent(),events:batch.events};
  if(compare){
    const metrics=panel.locator('[data-batch-metrics]');
    const first=panel.locator('summary').filter({hasText:rows[0].question}).first();
    await first.click();
    const controls=panel.locator('[data-review=aggregationError]');
    await controls.nth(0).selectOption('yes');
    const cells=()=>metrics.locator('tbody tr').evaluateAll(nodes=>nodes.map(n=>Array.from(n.cells,c=>c.textContent)));
    assert.deepEqual((await cells())[3].slice(1),['—','—','0']);
    await controls.nth(1).selectOption('no');
    result.metrics=await cells();
  }
  return result;
}

export const versionExpected={...batchExpected,metrics:[
  ['정답률','50%','50%','2'],['평균 SQL 생성 시간','1500 ms','1200 ms','2'],
  ['평균 SQL 실행 시간','80 ms','60 ms','2'],['집계 오류','1','0','1'],['불필요한 조인','—','—','0']
]};
