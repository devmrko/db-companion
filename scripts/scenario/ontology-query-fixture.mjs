import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {homedir} from 'node:os';

const schema='QC_LAB',question='고객과 주문 관계를 찾아 줘';
const edits=[
  ['울산만 보여 줘',question+'\n울산만'],
  ['최근 3개월 조건 추가해 줘',question+'\n울산만\n최근 3개월'],
  ['울산 말고 창원만',question+'\n창원만\n최근 3개월']
];
const managedEdits=[...edits,
  ['기간 조건은 빼 줘',question+'\n창원만'],
  ['지난달 조건 추가해 줘',question+'\n창원만\n지난달'],
  ['1번 조건을 빼 줘',question+'\n지난달'],
  ['처음 질문으로 돌아가자',question]
];
const historyEdits=[...edits,
  ['기간 조건은 빼 줘',managedEdits[3][1]],
  ['직전 조건으로 되돌려 줘',edits[2][1]],
  ['이전 질문으로 돌아가자',edits[1][1]],
  ['처음 질문으로 돌아가자',question],
  ['직전 조건으로 되돌려 줘',edits[1][1]],
  ['직전 조건으로 되돌려 줘',edits[0][1]],
  ['직전 조건으로 되돌려 줘',question]
];
const versionEdits=[...edits,
  ['두 번째 조건 상태로 돌아가자',edits[0][1]],
  ['직전 조건으로 되돌려 줘',edits[2][1]],
  ['3번으로 복원',edits[1][1]],
  ['2번 이력으로 돌아가자',edits[0][1]]
];
const transferEdits=[...edits,
  ['처음 조건에서 지역만 현재 조건으로 바꿔 줘',question+'\n창원만'],
  ['직전 조건으로 되돌려 줘',edits[2][1]],
  ['처음 질문에서 기간만 지금 질문으로 바꿔 줘',question+'\n최근 3개월']
];
const businessEdits=[
  ['상품은 노트북 조건 추가해 줘',question+'\n상품은 노트북'],
  ['고객 등급은 VIP 조건 추가해 줘',question+'\n상품은 노트북\n고객 등급은 VIP'],
  ['주문 상태는 배송 완료 조건 추가해 줘',question+'\n상품은 노트북\n고객 등급은 VIP\n주문 상태는 배송 완료'],
  ['노트북 말고 모니터로 바꿔 줘',question+'\n상품은 모니터\n고객 등급은 VIP\n주문 상태는 배송 완료'],
  ['2번 이력에서 상품만 가져와 줘',question+'\n상품은 노트북\n고객 등급은 VIP\n주문 상태는 배송 완료'],
  ['처음 조건에서 고객 등급만 현재 조건으로 바꿔 줘',question+'\n고객 등급은 VIP'],
  ['4번 이력에서 주문 상태만 가져와 줘',question+'\n고객 등급은 VIP\n주문 상태는 배송 완료'],
  ['직전 조건으로 되돌려 줘',question+'\n고객 등급은 VIP']
];
const metadataEdits=[
  ['구매 채널은 온라인 조건 추가해 줘',question+'\n구매 채널은 온라인'],
  ['PAY_TYPE=카드 조건 추가해 줘',question+'\n구매 채널은 온라인\nPAY_TYPE=카드'],
  ['처음 질문에서 판매 경로만 현재 질문으로 바꿔 줘',question+'\n구매 채널은 온라인'],
  ['3번 이력에서 pay_type만 가져와 줘',question+'\n구매 채널은 온라인\nPAY_TYPE=카드'],
  ['직전 조건으로 되돌려 줘',question+'\n구매 채널은 온라인']
];
const valueEdits=[
  ['VIP만 보여 줘',question+'\nGRADE: VIP'],
  ['최근 3개월 조건 추가해 줘',question+'\nGRADE: VIP\n최근 3개월'],
  ['P1만',question+'\nGRADE: P1\n최근 3개월'],
  ['직전 조건으로 되돌려 줘',question+'\nGRADE: VIP\n최근 3개월'],
  ['기업 고객만',question+'\nGRADE: "기업 고객"\n최근 3개월']
];
const choiceEdits=[
  ['2번',question+'\nKIND: "정기 주문"'],
  ['직전 조건으로 되돌려 줘',question],
  ['1번',question+'\nGRADE: "우수 고객"']
];
const groupRequest='공통 고객 중 최근 6개월 동안 창원에서 주문한 건만 보여 줘';
const orderEdits=[
  ['VIP 고객 중 최근 3개월 동안 울산에서 주문한 건만 보여 줘',question+'\nGRADE: VIP\n최근 3개월\n주문 지역: 울산'],
  [groupRequest,question+'\nGRADE: "우수 고객"\n최근 6개월\n주문 지역: 창원'],
  ['직전 조건으로 되돌려 줘',question+'\nGRADE: VIP\n최근 3개월\n주문 지역: 울산'],
  ['직전 조건으로 되돌려 줘',question],
  ['기업 고객 중 서울에서 지난달 주문한 내역을 보여 주세요',question+'\nGRADE: "기업 고객"\n지난달\n주문 지역: 서울'],
  ['서울 말고 대구만',question+'\nGRADE: "기업 고객"\n지난달\n주문 지역: 대구']
];
const regionQuestion=question+'\nGRADE: VIP\n지난달\n주문 지역: (울산 OR 창원)';
const bounded=regionQuestion+'\n(주문 금액 100,000원 이상 200,000원 미만 AND 주문 수량 3개 이상)';
const numberEdits=[
  ['VIP 고객 중 지난달 울산 또는 창원 주문만 보여 줘',regionQuestion],
  ['10만원 이상 20만원 미만이고 수량 3개 이상 주문만 보여 줘',bounded],
  ['금액 50만 원 초과 또는 수량 2개 이하 주문만 보여 줘',regionQuestion+'\n(주문 금액 500,000원 초과 OR 주문 수량 2개 이하)'],
  ['직전 조건으로 되돌려 줘',bounded],
  ['수량 5개 이상 AND (금액 10만 원 이하 OR 금액 50만 원 이상) 주문만 보여 줘',regionQuestion+'\n(주문 수량 5개 이상 AND (주문 금액 100,000원 이하 OR 주문 금액 500,000원 이상))']
];
const summaryBase=question+'\n지난달\n주문 금액 100,000원 이상';
const topRegions=summaryBase+'\n지역별 주문 금액 합계 내림차순 상위 5개';
const summaryEdits=[
  ['지난달 10만 원 이상 주문만 보여 줘',summaryBase],
  ['지역별 주문 금액을 합산해서 상위 5개만 보여 줘',topRegions],
  ['하위 3개만 보여 줘',summaryBase+'\n지역별 주문 금액 합계 오름차순 하위 3개'],
  ['직전 조건으로 되돌려 줘',topRegions],
  ['전체를 오름차순으로 정렬해 줘',summaryBase+'\n지역별 주문 금액 합계 오름차순'],
  ['월별 주문 건수를 보여 줘',summaryBase+'\n월별 주문 건수'],
  ['내림차순으로 정렬해 줘',summaryBase+'\n월별 주문 건수 내림차순']
];
const amountOrders=question+'\n주문 금액 100,000원 이상';
const monthScope=' · 이번 달과 지난달 같은 일시 기준 누계(말일 한도), ';
const rateFormula='(현재−기준)÷기준×100, 기준 0 또는 누락은 계산 불가 및 순위 제외';
const increaseTop=amountOrders+'\n지난달 대비 지역별 주문 금액 합계 증가액 내림차순 상위 5개'+monthScope+'현재−기준, 양수만';
const rateTop=amountOrders+'\n지난달 대비 지역별 주문 금액 합계 증감률 내림차순 상위 5개'+monthScope+rateFormula;
const changeEdits=[
  ['지난달 10만 원 이상 주문만 보여 줘',summaryBase],
  ['지난달보다 주문 금액이 많이 증가한 지역 상위 5개를 보여 줘',increaseTop],
  ['증감률로 바꿔 줘',rateTop],
  ['하위 3개만 보여 줘',amountOrders+'\n지난달 대비 지역별 주문 금액 합계 증감률 오름차순 하위 3개'+monthScope+rateFormula],
  ['직전 조건으로 되돌려 줘',rateTop],
  ['지난주 대비 상품별 주문 건수 감소율 상위 3개만 보여 줘',amountOrders+'\n지난주 대비 상품별 주문 건수 감소율 내림차순 상위 3개 · 이번 주와 지난주 월요일부터 같은 요일·시각 기준 누계, (기준−현재)÷기준×100, 기준 0 또는 누락은 계산 불가 및 순위 제외, 양수만']
];
const filterTurns=id=>({
  'ontology-filter-change':changeEdits,
  'ontology-filter-summary':summaryEdits,
  'ontology-filter-numbers':numberEdits,
  'ontology-filter-order':orderEdits,
  'ontology-filter-choice':choiceEdits,
  'ontology-filter-value':valueEdits,
  'ontology-filter-metadata':metadataEdits,
  'ontology-filter-business':businessEdits,
  'ontology-filter-transfer':transferEdits,
  'ontology-filter-versions':versionEdits,
  'ontology-filter-history':historyEdits,
  'ontology-filter-manage':managedEdits
})[id]??edits;
const tables=['CUSTOMERS','ORDERS'],profile={selection:{owner:schema,name:'QC_HELPER'},provider:'fixture',model:'local'};
const columns=[['ID'],['CUSTOMER_ID','ORDER_ID']];
const sources=tables.map((name,i)=>({schema,name,concept:['고객','주문'][i],revision:i+2,state:'APPROVED',recommended:true,
  description:'PRIVATE_DEFINITION',columns:columns[i].map(name=>({name,type:'NUMBER',description:name}))}));
const relation={source:'ORDERS',target:'CUSTOMERS',from:['CUSTOMER_ID'],to:['ID'],label:'주문 고객',condition:''};
const relations=[{...relation,id:'VALID',status:'APPROVED',usable:true},
  {...relation,id:'STALE',from:['ORDER_ID'],status:'STALE',usable:false,label:'검토 필요',condition:'PRIVATE_UNVERIFIED'}];
const payload={question,versions:['CUSTOMERS v2','ORDERS v3'],join:'ORDERS.CUSTOMER_ID = CUSTOMERS.ID'};
const sql='SELECT c.ID, o.ORDER_ID FROM CUSTOMERS c JOIN ORDERS o ON o.CUSTOMER_ID = c.ID ORDER BY c.ID, o.ORDER_ID';
const reviewSql='SELECT COUNT(o.ORDER_ID) AS N FROM CUSTOMERS c JOIN ORDERS o ON o.CUSTOMER_ID = c.ID';
const correctedSql=reviewSql.replace('COUNT(o.ORDER_ID)','COUNT(DISTINCT o.ORDER_ID)');
const businessChecks=[
  ['FORMULA','NOT_FOUND','COUNT(DISTINCT ORDER_ID)',''],
  ['FILTER','NOT_FOUND','ID > 10',''],
  ['AGGREGATE','DIFFERENT','COUNT(DISTINCT ORDERS.ORDER_ID)','COUNT(ORDERS.ORDER_ID)'],
  ['RULE','MANUAL','중복 접수 제외 <표본>','']
].map(([kind,status,expected,observed])=>({term:'유효 건수',revision:3,kind,status,expected,observed}));
const rows=[['1','11'],['1','12'],['2','21']];
const drillRequest='그중 가장 많이 증가한 지역의 상품별 내역을 보여 줘';
const drillStart=question+'\n지난달 대비 지역별 주문 금액 합계 증가액 내림차순 상위 5개'+monthScope+'현재−기준, 양수만';
const drillNext=question+'\n지난달 대비 상품별 주문 금액 합계 증감액 내림차순'+monthScope+'현재−기준\n주문 지역: 창원';
const drillRows=[['부산','100'],['울산','250'],['창원','250.00']];
const drillSql='SELECT REGION, AMOUNT_INCREASE FROM QC_REGION_CHANGE';
const centerQuestion='센터별 고객 처리량을 보여 줘';
const centerRequest='그중 처리 건수가 가장 높은 센터의 유형별 내역을 보여 줘';
const freeQuestion='그중 처리량으로 제일 앞선 센터를 유형별로 나눠 줘';
const serviceEdit='유형별 처리 건수 합계 내림차순 상위 3개';
const metricNext=centerQuestion+'\n지표: 접수 유형별 정상 처리율';
const metricTerm={id:'rate',revision:5,enabled:true,term:'정상 처리율',aliases:[],definition:'정상 처리 건수의 비율',
  criteria:'SUM(PROCESSED) / NULLIF(SUM(ORDER_ID), 0)',rdf:{scope:'유효 접수만',unit:'비율',grain:'접수 유형 단위',
    rules:['재처리 제외'],mappings:[{schema,table:'ORDERS',column:'PROCESSED',role:'VALUE',aggregation:'SUM'}]}};
const serviceFree='그중 유형마다 처리 건수를 합쳐서 높은 순으로 3개만 알려 줘';
const serviceNext=centerQuestion+'\n집계: 접수 유형별 처리량 합계 내림차순 상위 3개';
const freeOrder='그중 주문 금액을 지역마다 합쳐서 많은 순으로 5곳만 골라 줘';
const orderAnswer='지역별 주문 금액 합계 내림차순 상위 5곳';
const orderNext=question+'\n'+orderAnswer;
const centerNext=centerQuestion+'\n담당 센터: 동부센터\n기존 필터와 집계 방식을 유지하고 묶음 기준을 접수 유형별로 변경하여 처리량 조회';
const centerSql='SELECT CENTER_CODE, PROCESSED FROM QC_SERVICE';
const centers=[['PRIVATE_W','서부센터','21'],['PRIVATE_E','동부센터','74'],['PRIVATE_S','남부센터','19']];
const graphPath='/webjars/cytoscape/3.34.1/dist/cytoscape.min.js';
let library,bootstrap;
export function styles(page){
  bootstrap??=execFileSync('unzip',['-p',homedir()+'/.m2/repository/org/webjars/bootstrap/5.3.8/bootstrap-5.3.8.jar',
    'META-INF/resources/webjars/bootstrap/5.3.8/css/bootstrap.min.css'],{encoding:'utf8'});
  return page.addStyleTag({content:bootstrap});
}
export function ontologyFixture(id){
  const events=[];
  const paraphrase=id==='ontology-paraphrase';
  const analysis=id==='ontology-analysis';
  const metric=id==='ontology-metric';
  const breakdown=metric||analysis||paraphrase||id==='ontology-breakdown';
  const interpretations=[];
  const orderAi=id==='ontology-order-ai';
  const drill=id==='ontology-drill',initialQuestion=breakdown?centerQuestion:question;
  let currentQuestion=initialQuestion;
  const refining=id.startsWith('ontology-filter');
  const changes=filterTurns(id);
  const choosing=id==='ontology-filter-choice'||id==='ontology-filter-order';
  let staleNextDefinition=false;
  const mapped=id==='ontology-filter-numbers'||choosing||id==='ontology-filter-value';
  const definitions=mapped?sources.map((s,i)=>({...s,columns:[...s.columns,{name:i?'KIND':'GRADE',type:'VARCHAR2'}]})):sources.slice();
  if(breakdown)definitions[1]={...definitions[1],columns:[...definitions[1].columns,
    {name:'CENTER_CODE',type:'VARCHAR2'},{name:'PROCESSED',type:'NUMBER'},{name:'CATEGORY',type:'VARCHAR2'}]};
  const metadata=id==='ontology-filter-metadata';
  const channel={id:'channel',term:'판매 경로',aliases:['구매 채널'],enabled:true,definition:'PRIVATE_CHANNEL'};
  let revision=0;
  const original=id==='ontology-no-term'||id==='ontology-path'||id==='ontology-number';
  function respond(path,args,post,url){
    if(drill&&path==='/ontology-query/interpret'&&events.includes('grounded-search'))
      currentQuestion=events.includes('execute')?drillNext:drillStart;
    if(breakdown&&events.includes('execute')&&path==='/ontology-query/interpret')currentQuestion=analysis?serviceNext:centerNext;
    if(orderAi&&events.includes('execute')&&path==='/ontology-query/interpret')currentQuestion=orderNext;
    const question=currentQuestion;
    if(id==='ontology-rule-revise'){
      const trialProfile={...profile,version:'a'.repeat(64)};
      if(!post&&path==='/ai-test/options')return {json:{owner:schema,selected:profile.selection,profiles:[{name:'QC_HELPER',provider:'fixture'}],
        latest:{question:'다른 질문',id:'old'},running:false}};
      if(post&&path.startsWith('/ai-test/')&&!path.startsWith('/ai-test/problems/')){
        events.push('trial-'+path.slice(9));
        if(path==='/ai-test/problem/save-preview'){
          assert.deepEqual(args,{resultId:'trial-id'});
          return {json:{token:'save-preview'}};
        }
        if(path==='/ai-test/preview'){
          assert.equal(args.action,'SQL');
          assert.equal(args.question,question);
          assert.ok(!JSON.stringify(args).includes('집계 검토')&&!JSON.stringify(args).includes('COUNT('));
          assert.ok(!Object.hasOwn(args,'expected'));
          return {json:{action:'SQL',question,preview:{profile:trialProfile,source:question,token:'trial'}}};
        }
        if(path==='/ai-test/generate'){
          assert.deepEqual(args,{token:'trial',consent:true});
          return {json:{action:'SQL',id:'trial-id',question,text:reviewSql,profile:trialProfile,requestedAt:'2026-12-02T00:01:00Z',elapsedMillis:10}};
        }
        if(path==='/ai-test/execute/preview'){
          assert.deepEqual(args,{resultId:'trial-id'});
          return {json:{resultId:'trial-id',token:'trial-read',sql:reviewSql}};
        }
        assert.equal(path,'/ai-test/execute');assert.deepEqual(args,{token:'trial-read',consent:true});
        return {json:{resultId:'trial-id',data:{actor:schema,searchId:'trial-id',sql:reviewSql,hash:'d'.repeat(64),
          executedAt:'2026-12-02T00:02:00Z',columns:['N'],truncated:false,rows:[[{value:'4',truncated:false}]]},elapsedMillis:10}};
      }
      if(post&&path==='/ai-test/problems/ontology-revision'){
        assert.equal(events.at(-1),'execute');
        assert.deepEqual(args,{token:'new',description:'집계 검토',expected:'3',consent:true});
        events.push('save-revision');
        return {json:{id:'problem-1',archiveId:'archive-1'}};
      }
      if(!post&&path==='/ai-test/problems/evaluation/history')return {json:[]};
      if(!post&&path==='/ai-executions/results/list')return {json:{items:[],hasNext:false}};
      if(!post&&path==='/ai-test/problems/detail'){
        assert.deepEqual(args,{id:'problem-1'});
        events.push('review-problem');
        const attempt={parentId:args.id,input:question,profile:schema+'.QC_HELPER',snapshotKind:'USER_SELECTED'};
        return {json:{parent:{id:args.id,question,updatedAt:'2026-12-01T00:03:00Z',expected:'3',description:'집계 검토',status:'RECEIVED'},attempts:[
          {...attempt,id:'a2',capturedAt:'2026-12-01T00:01:00Z',sql:correctedSql,conditions:JSON.stringify({ontologyRevision:'AFTER',profileVersion:{scheme:'AI_PROFILE_SHA256_V1',owner:schema,profile:'QC_HELPER',value:trialProfile.version},resultId:'result-1',archiveId:'archive-1'})},
          {...attempt,id:'a1',capturedAt:'2026-12-01T00:00:00Z',sql:reviewSql,conditions:JSON.stringify({ontologyRevision:'BEFORE'})}
        ]}};
      }
      if(!post&&path==='/ai-executions/results/detail'){
        assert.deepEqual(args,{id:'archive-1'});
        events.push('review-result');
        return {json:{version:1,id:args.id,schema,profile:'QC_HELPER',question,resultId:'result-1',
          data:{actor:schema,searchId:'result-1',sql:correctedSql,hash:'c'.repeat(64),executedAt:'2026-12-01T00:02:00Z',
            columns:['N'],truncated:false,rows:[[{value:'3',truncated:false}]]}}};
      }
    }
    if(!post){
      if(path==='/ontology/detail'){
        const table=definitions.find(s=>s.name===args.table);
        assert.deepEqual(args,{schema,table:table.name});
        const valueMappings=!mapped?[]:table.name==='CUSTOMERS'?
          [{column:'GRADE',type:'TEXT',value:'P1',label:'우수 고객',aliases:['VIP','공통']},
           {column:'GRADE',type:'TEXT',value:'B2',label:'기업 고객',aliases:[]}]:
          [{column:'KIND',type:'TEXT',value:'C1',label:'공통',aliases:choosing?['정기 주문']:[]}];
        const columns=Object.fromEntries(table.columns.map(c=>[c.name,{sensitivity:'NON_SENSITIVE'}]));
        if(breakdown&&columns.CENTER_CODE){
          columns.CENTER_CODE.definition={label:'담당 센터',aliases:['센터']};
          columns.PROCESSED.definition={label:'처리량',aliases:['처리 건수']};
          columns.CATEGORY.definition={label:'접수 유형',aliases:['유형']};
          valueMappings.push(...centers.map(([value,label])=>({column:'CENTER_CODE',type:'TEXT',value,label})));
        }
        const currentRevision=table.revision+(staleNextDefinition?1:0);
        staleNextDefinition=false;
        return {json:{state:table.state,revision:currentRevision,document:{source:{schema,table:table.name},meaning:{columns,valueMappings}}}};
      }
      if(path===graphPath){
        library??=execFileSync('unzip',['-p',homedir()+'/.m2/repository/org/webjars/npm/cytoscape/3.34.1/cytoscape-3.34.1.jar','META-INF/resources'+path]);
        return {body:library,contentType:'text/javascript'};
      }
      if(path==='/ai-assistant/options')return {json:{owner:schema,selected:profile.selection,tokens:{profile:profile.selection.name,version:"v1"}}};
      if(path==='/question-analysis/configuration')return {json:{owner:schema,language:'ko',state:'READY',policy:'fixture',lexer:'fixture'}};
      if(path==='/ontology-query/graphs')return {json:[]};
      if(path==='/ontology-query/options'){
        assert.deepEqual(args,{schema,refresh:'false'});
        return {json:{schema,tables:sources,checkedAt:'2026-12-01T00:00:00Z'}};
      }
      return;
    }
    if(analysis&&path==='/ai-setup/conversation/message'){
      assert.deepEqual(args,{question:serviceFree,helper:'QC_HELPER',version:'v1',consent:true,context:{workspace:'ontology-follow-up'}});
      interpretations.push(args.question);
      return {json:{answer:'집계: '+serviceEdit,action:'',arguments:{},executions:[],modelCalls:1}};
    }
    if(orderAi&&path==='/ai-setup/conversation/message'){
      assert.deepEqual(args,{question:freeOrder,helper:'QC_HELPER',version:'v1',consent:true,context:{workspace:'ontology-follow-up'}});
      interpretations.push(args.question);
      return {json:{answer:interpretations.length===1?orderAnswer.replace('5곳','6곳'):orderAnswer,
        action:'',arguments:{},executions:[],modelCalls:1}};
    }
    if(paraphrase&&path==='/ai-setup/conversation/message'){
      assert.deepEqual(args,{question:freeQuestion,helper:'QC_HELPER',version:'v1',consent:true,context:{workspace:'ontology-follow-up'}});
      interpretations.push(args.question);
      return {json:{answer:interpretations.length===1?'그중 연봉이 가장 높은 센터의 유형별 내역을 보여 줘':'그중 처리량이 가장 높은 센터의 유형별 내역을 보여 줘',
        action:'',arguments:{},executions:[],modelCalls:1}};
    }
    assert.ok(path.startsWith('/ontology-query/'),path);
    const action=path.split('/').pop();
    if(action==='invalidate'){
      if((refining&&events.includes('generate'))||((drill||breakdown||orderAi)&&events.includes('execute')))events.push(action);
      assert.deepEqual(args,{});
      return {json:{invalidated:true}};
    }
    events.push(action);
    if(metric&&events.includes('execute')&&action==='interpret'){
      assert.deepEqual(args,{schema,question:metricNext,anchor:''});
      revision++;
      const term={...metricTerm,revision:revision===1&&!events.includes('invalidate')?4:5};
      return {json:{id:'metric-'+revision,question:metricNext,more:false,targets:[{expression:term.term,termIds:[term.id]}],hits:[{term}]}};
    }
    if(metric&&events.includes('execute')&&action==='grounded-search'){
      assert.deepEqual(args,{schema,question:metricNext,anchor:'',dictionaryId:'metric-'+revision,termIds:['rate'],graph:''});
      return {json:{interpretation:{original:metricNext,terms:[metricTerm]},search:{id:'metric',schema,question:metricNext,routes:[]},
        rdf:{terms:[metricTerm.term],hits:[]},summary:{sources:definitions,relations,rules:[metricTerm],termReferences:[]}}};
    }
    if(refining&&events.includes('generate')&&action==='interpret'){
      const revised=changes[revision++][1];
      assert.deepEqual(args,{schema,question:revised,anchor:''});
      if(id==='ontology-filter-error')return {status:409,json:{error:'질문을 다시 검색해 주세요.'}};
      return {json:{id:'dict-'+revision,question:revised,more:false,
        targets:[{expression:'고객',termIds:['buyer-'+revision,'support']},...(metadata?[{expression:'구매 채널',termIds:['channel']}]:[])],
        hits:[...(metadata?[{term:channel}]:[]),{term:{id:'buyer-'+revision,term:'구매 고객',definition:'주문을 한 고객'}},{term:{id:'support',term:'지원 고객',definition:'문의 고객'}}]}};
    }
    if(revision&&action==='grounded-search'){
      const revised=changes[revision-1][1];
      assert.deepEqual(args,{schema,question:revised,anchor:'',dictionaryId:'dict-'+revision,termIds:['buyer-'+revision,...(metadata?['channel']:[])],graph:''});
      if(metadata){
        const matched=sources.map((s,i)=>({...s,columns:[{name:'REF_CODE',type:'NUMBER'},...(i?[{name:'PAY_TYPE',type:'VARCHAR2'}]:[])]}));
        return {json:{search:{id:'search-'+revision,schema,question:revised,routes:[],tables:[]},rdf:{terms:['구매 고객','판매 경로'],hits:[]},
          interpretation:{original:revised,terms:[{id:'buyer-'+revision,term:'구매 고객',enabled:true},channel]},
          summary:{sources:matched,relations:[],rules:[],termReferences:[]}}};
      }
      return {json:{search:{id:'search-'+revision,schema,question:revised,routes:[]},rdf:{terms:['구매 고객'],hits:[]},
        summary:{sources:choosing?definitions:definitions.slice(0,1),relations:[],rules:[{term:'구매 고객',definition:'주문을 한 고객',criteria:''}],termReferences:[]}}};
    }
    if(action==='interpret'){
      assert.deepEqual(args,{schema,question,anchor:''});
      if(original)return {json:{id:'dictionary',question,more:false,targets:[],hits:[]}};
      return {json:{id:'dictionary',question,more:false,targets:[{expression:'고객',termIds:['shop','support']}],
        hits:[{term:{id:'shop',term:'구매 고객',definition:'주문을 한 고객'}},{term:{id:'support',term:'지원 고객',definition:'문의 고객'}}]}};
    }
    if(action==='grounded-search'){
      assert.equal(url.searchParams.get('language'),'ko');
      if(id==='ontology-meaning-change'&&events.includes('generate')){
        assert.deepEqual(args,{schema,question,anchor:'',dictionaryId:'dictionary',termIds:['support'],graph:''});
        return {json:{search:{id:'support-search',schema,question,routes:[]},rdf:{terms:['지원 고객'],hits:[]},
          summary:{sources:sources.slice(0,1),relations:[],rules:[{term:'지원 고객',definition:'문의 고객',criteria:''}],termReferences:[]}}};
      }
      assert.deepEqual(args,{schema,question,anchor:'',dictionaryId:'dictionary',termIds:original?[]:['shop'],graph:''});
      if(original)return {json:{interpretation:{original:question,interpreted:question,terms:[]},proposals:[],
        search:{id:'search',schema,question,tables:sources,routes:[
          ...(id==='ontology-number'?[{id:'P1',tables:['CUSTOMERS'],relations:[],evidence:[]}]:[]),
          {id:id==='ontology-number'?'P2':'P1',tables,relations:['VALID'],evidence:['VALID']}],
          evidence:[{...relations[0],kind:'RELATION',title:'주문 고객'}],
          concepts:sources.map(s=>({term:s.concept,targets:[{table:s.name,basis:'CONCEPT'}]})),
          analysis:{mode:'ORACLE_TEXT',tokens:[{token:'고객',offset:0,length:2},{token:'주문',offset:4,length:2}]}}}};
      const hits=sources.map(s=>({table:s.name,state:s.state,revision:s.revision,versionIri:'urn:fixture:'+s.name,terms:['구매 고객'],triples:[]}));
      return {json:{search:{id:'search',schema,question,routes:[]},rdf:{terms:['구매 고객'],hits},
        summary:{sources:definitions,relations,rules:[{term:'구매 고객',definition:'주문을 한 고객',criteria:''}],termReferences:[{term:'구매 고객',revision:1,id:'shop',sources:tables}]}}};
    }
    if(action==='rdf-selection'){
      assert.deepEqual(args,{id:'search',mode:'JOIN',tables,relations:['VALID']});
      if(id==='ontology-stale')return {status:409,json:{error:'정의가 변경되었습니다. 다시 조회하세요.'}};
      return {json:{id:'selected',schema,question,routes:[{id:'RDF_JOIN',tables,relations:['VALID']}]}};
    }
    if(id==='ontology-rule-revise'&&events.includes('generate')){
      if(action==='preview'){
        assert.deepEqual(args,{id:'selected',mode:'SQL',route:'RDF_JOIN',previousToken:'read',checkNumbers:[1,3]});
        const revisionRequest={previousSql:reviewSql,selectedChecks:[businessChecks[0],businessChecks[2]]};
        return {json:{mode:'SQL',request:{profile,source:JSON.stringify({...payload,question,revisionRequest}),token:events.includes('cancel')?'retry2':'retry1'}}};
      }
      if(action==='cancel'){assert.deepEqual(args,{token:'retry1'});return {json:{cancelled:true}};}
      if(action==='execute'){
        assert.deepEqual(args,{token:'new',confirmed:true});
        return {json:{actor:schema,searchId:'selected',sql:correctedSql,hash:'c'.repeat(64),executedAt:'2026-12-01T00:02:00Z',
          columns:['N'],truncated:false,rows:[[{value:'3',truncated:false}]]}};
      }
      if(action==='generate'&&events.includes('cancel')){
        assert.deepEqual(args,{token:'retry2',consent:true});
        const checks=businessChecks.map((item,i)=>i===0||i===2?{...item,status:'FOUND',observed:item.expected}:item);
        return {json:{mode:'SQL',sql:{sql:correctedSql,businessChecks:checks,searchId:'selected',profile:schema+'.QC_HELPER',hash:'c'.repeat(64),generatedAt:'2026-12-01T00:01:00Z',executable:true,token:'new'}}};
      }
    }
    if(action==='preview'){
      assert.deepEqual(args,original?{id:'search',mode:'SQL',route:id==='ontology-number'?'P2':'P1'}:{id:'selected',mode:'SQL',route:'RDF_JOIN'});
      return {json:{mode:'SQL',request:{profile,source:JSON.stringify({...payload,question}),token:'send'}}};
    }
    if(action==='cancel'){assert.deepEqual(args,{token:'send'});return {json:{cancelled:true}};}
    assert.ok(orderAi||breakdown||drill||refining||id==='ontology-rule-review'||id==='ontology-rule-revise'||['ontology-read','ontology-meaning','ontology-meaning-change','ontology-rdf-number','ontology-follow-up','ontology-read-error'].includes(id));
    if(action==='generate'){
      assert.deepEqual(args,{token:'send',consent:true});
      if(id==='ontology-rule-review'||id==='ontology-rule-revise')return {json:{mode:'SQL',sql:{sql:reviewSql,businessChecks,searchId:'selected',profile:'QC_HELPER',hash:'fixture',generatedAt:'2026-12-01T00:00:00Z',executable:true,token:'read'}}};
      return {json:{mode:'SQL',sql:{sql:breakdown?centerSql:drill?drillSql:sql,searchId:'selected',profile:'QC_HELPER',hash:'fixture',generatedAt:'2026-12-01T00:00:00Z',executable:true,token:'read'}}};
    }
    assert.equal(action,'execute');
    assert.deepEqual(args,{token:'read',confirmed:true});
    if(id==='ontology-read-error')return {status:409,json:{error:'조회 요청이 만료되었습니다.'}};
    if(breakdown)return {json:{actor:schema,searchId:'selected',sql:centerSql,hash:'fixture',executedAt:'2026-12-01T00:00:00Z',
      columns:['CENTER_CODE','PROCESSED'],truncated:false,rows:centers.map(([code,,n])=>[code,n].map(value=>({value,truncated:false})))}};
    if(drill)return {json:{actor:schema,searchId:'selected',sql:drillSql,hash:'fixture',executedAt:'2026-12-01T00:00:00Z',
      columns:['REGION','AMOUNT_INCREASE'],truncated:false,rows:drillRows.map(row=>row.map(value=>({value,truncated:false})))}};
    if(orderAi)return {json:{actor:schema,searchId:'selected',sql,hash:'fixture',executedAt:'2026-12-01T00:00:00Z',
      columns:['ID','ORDER_ID'],truncated:false,rows:rows.map(row=>row.map(value=>({value,truncated:false})))}};
    return {json:{actor:schema,columns:['ID','ORDER_ID'],rows:rows.map(row=>row.map(value=>({value}))),hash:'fixture',executedAt:'2026-12-01T00:00:00Z'}};
  }
  return {respond,events,interpretations,expireNextDefinition(){staleNextDefinition=true;}};
}

async function observe({page,ontology},chat,id){
  if(id==='ontology-cancel')await page.setViewportSize({width:390,height:844});
  await styles(page);
  for(const name of ['common','configuration'])await page.addStyleTag({path:'src/main/resources/static/css/'+name+'.css'});
  const root=page.locator('[data-ontology-query]');
  const get=key=>root.locator('[data-oq-'+key+']');
  const idle=()=>page.locator('[data-ontology-query][aria-busy=false]').waitFor();
  const drill=id==='ontology-drill';
  const paraphrase=id==='ontology-paraphrase';
  const analysis=id==='ontology-analysis';
  const metric=id==='ontology-metric';
  const breakdown=metric||analysis||paraphrase||id==='ontology-breakdown';
  const orderAi=id==='ontology-order-ai';
  const initial=breakdown?centerQuestion:question;
  const follow=id==='ontology-rule-review'||id==='ontology-rule-revise'||orderAi||breakdown||drill||id.startsWith('ontology-filter')||['ontology-meaning','ontology-meaning-change','ontology-number','ontology-rdf-number','ontology-follow-up','ontology-path','ontology-changed','ontology-stale','ontology-read-error'].includes(id);
  const ask=async text=>{
    await page.locator('[data-wb-input]').fill(text);
    await page.locator('[data-wb-send]').click();
    await page.locator('[data-wb-workspace][aria-busy=false]').waitFor({state:'attached'});
    const log=await page.locator('[data-wb-log]').innerText();
    assert.doesNotMatch(log,/PRIVATE_|CUSTOMER_ID|QC_HELPER|SELECT c|ORDER_ID/);
    return page.locator('[data-wb-log] article').last().innerText();
  };
  const request='이 경로로 SQL 만들어 줘';
  if(chat){
    await page.locator('.app-assistant-launcher').click();
    await ask(follow&&!breakdown?initial:'업무 지식에서 '+initial);
  }else{
    await idle();
    await get('question').fill(initial);
    await get('form').locator('input[type=checkbox]').uncheck();
    await get('find').click();
  }
  await idle();
  assert.equal(await get('question').inputValue(),initial);
  if(id==='ontology-number'){
    const first=get('routes').getByRole('radio'),second=get('other-routes').getByRole('radio');
    if(chat){
      assert.match(await ask('경로 후보 보여 줘'),/번호를 지정/);
      assert.ok(await second.isVisible());
      assert.match(await ask('1번 경로 선택해 줘'),/1번을 선택/);
      assert.ok(await first.isChecked());
      assert.match(await ask('3번 경로로 SQL 만들어 줘'),/선택을 바꾸지 않았습니다/);
      assert.ok(await first.isChecked());
      assert.match(await ask('1번 말고 두 번째 경로 선택해 줘'),/2번을 선택/);
    }else{
      await first.check();await get('alternatives').locator('summary').first().click();await second.check();
    }
    assert.ok(await second.isChecked());assert.ok(!await first.isChecked());
    assert.deepEqual(ontology.events,['interpret','grounded-search']);
    if(chat)await ask(request);else await get('sql').click();
    await get('preview').waitFor();
    assert.ok(await get('generate').isDisabled());
    const source=JSON.parse(await get('payload').textContent());
    await get('close-preview').click();await get('preview').waitFor({state:'hidden'});
    return {events:ontology.events,source};
  }
  if(id==='ontology-no-term'||id==='ontology-path'){
    const route=get('routes').locator('[data-route-id=P1]');
    assert.match(await root.innerText(),/일치하는 활성 용어가 없습니다/);
    assert.ok(await get('sql').isDisabled());
    await route.locator('.app-query-route-details > summary').click();
    const mapping=await route.locator('.app-query-mapping code').innerText();
    const chain=await route.locator('.app-query-route-node strong').allTextContents();
    await route.getByRole('radio').check();
    assert.ok(await get('sql').isEnabled());
    if(id==='ontology-no-term')return {events:ontology.events,chain,mapping};
    if(chat)await ask(request);else await get('sql').click();
    await get('preview').waitFor();
    assert.ok(await get('generate').isDisabled());
    await get('close-preview').click();await get('preview').waitFor({state:'hidden'});
    if(chat)assert.match(await ask('결과를 확인해 줘'),/먼저 선택한 경로로 SQL/);
    return {events:ontology.events,chain,mapping};
  }
  const term=root.getByLabel('고객',{exact:true});
  assert.equal(await term.inputValue(),'');
  const search=root.getByRole('button',{name:'정의 적용 · 관계 탐색'});
  await search.click();
  assert.deepEqual(ontology.events,['interpret']);
  if(chat&&id.startsWith('ontology-meaning')){
    assert.match(await ask('의미 후보 보여 줘'),/뜻을 이름이나 번호로/);
    assert.match(await ask('고객은 3번 의미로 선택해 줘'),/뜻을 이름이나 번호로/);
    assert.equal(await term.inputValue(),'');
    assert.match(await ask('정의 적용해 줘'),/뜻을 이름이나 번호로/);
    if(id==='ontology-meaning'){
      await ask('지원 고객으로 선택해 줘');
      assert.equal(await term.inputValue(),'support');
      await ask('지원 고객 말고 구매 고객으로 바꿔 줘');
    }else await ask('첫 번째 의미로 선택해 줘');
    assert.equal(await term.inputValue(),'shop');
    assert.deepEqual(ontology.events,['interpret']);
    await ask('정의 적용해 줘');
  }else{
    await term.selectOption('shop');await search.click();
  }
  await idle();
  if(drill){
    if(chat)await ask('지난달보다 주문 금액이 많이 증가한 지역 상위 5개를 보여 줘');
    else{await get('question').fill(drillStart);await get('find').click();}
    await idle();
    assert.equal(await get('question').inputValue(),drillStart);
    await term.selectOption('shop');await search.click();await idle();
  }
  const byNumber=chat&&(id==='ontology-rdf-number'||id==='ontology-meaning');
  if(byNumber)assert.match(await ask('관계 목록 보여 줘'),/번호를 지정/);
  else await root.getByText('근거 보기',{exact:true}).click();
  await root.locator('.app-query-graph-canvas canvas').first().waitFor({state:'attached'});
  if(chat){
    const overflow=await page.locator('[data-wb-workspace]').evaluate(n=>n.scrollWidth-n.clientWidth);
    assert.ok(overflow<=1,'workspace overflow '+overflow);
  }
  const mode=root.getByLabel('조회 방식',{exact:true});
  if(!byNumber)await mode.selectOption('JOIN');
  const run=root.getByRole('button',{name:'선택 근거로 SQL 생성'});
  if(byNumber){
    assert.match(await ask('2번 관계로 SQL 만들어 줘'),/선택을 바꾸지 않았습니다/);
    assert.equal(await mode.inputValue(),'INDEPENDENT');
    assert.deepEqual(ontology.events,['interpret','grounded-search']);
  }else assert.ok(await run.isDisabled());
  assert.ok(await root.locator('input[value=STALE]').isDisabled());
  if(follow&&chat&&!drill){
    assert.match(await ask(request),/연결을 선택해 주세요/);
    assert.deepEqual(ontology.events,['interpret','grounded-search']);
  }
  if(byNumber){
    assert.match(await ask('첫 번째 관계 선택해 줘'),/1번을 선택/);
    assert.equal(await mode.inputValue(),'JOIN');
    assert.ok(await root.locator('input[value=VALID]').isChecked());
    assert.ok(!await root.locator('input[value=STALE]').isChecked());
  }else await root.locator('input[value=VALID]').check();
  if(id==='ontology-changed'){
    await get('question').fill('다른 질문');
    if(chat)assert.match(await ask('1번 관계로 SQL 만들어 줘'),/연결을 선택해 주세요/);
    assert.ok(await get('sql').isDisabled());
    assert.ok(!await get('preview').isVisible());
    return {events:ontology.events};
  }
  const evidence=await root.locator('article > p').filter({hasText:/^APPROVED · v/}).allTextContents();
  assert.equal(evidence.length,2);
  assert.match(evidence[0],/v2/);assert.match(evidence[1],/v3/);
  if(chat&&follow)await ask(request);else await run.click();
  await idle();
  if(chat)assert.doesNotMatch(await page.locator('[data-wb-log]').innerText(),/PRIVATE_|CUSTOMER_ID|QC_HELPER/);
  const {events}=ontology;
  if(id==='ontology-stale'){
    assert.ok(!await get('preview').isVisible());
    assert.ok(!await get('sql-panel').isVisible());
    return {events,message:await get('message').textContent()};
  }
  await get('preview').waitFor();
  const source=JSON.parse(await get('payload').textContent());
  assert.ok(await get('generate').isDisabled());
  await get('consent').check();
  if(id==='ontology-cancel'){
    await get('close-preview').click();await get('preview').waitFor({state:'hidden'});
    assert.ok(!await get('sql-panel').isVisible());
    assert.ok(!await get('consent').isChecked());
    return {events,source};
  }
  await get('generate').click();await get('sql-panel').waitFor();await idle();
  assert.ok(await get('execute').isDisabled());
  if(chat&&follow){
    assert.match(await ask('결과를 확인해 줘'),/SQL을 검토하고/);
    assert.equal(events.at(-1),'generate');
    assert.ok(await get('execute').isDisabled());
  }
  if(chat&&drill)assert.match(await ask(drillRequest),/먼저 지역별 주문 금액/);
  if(chat&&breakdown)assert.match(await ask(centerRequest),/먼저 비교할 항목/);
  const reviewed=await get('sql-text').textContent();
  const business=get('business-checks');
  if(id==='ontology-rule-revise'){
    assert.equal(reviewed,reviewSql);
    const boxes=business.locator('[data-oq-check-number]'),revise=business.locator('[data-oq-revise]');
    assert.equal(await boxes.count(),3);
    assert.ok(await revise.isDisabled());
    await get('reviewed').check();
    await boxes.nth(0).check();
    await boxes.nth(2).check();
    assert.ok(!await get('reviewed').isChecked()&&await get('reviewed').isDisabled());
    assert.ok(await get('execute').isDisabled());
    for(const cancel of [true,false]){
      await revise.click();await get('preview').waitFor();await idle();
      assert.ok(await get('generate').isDisabled()&&!await get('consent').isChecked());
      assert.deepEqual(JSON.parse(await get('payload').textContent()).revisionRequest,
        {previousSql:reviewSql,selectedChecks:[businessChecks[0],businessChecks[2]]});
      await get('consent').check();
      await get(cancel?'close-preview':'generate').click();await get('preview').waitFor({state:'hidden'});await idle();
      assert.ok(!await get('reviewed').isChecked()&&await get('execute').isDisabled());
      if(cancel)assert.ok(await get('reviewed').isDisabled()&&await revise.isEnabled());
    }
    const comparison=business.locator('[data-oq-comparison]');
    assert.deepEqual(await comparison.locator('pre').allTextContents(),[reviewSql,correctedSql]);
    assert.equal(await comparison.locator('ins').textContent(),'DISTINCT ');
    assert.equal(await comparison.locator('li').count(),2);
    assert.equal((await comparison.innerText()).match(/→ SQL에서 확인/g)?.length,2);
    assert.equal(await boxes.count(),1);
    assert.equal(await boxes.first().getAttribute('data-oq-check-number'),'2');
    const revised=await get('sql-text').textContent();
    await get('reviewed').check();
    assert.ok(await get('execute').isEnabled());
    await get('execute').click();await get('result-panel').waitFor();await idle();
    await get('result-check').locator('summary').first().click();
    await get('expected').fill('4');
    await get('compare').click();
    assert.equal(await get('verdict').innerText(),'기준값 · 불일치');
    await get('expected').fill('3');
    assert.equal(await get('verdict').innerText(),'');
    await get('compare').click();
    assert.equal(await get('verdict').innerText(),'기준값 · 일치');
    await get('result-check').locator('details summary').click();
    assert.ok(await get('save-pair').isDisabled()&&await get('pair-consent').isDisabled());
    await get('description').fill('집계 확인');
    await get('pair-consent').check();
    await get('description').fill('집계 검토');
    assert.ok(!await get('pair-consent').isChecked()&&await get('save-pair').isDisabled());
    await get('pair-consent').check();
    await get('save-pair').click();await idle();
    assert.equal(await get('pair-status').innerText(),'문제 질문과 조회 결과를 함께 저장했습니다.');
    assert.ok(await get('save-pair').isDisabled()&&!await get('pair-consent').isChecked());
    assert.deepEqual(await get('result-check').locator('a').evaluateAll(list=>list.map(a=>a.getAttribute('href'))),
      ['/ai-test/problems?id=problem-1','/ai-executions/results?id=archive-1']);
    const problemUrl=await get('result-check').locator('a').first().getAttribute('href');
    await get('question').fill('새 질문');
    assert.equal(await get('result-check').count(),0);
    assert.equal(await comparison.count(),0);
    assert.ok(await get('execute').isDisabled());
    await idle();
    await page.goto(new URL(problemUrl,page.url()).href);
    const detail=page.locator('[data-problem-detail]');
    await detail.waitFor();
    assert.equal(await detail.locator('h3').innerText(),question);
    assert.ok((await detail.innerText()).includes('집계 검토'));
    assert.equal(await detail.locator(':scope > pre').first().innerText(),'3');
    const versions=detail.locator('details');
    assert.equal(await versions.count(),2);
    assert.ok((await versions.nth(1).textContent()).includes(reviewSql));
    assert.equal(await versions.nth(1).locator('a').count(),0);
    await versions.first().locator('summary').click();
    assert.ok((await versions.first().innerText()).includes(correctedSql));
    const trial=versions.first().locator('[data-retest-attempt]');
    assert.equal(await trial.getAttribute('href'),'/ai-test?problem=problem-1&attempt=a2');
    const trialUrl=await trial.getAttribute('href');
    await versions.first().locator('a[href^="/ai-executions/"]').click();
    const archived=page.locator('[data-ra-detail]');
    await archived.locator('table').waitFor();
    assert.ok((await archived.innerText()).includes(correctedSql));
    assert.equal(await archived.locator('tbody td').first().innerText(),'3');
    await page.goto(new URL(trialUrl,page.url()).href);
    const test=name=>page.locator('[data-test-'+name+']');
    await page.locator('[data-test-question]:enabled').waitFor();
    assert.equal(await test('question').inputValue(),question);
    assert.ok(await test('result').isHidden());
    assert.equal(events.at(-1),'review-problem');
    await test('sql').click();await test('dialog').waitFor();
    assert.equal(await test('prompt').innerText(),question);
    assert.ok(await test('run').isDisabled());
    await test('consent').check();await test('run').click();
    await test('execute').click();await test('execution-sql').waitFor();
    assert.ok(await test('execution-run').isDisabled());
    await test('execution-consent').check();await test('execution-run').click();
    const panel=page.locator('[data-retest-comparison]');
    await panel.waitFor();
    assert.equal(await panel.locator('textarea').inputValue(),'3');
    assert.ok(await panel.locator('button').isDisabled());
    await panel.locator('input.form-control').fill('QC-dataset-1');
    assert.ok(await panel.locator('button').isDisabled());
    await panel.locator('input[type=checkbox]').check();
    await panel.locator('button').click();
    await panel.locator('table').waitFor();
    assert.match(await panel.innerText(),/일치 → 불일치/);
    await panel.locator('textarea').fill('4');
    assert.equal(await panel.locator('table').count(),0);
    assert.ok(await panel.locator('button').isDisabled());
    await panel.locator('input[type=checkbox]').check();
    await panel.locator('button').click();
    await panel.locator('table').waitFor();
    assert.match(await panel.innerText(),/불일치 → 일치/);
    await test('save-problem').click();await test('problem-dialog').waitFor();
    assert.equal(await test('problem-parent').inputValue(),'problem-1');
    assert.ok(!await test('pair').isChecked());
    await test('problem-close').click();
    await test('question').fill('다른 질문');
    assert.ok(await panel.isHidden());
    return {events,reviewed,revised};
  }
  if(id==='ontology-rule-review'){
    assert.ok(await business.isVisible());
    assert.equal(await business.locator('details[open]').count(),1);
    const summary=await business.locator('summary').innerText();
    assert.match(await business.innerText(),/차이 또는 누락 가능성 3건 · 직접 확인 1건/);
    assert.equal(await business.locator('li').count(),4);
    for(const item of businessChecks)assert.ok((await business.innerText()).includes(item.expected));
    assert.match(await business.innerText(),/집계 방식이 다릅니다/);
    assert.match(await business.innerText(),/생성 SQL에서 확인한 내용 · COUNT/);
    assert.ok(!await get('reviewed').isChecked());
    await business.locator('summary').click();
    assert.ok(await get('execute').isDisabled());
    await get('reviewed').check();
    assert.ok(await get('execute').isEnabled());
    await get('question').fill('새 질문');
    assert.equal(await business.locator('li').count(),0);
    assert.ok(await get('execute').isDisabled());
    assert.ok(!await get('reviewed').isChecked());
    return {events,reviewed,summary};
  }
  assert.ok(!await business.isVisible());
  await get('reviewed').check();
  if(id.startsWith('ontology-filter')){
    assert.ok(await get('execute').isEnabled());
    const history=id==='ontology-filter-history';
    const compare=id==='ontology-filter-compare',snapshots=[await get('question').inputValue()];
    const versions=id==='ontology-filter-versions';
    const transfer=id==='ontology-filter-transfer';
    const business=id==='ontology-filter-business';
    const metadata=id==='ontology-filter-metadata';
    const mapped=id==='ontology-filter-value';
    const choosing=id==='ontology-filter-choice';
    const picks=root.locator('[data-oq-value-choices]');
    const compound=id==='ontology-filter-order';
    const numeric=id==='ontology-filter-numbers';
    const aggregate=id==='ontology-filter-summary';
    const change=id==='ontology-filter-change';
    const manage=change||aggregate||numeric||compound||choosing||mapped||metadata||business||transfer||versions||history||id==='ontology-filter-manage';
    const summary=page.locator('[data-wb-conditions]');
    if(chat&&manage){
      const before=events.length;
      await ask('현재 조건을 보여 줘');
      if(transfer)assert.match(await ask('처음 조건에서 지역만 현재 조건으로 바꿔 줘'),/옮길 조건/);
      if(business)assert.match(await ask('처음 질문에서 상품만 가져와 줘'),/옮길 조건/);
      if(change){
        for(const turn of ['증감률로 바꿔 줘','지난달 대비 어제 대비 지역별 주문 금액 증가율 상위 3개','지난달 대비 월별 주문 수량 증감률 상위 3개']){
          assert.match(await ask(turn),/비교 조건을 확인할 수 없어/);
          assert.equal(await get('question').inputValue(),question);
        }
      }
      if(aggregate){
        for(const turn of ['상위 5개만 보여 줘','지역별 주문 금액 합계 오름차순 상위 5개만 보여 줘','상품별 주문 수량 평균 하위 0개만 보여 줘']){
          assert.match(await ask(turn),/집계 기준이나 순서가 불분명/);
          assert.equal(await get('question').inputValue(),question);
        }
      }
      if(numeric){
        for(const turn of ['울산 5개 초과 6개 미만 주문만 보여 줘','10만원 이상 OR 5개 미만 AND 30만원 이하 주문만 보여 줘']){
          assert.match(await ask(turn),/모든 조건을 확인할 수 없어/);
          assert.equal(await get('question').inputValue(),question);
        }
      }
      if(compound){
        for(const turn of ['비회원 고객 중 지난달 창원 주문만 보여 줘','VIP 고객 중 지난달 울산 또는 미지정 주문만 보여 줘']){
          assert.match(await ask(turn),/모든 조건을 확인할 수 없어/);
          assert.equal(await get('question').inputValue(),question);
        }
        await ask(groupRequest);
        assert.equal(await picks.count(),1);
        await ask('선택 취소');
        assert.equal(await get('question').inputValue(),question);
      }
      if(choosing){
        await ask('공통만 보여 줘');
        assert.deepEqual(await picks.locator('button').allTextContents(),['1번 · GRADE · 우수 고객','2번 · KIND · 정기 주문','선택 취소']);
        assert.doesNotMatch(await page.locator('[data-wb-log] article').last().innerText(),/GRADE|KIND|우수 고객|정기 주문/);
        await ask('9번');
        assert.equal(await picks.count(),1);
        await ask('선택 취소');
        assert.equal(await picks.count(),0);
        await ask('공통만 보여 줘');
        ontology.expireNextDefinition();
        assert.match(await ask('두 번째'),/다시 조회/);
        assert.equal(await picks.count(),0);
        assert.equal(await get('question').inputValue(),question);
      }
      if(mapped){
        assert.match(await ask('공통만 보여 줘'),/하나로 정할 수 없습니다/);
        assert.equal(await get('question').inputValue(),question);
      }
      if(versions){
        await ask('지금까지 변경한 조건을 보여 줘');
        assert.equal(await summary.locator('[data-wb-version]').count(),1);
        await ask('8번 이력으로 돌아가자');
        await ask('1번 이력으로 돌아가자');
      }
      assert.match(await summary.innerText(),/고객과 주문 관계/);
      assert.ok(await get('reviewed').isChecked());assert.ok(await get('execute').isEnabled());
      assert.equal(events.length,before);
    }
    for(const [index,[turn,revised]] of filterTurns(id).entries()){
      if(chat&&(business||metadata)&&turn.includes('번 이력'))await ask('조건 변경 이력 보여 줘');
      if(chat&&compound&&turn===groupRequest){
        const before=events.length;
        await ask(turn);
        assert.equal(await get('question').inputValue(),orderEdits[0][1]);
        assert.equal(events.length,before);
        await ask('1번');
      }else if(chat&&choosing&&turn.endsWith('번')){
        const before=events.length;
        await ask('공통만 보여 줘');
        assert.equal(events.length,before);
        if(index===0){
          assert.ok(await get('reviewed').isChecked());assert.ok(await get('execute').isEnabled());
          await ask(turn);
        }else{
          await picks.getByRole('button',{name:'1번 · GRADE · 우수 고객'}).click();
          await page.locator('[data-wb-workspace][aria-busy=false]').waitFor({state:'attached'});
        }
        assert.equal(await picks.count(),0);
      }else if(chat&&versions&&turn==='3번으로 복원'){
        const entry=summary.locator('[data-wb-version="3"]');
        await entry.locator('summary').click();
        await entry.getByRole('button',{name:'3번으로 복원'}).click();
        await page.locator('[data-wb-workspace][aria-busy=false]').waitFor({state:'attached'});
      }else if(chat)await ask(turn);
      else{await get('question').fill(revised);await get('find').click();}
      await idle();
      assert.equal(await get('question').inputValue(),revised);
      if(compare)snapshots.push(await get('question').inputValue());
      if(chat&&manage)assert.ok(!await summary.isVisible());
      assert.ok(!await get('reviewed').isChecked());assert.ok(await get('execute').isDisabled());
      assert.ok(!await get('sql-panel').isVisible());assert.ok(!await get('result-panel').isVisible());
      assert.equal(await root.locator('input[value=VALID]').count(),0);
      if(chat)assert.match(await ask(request),/연결을 선택해 주세요/);
      if(id==='ontology-filter-error')return {events,message:await get('message').textContent()};
      assert.equal(await term.inputValue(),'');
      if(chat){
        await ask('구매 고객으로 선택해 줘');await ask('정의 적용해 줘');
      }else{await term.selectOption('buyer-'+(index+1));await search.click();}
      await idle();
      assert.ok(await search.isDisabled());
      if(chat&&manage){
        const before=events.length;
        if(metadata&&index===1){
          for(const name of ['REF_CODE','미등록 항목']){
            assert.match(await ask('처음 조건에서 '+name+'만 현재 조건으로 바꿔 줘'),/옮길 조건/);
            assert.equal(await get('question').inputValue(),revised);
          }
        }
        if(change&&index===2){
          assert.match(await ask('최근 3개월 조건 추가해 줘'),/비교 조건을 확인할 수 없어/);
          assert.equal(await get('question').inputValue(),rateTop);
        }
        if(compound||numeric||aggregate||change){
          await ask('조건 변경 이력 보여 줘');
          assert.deepEqual(await summary.locator('[data-wb-version] pre').allTextContents(),
            [question,...filterTurns(id).slice(0,index+1).map(([,value])=>value)]);
        }
        await ask('현재 조회 조건 알려 줘');
        assert.equal(events.length,before);
        assert.deepEqual(await summary.locator('li').allTextContents(),revised.split('\n').slice(1));
        assert.doesNotMatch(await summary.innerText(),/PRIVATE_|CUSTOMER_ID|QC_HELPER|SELECT c|ORDER_ID/);
        if(versions){
          await ask('조건 변경 이력 보여 줘');
          const entries=summary.locator('[data-wb-version]');
          assert.deepEqual(await entries.locator('pre').allTextContents(),[question,...versionEdits.slice(0,index+1).map(pair=>pair[1])]);
          assert.match(await entries.last().locator('summary').innerText(),/현재/);
          assert.equal(await entries.last().locator('button').count(),0);
          assert.doesNotMatch(await summary.textContent(),/PRIVATE_|CUSTOMER_ID|QC_HELPER|SELECT c|ORDER_ID/);
          assert.doesNotMatch(await page.locator('[data-wb-log] article').last().innerText(),/창원|울산|3개월/);
          assert.equal(events.length,before);
        }
        if(history&&index===2){
          await ask('변경 전후 조건을 비교해 줘');
          assert.equal(events.length,before);
          assert.deepEqual(await summary.locator('mark').allTextContents(),['울산만','창원만']);
          assert.deepEqual(await summary.locator('li').allTextContents(),['울산만','최근 3개월','창원만','최근 3개월']);
          assert.doesNotMatch(await page.locator('[data-wb-log] article').last().innerText(),/울산|창원|3개월/);
        }
      }
    }
    if(compare){
      // Read the actual menu questions at the same two points. The history viewer is in chat.
      if(!chat)return {events,values:[snapshots[1],snapshots[3]],question:await get('question').inputValue()};
      const before=events.length;
      await ask('2번과 4번 조건을 비교해 줘');
      const grid=summary.locator('[data-wb-version-diff]'),columns=grid.locator('section');
      const read=()=>columns.evaluateAll(nodes=>nodes.map(node=>Array.from(node.querySelectorAll('p,li'),line=>line.textContent).join('\n')));
      const values=await read();
      assert.deepEqual(await grid.locator('mark').allTextContents(),['울산만','창원만','최근 3개월']);
      const picks=summary.locator('[data-wb-compare-controls] select');
      assert.equal(await picks.first().inputValue(),'2');assert.equal(await picks.last().inputValue(),'4');
      await picks.first().selectOption('4');
      assert.equal(await grid.count(),0);
      await picks.last().selectOption('2');
      await summary.getByRole('button',{name:'이력 비교',exact:true}).click();
      await page.locator('[data-wb-workspace][aria-busy=false]').waitFor({state:'attached'});
      assert.deepEqual(await read(),[snapshots[3],snapshots[1]]);
      await ask('두 번째와 세 번째 조건을 비교해 줘');
      assert.deepEqual(await grid.locator('mark').allTextContents(),['최근 3개월']);
      await ask('처음 질문과 지금 질문을 비교해 줘');
      assert.deepEqual(await read(),[snapshots[0],snapshots[3]]);
      assert.deepEqual(await grid.locator('mark').allTextContents(),['창원만','최근 3개월']);
      await ask('현재 조건과 2번을 비교해 줘');
      assert.deepEqual(await read(),[snapshots[3],snapshots[1]]);
      assert.equal(await picks.first().inputValue(),'4');assert.equal(await picks.last().inputValue(),'2');
      await ask('2번과 8번 조건을 비교해 줘');
      assert.equal(await grid.count(),0);
      assert.equal(await summary.locator('[data-wb-version]').count(),4);
      assert.equal(events.length,before);
      assert.doesNotMatch(await summary.textContent(),/PRIVATE_|CUSTOMER_ID|QC_HELPER|SELECT c|ORDER_ID/);
      return {events,values,question:await get('question').inputValue()};
    }
    if(chat&&history){
      const before=events.length;
      assert.match(await ask('직전 조건으로 되돌려 줘'),/변경한 조건이 없습니다/);
      assert.equal(events.length,before);
    }
    if(chat)assert.match(await ask('서울 말고 대구만'),/한 곳만/);
    return {events,question:await get('question').inputValue()};
  }
  if(id==='ontology-meaning-change'){
    assert.ok(await get('execute').isEnabled());
    if(chat)await ask('고객은 2번 의미로 바꿔 줘');else await term.selectOption('support');
    assert.equal(await term.inputValue(),'support');
    assert.ok(!await get('reviewed').isChecked());assert.ok(await get('execute').isDisabled());
    assert.ok(!await get('sql-panel').isVisible());assert.ok(!await get('result-panel').isVisible());
    assert.equal(await root.locator('input[value=VALID]').count(),0);
    if(chat){
      assert.match(await ask(request),/연결을 선택해 주세요/);
      await ask('이 뜻으로 관계를 찾아 줘');
    }else await search.click();
    await idle();
    assert.match(await root.innerText(),/문의 고객/);
    assert.equal(await root.locator('input[value=VALID]').count(),0);
    if(chat)assert.match(await ask('1번 관계로 SQL 만들어 줘'),/연결을 선택해 주세요/);
    return {events,source,reviewed,meaning:await term.inputValue()};
  }
  await get('execute').click();await idle();
  if(id==='ontology-read-error'){
    assert.ok(await get('execute').isDisabled());
    assert.ok(!await get('result-panel').isVisible());
    if(chat){
      assert.match(await ask('결과를 확인해 줘'),/표시할 결과가 없습니다/);
      assert.match(await ask('그대로 실행해 줘'),/표시할 결과가 없습니다/);
    }
    return {events,source,reviewed,message:await get('message').textContent()};
  }
  await get('result-panel').waitFor();
  if(chat&&follow){
    await idle();
    assert.match(await ask('결과를 확인해 줘'),/조회 결과 3행/);
    await ask('조회 결과 보여 줘');
  }
  if(orderAi){
    if(chat){
      const before=events.length;
      const panel=root.locator('[data-oq-follow-up]');
      const consent=panel.getByRole('checkbox');
      const send=panel.getByRole('button',{name:'한 번 해석하기'});
      const use=panel.getByRole('button',{name:'이 조건으로 관계 다시 검색'});
      await ask(freeOrder);
      assert.equal(await panel.locator('textarea').inputValue(),freeOrder);
      assert.ok(await send.isDisabled());
      await consent.check();await send.click();
      await page.locator('[data-wb-workspace][aria-busy=false]').waitFor({state:'attached'});
      assert.equal(ontology.interpretations.length,1);
      assert.ok(!await use.isVisible());
      assert.ok(!await consent.isChecked());
      assert.equal(await get('question').inputValue(),question);
      assert.ok(await get('result-panel').isVisible());
      await consent.check();await send.click();
      await use.waitFor({timeout:3000});
      assert.ok((await panel.innerText()).includes(orderAnswer));
      assert.equal(await get('question').inputValue(),question);
      assert.equal(ontology.interpretations.length,2);
      assert.equal(events.length,before);
      await use.click();
    }else{
      await get('question').fill(orderNext);await get('find').click();
    }
    await idle();
    assert.equal(await get('question').inputValue(),orderNext);
    assert.ok(!await get('result-panel').isVisible());
    assert.ok(!await get('reviewed').isChecked());
    assert.ok(await get('execute').isDisabled());
    return {events,question:await get('question').inputValue()};
  }
  if(drill){
    assert.equal(reviewed,drillSql);
    assert.equal(source.question,drillStart);
    if(chat){
      const before=events.length;
      const choices=root.locator('[data-oq-value-choices]');
      assert.match(await ask(drillRequest),/여러 곳/);
      assert.deepEqual(await choices.locator('button').allTextContents(),['1번 · 지역 · 울산','2번 · 지역 · 창원','선택 취소']);
      await ask('선택 취소');
      assert.equal(await choices.count(),0);
      assert.equal(await get('question').inputValue(),drillStart);
      assert.ok(await get('result-panel').isVisible());
      await ask(drillRequest);
      await ask('9번');
      assert.equal(events.length,before);
      assert.equal(await choices.count(),1);
      await ask('2번');
    }else{await get('question').fill(drillNext);await get('find').click();}
    await idle();
    assert.equal(await get('question').inputValue(),drillNext);
    assert.ok(!await get('result-panel').isVisible());
    assert.ok(!await get('sql-panel').isVisible());
    assert.ok(await get('execute').isDisabled());
    assert.ok(!await get('reviewed').isChecked());
    if(chat){
      assert.match(await ask(drillRequest),/먼저 지역별 주문 금액/);
      await ask('조건 변경 이력 보여 줘');
      assert.deepEqual(await page.locator('[data-wb-version] pre').allTextContents(),[question,drillStart,drillNext]);
      assert.doesNotMatch(await page.locator('[data-wb-log]').innerText(),/250|AMOUNT_INCREASE|부산/);
    }
    return {events,question:await get('question').inputValue()};
  }
  if(metric){
    const before=events.length;
    if(chat){
      const panel=root.locator('[data-oq-follow-up]');
      const check=panel.getByRole('button',{name:'업무 정의로 확인'});
      const use=panel.getByRole('button',{name:'이 조건으로 관계 다시 검색'});
      const wait=()=>page.locator('[data-wb-workspace][aria-busy=false]').waitFor({state:'attached'});
      assert.match(await ask('유형별 정상 처리율 보여 줘'),/업무 정의로 확인/);
      await check.click();await wait();
      const rules=panel.locator('[data-oq-term-rule]');
      assert.match(await rules.innerText(),/정상 처리율 · v4/);
      await use.click();await wait();
      assert.ok(!await use.isVisible());
      assert.equal(await get('question').inputValue(),centerQuestion);
      assert.ok(await get('result-panel').isVisible());
      await check.click();await wait();
      await rules.locator('summary').click();
      assert.match(await rules.innerText(),/정상 처리율 · v5/);
      for(const text of [metricTerm.criteria,'유효 접수만','재처리 제외','접수 유형 단위'])assert.ok((await rules.innerText()).includes(text));
      await use.click();await wait();
      assert.equal(ontology.interpretations.length,0);
      assert.doesNotMatch(await page.locator('[data-wb-log]').innerText(),/PROCESSED|NULLIF|재처리 제외/);
    }else{
      await get('question').fill(metricNext);await get('find').click();
    }
    await idle();
    assert.deepEqual(events.slice(before),chat?[...Array(4).fill('interpret'),'invalidate','grounded-search']:['invalidate','interpret','grounded-search']);
    assert.ok(!await get('result-panel').isVisible());
    assert.ok(await get('execute').isDisabled());
    const rule=root.locator('[data-oq-term-rule]');
    assert.equal(await rule.count(),1);
    assert.ok((await rule.textContent()).includes(metricTerm.criteria));
    return {question:await get('question').inputValue(),version:(await rule.locator('summary').textContent()).split(' · ').at(-1)};
  }
  if(analysis){
    if(chat){
      const before=events.length;
      const panel=root.locator('[data-oq-follow-up]');
      const check=panel.getByRole('button',{name:'업무 정의로 확인'});
      const use=panel.getByRole('button',{name:'이 조건으로 관계 다시 검색'});
      assert.match(await ask(serviceEdit),/업무 정의로 확인/);
      await check.click();await use.waitFor({timeout:3000});
      assert.ok((await panel.innerText()).includes(serviceNext.split('\n')[1]));
      assert.equal(ontology.interpretations.length,0);
      ontology.expireNextDefinition();
      await use.click();
      await page.locator('[data-wb-workspace][aria-busy=false]').waitFor({state:'attached'});
      assert.ok(!await use.isVisible());
      assert.equal(await get('question').inputValue(),centerQuestion);
      assert.ok(await get('result-panel').isVisible());
      assert.equal(events.length,before);
      await panel.locator('textarea').fill(serviceFree);
      await panel.getByRole('checkbox').check();
      await panel.getByRole('button',{name:'한 번 해석하기'}).click();
      await use.waitFor({timeout:3000});
      assert.equal(ontology.interpretations.length,1);
      assert.ok((await panel.innerText()).includes(serviceNext.split('\n')[1]));
      assert.equal(events.length,before);
      await use.click();
      await page.locator('[data-wb-workspace][aria-busy=false]').waitFor({state:'attached'});
    }else{
      await get('question').fill(serviceNext);await get('find').click();
    }
    await idle();
    assert.equal(await get('question').inputValue(),serviceNext);
    assert.ok(!await get('result-panel').isVisible());
    assert.ok(!await get('reviewed').isChecked());
    assert.ok(await get('execute').isDisabled());
    return {events,question:await get('question').inputValue()};
  }
  if(breakdown){
    assert.equal(reviewed,centerSql);
    assert.equal(source.question,centerQuestion);
    if(chat){
      const before=events.length;
      const choices=root.locator('[data-oq-value-choices]');
      if(paraphrase){
        const panel=root.locator('[data-oq-follow-up]');
        const consent=panel.getByRole('checkbox');
        const send=panel.getByRole('button',{name:'한 번 해석하기'});
        const use=panel.getByRole('button',{name:'이 해석으로 후보 확인'});
        await ask(freeQuestion);
        assert.equal(await panel.locator('textarea').inputValue(),freeQuestion);
        assert.ok(await send.isDisabled());
        await consent.check();
        await panel.locator('textarea').fill(freeQuestion+'!');
        assert.ok(!await consent.isChecked());
        await panel.locator('textarea').fill(freeQuestion);
        assert.equal(ontology.interpretations.length,0);
        await consent.check();await send.click();
        await page.locator('[data-wb-workspace][aria-busy=false]').waitFor({state:'attached'});
        assert.equal(ontology.interpretations.length,1);
        assert.ok(!await use.isVisible());
        assert.ok(!await consent.isChecked());
        assert.equal(await get('question').inputValue(),centerQuestion);
        assert.ok(await get('result-panel').isVisible());
        await consent.check();await send.click();
        await use.waitFor({timeout:3000});
        assert.match(await panel.innerText(),/처리량이 가장 높은 센터/);
        assert.equal(await choices.count(),0);
        assert.equal(ontology.interpretations.length,2);
        await use.click();
        await choices.waitFor({timeout:3000});
        assert.deepEqual(await choices.locator('button').allTextContents(),['1번 · 담당 센터 · 동부센터','선택 취소']);
      }else{
        assert.match(await ask(centerRequest.replace('유형별','미등록별')),/업무 정의를 연결할 수 없습니다/);
        assert.match(await ask(centerRequest),/승인된 표시명/);
        assert.deepEqual(await choices.locator('button').allTextContents(),['1번 · 담당 센터 · 동부센터','선택 취소']);
        ontology.expireNextDefinition();
        assert.match(await ask('1번'),/근거를 다시 조회/);
        assert.equal(await get('question').inputValue(),centerQuestion);
        assert.ok(await get('result-panel').isVisible());
        await ask(centerRequest.replace('높은','낮은'));
        assert.match(await choices.innerText(),/남부센터/);
        await ask('선택 취소');
        await ask(centerRequest);
      }
      assert.equal(events.length,before);
      await ask('1번');
    }else{await get('question').fill(centerNext);await get('find').click();}
    await idle();
    assert.equal(await get('question').inputValue(),centerNext);
    assert.ok(!await get('result-panel').isVisible());
    assert.ok(!await get('sql-panel').isVisible());
    assert.ok(await get('execute').isDisabled());
    if(chat){
      await ask('조건 변경 이력 보여 줘');
      assert.deepEqual(await page.locator('[data-wb-version] pre').allTextContents(),[centerQuestion,centerNext]);
      assert.doesNotMatch(await page.locator('[data-wb-log]').innerText(),/PRIVATE_|CENTER_CODE|PROCESSED|동부센터|74/);
    }
    return {events,question:await get('question').inputValue()};
  }
  const result=await get('result-table').locator('tr').evaluateAll(nodes=>nodes.map(n=>Array.from(n.cells,c=>c.textContent)));
  return {events,source,reviewed,result};
}

export function ontologyPairs(pair){
  const search=['interpret','grounded-search','rdf-selection'];
  for(const [id,expected] of [
    ['ontology-read',{events:[...search,'preview','generate','execute'],source:payload,reviewed:sql,result:[['ID','ORDER_ID'],...rows]}],
    ['ontology-follow-up',{events:[...search,'preview','generate','execute'],source:payload,reviewed:sql,result:[['ID','ORDER_ID'],...rows]}],
    ['ontology-drill',{events:[...search.slice(0,2),...search,'preview','generate','execute','invalidate','interpret'],question:drillNext}],
    ['ontology-breakdown',{events:[...search,'preview','generate','execute','invalidate','interpret'],question:centerNext}],
    ['ontology-paraphrase',{events:[...search,'preview','generate','execute','invalidate','interpret'],question:centerNext}],
    ['ontology-order-ai',{events:[...search,'preview','generate','execute','invalidate','interpret'],question:orderNext}],
    ['ontology-analysis',{events:[...search,'preview','generate','execute','invalidate','interpret'],question:serviceNext}],
    ['ontology-metric',{question:metricNext,version:'v5'}],
    ['ontology-rule-review',{events:[...search,'preview','generate'],reviewed:reviewSql,summary:'유효 건수 · v3'}],
    ['ontology-rule-revise',{events:[...search,'preview','generate','preview','cancel','preview','generate','execute','save-revision','review-problem','review-result','review-problem','review-result','review-problem','trial-preview','trial-generate','trial-execute/preview','trial-execute','review-result','review-result','trial-problem/save-preview'],reviewed:reviewSql,revised:correctedSql}],
    ['ontology-meaning',{events:[...search,'preview','generate','execute'],source:payload,reviewed:sql,result:[['ID','ORDER_ID'],...rows]}],
    ['ontology-meaning-change',{events:[...search,'preview','generate','grounded-search'],source:payload,reviewed:sql,meaning:'support'}],
    ['ontology-filter',{events:[...search,'preview','generate',...edits.flatMap(()=>['invalidate','interpret','grounded-search'])],question:edits.at(-1)[1]}],
    ['ontology-filter-compare',{events:[...search,'preview','generate',...edits.flatMap(()=>['invalidate','interpret','grounded-search'])],values:[question+'\n울산만',question+'\n창원만\n최근 3개월'],question:edits.at(-1)[1]}],
    ['ontology-filter-manage',{events:[...search,'preview','generate',...managedEdits.flatMap(()=>['invalidate','interpret','grounded-search'])],question}],
    ['ontology-filter-history',{events:[...search,'preview','generate',...historyEdits.flatMap(()=>['invalidate','interpret','grounded-search'])],question}],
    ['ontology-filter-versions',{events:[...search,'preview','generate',...versionEdits.flatMap(()=>['invalidate','interpret','grounded-search'])],question:versionEdits.at(-1)[1]}],
    ['ontology-filter-transfer',{events:[...search,'preview','generate',...transferEdits.flatMap(()=>['invalidate','interpret','grounded-search'])],question:transferEdits.at(-1)[1]}],
    ['ontology-filter-business',{events:[...search,'preview','generate',...businessEdits.flatMap(()=>['invalidate','interpret','grounded-search'])],question:businessEdits.at(-1)[1]}],
    ['ontology-filter-metadata',{events:[...search,'preview','generate',...metadataEdits.flatMap(()=>['invalidate','interpret','grounded-search'])],question:metadataEdits.at(-1)[1]}],
    ['ontology-filter-value',{events:[...search,'preview','generate',...valueEdits.flatMap(()=>['invalidate','interpret','grounded-search'])],question:valueEdits.at(-1)[1]}],
    ['ontology-filter-choice',{events:[...search,'preview','generate',...choiceEdits.flatMap(()=>['invalidate','interpret','grounded-search'])],question:choiceEdits.at(-1)[1]}],
    ['ontology-filter-order',{events:[...search,'preview','generate',...orderEdits.flatMap(()=>['invalidate','interpret','grounded-search'])],question:orderEdits.at(-1)[1]}],
    ['ontology-filter-numbers',{events:[...search,'preview','generate',...numberEdits.flatMap(()=>['invalidate','interpret','grounded-search'])],question:numberEdits.at(-1)[1]}],
    ['ontology-filter-summary',{events:[...search,'preview','generate',...summaryEdits.flatMap(()=>['invalidate','interpret','grounded-search'])],question:summaryEdits.at(-1)[1]}],
    ['ontology-filter-change',{events:[...search,'preview','generate',...changeEdits.flatMap(()=>['invalidate','interpret','grounded-search'])],question:changeEdits.at(-1)[1]}],
    ['ontology-filter-error',{events:[...search,'preview','generate','invalidate','interpret'],message:'질문을 다시 검색해 주세요.'}],
    ['ontology-rdf-number',{events:[...search,'preview','generate','execute'],source:payload,reviewed:sql,result:[['ID','ORDER_ID'],...rows]}],
    ['ontology-number',{events:[...search.slice(0,2),'preview','cancel'],source:payload}],
    ['ontology-read-error',{events:[...search,'preview','generate','execute'],source:payload,reviewed:sql,message:'조회 요청이 만료되었습니다.'}],
    ['ontology-path',{events:[...search.slice(0,2),'preview','cancel'],chain:tables,mapping:'ORDERS.CUSTOMER_ID → CUSTOMERS.ID'}],
    ['ontology-changed',{events:search.slice(0,2)}],
    ['ontology-no-term',{events:search.slice(0,2),chain:tables,mapping:'ORDERS.CUSTOMER_ID → CUSTOMERS.ID'}],
    ['ontology-cancel',{events:[...search,'preview','cancel'],source:payload}],
    ['ontology-stale',{events:search,message:'정의가 변경되었습니다. 다시 조회하세요.'}]
  ])pair(id,'/ontology-query',(f,c)=>observe(f,c,id),expected);
}
