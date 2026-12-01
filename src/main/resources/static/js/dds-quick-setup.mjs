import {assistantApi} from './ai-assistant.mjs';
import {t} from './i18n.mjs';
import {canManageKind,setRoleCapability,capabilitySummary} from './dds-admin-context.mjs';

const modes=['IAM_OAUTH_GROUP','IAM_GROUP_NAME','LOCAL'];
export function quickMapping(mode,domain,group) {
  if(mode==='LOCAL')return '';
  if(!modes.includes(mode)||!group||group!==group.trim()||/[\u0000-\u001f\u007f/=]/.test(group))throw new Error(t('ddsManage.mappingInvalid','그룹 식별자를 확인하세요.'));
  if(mode==='IAM_GROUP_NAME'&&domain&&(domain!==domain.trim()||/[\u0000-\u001f\u007f/=]/.test(domain)))throw new Error(t('ddsManage.mappingInvalid','도메인 식별자를 확인하세요.'));
  return mode+'='+(mode==='IAM_GROUP_NAME'&&domain?domain+'/':'')+group;
}
export function quickRoles(roles,mode) {
  return roles.filter(row=>mode==='LOCAL'?!row.MAPPED_TO:typeof row.MAPPED_TO==='string'&&row.MAPPED_TO.toUpperCase().startsWith(mode+'='));
}
export function sameMapping(left,right) {
  const canonical=value=>{const at=typeof value==='string'?value.indexOf('='):-1;if(at<0)return value;const mode=value.slice(0,at).toUpperCase(),group=value.slice(at+1);return mode+'='+(mode==='IAM_GROUP_NAME'?group.replace(/^default\//i,''):group);};
  return canonical(left)===canonical(right);
}
export function mappedGroup(row) {
  const raw=row?.MAPPED_TO??'',at=raw.indexOf('=');return at<0?'':raw.slice(at+1);
}
export function quickColumns(columns,table,condition) {
  return columns.filter(row=>row.TABLE_NAME===table&&(condition==='NUMBER'?row.DATA_TYPE==='NUMBER':['VARCHAR2','CHAR','NVARCHAR2','NCHAR'].includes(row.DATA_TYPE))).map(row=>row.COLUMN_NAME);
}
export function quickPredicate(column,condition,value='') {
  if(condition==='RAW')return value;
  if(!column)return '';
  const identifier='"'+column.replaceAll('"','""')+'"';
  if(condition==='END_USER')return identifier+' = ORA_END_USER_CONTEXT.username';
  if(condition==='TEXT')return identifier+" = '"+value.replaceAll("'","''")+"'";
  return condition==='NUMBER'&&/^-?[0-9]+(?:\.[0-9]+)?$/.test(value)?identifier+' = '+value:'';
}
if(typeof document!=='undefined')document.querySelectorAll('[data-dds-quick]').forEach(root=>{
  const get=name=>root.querySelector(`[data-dq-${name}]`),label=(key,fallback)=>t('ddsQuick.'+key,fallback);
  let state=null,busy=false,context=null,loadGeneration=0;
  const chosen=()=>get('auth').value;
  const values=(node,names)=>{const current=node.value;node.replaceChildren(...['',...names].map(name=>{const option=document.createElement('option');option.value=name;option.textContent=name;return option;}));node.value=names.includes(current)?current:'';};
  function columns(){values(get('column'),quickColumns(state?.columns??[],get('table').value,get('condition').value));}
  function controls(){
    get('load').disabled=busy||!modes.includes(chosen());
    let mappingValid=false;try{quickMapping(chosen(),get('domain').value,get('group').value);mappingValid=true;}catch{}
    get('role-preview').disabled=busy||!state||!canManageKind(root,'ROLE')||!mappingValid;
    const raw=get('condition').value==='RAW',valid=raw?!!get('value').value.trim()&&get('value').value.length<=4000:!!get('column').value;
    get('grant-preview').disabled=busy||!state||get('role-choice').value!=='EXISTING'||!get('role').value||!get('table').value||!valid;
  }
  function change(){
    document.dispatchEvent(new CustomEvent('dds-preset-changed'));
    const local=chosen()==='LOCAL',create=get('role-choice').value==='NEW';
    document.querySelectorAll('[data-dds-local-guide]').forEach(section=>section.hidden=!local);
    document.querySelectorAll('[data-ddsi]').forEach(section=>section.hidden=!local||root.dataset.adminContext!=='true');
    document.querySelectorAll('[data-dds-logon]').forEach(section=>section.hidden=!local&&chosen()!=='IAM_GROUP_NAME');
    get('logon-link').hidden=chosen()!=='IAM_GROUP_NAME';
    get('iam').hidden=local;get('oauth-domain-field').hidden=chosen()!=='IAM_OAUTH_GROUP';get('domain-field').hidden=chosen()!=='IAM_GROUP_NAME';get('directory-help').hidden=local;
    get('role-form').hidden=!create;get('existing-field').hidden=create;get('value-field').hidden=get('condition').value==='END_USER';get('value').required=get('condition').value!=='END_USER';
    const raw=get('condition').value==='RAW';get('column').parentElement.hidden=raw;get('column').required=!raw;get('value').maxLength=raw?4000:500;get('raw-help').hidden=!raw;
    get('grant-form').hidden=root.dataset.adminContext==='true';
    const row=state?.roles.find(item=>item.DATA_ROLE===get('role').value);get('role-note').textContent=create?'':row?mappedGroup(row):label('noMatchingRole','조건에 맞는 기존 역할을 선택하거나 새 역할 만들기를 선택하세요.');
    get('predicate').textContent=quickPredicate(get('column').value,get('condition').value,get('value').value);
    controls();
  }
  function listRoles(){let roles=quickRoles(state?.roles??[],chosen());
    if(chosen()!=='LOCAL'&&get('group').value){try{const mapping=quickMapping(chosen(),get('domain').value,get('group').value);roles=roles.filter(row=>sameMapping(row.MAPPED_TO,mapping));}catch{roles=[];}}
    values(get('role'),roles.map(row=>row.DATA_ROLE));
    const groups=quickRoles(state?.roles??[],chosen()).map(row=>mappedGroup(row));
    const names=chosen()==='IAM_GROUP_NAME'?groups.map(value=>value.includes('/')?value.slice(value.indexOf('/')+1):value):groups;
    get('groups').replaceChildren(...[...new Set(names)].filter(Boolean).map(name=>{const option=document.createElement('option');option.value=name;return option;}));
    get('domains').replaceChildren(...[...new Set(groups.filter(value=>value.includes('/')).map(value=>value.slice(0,value.indexOf('/'))))].map(name=>{const option=document.createElement('option');option.value=name;return option;}));
  }
  async function load(){if(busy)return;const generation=++loadGeneration;busy=true;controls();get('message').textContent=t('ddsManage.working','Working');
    try{setRoleCapability(root,null);get('capabilities').textContent=t('ddsManage.capabilityUnknown','권한 미확인');const capability=await assistantApi('/db/security/manage/capabilities');if(generation!==loadGeneration)return;setRoleCapability(root,capability);get('capabilities').textContent=capabilitySummary(capability,key=>t('ddsManage.'+key));const result=await assistantApi('/db/security/manage/state');state=result.state;
      context=chosen()==='LOCAL'?null:await assistantApi('/db/security/manage/runtime-readiness').catch(()=>({domainStatus:'UNVERIFIED'}));
      if(generation!==loadGeneration)return;listRoles();values(get('table'),[...new Set(state.columns.map(row=>row.TABLE_NAME))]);columns();get('content').hidden=false;
      get('oauth-domain').value=context?.configuredDomainUrl||(context?.domainStatus==='MISSING'?label('domainMissing','DB OAuth 도메인이 설정되지 않았습니다.'):label('domainUnverified','DB의 OAuth 도메인을 확인하지 못했습니다.'));
      get('directory').textContent=chosen()==='LOCAL'?'':label('directoryUnavailable','OCI 전체 그룹 목록은 조회하지 못했습니다. 제안 목록은 현재 DB에 이미 매핑된 그룹이며, 새 그룹은 콘솔에서 이름을 확인해 입력하세요.');
      get('domain-note').textContent=chosen()==='IAM_OAUTH_GROUP'?label('oauthDomainNote','OAuth 그룹은 표시한 DB 설정 도메인에서 해석됩니다. 이 입력으로 DB 도메인을 변경하지 않습니다.'):
        chosen()==='IAM_GROUP_NAME'?label('iamDomainNote','기본 도메인은 도메인 이름을 생략할 수 있습니다. 지정하면 도메인/그룹 매핑을 앱이 구성합니다.'):'';
      get('message').textContent=t('ddsManage.loaded','Loaded');
    }catch(error){state=null;get('content').hidden=true;get('message').textContent=error.message;}finally{busy=false;change();}
  }
  get('load').addEventListener('click',load);
  document.querySelectorAll('[data-dds-own-row]').forEach(button=>button.addEventListener('click',async()=>{
    if(busy)return;
    document.dispatchEvent(new CustomEvent('dds-preset-changed'));
    get('auth').value='LOCAL';get('role-choice').value='EXISTING';get('condition').value='END_USER';get('grant-name').value='';
    change();await load();
    if(state){get('table').value='';columns();change();get('grant-form').scrollIntoView({block:'start',behavior:'smooth'});get('table').focus();}
  }));
  get('auth').addEventListener('change',()=>{loadGeneration++;state=null;get('content').hidden=true;get('group').value='';get('domain').value='';get('role').replaceChildren();change();});
  root.addEventListener('input',event=>{if(state&&[get('group'),get('domain')].includes(event.target))listRoles();change();});get('role-choice').addEventListener('change',change);
  get('role').addEventListener('change',()=>{const row=state?.roles.find(item=>item.DATA_ROLE===get('role').value),group=mappedGroup(row);if(row&&chosen()!=='LOCAL'){const slash=chosen()==='IAM_GROUP_NAME'?group.indexOf('/'):-1;get('domain').value=slash<0?'':group.slice(0,slash);get('group').value=slash<0?group:group.slice(slash+1);}change();});
  get('table').addEventListener('change',()=>{columns();change();});get('condition').addEventListener('change',()=>{columns();change();});
  const preset=data=>{document.dispatchEvent(new CustomEvent('dds-editor-preset',{detail:data}));get('message').textContent=label('checkEditor','아래 기존 편집기의 SQL 미리보기에서 대상과 내용을 확인하고, 동의 후 적용하세요.');};
  get('role-form').addEventListener('submit',event=>{event.preventDefault();if(get('role-preview').disabled)return;
    preset({kind:'ROLE',name:get('new-role').value,mapping:quickMapping(chosen(),get('domain').value,get('group').value)});
  });
  get('grant-form').addEventListener('submit',event=>{event.preventDefault();if(get('grant-preview').disabled)return;
    preset({kind:'GRANT',name:get('grant-name').value,role:get('role').value,table:get('table').value,column:get('condition').value==='RAW'?'':get('column').value,valueType:get('condition').value,value:get('condition').value==='END_USER'?'':get('value').value});
  });
  document.addEventListener('dds-configuration-changed',async event=>{if(!chosen())return;await load();if(event.detail?.kind==='ROLE'&&quickRoles(state?.roles??[],chosen()).some(row=>row.DATA_ROLE===event.detail.name)){get('role-choice').value='EXISTING';get('role').value=event.detail.name;change();}});
  change();
});
