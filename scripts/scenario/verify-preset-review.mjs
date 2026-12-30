// Synthetic responses only. Recovery intercepts reviewed POSTs in memory and drops a response.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {checkSetupTab} from './source-setup-tab.mjs';
import {startFixtureDiagnostics} from './fixture-diagnostics.mjs';
const {chromium} = await import(process.env.LAYOUT_PLAYWRIGHT_MODULE || 'playwright');
const [kind, variant] = process.argv.slice(2);
const checkPrerequisite = ['permission_missing','unprepared'].includes(variant);
assert.ok(['PROFILE', 'TEAM'].includes(kind) && (checkPrerequisite || ['cancel', 'failure', 'recovery','ready'].includes(variant)));
const team = kind === 'TEAM';
const target = team ? 'LAB_TEAM' : 'LAB_PROFILE';
const base = 'https://preset.invalid';
const resources = 'src/main/resources/';
const parent = await readFile(resources + 'templates/' + (team ? 'ai-agents' : 'ai-profiles') + '.html', 'utf8');
assert.ok(parent.includes("fragments/nl2sql-presets :: picker('" + kind + "'"));
const html = (await readFile(resources + 'templates/fragments/nl2sql-presets.html', 'utf8'))
  .replace('data-nl-presets th:attr="data-schema=${selectedSchema},data-kind=${kind}"',
    'data-nl-presets open data-schema="LAB" data-kind="' + kind + '"')
  .replace(/<option th:each="item[^>]+>/, '<option value="' + target + '">' + target)
  .replace('th:src="@{/js/nl2sql-presets.mjs}"', 'src="/js/nl2sql-presets.mjs"');
const originals = {
  LAB_PROFILE: {constraints:'false',comments:null,annotations:'FALSE',additional_instructions:'Keep dates.',semantic_source:'["EXISTING"]'},
  LAB_TEAM: {agents:'[{"name":"READER","task":"LOOKUP"}]'},
  READER: {profile_name:'REASONER'},
  LOOKUP: {instruction:'Answer {query}', tools:'["GET_DATA"]', enable_human_tool:'false'},
  GET_DATA: {tool_params:'{"profile_name":"LAB_PROFILE"}'},
};
const names = {TASK:'LOOKUP', TOOL:'GET_DATA', AGENT:'READER'};
const errors = [];
let objects = structuredClone(originals), interruption;
let revision = 1, reads = 0;
let prerequisite = checkPrerequisite ? variant : null, sourceReads = 0;
const browser = await chromium.launch({headless:true, chromiumSandbox:true, executablePath:process.env.LAYOUT_BROWSER});
let diagnostics;
try {
  const page = await browser.newPage({serviceWorkers:'block'});
  diagnostics=await startFixtureDiagnostics(page,{
    directory:process.env.QC_IMPROVEMENTS==='1'?process.env.QC_FIXTURE_DIAGNOSTICS_DIR:undefined,
    name:'preset-'+kind+'-'+variant,origin:base,
    selectors:{target:'[data-nl-target]',options:'[data-nl-choices] select',changes:'[data-nl-review] details',
      consent:'[data-nl-review] input[type=checkbox]',status:'[data-nl-status]'}
  });
  page.setDefaultTimeout(5000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('download', () => errors.push('Unexpected download'));
  await page.context().route('**/*', async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname;
    const q = Object.fromEntries(url.searchParams);
    if(variant==='ready'&&request.method()==='POST'&&url.href===base+'/ai-profiles/attribute'){
      const body=request.postDataJSON();
      if(body.profile!=='LAB_PROFILE'||body.schema!=='LAB'||body.version!==String(revision)||
          body.attribute!==[null,'comments','annotations'][revision]||body.value!=='true'){
        errors.push('Unexpected metadata change');
        return route.abort();
      }
      objects.LAB_PROFILE[body.attribute]=body.value;
      revision++;
      return route.fulfill({json:{verified:true}});
    }
    if (interruption && request.method() === 'POST' && url.origin === base && !url.search) {
      const body = request.postDataJSON();
      const step = interruption.requests++;
      const task = team && step === 3;
      const name = task ? 'LOOKUP' : 'LAB_PROFILE';
      const endpoint = task ? '/ai-agents/object/attribute' : '/ai-profiles/attribute';
      const attribute = ['constraints','semantic_source','additional_instructions','enable_human_tool'][step];
      const approved = interruption.plan[step];
      if (interruption.lost || path !== endpoint || body.schema !== 'LAB' || body.attribute !== attribute ||
          !approved || body.value !== approved[1] || body.version !== String(task ? 1 : revision) ||
          (task ? body.name !== name || body.kind !== 'TASK' : body.profile !== name)) {
        errors.push('Unreviewed or repeated save');
        return route.abort();
      }
      const drop = team ? task : step === 0;
      if (!drop || interruption.outcome !== 'not-saved') {
        objects[name][attribute] = body.value;
        if (!task) revision++;
      }
      if (drop) {
        interruption.lost = true;
        return route.abort('connectionreset');
      }
      return route.fulfill({json:{verified:true}});
    }
    if (request.method() === 'GET' && url.origin === base) {
      if (path === '/') return route.fulfill({contentType:'text/html; charset=utf-8', body:html});
      if (path === '/favicon.ico') return route.fulfill({status:204});
      if (/^\/js\/[a-z0-9-]+\.mjs$/.test(path)) {
        return route.fulfill({path:resources + 'static' + path, contentType:'text/javascript'});
      }
      if (q.schema === 'LAB') {
        if ((team || checkPrerequisite) && path === '/ai-profiles/semantic') {
          sourceReads++;
          if (prerequisite === 'permission_missing') {
            return route.fulfill({status:403, json:{error:'Synthetic access denied'}});
          }
          if (prerequisite === 'unprepared') {
            return route.fulfill({json:{supported:true, editable:true, sources:[{name:'OFF',status:'DISABLED'}]}});
          }
          return route.fulfill({json:{supported:true, editable:true,
            sources:[{name:'METRICS',status:'ENABLED'}, {name:'OFF',status:'DISABLED'}]}});
        }
        let name;
        if (path === '/ai-profiles/attribute' && q.profile === 'LAB_PROFILE') name = q.profile;
        if (team && path === '/ai-agents/team/attribute' && q.team === 'LAB_TEAM') name = q.team;
        if (team && path === '/ai-agents/object/attribute' && names[q.kind] === q.name) name = q.name;
        if (name && Object.hasOwn(objects[name], q.attribute)) {
          reads++;
          if (interruption?.lost && interruption.outcome === 'unavailable') {
            return route.fulfill({status:503,json:{error:'Synthetic read unavailable'}});
          }
          return route.fulfill({json:{target:q, value:objects[name][q.attribute],
            version:String(name === 'LAB_PROFILE' ? revision : name === 'LOOKUP' && interruption?.lost &&
              interruption.outcome === 'saved' ? 2 : 1), maxBytes:32767,
            historyInstalled:true, toolType:'SQL', profiles:['LAB_PROFILE'], tools:['GET_DATA']}});
        }
      }
    }
    errors.push(request.method() + ' ' + path);
    return route.abort();
  });
  const choices = page.locator('[data-nl-choices] select');
  const review = page.locator('[data-nl-review]');
  const consent = review.getByRole('checkbox');
  const apply = review.getByRole('button',{name:'검토한 변경 적용'});
  async function selectTarget() {
    diagnostics?.stage('select profile or team');
    await page.goto(base);
    await page.locator('[data-nl-target]').selectOption(target);
    if (team) {
      await choices.nth(0).selectOption('0');
      await choices.nth(1).selectOption('GET_DATA');
      await choices.nth(2).selectOption('LAB_PROFILE');
      if (checkPrerequisite) return;
      await choices.nth(3).selectOption('advanced');
      await choices.nth(4).selectOption('METRICS');
      assert.equal(await choices.nth(4).locator('option[value="OFF"]').count(), 0);
    } else {
      assert.equal(await choices.first().inputValue(), 'basic');
    }
  }
  const show = page.getByRole('button',{name:'변경 내용과 SQL 미리보기'});
  async function preview(remaining) {
    diagnostics?.stage('review changes and SQL');
    const before = reads;
    await show.click();
    await consent.waitFor();
    assert.ok(reads > before);
    assert.ok(await apply.isDisabled());
    assert.ok(!await consent.isChecked());
    const entries = await review.locator('details').evaluateAll(rows =>
      rows.map(row => Array.from(row.querySelectorAll('pre'), n => n.textContent)));
    if (remaining) {
      assert.deepEqual(entries, remaining);
      return entries;
    }
    assert.deepEqual(entries[0].slice(0,2), ['false','true']);
    assert.match(entries[0][2], /DBMS_CLOUD_AI\.SET_ATTRIBUTE/);
    assert.ok(entries.some(([old,next]) => old === 'Keep dates.' && next.startsWith(old + '\n')));
    if (team) {
      assert.ok(entries.some(([old,next]) => old === '["EXISTING"]' && next === '["EXISTING","METRICS"]'));
      assert.ok(entries.some(([old,next,sql]) => old === 'Answer {query}' && next.startsWith(old + '\n')
        && sql.includes('DBMS_CLOUD_AI_AGENT.SET_ATTRIBUTE')));
    }
    return entries;
  }
  async function checkSetup() {
    await selectTarget();
    const preset = choices.nth(team ? 3 : 0);
    const source = choices.nth(team ? 4 : 1);
    const host = page.locator('[data-nl-choices]');
    const retry = host.getByRole('button',{name:'다시 확인'});
    const mode = team ? 'advanced' : 'knowledge';
    // A basic preview is still available and can never authorize the new selection.
    await show.click();
    await consent.check();
    assert.ok(await apply.isEnabled());
    await preset.selectOption(mode);
    await retry.waitFor();
    assert.equal(sourceReads, 1);
    assert.equal(await review.textContent(), '');
    assert.ok(await show.isDisabled());
    assert.equal(await source.count(), 0);
    const denied = variant === 'permission_missing';
    const message = await host.innerText();
    assert.equal(message.includes('Synthetic access denied'), denied);
    assert.equal(message.includes('활성 소스가 없습니다'), !denied);
    const help = host.getByRole('link');
    diagnostics?.stage('check prerequisite tab and return');
    await checkSetupTab(page,help,denied);
    assert.equal(sourceReads,1);
    // Only the synthetic dependency changes. Never install or grant access in this test.
    prerequisite = null;
    await retry.click();
    await source.waitFor();
    assert.equal(sourceReads, 2);
    assert.equal(await page.locator('[data-nl-target]').inputValue(), target);
    assert.equal(await preset.inputValue(), mode);
    assert.equal(await help.count(), 0);
    assert.ok(await show.isDisabled());
    assert.deepEqual(await source.locator('option').evaluateAll(nodes=>nodes.map(n=>n.value)), ['', 'METRICS']);
    await source.selectOption('METRICS');
    const entries = await preview();
    assert.ok(entries.some(([old,next]) => old === '["EXISTING"]' && next === '["EXISTING","METRICS"]'));
    assert.equal(sourceReads, 3);
    await preset.selectOption('basic');
    assert.equal(await review.textContent(), '');
    assert.ok(await show.isEnabled());
  }
  async function checkInterruption(outcome) {
    objects = structuredClone(originals);
    revision = 1;
    interruption = null;
    await selectTarget();
    const plan = await preview();
    assert.equal(plan.length, team ? 5 : 2);
    const lostAt = team ? 3 : 0;
    const status = page.locator('[data-nl-status]');
    await consent.check();
    interruption = {outcome, plan, lost:false, requests:0};
    diagnostics?.stage('simulate response loss '+outcome);
    await apply.click();
    await status.filter({hasText:'중단했습니다'}).waitFor();
    assert.ok(interruption.lost);
    assert.equal(await review.getByText('저장 결과 미확인',{exact:true}).count(), 1);
    assert.equal(await review.getByText('재조회 일치',{exact:true}).count(), lostAt);
    assert.ok(await apply.isDisabled() && await consent.isDisabled());
    assert.ok(!await consent.isChecked());
    assert.equal(await page.locator('[data-nl-target]').inputValue(), target);
    if (outcome === 'unavailable') {
      await show.click();
      await status.filter({hasText:'Synthetic read unavailable'}).waitFor();
      assert.equal(await review.textContent(), '');
      assert.equal(await apply.count(), 0);
    } else {
      await preview(plan.slice(lostAt + Number(outcome === 'saved')));
    }
    assert.equal(interruption.requests, lostAt + 1);
    assert.deepEqual(errors, []);
    interruption = null;
  }
  async function checkReview() {
    await selectTarget();
    const initial = await preview();
    await consent.check();
    assert.ok(await apply.isEnabled());
    await review.getByRole('button',{name:'취소'}).click();
    assert.equal(await review.textContent(), '');
    assert.equal(await page.locator('[data-nl-target]').inputValue(), target);
    assert.deepEqual(await preview(), initial);
    if (variant === 'cancel') {
      await selectTarget();
      assert.deepEqual(await preview(), initial);
      return;
    }
    // Another session changed the profile after review. The UI must stop before writing.
    revision++;
    objects.LAB_PROFILE.constraints = 'true';
    const before = reads;
    await consent.check();
    await apply.click();
    await page.locator('[data-nl-status]').filter({hasText:/중단.*바뀌/}).waitFor();
    assert.ok(reads > before);
    assert.ok(await apply.isDisabled());
    assert.ok(!await consent.isChecked());
    assert.equal(await review.getByText('재조회 일치',{exact:true}).count(), 0);
  }
  async function checkMetadata(){
    await selectTarget();
    const host=page.locator('[data-nl-choices]');
    const comments=host.getByRole('checkbox',{name:'테이블·컬럼 설명 포함'});
    const annotations=host.getByRole('checkbox',{name:'업무 주석 포함'});
    assert.ok(!await comments.isChecked()&&!await annotations.isChecked());
    await preview();
    await consent.check();
    await review.getByRole('button',{name:'취소',exact:true}).click();
    await choices.nth(team?3:0).selectOption('custom');
    await comments.check();await show.click();await consent.check();
    await annotations.check();
    assert.equal(await consent.count(),0);
    await show.click();await consent.waitFor();
    assert.ok(await apply.isDisabled());
    assert.equal(revision,1);
    assert.ok((await review.textContent()).includes('모델에 전달'));
    const rows=review.locator('details');
    assert.equal(await rows.count(),2);
    for(const [i,name] of ['comments','annotations'].entries()){
      assert.ok((await rows.nth(i).textContent()).includes('PROFILE · LAB_PROFILE · '+name));
      assert.ok((await rows.nth(i).textContent()).includes('DBMS_CLOUD_AI.SET_ATTRIBUTE'));
    }
    diagnostics?.stage('apply reviewed metadata and verify persisted settings');
    await consent.check();await apply.click();
    const verify=review.getByRole('button',{name:'설정 재검증'});
    await verify.waitFor();await verify.click();
    await page.locator('[data-nl-fields]:enabled').waitFor();
    assert.ok((await page.locator('[data-nl-status]').textContent()).includes('실제 호출 미검증'));
    assert.ok((await review.textContent()).includes(team?'RUN_TEAM':'DBMS_CLOUD_AI.GENERATE'));
    await show.click();await verify.waitFor();
    assert.equal(await consent.count(),0);
    assert.equal(revision,3);
    assert.deepEqual(objects,{...originals,LAB_PROFILE:{...originals.LAB_PROFILE,comments:'true',annotations:'true'}});
  }
  const outcomes = ['not-saved','saved','unavailable'];
  if(variant==='ready')await checkMetadata();
  else if (checkPrerequisite) await checkSetup();
  else if (variant === 'recovery') {
    for (const outcome of outcomes) await checkInterruption(outcome);
  } else await checkReview();
  assert.deepEqual(errors, []);
  await diagnostics?.finish(false);
  console.log(JSON.stringify({passed:true, fixture:'synthetic', kind, variant, reads, databaseWrites:0,
    outcomes:variant === 'recovery' ? outcomes : []}));
} catch(error) {
  await diagnostics?.finish(true).catch(reportError=>console.error('Fixture diagnostics failed:',reportError.name));
  throw error;
} finally {
  await browser.close();
}
