import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {integrationFiles} from '../../main/resources/static/js/integration-sources.mjs';
import {exportRequest,exportVersion} from '../../main/resources/static/js/integration-export.mjs';

test('requests for examples do not hijack SQL results, MCP checks or normal lookups',()=>{
  for(const [q,file] of [['연동 예제 내보내기','sql'],['현재 설정으로 Python 코드 내려받기','python'],
    ['Java 연동 예제','java'],['Node.js 호출 예제','node'],['환경 변수 예시 보여줘','env']])
    assert.deepEqual(exportRequest(q),{file,team:false});
  for(const q of ['SQL 조회 결과를 내보내 줘','AI 프로필 보여 줘','MCP 연동 예제','이 프로필에 업무 용어를 연결해 줘','Python 예제 만들지 말고 설명만'])
    assert.equal(exportRequest(q),null);
});
test('only the target name enters standalone sources, including the JDBC and SQL forms',()=>{
  for(const team of ['','LAB_TEAM']){
    const files=integrationFiles({profile:'LAB_PROFILE',team,question:'SYNTHETIC_PRIVATE',password:'SYNTHETIC_PRIVATE',
      credential:'SYNTHETIC_PRIVATE',wallet:'SYNTHETIC_PRIVATE',token:'SYNTHETIC_PRIVATE',rows:[['SYNTHETIC_PRIVATE']]},!team);
    assert.equal(new Set(files.map(f=>f.filename)).size,5);
    const {sql,python,java,node,env}=Object.fromEntries(files.map(f=>[f.id,f.content]));
    assert.doesNotMatch(JSON.stringify(files),/SYNTHETIC_PRIVATE|\/ai-test|\/ai-setup|\.\/.*mjs|wallet|token/i);
    assert.doesNotMatch(env,/^[A-Z_]+=.+$/m);
    const statement=sql.trimEnd().split('\n').at(-1).slice(0,-1);
    const positional=statement.replace(/:(question|approval|conversation_id|human_input)\b/g,'?');
    assert.ok(python.includes(JSON.stringify(statement)));
    assert.ok(java.includes(JSON.stringify(positional)));
    assert.ok(node.includes(JSON.stringify(statement)));
    assert.match(sql,team?/RUN_TEAM.*LAB_TEAM.*:human_input.*:conversation_id.*:approval/:/GENERATE.*LAB_PROFILE.*showsql.*:question.*conversation.*false.*:approval/);
    assert.equal((positional.match(/\?/g)||[]).length,team?3:2);
    if(team)assert.doesNotMatch(JSON.stringify(files),/LAB_PROFILE/);
    const url='data:text/javascript;base64,'+Buffer.from(node).toString('base64');
    const run=(...args)=>spawnSync(process.execPath,['--input-type=module','-e','import '+JSON.stringify(url),'demo',...args],{encoding:'utf8',env:{}});
    const offline=run();
    assert.equal(offline.status,0);assert.ok(offline.stdout.includes(statement));
    assert.notEqual(run(team?'--run-showsql':'--run-team').status,0);
  }
});
test('invalid identifiers and missing, disabled or different targets cannot become examples',async()=>{
  for(const profile of ['',null,'A\nB','X&Y',"X' FROM dual",'A/B','A'.repeat(126)])assert.throws(()=>integrationFiles({profile}));
  for(const values of [[],[{name:'P',id:'1',modified:'now',status:'DISABLED'}],[{name:'OTHER',status:'ENABLED',id:'2',modified:'now'}]])
    await assert.rejects(exportVersion(async()=>({profiles:values}),'LAB',{profile:'P'}));
  await assert.rejects(exportVersion(async()=>({value:'ENABLED',version:'1',target:{team:'T',schema:'OTHER',attribute:'status'}}),'LAB',{team:'T'}));
});
