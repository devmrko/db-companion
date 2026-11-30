import {t} from './i18n.mjs';
import {assistantApi,assistantPost} from './ai-assistant.mjs';
import {credentialKind,needsSecret,isPrincipal,vectorCredential,signingCredential,configureCredentialFields} from './auth-setup.mjs';
import {ociProfilePicker} from './oci-profile-picker.mjs';
export const templates=Object.freeze({
  ECHO:'BEGIN\n  RETURN p_input;\nEND;',
  GLOSSARY:'BEGIN\n  RETURN DBC_GLOSSARY_API.SEARCH(p_input);\nEND;'
});
export const ready=(plan,consent,busy,attempted,secret,kind)=>!!plan&&consent&&!busy&&!attempted&&(!needsSecret(kind)||!!secret?.trim());
if(typeof document!=='undefined')document.querySelectorAll('[data-local-create]').forEach(root=>{
  const get=k=>root.querySelector(`[data-lc-${k}]`),kind=root.dataset.kind,tr=k=>t('localCreate.'+k,k);
  let plan=null,busy=false,attempted=false,catalog=null,lookupCredential='';
  const selectedKind=()=>kind==='CREDENTIAL'?credentialKind(get('template').value):kind;
  const controls=()=>{get('fields').disabled=busy;get('consent').disabled=busy;get('create').disabled=!ready(plan,get('consent').checked,busy,attempted,get('secret')?.value,selectedKind());};
  const clear=()=>{plan=null;attempted=false;get('review').hidden=true;get('result').hidden=true;get('detail').hidden=true;get('message').textContent='';get('consent').checked=false;if(get('secret'))get('secret').value='';controls();};
  const message=text=>{get('message').textContent=text;};
  const post=(path,data)=>assistantApi(root.dataset.base+'/'+path,assistantPost(get('csrf'),data));
  if(get('body'))get('body').value=templates.ECHO;
  if(kind==='CREDENTIAL'){
    const navigation=new URLSearchParams(location.search);if(navigation.get('usage')==='vector'){get('template').value=navigation.get('provider')==='ocigenai'?'VECTOR_OCI':'VECTOR_TOKEN';get('panel').open=true;}
    configureCredentialFields(root);
    const updateCatalog=()=>{catalog?.update();get('oci-catalog').hidden=selectedKind()!=='VECTOR_OCI';get('compartment').readOnly=!!catalog&&selectedKind()==='VECTOR_OCI';};
    get('template').addEventListener('change',()=>{clear();configureCredentialFields(root);updateCatalog();message('');});
    assistantApi('/ai-create/form?'+new URLSearchParams({schema:root.dataset.schema,kind:'PROFILE'})).then(form=>{
      catalog=ociProfilePicker(get('oci-catalog'),{schema:root.dataset.schema,scope:'compartment',tenancyInput:get('tenancy-ocid'),credentialOptions:form.credentials,
        getConfig:()=>({provider:selectedKind()==='VECTOR_OCI'?'oci':'',credential_name:lookupCredential,oci_compartment_id:get('compartment').value}),
        onCredential:value=>{lookupCredential=value;},onChange:patch=>{if('oci_compartment_id'in patch){get('compartment').value=patch.oci_compartment_id;get('compartment').dispatchEvent(new Event('input',{bubbles:true}));catalog?.update();}},read:assistantApi});updateCatalog();
    }).catch(error=>{get('oci-catalog').hidden=selectedKind()!=='VECTOR_OCI';get('oci-catalog').textContent=error.message;get('compartment').readOnly=false;});
  }
  get('template-apply')?.addEventListener('click',()=>{get('body').value=templates[get('template').value];clear();});
  get('form').addEventListener('input',clear);
  get('consent').addEventListener('change',controls);get('secret')?.addEventListener('input',controls);
  get('form').addEventListener('submit',async e=>{
    e.preventDefault();if(busy||!selectedKind()||isPrincipal(selectedKind())&&root.dataset.admin!=='true')return;clear();busy=true;controls();message(tr('working'));get('result').hidden=true;get('detail').hidden=true;
    const current=selectedKind(),input={schema:root.dataset.schema,kind:current,name:get('name').value,username:signingCredential(current)||vectorCredential(current)?'':current==='RP_DATABASE'?'ADMIN':get('username')?.value??'',body:get('body')?.value??''};
    if(signingCredential(current))Object.assign(input,{userOcid:get('user-ocid').value,tenancyOcid:get('tenancy-ocid').value,fingerprint:get('fingerprint').value});
    if(current==='VECTOR_OCI')input.compartmentOcid=get('compartment').value;
    try{plan=await post('preview',input);get('sql').textContent=plan.sql;get('review').hidden=false;message(kind==='CREDENTIAL'?t('authSetup.review',''):tr('review'));}
    catch(ex){message(ex.message);}finally{busy=false;controls();}
  });
  get('create').addEventListener('click',async()=>{
    if(!ready(plan,get('consent').checked,busy,attempted,get('secret')?.value,selectedKind()))return;
    busy=true;attempted=true;controls();message(tr('working'));
    const payload={token:plan.token,consent:true,secret:needsSecret(selectedKind())?get('secret')?.value??'':''};if(get('secret'))get('secret').value='';
    try{const result=await post('apply',payload);get('result').textContent=JSON.stringify(result,null,2);get('result').hidden=false;message(kind==='CREDENTIAL'?(result.verified?t('authSetup.saved',''):tr('uncertain')):tr(result.verified?'success':'invalid'));get('detail').href=kind==='FUNCTION'?'/db/functions?'+new URLSearchParams({schema:root.dataset.schema,name:result.name}):'/db/credentials';get('detail').hidden=false;document.querySelector(kind==='FUNCTION'?'[data-functions-refresh]':'[data-credentials-refresh]')?.click();}
    catch(ex){message(ex.message);}finally{payload.secret='';busy=false;controls();}
  });
  window.addEventListener('pagehide',()=>{if(get('secret'))get('secret').value='';});
});
