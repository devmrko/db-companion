import {t} from './i18n.mjs';
import {choiceInput} from './choice-input.mjs';
import {ociProfilePicker} from './oci-profile-picker.mjs';
export function profileCatalogueField(host,value,data,read,changed){
 const doc=host.ownerDocument,input=doc.createElement('input');input.className='form-control';input.value=data.value||'';host.append(input);
 const picker=choiceInput(input,data.choices||[],data.target.attribute),notice=doc.createElement('p');notice.className='app-muted';notice.textContent=t('choiceInput.scope','후보는 기존 프로필 설정값입니다. OCI 실제 목록은 아래에서 조회하세요.');host.append(notice);
 let active=true,catalog=null,config=null;
 input.addEventListener('input',()=>{value.value=input.value;if(config){config[data.target.attribute]=input.value;catalog?.invalidate();}changed();});
 const details=doc.createElement('details'),summary=doc.createElement('summary'),body=doc.createElement('div');details.className='app-disclosure';body.className='app-disclosure-body';summary.textContent=t('choiceInput.catalogue','OCI 목록에서 찾기');details.append(summary,body);host.append(details);
 const hint=doc.createElement('p');hint.className='app-filter-message';hint.textContent=t('choiceInput.singleAttribute','이번 저장 대상: {0}',data.target.attribute);details.before(hint);
 read('/ai-profiles/attribute/embedding-options?'+new URLSearchParams({schema:data.target.schema,profile:data.target.profile})).then(options=>{
  if(!active)return;if(options.settings.provider!=='oci'){details.hidden=true;return;}
  config={...options.settings,[data.target.attribute]:input.value};
  catalog=ociProfilePicker(body,{schema:data.target.schema,scope:data.target.attribute==='oci_compartment_id'?'compartment':'chat',getConfig:()=>config,onChange:patch=>{
   Object.assign(config,patch);if(data.target.attribute in patch){input.value=patch[data.target.attribute];value.value=input.value;picker.sync();changed();}catalog?.update();
  },read});
 }).catch(error=>{if(active)body.textContent=error.message;});
 return ()=>{active=false;picker.dispose();catalog?.dispose();};
}
