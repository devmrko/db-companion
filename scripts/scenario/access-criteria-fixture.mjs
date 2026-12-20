import assert from 'node:assert/strict';

export const customExpected=['EAST_ONLY · 일치','GUEST · 일치','AUDIT · 미확인'];
export async function customAccess({page},chat){
  if(chat){
    await page.locator('[data-wb-input]').fill('MCP 접근 결과를 비교해 줘');
    await page.locator('[data-wb-send]').click();
  }else await page.locator('[data-dds-runtime] details summary').first().click();
  const host=page.locator(chat?'[data-wb-body]':'[data-mcp-comparison]');
  const field=(key,i=0)=>host.locator('[data-access-field="'+key+'"]').nth(i);
  const mode=host.locator('[data-access-mode]');
  await mode.selectOption('custom');
  const result=host.locator('[role=status]');
  const summary={version:2,source:'EXTERNAL_SUMMARY',route:'LAB',tool:'list_stock',checkedAt:'2026-01-01T00:00:00Z',
    results:[{id:'GUEST',status:'DENIED',http:401},{id:'EAST_ONLY',status:'RETURNED',counts:{중부:0,동부:2,서부:0},other:0,
      masked:{원가:2},identityMatch:true,uniqueKeys:true}]};
  const choose=()=>host.locator('input[type=file]').setInputFiles({name:'test.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify(summary))});
  const fill=async (key,v,i)=>field(key,i).fill(v);
  await fill('route',summary.route);await fill('tool',summary.tool);await fill('scopes','동부, 서부, 중부');await fill('columns','원가');
  await fill('id','EAST_ONLY');await fill('count','2');await fill('masked','2');await fill('id','GUEST',1);
  await field('rule',1).selectOption('401');
  await host.getByRole('button',{name:'사용자 추가'}).click();
  await fill('id','AUDIT',2);
  await choose();await result.locator('details').nth(2).waitFor();
  const statuses=await result.locator('summary').allTextContents();
  assert.match(await result.textContent(),/3개 중 2개 일치/);
  assert.match(await result.textContent(),/동부 2건 · 서부 0건/);
  assert.doesNotMatch(await result.textContent(),/울산|창원/);
  await fill('count','3');
  assert.equal(await result.locator('details,button').count(),0);
  await fill('masked','3');
  await host.getByRole('button',{name:'이 사용자 삭제'}).last().click();
  await choose();await result.locator('details').nth(1).waitFor();
  assert.match(await result.textContent(),/범위별 건수 불일치.*마스킹 건수 불일치/);
  assert.match(await result.textContent(),/2개 중 1개 일치/);
  await field('sum').selectOption('원가');
  await fill('masked','1');await fill('total','-5');
  await field('rule',1).selectOption('403');
  summary.sumColumn='원가';
  Object.assign(summary.results[1],{counts:{동부:3,서부:0,중부:0},masked:{원가:1},total:-5});
  await choose();await result.locator('details').nth(1).waitFor();
  assert.match(await result.textContent(),/원가 공개 합계 -5/);
  assert.match(await result.textContent(),/예상과 다른 거부 코드/);
  assert.deepEqual(await result.locator('summary').allTextContents(),['EAST_ONLY · 일치','GUEST · 불일치']);
  await mode.selectOption('sample');
  assert.equal(await result.textContent(),'');
  await choose();await result.locator('.app-notice').waitFor();
  assert.equal(await result.locator('button').count(),0);
  return statuses;
}
