// Offline UI check. Use the real templates and modules with synthetic GET responses.
// No login, server, database or model. Save only synthetic downloads to the optional output directory.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
const {chromium}=await import(process.env.LAYOUT_PLAYWRIGHT_MODULE||'playwright');
const base='http://integration.test';
const resources='src/main/resources/';
const template=await fs.readFile(resources+'templates/setup-workbench.html','utf8');
const workbench=template.replace(/data-setup-workbench th:attr="[^"]*"/,'data-setup-workbench data-allowed="true" data-schema="LAB" data-catalog-schema="LAB" data-initial-profile="LAB_PROFILE"')
  .replace(/<option th:each[^>]*>/,'<option value="LAB_PROFILE">LAB_PROFILE')
  .replace('th:src="@{/js/setup-workbench.mjs}"','src="/js/setup-workbench.mjs"');
const picker=await fs.readFile(resources+'templates/fragments/nl2sql-presets.html','utf8');
const team=picker.replace(/data-nl-presets th:attr="[^"]*"/,'data-nl-presets open data-schema="LAB" data-kind="TEAM"')
  .replace(/<option th:each[^>]*>/,'<option value="LAB_TEAM">LAB_TEAM')
  .replace('th:src="@{/js/nl2sql-presets.mjs}"','src="/js/nl2sql-presets.mjs"');
const questionOnly=process.argv.includes('--task-question');
const errors=[],requests=[];
let version=1;
const browser=await chromium.launch({headless:true,executablePath:process.env.LAYOUT_BROWSER});
try{
  const page=await browser.newPage({acceptDownloads:true});
  page.setDefaultTimeout(6000);
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url()),p=url.pathname;
    if(url.origin!==base||request.method()!=='GET'){errors.push('unexpected request');return route.abort();}
    if(p==='/profile'||p==='/team')return route.fulfill({contentType:'text/html; charset=utf-8',body:p==='/team'?team:workbench});
    if(/^\/js\/[a-z0-9-]+\.mjs$/.test(p))return route.fulfill({path:resources+'static'+p,contentType:'text/javascript'});
    if(p==='/favicon.ico')return route.fulfill({status:204});
    requests.push(p);
    const q=Object.fromEntries(url.searchParams);
    if(p==='/catalog-preview/profile'&&q.schema==='LAB'&&q.name==='LAB_PROFILE')
      return route.fulfill({json:{profiles:[{id:'7',name:q.name,status:'ENABLED',modified:String(version),description:'PRIVATE_MARKER'}],
        attributes:[{name:'prompt',value:'PRIVATE_MARKER'}]}});
    const settings={agents:'[{"name":"READER","task":"LOOKUP"}]',tools:'["GET_DATA"]',profile_name:'REASONER',
      instruction:'Use the available data.',tool_params:'{"profile_name":"LAB_PROFILE"}',constraints:'true'};
    if(/^\/ai-agents\/(team|object)\/attribute$/.test(p)&&q.schema==='LAB'&&Object.hasOwn(settings,q.attribute))
      return route.fulfill({json:{target:q,value:settings[q.attribute],version:String(version),maxBytes:32767,
        historyInstalled:true,toolType:'SQL',profiles:['LAB_PROFILE'],tools:['GET_DATA']}});
    errors.push('unhandled '+p);return route.abort();
  });
  const counts={};
  async function downloads(mode,host){
    const picker=host.locator('select'),button=host.getByText('선택한 파일 다운로드',{exact:true});
    const names=[];
    for(const id of ['python','node','java','sql','env']){
      await picker.selectOption(id);
      const preview=await host.locator('pre').textContent();
      const [file]=await Promise.all([page.waitForEvent('download'),button.click()]);
      const source=await fs.readFile(await file.path(),'utf8');
      assert.equal(source,preview);assert.doesNotMatch(source,/PRIVATE_MARKER|REASONER|GET_DATA|DB_COMPANION/);
      if(id!=='env')assert.ok(source.includes(mode==='profile'?'LAB_PROFILE':'LAB_TEAM'));
      const name=file.suggestedFilename();
      assert.ok(['select_ai.py','select-ai.mjs','SelectAi.java','show-sql.sql','run-team.sql','db.env.example'].includes(name),name);
      names.push(name);
      if(process.env.EXPORT_TEST_DIR){
        const dir=path.join(process.env.EXPORT_TEST_DIR,mode);
        await fs.mkdir(dir,{recursive:true});
        await fs.writeFile(path.join(dir,name),source);
      }
    }
    counts[mode]=new Set(names).size;assert.equal(counts[mode],5);
    version++;
    const reject=()=>errors.push('download after target changed');
    page.on('download',reject);
    await button.click();
    await page.locator(mode==='profile'?'[data-wb-status]':'[data-nl-status]').filter({hasText:/바뀌/}).waitFor();
    page.off('download',reject);
  }
  if(!questionOnly){
    await page.goto(base+'/profile');
    await page.locator('[data-wb-input]').fill('현재 프로필로 Python 연동 예제 내보내 줘');
    await page.locator('[data-wb-send]').click();
    const panel=page.locator('[data-wb-body]');
    assert.equal(await panel.locator('select').inputValue(),'python');
    await downloads('profile',panel);
  }
  await page.goto(base+'/team');
  await page.locator('[data-nl-target]').selectOption('LAB_TEAM');
  const choices=page.locator('[data-nl-choices] select');
  await choices.nth(0).selectOption('0');
  await page.getByText(/지시문에 \{query\}가 없습니다/).waitFor();
  if(questionOnly){
    await page.getByRole('button',{name:'질문 전달 문구 추가 미리보기'}).click();
    const review=page.locator('[data-nl-review]');
    await review.getByText(/DBMS_CLOUD_AI_AGENT.SET_ATTRIBUTE/).waitFor();
    assert.deepEqual((await review.locator('pre').allTextContents()).slice(0,2),
      ['Use the available data.','Use the available data.\nUser question: {query}']);
    const apply=review.getByRole('button',{name:'검토한 변경 적용'});
    assert.ok(await apply.isDisabled());
    await review.getByRole('checkbox').check();
    assert.ok(await apply.isEnabled());
    await review.getByRole('button',{name:'취소'}).click();
    assert.equal(await review.textContent(),'');
  }else{
    await choices.nth(1).selectOption('GET_DATA');
    await choices.nth(2).selectOption('LAB_PROFILE');
    await choices.nth(3).selectOption('custom');
    await page.getByText('변경 내용과 SQL 미리보기',{exact:true}).click();
    const section=page.locator('[data-nl-review] details').filter({hasText:'연동 예제 내보내기'});
    await section.locator('summary').click();
    await downloads('team',section.locator('.app-disclosure-body'));
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({fixture:'synthetic',reads:requests.length,...(questionOnly?
    {questionPreview:true,consent:true,cancelled:true}:{downloads:counts,staleBlocked:2})}));
}finally{await browser.close();}
