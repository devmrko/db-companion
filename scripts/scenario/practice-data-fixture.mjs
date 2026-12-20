import assert from 'node:assert/strict';

// Offline example shared with SyntheticDataExecutionTest. Never handle apply or installation.
const owner='QC_LAB',helper='AI_HELPER',version='v1';
const basics={scenario:'sample',questions:'count',rules:'synthetic only',startDate:'2026-01-01',endDate:'2026-01-02',prefix:'TRY_',seed:42};
const recipe={...basics,tables:[{name:'DATA',rows:3,columns:[{name:'STATUS',kind:'CHOICE',values:['OK','CANCEL']}]}]};
const general='실습 데이터를 만들어 줘';
const local='앱 내부 생성안으로 sample 실습 데이터를 준비해 줘. 질문은 count, 규칙은 synthetic only, 기간은 2026-01-01부터 2026-01-02까지, 접두어 TRY_, seed 42, DATA 3행, STATUS는 OK와 CANCEL을 순환해 줘.';
const sql=['CREATE TABLE "TRY_DATA" (\n  "ID" NUMBER PRIMARY KEY,\n  "STATUS" VARCHAR2(256 CHAR) NOT NULL\n)',
  'INSERT INTO "TRY_DATA" ("ID","STATUS") VALUES (?,?)','SELECT "ID","STATUS" FROM "TRY_DATA" ORDER BY "ID"'];
const samples={TRY_DATA:[[1,'OK'],[2,'CANCEL'],[3,'OK']]};
const settings={walletId:'fixture',tnsAlias:'LAB_LOW',targetOwner:owner,preset:'custom',endDate:basics.endDate,prefix:'TRY_',
  criteria:{scenario:'sample',questions:'count',rules:'synthetic only',date:basics.startDate,rows:3}};
const config={version:1,walletPath:'fixture',tnsAlias:'LAB_LOW',preset:'custom',description:'sample',questions:'count',
  rules:'synthetic only',rows:3,startDate:basics.startDate,endDate:basics.endDate,username:owner,prefix:'TRY_',outputDirectory:'scenario-results/TRY_'};
const prompt='Practice brief\nsample\ncount\nsynthetic only';

export function practiceFixture(id){
  const external=id==='practice-prompt',stale=id==='practice-stale';
  let previews=0,cancellations=0,draft=null,step=0;
  function respond(path,args,post){
    if(!post){
      if(path==='/ai-assistant/options'){
        assert.equal(args.refresh,'true');
        return {owner,selected:{owner,name:helper},profiles:[{name:helper,provider:'fixture',model:'local'}],tokens:{profile:helper,version}};
      }
      if(path==='/ai-setup/conversation/catalogue')return [];
      if(path==='/db/demo-data/aliases'){
        assert.equal(args.walletId,'fixture');
        return [{alias:'LAB_LOW',description:'fixture'}];
      }
      if(!external&&path==='/db/demo-data/local')return {owner,storage:'READY',draft};
      return;
    }
    if(path==='/ai-assistant/selection'){
      assert.equal(step++,0);assert.deepEqual(args,{name:helper});return {saved:true};
    }
    if(path==='/ai-assistant/tokens'){
      assert.equal(step++,1);assert.deepEqual(args,{name:helper,version,maxTokens:null,persistent:false,consent:false});
      return {saved:true};
    }
    if(path==='/ai-setup/conversation/message'){
      assert.equal(step++,2);assert.equal(args.helper,helper);assert.equal(args.version,version);
      assert.equal(args.consent,true);assert.equal(args.question,external?general:local);
      if(external)return {action:'demo-prompt',answer:'프롬프트 준비',arguments:{path:'/db/demo-data'}};
      draft=recipe;
      return {action:'demo-data',answer:'생성안 검토',arguments:{recipe}};
    }
    if(external&&path==='/db/demo-data/prompt'){
      assert.deepEqual(args,settings);return {config:JSON.stringify(config),prompt};
    }
    if(!external&&path==='/db/demo-data/local/draft'){
      assert.equal(previews,0);draft=args;return draft;
    }
    if(!external&&path==='/db/demo-data/local/cancel'){
      assert.equal(previews,cancellations+1);
      assert.deepEqual(args,{token:'practice-'+previews});
      cancellations++;
      return {cancelled:!stale};
    }
    if(!external&&path==='/db/demo-data/local/preview'){
      assert.deepEqual(args,recipe);assert.deepEqual(draft,recipe);assert.equal(previews,cancellations);previews++;
      return {token:'practice-'+previews,owner,database:'TEST',input:args,samples,sql};
    }
  }
  // Both paths must reopen the same conditions for a fresh, unchecked preview.
  return {respond,finish(chat){assert.equal(step,chat?3:0);assert.equal(previews,external?0:stale?1:2);assert.equal(cancellations,previews);}};
}

async function dialogue(page,question){
  await page.locator('[data-wb-input]').fill(question);
  await page.locator('[data-wb-send]').click();
  const start=page.locator('[data-wb-dialogue-start]');
  await start.waitFor();assert.ok(await start.isDisabled());
  await page.locator('[data-wb-dialogue-consent]').check();
  await start.click();
}

async function handoff({page},chat){
  if(chat)await dialogue(page,general);
  await page.waitForURL('**/db/demo-data');
  const form=page.locator('[data-demo-form]');
  for(const [key,value] of Object.entries(settings.criteria))await form.locator('[name="'+key+'"]').fill(String(value));
  await form.locator('[name=endDate]').fill(settings.endDate);
  await form.locator('[name=prefix]').fill(settings.prefix);
  await page.locator('[data-demo-build]').click();
  await page.locator('[data-demo-review]').waitFor();
  assert.equal(await page.locator('[data-synthetic-editor]').count(),0);
  return {config:JSON.parse(await page.locator('[data-demo-config]').textContent()),prompt:await page.locator('[data-demo-prompt]').textContent()};
}

async function preview({page},chat,stale=false){
  if(chat)await dialogue(page,local);
  else await page.locator('[data-synthetic-local] > summary').click();
  const editor=page.locator('[data-synthetic-editor][aria-busy=false]');
  const click=name=>editor.getByRole('button',{name,exact:true}).click();
  const fill=(name,value)=>editor.getByLabel(name,{exact:true}).fill(String(value));
  await editor.waitFor();
  if(!chat){
    for(const [label,value] of [['업무 상황','sample'],['대표 질문','count'],['업무 규칙·예외','synthetic only'],
      ['시작일',basics.startDate],['종료일',basics.endDate],['테이블 접두어','TRY_'],['재현용 숫자 (seed)',42]])await fill(label,value);
  }
  await click('다음 · 테이블 구성');
  if(!chat){
    await click('테이블 추가');await fill('테이블 이름 (접두어 제외)','DATA');await fill('행 수',3);
    await click('컬럼 추가');await fill('컬럼 이름','STATUS');
    await editor.locator('select').selectOption('CHOICE');
    await fill('문자 접두어 또는 선택 값 (한 줄에 하나)','OK\nCANCEL');
  }
  await click('생성 코드·샘플 확인');
  const apply=editor.getByRole('button',{name:'검토한 생성안 실행'});
  await apply.waitFor();
  const [input,rows]=(await editor.locator('.app-json-original pre').allTextContents()).map(value=>JSON.parse(value));
  const statements=await editor.locator('pre.app-preview-value').allTextContents();
  const consent=editor.locator('input[type=checkbox]');
  assert.ok(!await consent.isChecked());
  assert.ok(await apply.isDisabled());
  await consent.check();
  assert.ok(await apply.isEnabled());
  const previousButton=await apply.elementHandle();
  const previous=await consent.elementHandle();
  if(chat){
    await page.locator('[data-wb-input]').fill('생성안을 취소해 주세요');
    await page.locator('[data-wb-send]').click();
    await page.locator('[data-wb-workspace][aria-busy=false]').waitFor();
  }else await click('취소');
  await apply.waitFor({state:'hidden'});
  assert.ok(!await previous.evaluate(node=>node.checked));
  assert.ok(await previousButton.evaluate(node=>node.disabled));
  if(stale){
    const warning=editor.locator('[role=status].is-error');
    await warning.waitFor();
    const message=await warning.textContent();
    assert.match(message,/서버에서 취소됐는지 확인하지 못했습니다/);
    assert.doesNotMatch(message,/입력한 조건은 유지됩니다|practice-1/);
    if(chat)assert.equal(await page.locator('[data-wb-status]').textContent(),message);
    return {input,samples:rows,sql:statements,warning:message};
  }
  await editor.locator('[role=status]').filter({hasText:'실행 동의를 해제했습니다'}).waitFor();
  assert.equal(await editor.getByLabel('테이블 접두어',{exact:true}).inputValue(),'TRY_');
  await click('다음 · 테이블 구성');
  assert.match(await editor.locator('details > summary').first().textContent(),/DATA · 3 · STATUS/);
  await click('생성 코드·샘플 확인');
  await apply.waitFor();
  assert.ok(!await consent.isChecked());
  assert.ok(await apply.isDisabled());
  assert.deepEqual(JSON.parse(await editor.locator('.app-json-original pre').first().textContent()),input);
  await click('생성 조건·구성 수정');
  await apply.waitFor({state:'hidden'});
  await editor.getByRole('button',{name:'생성 코드·샘플 확인'}).waitFor();
  assert.equal(await editor.locator('.is-error').count(),0);
  return {input,samples:rows,sql:statements};
}
export function practicePairs(pair){
  pair('practice-prompt','/db/demo-data',handoff,{config,prompt});
  pair('practice-cancel','/db/demo-data',preview,{input:recipe,samples,sql});
  pair('practice-stale','/db/demo-data',(fixture,chat)=>preview(fixture,chat,true),
    {input:recipe,samples,sql,warning:'화면에서 실행 동의를 해제했습니다. 서버에서 취소됐는지 확인하지 못했습니다. 다시 실행하기 전에 생성 실행 이력을 확인하세요.'});
}
