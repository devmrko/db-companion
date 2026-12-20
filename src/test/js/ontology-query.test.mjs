import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {comparedChecks} from '../../main/resources/static/js/ontology-business-review.mjs';
import {matchesRevision} from '../../main/resources/static/js/ontology-result-check.mjs';
import {productChoices,mappedFilter,ontologyFilterLabels,selectedRoute,groupedTables,columnPage,routeArrow,resultPage,analysisMissing} from '../../main/resources/static/js/ontology-query.mjs';
import {conditionRequest,manageQuestion,questionEdit} from '../../main/resources/static/js/workbench-turn.mjs';
import {breakdownChoices,currentRows,sameQueryRows} from '../../main/resources/static/js/ontology-drill.mjs';
import {baselineRows,compareRows} from '../../main/resources/static/js/business-baseline.mjs';

test('saved revision requires both attempts and the exact linked execution including all displayed cells',()=>{
  const search={question:'count'},schema='APP';
  const draft={previousSql:'SELECT COUNT(x) FROM t',sql:'SELECT COUNT(DISTINCT x) FROM t',profile:'APP.P'};
  const result={actor:schema,hash:'current',executedAt:'now',sql:draft.sql,columns:['N'],rows:[[{value:'3',truncated:false}]],truncated:false};
  const context={search,schema,draft,result},receipt={id:'q',archiveId:'a'};
  const data={...result,searchId:'r'};
  const snapshot={id:'a',schema,profile:'P',question:'count',resultId:'r',data};
  const attempt={parentId:'q',input:'count',snapshotKind:'USER_SELECTED',profile:'APP.P'};
  const before={...attempt,sql:draft.previousSql,conditions:JSON.stringify({ontologyRevision:'BEFORE'})};
  const after={...attempt,sql:draft.sql,conditions:JSON.stringify({ontologyRevision:'AFTER',archiveId:'a',resultId:'r'})};
  const detail={parent:{id:'q',question:'count'},attempts:[after,before]};
  assert.ok(matchesRevision(context,receipt,detail,snapshot));
  for(const change of [{id:'b'},{resultId:'other'},{schema:'OTHER'},{data:{...data,searchId:'old'}},
      {data:{...data,executedAt:'earlier'}},{data:{...data,rows:[[{value:'4',truncated:false}]]}}]){
    assert.equal(matchesRevision(context,receipt,detail,{...snapshot,...change}),false);
  }
  for(const attempts of [[after],[before,before,after],[before,{...after,parentId:'other'}],[after,{...before,sql:'other'}]]){
    assert.equal(matchesRevision(context,receipt,{...detail,attempts},snapshot),false);
  }
});

test('a repeated question and identical SQL cannot substitute for the current search or schema',()=>{
  const search={id:'current',schema:'APP',question:'count'};
  const draft={searchId:search.id,hash:'version',sql:'SELECT COUNT(*) FROM t'};
  const result={...draft,columns:['N'],rows:[[{value:'3',truncated:false}]],truncated:false};
  const context={search,draft,result,schema:'APP',question:'count'};
  assert.ok(currentRows(context));
  for(const change of [{schema:'OTHER'},{question:'count by type'},{draft:{...draft,searchId:'prior'}},
    {result:{...result,searchId:'prior'}},{result:{...result,sql:'SELECT 3 FROM dual'}},{result:{...result,hash:'prior'}}]){
    assert.equal(sameQueryRows({...context,...change}),false);
  }
  const expected=baselineRows('3');
  for(const incomplete of [{...result,truncated:true},{...result,rows:[[{value:'3',truncated:true}]]}]){
    assert.equal(currentRows({...context,result:incomplete}),false);
    assert.equal(compareRows(expected,incomplete),'clipped');
  }
  assert.equal(compareRows(expected,{...result,rows:[]}),'MISMATCH');
  assert.equal(compareRows(baselineRows('3\t0'),result),'columns');
});

test('revision matches selected checks by term, version, kind and expected expression, not position',()=>{
  const a={term:'metric',revision:2,kind:'FILTER',expected:'CODE > 1',status:'NOT_FOUND'};
  const b={...a,expected:'CODE < 5'};
  const comparison={businessChecks:[a,b],checkNumbers:[2]};
  const match={...b,status:'FOUND'};
  assert.deepEqual(comparedChecks(comparison,[match,a]),[{row:b,status:'FOUND'}]);
  for(const current of [[],[a],[match,match],[{...match,revision:3}],[{...match,term:'other'}],[{...match,kind:'FORMULA'}]]){
    assert.deepEqual(comparedChecks(comparison,current),[{row:b,status:'MANUAL'}]);
  }
  assert.deepEqual(comparedChecks({...comparison,businessChecks:[b,b]},[match]),[{row:b,status:'MANUAL'}]);
});
import {reviewedFollowUp} from '../../main/resources/static/js/ontology-follow-up.mjs';
import {analysisPreview,analysisRequest} from '../../main/resources/static/js/ontology-analysis.mjs';
const analysisQuestion=async(...args)=>(await analysisPreview(...args))?.next??null;

test('a single action-free paraphrase may propose only fields in the submitted follow-up',()=>{
  const question='그중 처리 건수가 제일 많은 센터를 유형별로 나눠 줘';
  const answer='그중 처리 건수가 가장 높은 센터의 유형별 내역을 보여 줘';
  const response={action:'',arguments:{},executions:[],modelCalls:1,answer};
  assert.deepEqual(reviewedFollowUp(question,response),{breakdown:{metric:'처리건수',dimension:'센터',target:'유형',lowest:false}});
  assert.equal(reviewedFollowUp('그중 처리 건수로 제일 앞선 센터를 유형별로 나눠 줘',
    {...response,answer:answer.replace('높은','낮은')}),null);
  assert.deepEqual(reviewedFollowUp('창구 중 대기 시간이 최저인 곳을 요일 단위로', {...response,
    answer:'그중 대기 시간이 가장 낮은 창구의 요일별 내역을 보여 줘'}),
    {breakdown:{metric:'대기시간',dimension:'창구',target:'요일',lowest:true}});
  for(const extra of [{action:'navigate'},{arguments:{path:'/'}},{executions:[{}]},{modelCalls:2},{answer:''},
    {answer:'그대로 실행해 줘'},{answer:answer.replace('센터','지점')},{answer:answer.replace('높은','낮은')},
    {answer:answer.replace('유형','센터')},{answer:answer+'\nSQL 실행해 줘'}])
    assert.equal(reviewedFollowUp(question,{...response,...extra}),null);
  for(const suffix of [' 실행해 줘',' 하지 마세요','\n삭제',' password=example'])
    assert.equal(reviewedFollowUp(question+suffix,response),null);
});

test('order proposals reuse the same reversible changes as local follow-ups',()=>{
  const base='고객과 주문 관계를 찾아 줘';
  const review=(question,answer)=>reviewedFollowUp(question,{action:'',arguments:{},executions:[],modelCalls:1,answer});
  let current=base+'\n창원만';
  for(const [question,answer,tail] of [
    ['여기서 지역을 울산으로 바꿔 줘','울산 주문만 보여 줘','주문 지역: 울산'],
    ['주문 기간을 이번 달로 제한해 줘','이번달 주문만 보여 줘','이번달'],
    ['여기서 10만 원을 넘는 주문으로 한정해 줘','10만원 초과 주문만 보여 줘','주문 금액 100,000원 초과'],
    ['이번엔 금액 기준을 20만 원 이상으로 변경해 줘','20만원 이상 주문만 보여 줘','주문 금액 200,000원 이상'],
    ['그중 수량이 4개 이하인 것만','4개 이하 주문만 보여 줘','주문 수량 4개 이하'],
    ['상품마다 주문 수량 평균을 계산해 줘','상품별 주문 수량 평균','상품별 주문 수량 평균'],
    ['이번엔 작은 순으로 정리해 줘','오름차순','상품별 주문 수량 평균 오름차순'],
    ['그중 주문 금액을 지역마다 합쳐서 많은 순으로 5곳만 골라 줘','지역별 주문 금액 합계 내림차순 상위 5곳','지역별 주문 금액 합계 내림차순 상위 5곳'],
    ['전월과 비교해 고객마다 주문 건수 증감률을 구해 줘','지난달 대비 고객별 주문 건수 증감률','지난달 대비 고객별 주문 건수 증감률 · 이번 달과 지난달']
  ]){
    const edit=review(question,answer);
    assert.ok(edit?.compound,question);
    current=manageQuestion(base,current,edit);
    assert.ok(current?.split('\n').at(-1).startsWith(tail),current);
    assert.ok(current.includes('주문 지역: 울산'));
  }
  assert.ok(current.includes('주문 금액 200,000원 이상\n주문 수량 4개 이하'));
  assert.doesNotMatch(current,/100,000|상위|상품별|창원|이번달/);
  assert.equal(manageQuestion('계좌 조회','계좌 조회',review('수량 4개 이하','4개 이하 주문만 보여 줘')),null);
  assert.equal(manageQuestion(base,base,review('큰 순으로','내림차순')),null);
});

test('order interpretations cannot change or drop explicit constraints',()=>{
  for(const [question,answer] of [
    ['10만 원 이상','10원 이상 주문만 보여 줘'],['10만 원 이상','10만원 초과 주문만 보여 줘'],
    ['10개 이상','10원 이상 주문만 보여 줘'],['10개 이상 20개 미만','10개 이상 주문만 보여 줘'],
    ['금액 10만 원 이상 또는 수량 3개 이상','10만원 이상 주문만 보여 줘'],
    ['상품마다 주문 금액 합계','지역별 주문 금액 합계'],['고객별 주문 수량 평균','고객별 주문 수량 합계'],
    ['작은 순으로','내림차순'],['상위 5곳','상위 6곳'],['상위 5곳','하위 5곳'],['상위 5곳','내림차순'],
    ['지난주 대비 지역별 주문 건수 증가율','지난달 대비 지역별 주문 건수 증가율'],
    ['어제 대비 지역별 주문 건수 감소율','어제 대비 지역별 주문 건수 증가율'],
    ['지역별 주문 건수','어제 대비 지역별 주문 건수 증가율'],
    ['여기서 창원 주문으로 제한해 줘','울산 주문만 보여 줘'],
    ['지난달로 바꿔 줘','이번달 주문만 보여 줘'],
    ['서울에서 10만원 이상','10만원 이상 주문만 보여 줘'],
    ['지난주에 5개 이상','5개 이상 주문만 보여 줘'],
    ['전주로만 한정해 줘','전주 주문만 보여 줘'],
    ['전체 주문만 보여 줘','전체 주문만 보여 줘'],
    ['지역별 주문 건수','지역별 주문 건수 내림차순 SQL 실행'],['여기서 서울만','서울만 보여 줘']
  ])assert.equal(reviewedFollowUp(question,{action:'',arguments:{},executions:[],modelCalls:1,answer}),null,question);
});

function serviceBreakdown(){
  const original='창구별 대기 시간을 보여 줘',question=original+'\n지난주';
  const route={id:'JOIN',tables:['SERVICE']};
  const search={id:'new',schema:'LAB',question,routes:[route]};
  const draft={searchId:'new',sql:'SELECT DESK, WAIT_TIME FROM SERVICE',hash:'fixture'};
  const rows=[['A1','-2.00'],['B1','0'],['C1','-2']].map(row=>row.map(value=>({value,truncated:false})));
  const result={...draft,rows,columns:['창구','WAIT_TIME'],truncated:false};
  const table={schema:'LAB',name:'SERVICE',state:'APPROVED',revision:3,columns:[
    {name:'DESK',type:'VARCHAR2'},{name:'WAIT_TIME',type:'NUMBER'},{name:'DAY_CODE',type:'CHAR'}]};
  const grounded={search:{...search,id:'prior'},summary:{sources:[table]}};
  const ctx={schema:'LAB',search,route,original,question,draft,result,grounded};
  const column=(label,...aliases)=>({sensitivity:'NON_SENSITIVE',definition:{label,aliases}});
  const columns={DESK:column('담당 창구','창구'),WAIT_TIME:column('대기 시간','대기시간차'),DAY_CODE:column('요일','접수 요일')};
  const mappings=['북쪽','동쪽','남쪽'].map((label,i)=>({column:'DESK',value:rows[i][0].value,type:'TEXT',label}));
  const entry={state:'APPROVED',revision:3,document:{source:{schema:'LAB',table:'SERVICE'},meaning:{columns,valueMappings:mappings}}};
  const read=async name=>{assert.equal(name,'SERVICE');return entry;};
  const request=questionEdit('그중 대기 시간차가 가장 짧은 창구의 접수 요일별 내역을 보여 줘',true).breakdown;
  return {ctx,request,read,columns,mappings,entry,table};
}

test('a grouped dictionary metric preserves scope and formula revisions without inserting rule text into the question',async()=>{
  const {ctx,read}=serviceBreakdown();
  const request=analysisRequest('창구별 성공률 상위 3개 보여 줘',true);
  const scope={id:'desks',revision:2,enabled:true,term:'창구',criteria:'OPEN_FLAG = 1'};
  const metric={id:'rate',revision:5,enabled:true,term:'처리 성공률',aliases:['성공률'],
    criteria:'SUM(OK_COUNT) / NULLIF(SUM(ALL_COUNT), 0)',rdf:{rules:['재처리 제외'],mappings:[
      {schema:'LAB',table:'SERVICE',column:'WAIT_TIME',role:'FILTER'}]}};
  const dictionary={id:'lookup',more:false,targets:[{expression:'창구',termIds:['desks']},{expression:'성공률',termIds:['rate']}],
    hits:[{term:scope},{term:metric},{term:{...metric,id:'unselected'}}]};
  const run=(data=dictionary)=>analysisPreview(ctx,request,read,async question=>({...data,question}));
  const preview=await run();
  assert.equal(preview.next,ctx.question+'\n지표: 담당 창구별 성공률 내림차순 상위 3개');
  assert.deepEqual(preview.review.ids,['desks','rate']);
  assert.deepEqual(preview.review.terms,[scope,metric]);
  assert.doesNotMatch(preview.next,/SUM|NULLIF|OPEN_FLAG|재처리|SELECT|WAIT_TIME/);
  for(const invalid of [v=>v.more=true,v=>v.targets[1].termIds.push('unselected'),v=>v.hits[1].term.enabled=false,
    v=>v.hits[1].term.rdf.mappings[0].table='OTHER',v=>v.hits[1].term.rdf.mappings[0].schema='OTHER',
    v=>v.hits[1].term.rdf.mappings[0].column='UNKNOWN',v=>v.hits[1].term.aliases=[],
    v=>{v.hits[1].term.criteria='';v.hits[1].term.rdf.rules=[];}]){
    const data=structuredClone(dictionary);invalid(data);
    assert.equal(await run(data),null,String(invalid));
  }
  ctx.grounded.interpretation={terms:[{...scope,revision:1}]};
  assert.equal(await run(),null);
});

test('non-order analysis reuses approved aliases and replaces filters and grouping by their labels',async()=>{
  const {ctx,read}=serviceBreakdown();
  const initial=ctx.question;
  async function apply(text){
    const next=await analysisQuestion(ctx,analysisRequest(text),read);
    assert.ok(next,text);
    ctx.question=ctx.search.question=ctx.grounded.search.question=next;
    return next;
  }
  await apply('그중 대기시간차 10.25 미만 보여 줘');
  assert.equal(await apply('대기 시간 5 이상'),initial+'\n조건: 대기 시간 5 이상');
  const filtered=ctx.question;
  assert.equal(await apply('창구별 대기 시간차 평균'),filtered+'\n집계: 담당 창구별 대기 시간 평균');
  assert.equal(await apply('내림차순 상위 3개'),filtered+'\n집계: 담당 창구별 대기 시간 평균 내림차순 상위 3개');
  assert.equal(await analysisQuestion(ctx,analysisRequest('오름차순'),read),null);
  assert.equal(await apply('접수 요일별 대기 시간 합산 하위 2개'),filtered+'\n집계: 요일별 대기 시간 합계 오름차순 하위 2개');
  assert.doesNotMatch(ctx.question,/A1|B1|C1|WAIT_TIME|SELECT|10.25/);
});

test('date comparisons require an explicit approved date and reject conflicting periods',async()=>{
  const {ctx,columns,table,read}=serviceBreakdown();
  const request=analysisRequest('접수일 기준 지난달 대비 창구별 대기 시간 평균 증감률 상위 2개');
  columns.RECEIVED={sensitivity:'NON_SENSITIVE',definition:{label:'접수일'}};
  table.columns.push({name:'RECEIVED',type:'DATE'});
  assert.equal(await analysisQuestion(ctx,request,read),null);
  ctx.question=ctx.search.question=ctx.grounded.search.question=ctx.original;
  assert.match(await analysisQuestion(ctx,request,read),/집계: 접수일 기준 지난달 대비 담당 창구별 대기 시간 평균 증감률 내림차순 상위 2개 · 이번 달과 지난달.*기준 0/);
  table.columns.at(-1).type='NUMBER';
  assert.equal(await analysisQuestion(ctx,request,read),null);
  assert.equal(analysisRequest('지난달 대비 창구별 대기 시간 평균 증감률'),null);
});

test('analysis rejects stale results, ambiguous names, unapproved definitions and wrong data types',async()=>{
  for(const change of [f=>f.entry.revision++,f=>f.ctx.result.hash='old',f=>f.ctx.route=null,
    f=>f.columns.DESK.sensitivity='UNKNOWN',f=>f.columns.WAIT_TIME.sensitivity='SENSITIVE',
    f=>f.columns.DAY_CODE.definition.aliases.push('창구'),f=>f.table.columns[1].type='CHAR',
    f=>f.ctx.grounded.rdf={limited:true},f=>f.ctx.search.question='different']){
    const f=serviceBreakdown();change(f);
    assert.equal(await analysisQuestion(f.ctx,analysisRequest('창구별 대기 시간 합계'),f.read),null,String(change));
  }
  for(const text of ['창구별 대기 시간 평균 상위 0개','대기 시간 10 이상 또는 20 미만','창구별 대기 시간 평균 내림차순 하위 1개'])
    assert.equal(analysisRequest(text),null,text);
});

test('model cannot swap dimensions, thresholds, directions or functions in a metadata proposal',()=>{
  const review=(question,answer)=>reviewedFollowUp(question,{action:'',arguments:{},executions:[],modelCalls:1,answer});
  const q='그중 센터마다 처리량을 합쳐서 높은 순으로 5개';
  const a='집계: 센터별 처리량 합계 내림차순 상위 5개';
  assert.deepEqual(review(q,a),{analysis:analysisRequest(a.slice(4))});
  for(const bad of [a.replace('5개','6개'),a.replace('합계','평균'),a.replace('센터','창구'),
    a.replace('센터별 처리량','처리량별 센터'),a.replace('내림차순 상위','오름차순 하위')])assert.equal(review(q,bad),null,bad);
  assert.ok(review('여기서 처리량이 100을 넘는 경우','조건: 처리량 100 초과'));
  assert.equal(review('여기서 처리량이 -100 이상','조건: 처리량 100 이상'),null);
  assert.equal(review('여기서 대기 시간 30분 이상','조건: 대기 시간 30 이상'),null);
  assert.equal(review('처리일 기준 지난달 대비 센터별 처리량 합계 증감률 접수일',
    '집계: 접수일 기준 지난달 대비 센터별 처리량 합계 증감률'),null);
});

test('approved aliases and display labels drive the next question without copying stored codes or scores',async()=>{
  const {ctx,request,read,mappings}=serviceBreakdown();
  const choices=await breakdownChoices(ctx,request,read);
  assert.deepEqual(choices.map(c=>c.value),['북쪽','남쪽']);
  assert.equal(choices[0].next,ctx.question+'\n담당 창구: 북쪽\n기존 필터와 집계 방식을 유지하고 묶음 기준을 요일별로 변경하여 대기 시간 조회');
  assert.doesNotMatch(JSON.stringify(choices),/A1|B1|C1|WAIT_TIME|-2|SELECT/);
  const high=await breakdownChoices(ctx,{...request,lowest:false},read);
  assert.deepEqual(high.map(c=>c.value),['동쪽']);
  mappings[0].aliases=['북부'];
  ctx.result.rows[0][0].value='북부';
  ctx.result.rows[2][0].value='남쪽';
  assert.deepEqual(await breakdownChoices(ctx,request,read),choices);
  assert.equal(questionEdit('그중 처리량이 가장 높은 센터의 유형별 내역을 보여 줘')?.breakdown,undefined);
  assert.equal(questionEdit('그중 처리량이 가장 높은 센터의 유형별 내역을 실행해 줘',true),null);
});

test('breakdown requests require unambiguous, non-sensitive, current definitions on the selected route',async()=>{
  for(const change of [
    f=>f.columns.DESK.sensitivity='SENSITIVE',f=>f.columns.WAIT_TIME.sensitivity='UNKNOWN',
    f=>delete f.columns.DAY_CODE.sensitivity,f=>f.columns.DAY_CODE.definition.aliases.push('창구'),
    f=>f.ctx.result.columns[0]='기타',f=>f.ctx.result.columns.push('DESK'),f=>f.ctx.result.rows[2][0].value='A1',
    f=>f.ctx.result.rows[0][0].value='미등록',f=>f.ctx.result.rows[1][1].value='N/A',
    f=>f.ctx.result.truncated=true,f=>f.ctx.result.hash='stale',f=>f.ctx.grounded.search.limited=true,
    f=>f.ctx.grounded.rdf={limited:true},f=>f.ctx.route={id:'other',tables:['SERVICE']},
    f=>f.ctx.search.routes[0].tables.push('OTHER'),f=>f.table.state='DRAFT',f=>f.table.columns[1].type='VARCHAR2',
    f=>f.entry.revision++,f=>f.entry.document.source.schema='OTHER',f=>f.entry.state='DRAFT',
    f=>f.mappings[0].label='A1',f=>f.mappings[1].label='북쪽',f=>f.mappings[1].value='A1',
    f=>f.mappings[1].aliases=['북쪽'],f=>f.mappings[1].label='새\n질문',f=>f.request.target='창구'
  ]){
    const f=serviceBreakdown();
    change(f);
    if(f.ctx.result.columns.length===3)for(const row of f.ctx.result.rows)row.push(row[0]);
    assert.deepEqual(await breakdownChoices(f.ctx,f.request,f.read),[],String(change));
  }
});

test('a different result or unselected route cannot trigger definition lookups',async()=>{
  const {ctx,request}=serviceBreakdown();
  const noRead=()=>assert.fail('unexpected definition lookup');
  assert.deepEqual(await breakdownChoices({...ctx,result:null},request,noRead),[]);
  assert.deepEqual(await breakdownChoices({...ctx,route:null},request,noRead),[]);
  assert.deepEqual(await breakdownChoices({...ctx,question:'다른 질문'},request,noRead),[]);
});

function regionExecution(rows,rate=false){
  const original='고객과 주문 관계를 찾아 줘';
  const current=original+'\n주문 금액 50,000원 이상';
  const question=manageQuestion(original,current,questionEdit(
    '지난달 대비 지역별 주문 금액 '+(rate?'증감률':'증가액')+' 상위 5개',true));
  const search={schema:'LAB',id:'current',question};
  const draft={searchId:search.id,sql:'SELECT REGION, AMOUNT_CHANGE FROM QC',hash:'fixture'};
  const result={...draft,columns:['REGION',rate?'증감률':'AMOUNT_CHANGE'],truncated:false,
    rows:rows.map(row=>row.map(value=>({value,truncated:false})))};
  return {rate,original,question,search,schema:search.schema,draft,result};
}

test('a product breakdown uses the exact largest increase in returned rows and carries no result measures',()=>{
  const input=regionExecution([['창원','9007199254740993.001'],['서울','9007199254740993.002'],['울산','9007199254740993.0020']]);
  const options=productChoices(input);
  assert.deepEqual(options.map(o=>o.value),['서울','울산']);
  assert.equal(options[0].next,input.original+'\n주문 금액 50,000원 이상\n지난달 대비 상품별 주문 금액 합계 증감액 내림차순 · 이번 달과 지난달 같은 일시 기준 누계(말일 한도), 현재−기준\n주문 지역: 서울');
  assert.doesNotMatch(JSON.stringify(options),/9007199|AMOUNT_CHANGE|SELECT|상위|양수만/);
  const rate=regionExecution([['창원','-11.7'],['울산','1.22'],['서울','1.2']],true);
  assert.deepEqual(productChoices(rate).map(o=>o.value),['울산']);
  assert.match(productChoices(rate)[0].next,/상품별 주문 금액 합계 증감률 .*기준 0 또는 누락은 계산 불가/);
  assert.deepEqual(productChoices({...rate,rate:false}),[]);
  rate.result.columns[1]='AMOUNT_CHANGE';
  assert.deepEqual(productChoices(rate),[]);
});

test('a result with inconsistent provenance, incomplete rows or ambiguous columns cannot drive a question',()=>{
  for(const change of [
    c=>c.schema='OTHER',c=>c.search.id='other',c=>c.question+=' 변경',c=>c.draft.hash='old',
    c=>c.result.sql+=' 변경',c=>c.result.searchId='stale',c=>c.result.truncated=true,
    c=>c.result.rows[0][1].truncated=true,c=>c.result.rows[1].pop(),c=>c.result.columns[1]='AMOUNT_CHANGE_PCT',
    c=>c.result.columns[0]='CUSTOMER',c=>c.result.columns.push('CITY'),c=>c.result.columns.push('증가액'),
    c=>c.result=null,c=>c.draft=null,c=>c.search=null
  ]){
    const ctx=regionExecution([['울산','41'],['서울','42']]);
    change(ctx);
    assert.deepEqual(productChoices(ctx),[],String(change));
  }
  for(const rows of [[],[['울산','0']],[['울산','10'],['울산','12']],[['서울','5'],['울산',null]],
    [['서울','1,20']],[['서울','NaN']],[['서울','4%']],[['서울만','9']],[['고객정보','8']],[['서울\n조건','6']]])
    assert.deepEqual(productChoices(regionExecution(rows)),[]);
});

test('only an explicit ontology drill request opens the regional chooser',()=>{
  const request='그중 가장 많이 증가한 지역의 상품별 내역을 보여 줘';
  assert.deepEqual(questionEdit(request,true),{drill:true,rate:false});
  assert.deepEqual(questionEdit('조회 결과에서 증가율이 가장 높은 지역의 상품별 내역을 알려 주세요',true),{drill:true,rate:true});
  assert.ok(!questionEdit(request)?.drill);
  for(const turn of [request+' 실행해 줘',request.replace('보여 줘','보여 주지 마세요'),'그중 가장 많이 증가한 지역의 상품별 내역을 삭제해 줘'])
    assert.ok(!questionEdit(turn,true)?.drill);
});

test('filter names come from the active resolved glossary and approved column metadata only',()=>{
  const question='주문 조회\n구매 채널은 온라인\nPAY_TYPE=카드';
  const term={id:'sales',enabled:true,term:'판매 경로',aliases:['구매 채널'],definition:'데이터 구분',criteria:'거래 종류'};
  const table={name:'ORDERS',state:'APPROVED',columns:[{name:'PAY_TYPE',label:'결제 방식',aliases:['지불 수단'],description:'카드 구분'}]};
  const result={search:{schema:'DEMO',question,tables:[table]},interpretation:{original:question,terms:[term]}};
  const lookup=field=>ontologyFilterLabels(result,'DEMO',question,field);
  const copy=(field,base=question)=>manageQuestion('주문 조회',base,{
    ...conditionRequest('2번 이력에서 '+field+'만 가져와 줘',true,true),labels:lookup(field),source:question});
  assert.equal(copy('판매 경로','주문 조회\n서울만'),'주문 조회\n서울만\n구매 채널은 온라인');
  assert.equal(copy('지불 수단','주문 조회\n결제 방식은 현금\n서울만'),'주문 조회\nPAY_TYPE=카드\n서울만');
  assert.equal(copy('pay_type','주문 조회'),'주문 조회\nPAY_TYPE=카드');
  for(const field of ['데이터 구분','거래 종류','카드 구분','미등록'])assert.deepEqual(lookup(field),[]);
  assert.equal(conditionRequest('2번 이력에서 판매 경로만 가져와 줘',true),null);
  assert.deepEqual(ontologyFilterLabels(result,'OTHER',question,'구매채널'),[]);
  assert.deepEqual(ontologyFilterLabels(result,'DEMO','다른 질문','구매채널'),[]);
  term.enabled=false;assert.deepEqual(lookup('판매경로'),[]);
  term.enabled=true;term.aliases.push('지불 수단');
  assert.equal(lookup('지불수단'),null);assert.equal(copy('결제 방식','주문 조회'),null);
  term.aliases.pop();
  result.search.tables.push({...table,name:'SALES'});
  assert.equal(lookup('PAY_TYPE'),null);
  result.search.tables=[];table.state='DRAFT';
  result.summary={sources:[table]};assert.deepEqual(lookup('PAY_TYPE'),[]);
  table.state='APPROVED';assert.equal(copy('결제 방식','주문 조회'),'주문 조회\nPAY_TYPE=카드');
  result.search.limited=true;assert.deepEqual(lookup('PAY_TYPE'),[]);
});

test('value-only follow-ups resolve a single approved code, label or alias and replace the same filter',async()=>{
  const original='주문 조회',question=original+'\n고객 등급: 일반\n최근 3개월';
  const column={name:'GRADE',label:'고객 등급',aliases:['회원 등급'],type:'VARCHAR2'};
  const table={name:'BUYERS',state:'APPROVED',revision:4,columns:[column]};
  const result={search:{schema:'DEMO',question,tables:[table]}};
  const mapping={column:'GRADE',value:'P1',type:'TEXT',label:'우수 고객',aliases:['VIP']};
  const entry={revision:4,state:'APPROVED',document:{source:{schema:'DEMO',table:'BUYERS'},
    meaning:{columns:{GRADE:{sensitivity:'NON_SENSITIVE'}},valueMappings:[mapping]}}};
  const resolve=(value,read=async()=>entry)=>mappedFilter(result,'DEMO',question,value,read);
  for(const value of ['VIP','vip','P1','우수 고객']){
    const match=await resolve(value);
    const expected=value.includes(' ')?'"'+value+'"':value;
    assert.equal(manageQuestion(original,question,{mapped:match}),original+'\n고객 등급: '+expected+'\n최근 3개월');
  }
  assert.equal(await resolve('V'),undefined);
  assert.equal(await resolve('VIP고객'),undefined);
  column.label='지역';
  assert.equal(manageQuestion(original,original,{mapped:await resolve('VIP')}),original+'\n지역: VIP');
  column.label='고객 등급';
  assert.equal((await resolve('VIP',async()=>({...entry,revision:5}))).error,'stale');
  assert.equal((await resolve('VIP',async()=>({...entry,state:'DRAFT'}))).error,'stale');
  entry.document.meaning.valueMappings.push({...mapping,value:'P2'});
  assert.equal((await resolve('VIP')).error,'ambiguous');
  entry.document.meaning.valueMappings.pop();
  entry.document.meaning.columns.GRADE.sensitivity='SENSITIVE';
  assert.equal((await resolve('VIP')).error,'ambiguous');
  table.state='DRAFT';
  assert.equal(await resolve('VIP',()=>assert.fail('must skip draft')),undefined);
  result.search.limited=true;
  assert.equal((await resolve('VIP')).error,'stale');
});

test('a shared value offers distinct approved expressions and never falls back to codes or a default choice',async()=>{
  const question='주문 조회',schema='DEMO';
  const tables=['CUSTOMERS','ORDERS'].map((name,i)=>({name,state:'APPROVED',revision:i+1,
    columns:[{name:i?'KIND':'GRADE',type:'VARCHAR2'}]}));
  const result={search:{question,schema,tables}};
  const bindings=[
    {column:'GRADE',type:'TEXT',value:'P1',label:'우수 고객',aliases:['공통']},
    {column:'KIND',type:'TEXT',value:'C1',label:'공통',aliases:['공통 주문','정기 주문']}
  ];
  const read=async table=>{
    const i=tables.findIndex(t=>t.name===table),b=bindings[i];
    return {state:'APPROVED',revision:i+1,document:{source:{schema,table},
      meaning:{columns:{[b.column]:{sensitivity:'NON_SENSITIVE'}},valueMappings:[b]}}};
  };
  const resolve=()=>mappedFilter(result,schema,question,'공통',read);
  const {choices}=await resolve();
  assert.deepEqual(choices.map(c=>[c.field,c.value]),[['GRADE','우수 고객'],['KIND','정기 주문']]);
  assert.doesNotMatch(JSON.stringify(choices),/P1|C1/);
  assert.equal(manageQuestion(question,question,{mapped:choices[1]}),question+'\nKIND: "정기 주문"');
  bindings[1].aliases=['공통 주문'];
  assert.equal((await resolve()).error,'ambiguous');
  tables[1].revision++;
  assert.equal((await resolve()).error,'stale');
});

test('missing Oracle analysis is distinct from a completed search with no matches',()=>{
  assert.equal(analysisMissing({analysis:{mode:'ORACLE_TEXT_UNCONFIGURED'}}),true);
  assert.equal(analysisMissing({analysis:{mode:'ORACLE_TEXT'}}),false);
  assert.equal(analysisMissing(null),false);
  const code=readFileSync('src/main/resources/static/js/ontology-query.mjs','utf8');
  assert.match(code,/search\.routes\.length\|\|analysisMissing\(search\)\?'':q\('paths.noRoute'\)/);
  assert.match(code,/ai-interpret-preview/);assert.match(code,/interpretation\.questions\.length/);
});

test('route selection groups tables and preserves actual foreign key direction',()=>{
  const route={id:'P1',tables:['A','LINK','B'],relations:['R1','R2']};
  const search={routes:[route],tables:[{name:'B'},{name:'A'},{name:'LINK'},{name:'OTHER'}],evidence:[{id:'R1',source:'LINK'},{id:'R2',source:'LINK'}]};
  assert.equal(selectedRoute(search,'P1'),route);assert.equal(selectedRoute(search,'unknown'),null);assert.equal(selectedRoute(null,''),null);
  assert.deepEqual(groupedTables(search,route).map(t=>t.name),['A','LINK','B']);assert.equal(routeArrow(search,route,0),'←');assert.equal(routeArrow(search,route,1),'→');
});
test('local contains filtering and ten-row pagination preserve evidence IDs',()=>{
  const values=Array.from({length:23},(_,i)=>({name:'M'+i,label:'CUSTOMER',description:'정의',aliases:['고객']}));
  const page=columnPage(values,'customer',2);assert.equal(page.total,23);assert.equal(page.items.length,10);assert.equal(page.items[0].name,'M10');assert.equal(columnPage(values,'M22',1).items[0].name,'M22');assert.equal(columnPage(values,'missing',1).total,0);assert.equal(columnPage(values,'고객',1).total,23);
  const rows=Array.from({length:23},(_,i)=>[{value:String(i),truncated:false}]);assert.equal(resultPage(rows,3).items.length,3);assert.equal(resultPage(rows,3).items[0].cells[0].value,'20');
});
test('generation and execution are separate explicit token-bound actions with no row retransmission',()=>{
  const code=readFileSync('src/main/resources/static/js/ontology-query.mjs','utf8');
  assert.ok(code.includes("get('generate').addEventListener('click'"));assert.ok(code.includes("get('execute').addEventListener('click'"));assert.ok(code.includes("post('execute',{token,confirmed:true})"));assert.ok(code.includes("post('generate',{token,consent:get('consent').checked})"));
  assert.doesNotMatch(code,/innerHTML|eval\(|localStorage|sessionStorage|runsql/);assert.ok(code.includes('textContent'));assert.ok(code.includes("get('reviewed').checked=false"));assert.ok(code.includes("get('question').addEventListener('input',()=>invalidate(true))"));
  assert.doesNotMatch(code,/post\([^\n]+(?:rows|result\.rows|sql:draft)/);assert.ok(code.includes("get('result-next').addEventListener('click',()=>{rp++;renderRows();})"));
});
test('all labels are translated with matching placeholders',()=>{
  const labels={...JSON.parse(readFileSync('tools/i18n/feature-ontology-query.json','utf8')),...JSON.parse(readFileSync('tools/i18n/feature-ontology-query-paths.json','utf8'))};const code=readFileSync('src/main/resources/static/js/ontology-query.mjs','utf8'),html=readFileSync('src/main/resources/templates/ontology-query.html','utf8');
  for(const match of code.matchAll(/q\('([^']+)'/g))if(!match[1].endsWith('.'))assert.ok(labels['ontology.query.'+match[1]],match[1]);
  for(const match of html.matchAll(/#\{(ontology\.query\.[^}]+)\}/g))assert.ok(labels[match[1]],match[1]);
  for(const [key,values] of Object.entries(labels)){assert.equal(values.length,4,key);values.forEach((v,i)=>{assert.ok(v.trim(),key);assert.deepEqual(v.match(/\{\d+\}/g),values[0].match(/\{\d+\}/g),key);if(i)assert.doesNotMatch(v,/[가-힣]/u,key);});}
});
