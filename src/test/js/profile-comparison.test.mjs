import assert from 'node:assert/strict';
import test from 'node:test';
import {trial} from '../../../scripts/scenario/batch-retest-fixture.mjs';
import {batchSource,runRetests,retestSummary} from '../../main/resources/static/js/batch-retest.mjs';
import {profileMetrics} from '../../main/resources/static/js/profile-comparison.mjs';
import {compareRetest} from '../../main/resources/static/js/business-baseline.mjs';

const before='a'.repeat(64),after='d'.repeat(64),other='e'.repeat(64);
const source=(detail,version)=>batchSource(detail,'QC_LAB','QC_PROFILE',version);
function setup(){
  const events=[];
  const cases=['Q1','Q2','Q3'].map(id=>{
    const row=structuredClone(trial({id,question:'합성 질문 '+id}));
    row.preview.preview.profile={...row.preview.preview.profile,version:after};
    row.generate.profile={...row.generate.profile,version:after};
    return row;
  });
  const items=cases.map(({detail})=>({state:'waiting',id:detail.parent.id,source:source(detail)}));
  let current;
  const options={dataset:'v1',scopeConfirmed:true,baselineVersion:before,changed(){},stopped:()=>false,
    api:async path=>{
      current=cases.find(c=>path.endsWith(c.archive.id));
      return current.archive;
    },
    post:async (action,args)=>{events.push([current.detail.parent.id,action,args]);return current[action];},
    approve:async()=>true};
  return {items,cases,options,events};
}

test('an explicit earlier version selects its latest retained execution rather than the newest overall',()=>{
  const {cases:[{detail}]}=setup();
  const old=detail.attempts[0],meta=JSON.parse(old.conditions);
  const latest={...old,id:'latest',capturedAt:'2026-01-02T00:00:00Z'};
  detail.attempts.push(latest,{...old,id:'different',capturedAt:'2026-01-03T00:00:00Z',
    conditions:JSON.stringify({...meta,profileVersion:{...meta.profileVersion,value:after}})});
  assert.equal(source(detail).attempt.id,'different');
  assert.equal(source(detail,before).attempt.id,'latest');
  assert.equal(source(detail,other),null);
});

test('version change is opt-in and cannot substitute a different owner, profile or destination',async()=>{
  const {items,cases:[row],options,events}=setup();
  await runRetests(items,{...options,baselineVersion:''});
  assert.deepEqual(events.map(e=>e[1]),['preview','cancel','preview','cancel','preview','cancel']);
  assert.equal(profileMetrics(items),null);
  const input={parent:row.detail.parent,before:{attempt:row.detail.attempts[0],archive:row.archive},
    outcome:row.generate,execution:row.execute,expected:'3',scopeConfirmed:true,dataset:'v1'};
  const pair={owner:'QC_LAB',profile:'QC_PROFILE',before,after};
  assert.equal(compareRetest(input).change,'UNVERIFIED');
  assert.equal(compareRetest({...input,versionPair:pair}).change,'improved');
  for(const delta of [{owner:'X'},{profile:'OTHER'},{before:other},{after:other},{after:before}]){
    assert.equal(compareRetest({...input,versionPair:{...pair,...delta}}).change,'UNVERIFIED');
  }
  row.execute.data.actor='OTHER';
  assert.equal(compareRetest({...input,versionPair:pair}).change,'UNVERIFIED');
});

test('an unchanged version, changed profile or invalid fingerprint cancels before any billable request',async()=>{
  for(const delta of [{version:before},{version:'missing'},{selection:{owner:'OTHER',name:'QC_PROFILE'}}]){
    const {items,cases,options,events}=setup();
    Object.assign(cases[0].preview.preview.profile,delta);
    await assert.rejects(runRetests(items,options));
    assert.deepEqual(events.map(e=>e[1]),['preview','cancel']);
    assert.equal(retestSummary(items).compared,0);
  }
});

test('a second profile change stops the batch at preview, preserving only the established pair',async()=>{
  const {items,cases,options,events}=setup();
  cases[1].preview.preview.profile.version=other;
  await assert.rejects(runRetests(items,options));
  assert.deepEqual(items.map(i=>i.state),['compared','UNVERIFIED','stopped']);
  assert.deepEqual(events.slice(-2),[['Q2','preview',{action:'SQL',question:'합성 질문 Q2',useOntology:false,evidenceHash:null,glossary:null}],
    ['Q2','cancel',{token:'send-Q2'}]]);
  assert.deepEqual(profileMetrics(items).accuracy,{count:1,values:['0%','100%']});
});

test('generation must match the reviewed profile, and clipped or contextual results are excluded',async()=>{
  const {items,cases,options,events}=setup();
  cases[0].archive.conversationId='previous';
  cases[1].execute.data.truncated=true;
  cases[2].generate.profile.version=other;
  await assert.rejects(runRetests(items,options));
  assert.equal(events.some(([id])=>id==='Q1'),false);
  assert.equal(events.some(([id,action])=>id==='Q3'&&action==='execute/preview'),false);
  assert.equal(profileMetrics(items),null);
});

test('accuracy, paired times and manually reviewed issues each have their own population',async()=>{
  const {items,cases,options}=setup();
  cases[0].archive.elapsedMillis=120;cases[0].execute.elapsedMillis=0;
  cases[1].archive.elapsedMillis=20;cases[1].execute.elapsedMillis=60;
  cases[2].archive.elapsedMillis=8000;
  cases[2].generate.elapsedMillis=900;
  await runRetests(items,options);
  items[0].review={aggregationError:['yes','no'],extraJoin:['yes','']};
  items[1].review={aggregationError:['no','no']};
  const report=profileMetrics(items);
  assert.deepEqual(report.accuracy,{count:3,values:['66.7%','33.3%']});
  assert.deepEqual(report.elapsed,{count:2,values:['70 ms','30 ms']});
  assert.deepEqual(report.generated,{count:1,values:['1500 ms','900 ms']});
  assert.deepEqual(report.reviews,[{count:2,values:['1','0']},{count:0,values:['—','—']}]);
  items[2].versionPair={...items[2].versionPair,after:other};
  assert.throws(()=>profileMetrics(items));
});
