import {catalogRequest} from './workbench-catalog.mjs';
import {guidanceOnly} from './workbench-turn.mjs';

const change=/생성|만들|만든|준비|구성|부여|설정|적용|추가/;
const verify=/확인|검증|비교|점검/;
const accountName=/\b([a-z][a-z0-9_]{2,29})\s*(?:이라는\s*)?(?:테스트\s*)?(?:계정|사용자)|(?:계정|사용자)\s+([a-z][a-z0-9_]{2,29})\b/gi;
export const validAccount=name=>/^[A-Z][A-Z0-9_]{2,29}$/.test(name)&&!['ADMIN','SYS','SYSTEM','PUBLIC','GUEST','ANONYMOUS'].includes(name);

function identify(part,previous){
  const lookup=catalogRequest(part.replace(/(?:하|주|한|준)$/,''));
  if(lookup&&!lookup.guide&&lookup.kind!=='picker'&&lookup.kind!=='account'&&
      !(['vpd','rdf','indexes','vector'].includes(lookup.kind)&&!lookup.name))return {kind:'read',lookup};
  if(/계정|사용자(?:를| 생성)/.test(part)&&change.test(part)&&!/권한|정책|접근/.test(part))return {kind:'account'};
  if(/(?:select\s*)?AI\s*(?:사용\s*)?권한/i.test(part)&&/부여|설정|추가|줘/.test(part))return {kind:'grant'};
  if(/(?:테스트|실습)\s*환경/.test(part)&&change.test(part))return {kind:'environment'};
  if(/(?:가상|합성|실습|테스트|샘플)\s*데이터/.test(part)&&change.test(part))return {kind:'data'};
  if(/DDS|접근\s*정책|데이터\s*권한/i.test(part)&&change.test(part)&&!/VPD|삭제|해제/.test(part))return {kind:'policy'};
  if((/MCP|AgentCore|외부|사용자별|접근\s*결과|마스킹/i.test(part)||previous==='policy')&&verify.test(part))return {kind:'external'};
  if(verify.test(part)&&['account','grant','environment','data'].includes(previous)&&
     !/프로필|지갑|접속|비밀번호|삭제|인증|네트워크|정책|토큰|모델|스키마/.test(part))return {kind:'check',subject:previous};
  if(/^(?:내|제|현재|이)\s*(?:계정의?\s*)?(?:시스템\s*)?권한/.test(part)&&verify.test(part))return {kind:'privileges'};
  return null;
}

// Deliberately finite grammar. Never silently omit a clause or execute model-supplied steps.
export function sequenceRequest(raw){
  const q=raw.trim().replace(/[.?!。？]+$/u,'').replace(/\s+/g,' ');
  if(!q||guidanceOnly(q)||/취소|빼고|말고|금지|하지\s*마|설명|방법|삭제|해제/.test(q))return null;
  const pieces=q.split(/\s*(?:→|->|[,，;]|그리고\s+|그다음\s+|그\s+다음\s+|(?<=하|들|주|보여)고\s+|(?<=한|준|든|부여|준비|구성|설정|생성|적용|조회)\s+(?:다음|후|뒤)(?:에)?\s*|(?<=해서)\s+)\s*/u)
    .map(p=>p.trim()).filter(Boolean);
  if(pieces.length<2)return null;
  const steps=[];
  for(const part of pieces){
    const step=identify(part,steps.at(-1)?.kind);
    if(!step)return null;
    if(step.kind==='read')step.title=part.replace(/(?:하|주|한|준)$/,'');
    if(!['read','check'].includes(step.kind)&&steps.some(s=>s.kind===step.kind))return null;
    steps.push(step);
  }
  const kinds=steps.map(s=>s.kind);
  const names=new Set([...q.matchAll(accountName)].map(m=>(m[1]||m[2]).toUpperCase()));
  if(names.size>1)return null;
  const name=names.values().next().value||'';
  const ranked=kinds.filter(k=>['account','grant','environment','data','policy','external'].includes(k));
  const order=['account','grant','environment','data','policy','external'];
  if(ranked.some((key,i)=>i&&order.indexOf(key)<order.indexOf(ranked[i-1])))return null;
  return {steps,name};
}

export function accountReady(status,name){
  return status?.name===name&&status.exists===true&&status.accountStatus==='OPEN'&&
    Array.isArray(status.privileges)&&status.privileges.includes('CREATE SESSION');
}
export function missingGrants(status){
  if(!Array.isArray(status?.privileges)||!Array.isArray(status.packages))return null;
  const missing=status.privileges.includes('CREATE SEQUENCE')?[]:['CREATE SEQUENCE'];
  for(const pkg of ['DBMS_CLOUD','DBMS_CLOUD_AI']){
    if(!['SYS','C##CLOUD$SERVICE'].some(owner=>status.packages.includes(owner+'.'+pkg+':EXECUTE')))
      missing.push(pkg+':EXECUTE');
  }
  return missing;
}
export function aiGranted(status,name){
  return accountReady(status,name)&&missingGrants(status)?.length===0;
}

// Only server-verified, committed runs. Check identity, shape and every table, including row counts.
export function verifiedTables(run){
  const p=run?.payload,tables=p?.input?.tables;
  if(!run?.id||run.id!==p?.runId||run.state!=='SUCCEEDED'||p.stage!=='VERIFIED'||
    !Array.isArray(tables)||!tables.length||!Array.isArray(p.created)||!Array.isArray(p.checks)||
    p.created.length!==tables.length||p.checks.length!==tables.length)return null;
  const names=tables.map(t=>p.input.prefix+t.name);
  if(new Set(names).size!==names.length||!tables.every((t,i)=>Number.isSafeInteger(t.rows)&&t.rows>0&&
      p.created.includes(names[i])&&p.checks.some(c=>c.table===names[i]&&c.matches===true&&c.expected===t.rows&&c.actual===t.rows)))return null;
  return names;
}
export function visiblePolicies(state,schema,tables){
  if(!Array.isArray(state?.roles)||!Array.isArray(state.grants))throw new Error();
  return state.grants.filter(g=>g.OWNER===schema&&g.OBJECT_OWNER===schema&&g.PRIVILEGE==='SELECT'&&
    g.OBJECT_TYPE==='TABLE'&&g.GRANTEE_TYPE==='DATA ROLE'&&!g.INVALID_COLUMN_NAME&&
    g.GRANT_NAME&&g.GRANTEE&&g.OBJECT_NAME&&(!tables||tables.includes(g.OBJECT_NAME))&&
    state.roles.some(role=>role.DATA_ROLE===g.GRANTEE));
}
export function externalState(report,since,now=Date.now(),required=4){
  const time=Date.parse(report?.checkedAt);
  if(report?.source!=='EXTERNAL_SUMMARY'||!Number.isFinite(time)||time<since||time>now||
     !Array.isArray(report.comparisons)||!report.comparisons.length||report.comparisons.length!==required)return 'pending';
  if(report.comparisons.some(c=>c.state==='MISMATCH'))return 'mismatch';
  return report.comparisons.every(c=>c.state==='MATCH')?'matched':'pending';
}
