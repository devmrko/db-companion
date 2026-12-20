import {checkExportName,integrationFiles} from './integration-sources.mjs';
import {msg,readForm} from './nl2sql-plan.mjs';

const labels={
  "exportTitle": "연동 예제 내보내기",
  "exportPick": "파일 선택",
  "exportSave": "선택한 파일 다운로드",
  "exportHelp": "파일을 선택해 내용을 확인하세요. 기본 실행은 호출문만 표시합니다. 실제 호출은 파일 상단의 실행 옵션을 확인하세요.",
  "exportScope": "같은 DB에서 이 프로필로 SQL을 생성합니다. 대화 저장은 끄고, 질문과 접속 정보는 실행할 때 받습니다. 생성한 SQL은 실행하지 않습니다.",
  "exportPreset": "현재 DB에 저장된 설정을 이름으로 참조합니다. 팀을 호출하면 도구 실행과 비용이 발생할 수 있습니다.",
  "exportReady": "대상을 확인했습니다. 파일을 선택해 내려받으세요. 실제 호출 시 비용이 발생할 수 있습니다.",
  "exportTeam": "연동할 팀 이름을 입력하세요. 팀과 SQL 도구의 연결은 Select AI Agent에서 확인할 수 있습니다.",
  "exportUnavailable": "활성 상태인 대상을 확인하지 못했습니다. 이름과 상태를 다시 확인하세요.",
  "exportTeamName": "팀 이름",
  "exportCheck": "팀 확인"
};
export const exportText=key=>msg(key,labels[key]);
const changed=()=>new Error(msg('changed','대상 또는 값이 바뀌었습니다. 다시 미리보기 하세요.'));

export function exportRequest(question){
  const q=question.trim();
  if(/(?:MCP|OAuth|DDS|IAM|취소|하지\s*마|말고|삭제|실행해|don't|do not)/i.test(q))return null;
  const ask=/내보내|다운로드|내려받|내려줘|보여|만들어|export|download|show/i.test(q);
  const client=/python|파이썬|java|자바|node(?:\.?js)?|노드|환경\s*변수|\.env/i.test(q);
  const sample=/예제|샘플|example|sample/i.test(q);
  const integration=/연동|호출\s*(?:예제|코드|샘플|sql)|integration/i.test(q);
  if(!ask&&!sample||!client&&!integration&&!(sample&&/sql|프로필|프로파일|agent|에이전트|팀|team/i.test(q)))return null;
  if(!client&&!sample&&!/내보내|다운로드|내려받|export|download|코드|소스/i.test(q))return null;
  const file=/파이썬|python/i.test(q)?'python':/노드|node|javascript|자바스크립트/i.test(q)?'node':
    /자바|java/i.test(q)?'java':/환경\s*변수|\.env/i.test(q)?'env':'sql';
  return {file,team:/(?:^|\s)팀|\bteam\b|\bagent\b|에이전트/i.test(q)};
}

export async function exportVersion(api,schema,{profile:name,team}){
  checkExportName(team||name);
  if(team){
    const form=await readForm(api,{schema,team,attribute:'status'});
    if(form.value!=='ENABLED')throw new Error(exportText('exportUnavailable'));
    return form.version;
  }
  const page=await api('/catalog-preview/profile?'+new URLSearchParams({schema,name}));
  const profile=page?.profiles?.[0];
  if(page?.profiles?.length!==1||profile?.name!==name||profile.status!=='ENABLED'||!profile.id||!profile.modified)
    throw new Error(exportText('exportUnavailable'));
  return JSON.stringify([profile.id,profile.modified]);
}

export function downloadSource(el,filename,content){
  const link=el('a');link.download=filename;
  const url=URL.createObjectURL(new Blob([content],{type:'text/plain;charset=utf-8'}));
  try{link.href=url;link.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
}

export function renderExport(host,{el,button,input,verify,initial='sql',stateless=false}){
  const files=integrationFiles(input,stateless);
  const select=el('select',undefined,'form-select'),label=el('label',undefined,'app-field');
  for(const file of files){
    const option=el('option',file.filename);option.value=file.id;select.append(option);
  }
  select.value=initial;
  label.append(el('span',exportText('exportPick')),select);
  const preview=el('pre',undefined,'app-preview-value');
  const selected=()=>files.find(f=>f.id===select.value);
  const refresh=()=>{preview.textContent=selected()?.content||'';};
  select.addEventListener('change',refresh);refresh();
  const save=button(exportText('exportSave'),async()=>{
    const file=selected();
    if(!file||host.isConnected===false)return;
    await verify();
    if(host.isConnected===false||selected()!==file||preview.textContent!==file.content)throw changed();
    downloadSource(el,file.filename,file.content);
  });
  host.append(el('p',exportText(stateless?'exportScope':'exportPreset')),el('p',exportText('exportHelp'),'app-muted'),label,preview,save);
}
