import {t} from './i18n.mjs';
const text=(key,fallback)=>t('iamCli.'+key,fallback);
export function iamCliPlan(input){
  const mode=input.mode||'CHAT';if(!['CHAT','CATALOG','EMBED'].includes(mode))throw Error('Unsupported IAM guide mode');
  for(const [key,type] of [['adb','autonomousdatabase'],['compartment','compartment'],['group','dynamicgroup']])if(!new RegExp('^ocid1\\.'+type+'\\.oc1\\.[a-z0-9.]+$').test(input[key]||''))throw Error(text('ocid','ADB・구획・동적 그룹의 실제 OCID를 입력하세요.'));
  if(!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(input.name||''))throw Error(text('nameError','정책 이름은 영문으로 시작하는 영문·숫자·밑줄·하이픈 64자 이내로 입력하세요.'));
  if(!/^[a-z]{2}-[a-z]+(?:-[a-z]+)*-\d+$/.test(input.region||''))throw Error(text('regionError','OCI CLI에서 사용할 IAM 홈 리전을 입력하세요.'));
  if(input.adbRegion&&!/^[a-z]{2}-[a-z]+(?:-[a-z]+)*-\d+$/.test(input.adbRegion))throw Error(text('adbRegionError','ADB 리전을 확인하세요.'));
  const permission={CATALOG:'inspect generative-ai-model',CHAT:'use generative-ai-chat',EMBED:'use generative-ai-text-embedding'}[mode];
  const statement=`Allow dynamic-group id ${input.group} to ${permission} in compartment id ${input.compartment} where request.principal.id = '${input.adb}'`;
  return {statement,commands:`# 1. Read the target ADB and existing dynamic-group matching rule. No changes.
oci db autonomous-database get --autonomous-database-id '${input.adb}' --region '${input.adbRegion||input.region}'
oci iam dynamic-group get --dynamic-group-id '${input.group}' --region '${input.region}'

# 2. Confirm the matching rule includes THIS ADB and the compartment is the profile's GenAI compartment.
# Stop if an existing applicable policy already grants this permission. Do not create duplicates.
oci iam policy list --compartment-id '${input.compartment}' --all --region '${input.region}'

# 3. Create a separate, limited policy. Existing dynamic-group rules/policies are unchanged.
oci iam policy create --compartment-id '${input.compartment}' --name '${input.name}' --description 'Single ADB ${mode==='CATALOG'?'GenAI model inspection':mode==='EMBED'?'GenAI text embeddings':'Select AI chat inference'}' --statements '${JSON.stringify([statement]).replaceAll("'","'\\''")}' --region '${input.region}'

# 4. Read back using the policy OCID returned by create.
oci iam policy get --policy-id '<CREATED_POLICY_OCID>' --region '${input.region}'

# 5. After IAM propagation, return to DB Companion and ${mode==='CATALOG'?'reload the OCI catalogue, then select compartment, region and model.':mode==='EMBED'?'verify current Memory Store state, then run ONE small embedding operation.':'re-login if needed and send ONE small CHAT.'}
# Creating the policy is NOT proof that the ADB can ${mode==='CATALOG'?'list or use models.':mode==='EMBED'?'call the embedding model.':'call the model.'}`};
}
export function mountOciIamGuide(root){
  const mode=['CATALOG','EMBED'].includes(root.dataset.iamMode)?root.dataset.iamMode:'CHAT';
  const doc=root.ownerDocument,el=(tag,content,css)=>{const n=doc.createElement(tag);if(content!==undefined)n.textContent=content;if(css)n.className=css;return n;};
  root.replaceChildren();root.append(el('h3',text('title','OCI CLI · Resource Principal의 모델 호출 권한 준비')),el('p',text('actor','OCI IAM 정책을 관리할 권한이 있는 담당자가 실행합니다. DB의 ADMIN 권한과 OCI IAM 관리 권한은 별개입니다. 아래 도구는 명령만 만들며 OCI 설정을 변경하지 않습니다.')));
  if(mode==='CATALOG')root.append(el('p',text('catalogScope','이 명령은 선택한 ADB 하나에 GenAI 모델 목록 조회(inspect generative-ai-model)만 허용합니다. 채팅 호출 권한과는 별개입니다. 구획·구독 리전 조회 실패는 해당 IAM 조회 권한도 확인해야 합니다.')));
  if(mode==='EMBED'){
    root.querySelector('h3').textContent=text('embeddingTitle','OCI CLI · 임베딩 모델 호출 권한');
    root.append(el('p',text('embeddingScope','선택한 ADB 하나에 use generative-ai-text-embedding 권한만 추가하는 안내입니다. 모델 목록 조회·채팅 권한과 별개입니다. DB의 ADMIN 권한이나 Wallet만으로 OCI 호출 권한이 생기지 않습니다.')));
  }
  const steps=el('ol');for(const value of [text('step1','OCI CLI의 인증 프로필·테넌시·홈 리전을 확인합니다. ADB 상세의 OCID·ADB 리전, AI 프로필의 GenAI 구획, 기존 동적 그룹 OCID를 준비합니다.'),text('step2','아래 조회 명령으로 기존 동적 그룹의 matching-rule이 해당 ADB를 포함하는지 확인합니다. 없으면 IAM 담당자에게 해당 ADB 하나를 포함하는 동적 그룹을 요청하세요. 기존 그룹 규칙을 무작정 넓히지 마세요.'),text('step3','현재 구획과 상위 구획의 정책을 확인합니다. 이미 필요한 권한이 있으면 정책을 추가하지 않습니다. 없는 경우 생성 명령의 구획·ADB 조건을 검토하고 실행합니다.'),text('step4','반환된 정책 OCID로 내용을 다시 조회합니다. IAM 전파에는 시간이 걸릴 수 있습니다. DB Companion으로 돌아와 동일한 Credential·모델·리전·구획으로 작은 대화 요청을 1회 실행해 확인합니다.')])steps.append(el('li',value));root.append(steps);
  const form=el('div',undefined,'app-creation-grid'),fields={};root.append(form);
  if(mode==='CATALOG'){
    root.querySelector('h3').textContent=text('catalogTitle','OCI CLI · GenAI 모델 목록 조회 권한');
    steps.lastElementChild.textContent=text('catalogStep4','정책 OCID로 설정을 다시 조회하고 IAM 전파 후 이 화면에서 OCI 목록을 다시 불러옵니다. 구획·리전·모델을 선택해 확인합니다. 이 과정은 추론 요청을 보내지 않습니다.');
  }
  if(mode==='EMBED')steps.lastElementChild.textContent=text('embeddingStep4','정책을 재조회하고 IAM 전파 후 원래 Memory Store 목록을 확인하세요. 실패한 이름의 저장소가 없을 때 생성안을 다시 검토해 실행하세요. 정책 생성만으로 모델 호출 성공을 보장하지 않습니다.');
  for(const [key,title,hint] of [['adb','ADB OCID','ocid1.autonomousdatabase.oc1.…'],['adbRegion',text('adbRegion','ADB 리전'),'us-ashburn-1'],['compartment',text('compartment','GenAI 구획 OCID'),'ocid1.compartment.oc1..…'],['group',text('group','기존 동적 그룹 OCID'),'ocid1.dynamicgroup.oc1..…'],['region',text('home','IAM 홈 리전'),'us-ashburn-1'],['name',text('policy','새 정책 이름'),'training-adb-chat']]){const l=el('label',undefined,'app-field'),input=el('input',undefined,'form-control');input.placeholder=hint;input.maxLength=256;input.dataset.iamField=key;l.append(el('span',title),input);form.append(l);fields[key]=input;}
  const build=el('button',text('build','조회·적용 명령 확인'),'app-btn app-btn-secondary');build.type='button';const message=el('p');message.setAttribute('role','status');const pre=el('pre',undefined,'app-preview-value');pre.dataset.iamCommands='';pre.hidden=true;root.append(build,message,pre);
  if(mode==='CATALOG')fields.name.placeholder='training-adb-catalog';
  if(mode==='EMBED')fields.name.placeholder='training-adb-embedding';
  for(const input of Object.values(fields))input.addEventListener('input',()=>{pre.hidden=true;pre.textContent='';});
  build.addEventListener('click',()=>{try{const input=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value.trim()]));if(!/^[a-z]{2}-[a-z]+(?:-[a-z]+)*-\d+$/.test(input.adbRegion))throw Error(text('adbRegionError','ADB 리전을 확인하세요.'));const plan=iamCliPlan({...input,mode});pre.textContent=plan.commands;pre.hidden=false;message.textContent=text('review','OCI CLI 설정의 사용자 권한으로 실행됩니다. DB Companion이 OCI 정책을 적용한 상태가 아닙니다.');}catch(error){message.textContent=error.message;}});
  if(mode!=='CATALOG')root.append(el('p',text('limit','이 정책은 이 ADB의 채팅 추론만 허용하며 IAM 목록 조회·모델 관리·Agent 서비스 권한은 포함하지 않습니다. 리전·구획 목록 조회가 거절되면 IAM 담당자에게 목록 조회 권한을 별도로 확인하거나 실제 콘솔 값을 수동 입력하세요. ORA-20404만으로 권한 부족을 단정할 수 없으므로 모델·리전·구획도 확인하세요.')));
  const a=el('a',text('doc','Oracle Resource Principal 공식 문서'),'app-inline-link');a.href='https://docs.oracle.com/en-us/iaas/autonomous-database-serverless/doc/resource-principal.html';a.target='_blank';a.rel='noopener';root.append(a);
}
if(typeof document!=='undefined')document.querySelectorAll('[data-oci-iam-guide]').forEach(mountOciIamGuide);
