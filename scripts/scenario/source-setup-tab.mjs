import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// Only a destination stub is served. Validate its anchor against the actual
// template, without simulating an administrator, a grant or a successful save.
export async function checkSetupTab(page,link,denied){
  const path=denied?'/db/admin-help':'/ai-profiles/detail?profile=LAB_PROFILE';
  const id=denied?'semantic-access':'semantic-context';
  const template=denied?'admin-help':'fragments/semantic-context';
  const html=await readFile('src/main/resources/templates/'+template+'.html','utf8');
  assert.ok(html.includes('id="'+id+'"'));
  assert.equal(await link.getAttribute('href'),path+'#'+id);
  assert.equal(await link.getAttribute('target'),'_blank');
  assert.equal(await link.getAttribute('rel'),'noopener noreferrer');
  const original=page.url(),url=new URL(path,original).href;
  const context=page.context();
  await context.route(u=>u.origin+u.pathname+u.search===url,route=>{
    if(route.request().method()!=='GET')return route.fallback();
    return route.fulfill({contentType:'text/html',body:'<section id="'+id+'">Fixture</section>'});
  },{times:1});
  const [child]=await Promise.all([context.waitForEvent('page',{timeout:6000}),link.click()]);
  try{
    await child.locator('#'+id).waitFor({timeout:6000});
    assert.equal(child.url(),url+'#'+id);
    assert.ok(await child.evaluate(()=>window.opener===null));
  }finally{await child.close();}
  assert.equal(page.url(),original);
}
