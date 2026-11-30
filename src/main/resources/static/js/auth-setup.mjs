import {t} from './i18n.mjs';
const text=key=>t('authSetup.'+key,key);
export const credentialKind=value=>({BASIC:'CREDENTIAL',OCI_CREDENTIAL:'OCI_CREDENTIAL',VECTOR_TOKEN:'VECTOR_TOKEN',VECTOR_OCI:'VECTOR_OCI',RP_DATABASE:'RP_DATABASE',RP_USER:'RP_USER'}[value]??null);
export const needsSecret=kind=>['CREDENTIAL','OCI_CREDENTIAL','VECTOR_TOKEN','VECTOR_OCI'].includes(kind);
export const vectorCredential=kind=>kind==='VECTOR_TOKEN'||kind==='VECTOR_OCI';
export const signingCredential=kind=>kind==='OCI_CREDENTIAL'||kind==='VECTOR_OCI';
export const isPrincipal=kind=>kind==='RP_DATABASE'||kind==='RP_USER';
export function iamExample(kind){
  return isPrincipal(kind)?"resource.id = '<ADB_OCID>'\n\nAllow dynamic-group '<DOMAIN_NAME>'/'<DYNAMIC_GROUP_NAME>' to use generative-ai-family in compartment <GENAI_COMPARTMENT_NAME>":"Allow group '<DOMAIN_NAME>'/'<USER_GROUP_NAME>' to use generative-ai-family in compartment <GENAI_COMPARTMENT_NAME>";
}
/** Changes local form visibility only. No requests, storage or IAM changes. */
export function configureCredentialFields(root){
  const get=k=>root.querySelector(`[data-lc-${k}]`),kind=credentialKind(get('template').value),principal=isPrincipal(kind),signing=signingCredential(kind),vector=vectorCredential(kind);
  get('name').readOnly=principal;if(principal)get('name').value='OCI$RESOURCE_PRINCIPAL';
  else if(get('name').value==='OCI$RESOURCE_PRINCIPAL')get('name').value='';
  get('username-field').hidden=kind!=='CREDENTIAL'&&kind!=='RP_USER';get('username').required=!get('username-field').hidden;
  get('username-label').textContent=kind==='RP_USER'?text('target'):text('username');
  get('signing').hidden=!signing;
  for(const key of ['user-ocid','tenancy-ocid','fingerprint'])get(key).required=signing;
  get('compartment-field').hidden=kind!=='VECTOR_OCI';get('compartment').required=kind==='VECTOR_OCI';
  get('auth-help').textContent=text(vector?(kind==='VECTOR_OCI'?'vectorOciHelp':'vectorTokenHelp'):!kind?'chooseHelp':principal?(kind==='RP_DATABASE'?'databaseHelp':'userHelp'):signing?'signingHelp':'basicHelp');
  get('vector-guide').hidden=!vector;
  get('admin-help').hidden=!principal||root.dataset.admin==='true';
  get('iam').hidden=!kind||kind==='CREDENTIAL'||kind==='VECTOR_TOKEN';get('iam-code').textContent=iamExample(kind);
  get('user-iam').hidden=principal;get('principal-iam').hidden=!principal;
  get('auth-doc').href=vector?'https://docs.oracle.com/en/database/oracle/oracle-database/26/vecse/convert-text-string-embedding-using-public-third-party-apis.html':principal?'https://docs.oracle.com/en-us/iaas/autonomous-database-serverless/doc/resource-principal.html':'https://docs.oracle.com/en-us/iaas/Content/API/Concepts/apisigningkey.htm';
  get('secret-fields').hidden=!needsSecret(kind);get('secret').value='';
  get('secret-label').textContent=text(signing?'privateKey':'apiKey');get('secret-help').textContent=text(signing?'privateKeyHelp':'secretHelp');
  get('create').textContent=text(principal?'enable':'create');
  get('detail').textContent=text('catalog');
  get('preview').disabled=!kind||(principal&&root.dataset.admin!=='true');
  return kind;
}
