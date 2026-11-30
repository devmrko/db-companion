import {t} from './i18n.mjs';
import {assistantApi,assistantPost} from './ai-assistant.mjs';
import {profileField} from './profile-fields.mjs';
import {mountCredentialHandoff} from './credential-handoff.mjs';
import {objectPicker} from './profile-objects.mjs';
import {ociProfilePicker} from './oci-profile-picker.mjs';
const tr=(key,...args)=>t('creation.'+key,key,...args);
const el=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
export const defaults=kind=>({PROFILE:{provider:'oci',credential_name:'',model:'',region:'',oci_compartment_id:'',comments:true,annotations:false,conversation:false,object_list:[]},TEAM:{agents:[{name:'',task:''}],process:'sequential'},AGENT:{profile_name:'',role:''},TASK:{instruction:'',tools:[]},TOOL:{tool_type:'SQL',tool_params:{profile_name:''}}}[kind]);
export function parseAttributes(text){
  const data=JSON.parse(text);if(!data||Array.isArray(data)||typeof data!=='object')throw new Error(tr('attributesInvalid'));
  const unquoted=text.replace(/"(?:\\.|[^"\\])*"/g,'""');
  for(const match of unquoted.matchAll(/-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g)){
    const number=Number(match[0]),significant=match[0].split(/[eE]/)[0].replace(/[-.]/g,'').replace(/^0+/,'').replace(/0+$/,'');
    if(!Number.isFinite(number)||Number.isInteger(number)&&!Number.isSafeInteger(number)||significant.length>15)throw new Error(tr('preciseJson'));
  }return data;
}
export const needsConsent=preview=>preview?.input?.kind==='PROFILE'||!!preview?.feedback?.length;
export function creationAttributes(kind,text){
  const data=parseAttributes(text);
  if(kind==='PROFILE')for(const key of ['credential_name','model','region','oci_compartment_id']){
    if(typeof data[key]==='string'&&!data[key].trim())delete data[key];
  }
  return JSON.stringify(data,null,2);
}
export const fieldValue=(current,text,checked)=>typeof current==='boolean'?checked:typeof current==='object'||typeof current==='number'?parseAttributes('{"value":'+text+'}').value:text;
export const canCreate=(preview,confirmed,consent,busy,attempted)=>!!preview&&confirmed&&(!needsConsent(preview)||consent)&&!busy&&!attempted;
export const defaultCreationStatus=kind=>kind==='PROFILE'?'ENABLED':'DISABLED';
export function resultUrl(kind,schema,name){return kind==='PROFILE'?'/ai-profiles/detail?'+new URLSearchParams({profile:name}):kind==='TEAM'?'/ai-agents/team?'+new URLSearchParams({schema,team:name}):'/ai-agents/object?'+new URLSearchParams({schema,kind,name});}
export async function copySequence(preview,start,send,onProgress,stopped){
  let result=start;while(result.verified&&!result.done&&!stopped()){
    result=await send({token:preview.token,index:result.copied,consent:true});onProgress(result);
  }return result;
}
if(typeof document!=='undefined')document.querySelectorAll('[data-ai-creation]').forEach(root=>{
  const get=k=>root.querySelector(`[data-ac-${k}]`),post=(path,data)=>assistantApi(root.dataset.base+'/'+path,assistantPost(get('csrf'),data));
  let form=null,preview=null,busy=false,attempted=false,stopped=false,kind='',source='',config={};
  let cleanups=[],catalog=null;
  const message=(text,error=false)=>{get('message').textContent=text;get('message').className=error?'app-alert is-error':'app-filter-message';};
  const controls=()=>{get('fields').disabled=busy||!form?.historyReady||attempted;get('install').disabled=busy;get('close').disabled=busy;get('confirm').disabled=busy||attempted;get('consent').disabled=busy||attempted;get('create').disabled=!canCreate(preview,get('confirm').checked,get('consent').checked,busy,attempted);root.setAttribute('aria-busy',String(busy));};
  const invalidate=()=>{preview=null;get('review').hidden=true;get('confirm').checked=false;get('consent').checked=false;controls();};
  const sync=()=>{get('attributes').value=JSON.stringify(config,null,2);invalidate();};
  const statusHint=()=>{get('status-help').hidden=kind!=='PROFILE';get('status-help').textContent=t(get('status').value==='DISABLED'?'profileLifecycle.disabledHelp':'profileLifecycle.enabledHelp','대화 모델 목록에는 ENABLED 프로필만 표시합니다.');};
  get('status').addEventListener('change',statusHint);
  function fields(){cleanups.forEach(dispose=>dispose());cleanups=[];get('typed').replaceChildren();get('core').replaceChildren();
    let fieldIndex=0;
    for(const [name,value]of Object.entries(config)){
      if(kind==='PROFILE'&&config.provider==='oci'&&['model','region','oci_compartment_id'].includes(name))continue;
      const destination=kind==='PROFILE'&&['provider','credential_name'].includes(name)?get('core'):get('typed');
      if(kind==='PROFILE'&&name==='object_list'){
        const host=el('section');host.className='app-creation-objects app-field';host.append(el('strong',t('profileCreate.objects','조회 대상 테이블·뷰 (object_list)')));
        const raw=el('textarea');raw.value=JSON.stringify(value,null,2);raw.className='form-control';raw.setAttribute('aria-label','object_list');
        const details=el('details'),summary=el('summary',t('profileCreate.json','JSON 직접 편집'));details.append(summary,raw);
        const update=()=>{try{config.object_list=JSON.parse(raw.value);get('attributes').value=JSON.stringify(config,null,2);invalidate();raw.setCustomValidity('');}catch(ex){raw.setCustomValidity(ex.message);}};
        const read=async url=>{const q=new URL(url,location.origin);const data=await assistantApi(root.dataset.base+'/profile-options?'+new URLSearchParams({schema:root.dataset.schema,owner:q.searchParams.get('owner')??root.dataset.schema,filter:q.searchParams.get('filter')??'',provider:config.provider||'oci'}));return data.objects;};
        cleanups.push(objectPicker(host,raw,{schemas:form.schemas??[root.dataset.schema],target:{schema:root.dataset.schema,profile:''}},read,update,root.dataset.base));
        raw.addEventListener('input',update);host.append(details);get('typed').append(host);continue;
      }
      const label=el('div'),title=el('label',name);label.className=typeof value==='boolean'?'app-check-field':'app-field';const spec=profileField(name);let input;
      const choices=name==='credential_name'?form.credentials:form.references[name];
      if(typeof value==='boolean'){input=el('input');input.type='checkbox';input.checked=value;input.setAttribute('role','switch');}
      else if(choices||name==='provider'||name==='tool_type'){
        input=el('select');const list=choices??(name==='provider'?spec.choices:['SQL','RAG','WEBSEARCH','NOTIFICATION']);for(const v of new Set(['',...list,String(value)])){const o=el('option',v||'—');o.value=v;input.append(o);}input.value=value;input.className='form-select';
      }else{input=el(typeof value==='object'||String(value).length>100||['role','instruction','additional_instructions'].includes(name)?'textarea':'input');input.className='form-control';if(input.tagName==='TEXTAREA')input.rows=4;input.value=typeof value==='object'?JSON.stringify(value,null,2):String(value);}
      input.id='ai-create-field-'+fieldIndex++;title.htmlFor=input.id;
      if(kind==='PROFILE'){
        const heading=el('div'),help=el('details'),summary=el('summary','?'),body=el('div');heading.className='app-inline-help';help.className='app-dds-help';
        summary.setAttribute('aria-label',name+' · '+tr('helpTitle'));body.append(el('p',spec.help));help.append(summary,body);heading.append(title,help);label.append(heading);
      }else label.append(title);
      input.setAttribute('aria-label',name);label.append(input);
      if(kind==='PROFILE'&&name==='credential_name'){
        const group=el('div');group.className='app-field app-field-with-actions';group.append(label);destination.append(group);
        mountCredentialHandoff(group,{credentials:form.credentials,refresh:async()=>{
          const original=form;
          const fresh=await assistantApi(root.dataset.base+'/form?'+new URLSearchParams({schema:root.dataset.schema,kind,source}));
          if(!root.open||busy||form!==original)return;
          form={...form,credentials:fresh.credentials};fields();invalidate();message(t('credentialHandoff.refreshed','Credential 목록을 새로고침했습니다. 사용할 인증 정보를 선택하세요.'));
        }});
      }else destination.append(label);
      input.addEventListener('input',()=>{invalidate();try{config[name]=fieldValue(value,input.value,input.checked);get('attributes').value=JSON.stringify(config,null,2);input.setCustomValidity('');if(name==='provider')fields();catalog?.update();}catch(ex){input.setCustomValidity(ex.message||tr('attributesInvalid'));}});
    }
  }
  async function load(){
    form=await assistantApi(root.dataset.base+'/form?'+new URLSearchParams({schema:root.dataset.schema,kind,source}));
    get('setup').hidden=form.historyReady;
    // Show the blocking prerequisite before optional catalog/metadata requests can fail.
    if(!form.historyReady){
      cleanups.forEach(dispose=>dispose());cleanups=[];catalog?.dispose();catalog=null;
      get('catalog').hidden=true;get('catalog').replaceChildren();get('core').replaceChildren();get('typed').replaceChildren();
      return;
    }
    let attributes=source?form.attributes:JSON.stringify(defaults(kind),null,2);
    if(kind==='PROFILE'){
      const choices=await assistantApi(root.dataset.base+'/profile-options?'+new URLSearchParams({schema:root.dataset.schema,owner:root.dataset.schema,provider:'oci'}));form.schemas=choices.schemas;
      const requested=source?[]:new URLSearchParams(location.search).getAll('table');
      if(requested.length){
        if(requested.length>3||new Set(requested).size!==requested.length||requested.some(name=>!(/^[A-Z][A-Z0-9_]{0,29}$/).test(name)))throw Error(t('synthetic.handoffInvalid','전달된 테이블 목록을 확인하세요. 자신의 실제 테이블만 선택할 수 있습니다.'));
        for(const name of requested){const found=await assistantApi(root.dataset.base+'/profile-options?'+new URLSearchParams({schema:root.dataset.schema,owner:root.dataset.schema,filter:name,provider:'oci'}));if(!found.objects.objects.some(row=>row.name===name))throw Error(t('synthetic.handoffInvalid','전달된 테이블 목록을 확인하세요. 자신의 실제 테이블만 선택할 수 있습니다.'));}
        attributes=JSON.stringify({...defaults(kind),object_list:requested.map(name=>({owner:root.dataset.schema,name}))},null,2);
      }
    }
    get('description').value=form.description;get('attributes').value=attributes;get('references').textContent=JSON.stringify(form.references,null,2);get('setup').hidden=form.historyReady;
    try{config=parseAttributes(get('attributes').value);catalog?.dispose();catalog=null;get('catalog').replaceChildren();get('catalog').hidden=true;
      if(kind==='PROFILE')catalog=ociProfilePicker(get('catalog'),{schema:root.dataset.schema,getConfig:()=>config,onChange:patch=>{Object.assign(config,patch);sync();fields();catalog?.update();},read:assistantApi});fields();
    }catch(ex){get('typed').replaceChildren(el('p',ex.message));get('json-panel').open=true;}
  }
  document.querySelectorAll('[data-ai-create]').forEach(button=>button.addEventListener('click',async()=>{
    if(busy)return;kind=button.dataset.aiCreate;source=button.dataset.source??'';form=null;attempted=false;stopped=false;preview=null;get('form').reset();get('review').hidden=true;get('link').hidden=true;get('copy-label').hidden=kind!=='PROFILE'||!source;get('copy').checked=kind==='PROFILE'&&!!source;get('name').value='';get('status').value='DISABLED';get('target').textContent=`${root.dataset.schema} · ${kind}${source?' · '+source+' →':''}`;
    const help=get('sql-help');
    if(help){help.dataset.sqlHelpFor=kind==='PROFILE'?'profiles':'agents';help.dataset.sqlHelpOperation=kind==='PROFILE'?'create':'create-'+kind.toLowerCase();}
    get('status').value=defaultCreationStatus(kind);statusHint();root.showModal();busy=true;controls();message(tr('loading'));try{await load();message('');}catch(ex){message(ex.message,true);}finally{busy=false;controls();}
  }));
  get('install').addEventListener('click',async()=>{if(busy)return;busy=true;controls();try{await post('install',{schema:root.dataset.schema});await load();message(tr('historyReady'));}catch(ex){message(ex.message,true);}finally{busy=false;controls();}});
  get('fields').addEventListener('input',invalidate);
  get('attributes').addEventListener('input',()=>{invalidate();cleanups.forEach(dispose=>dispose());cleanups=[];get('typed').replaceChildren();get('core').replaceChildren();});
  get('apply-json').addEventListener('click',()=>{try{config=parseAttributes(get('attributes').value);fields();sync();catalog?.update();message('');}catch(ex){message(ex.message,true);}});
  get('form').addEventListener('submit',async event=>{event.preventDefault();if(busy||attempted)return;busy=true;controls();message(tr('loading'));try{
    const attributes=creationAttributes(kind,get('attributes').value);
    preview=await post('preview',{schema:root.dataset.schema,kind,source,sourceVersion:form.sourceVersion,name:get('name').value,description:get('description').value,status:get('status').value,attributes,copyFeedback:get('copy').checked});
    get('payload').textContent=JSON.stringify({...preview.input,sourceVersion:undefined,attributes:undefined},null,2)+'\n'+preview.input.attributes;
    get('feedback-detail').hidden=!preview.feedback.length;get('feedback-count').textContent=tr('feedbackCount',preview.feedback.length);get('feedback').textContent=JSON.stringify(preview.feedback.map(r=>({question:r.question,attributes:JSON.parse(r.attributes)})),null,2);get('consent-label').hidden=!needsConsent(preview);get('consent').checked=false;get('confirm').checked=false;get('review').hidden=false;message('');
  }catch(ex){preview=null;get('review').hidden=true;message(ex.message,true);}finally{busy=false;controls();}});
  function progress(result){
    const detail=result.detail.split('\n').map(v=>v.startsWith('creation.')?tr(v.slice(9)):v).join('\n');
    message(`${result.stage} · ${tr('progress',result.copied,result.total)}${detail?'\n'+detail:''}`,!result.verified);
    get('link').href=resultUrl(kind,root.dataset.schema,result.name);get('link').hidden=false;
  }
  get('create').addEventListener('click',async()=>{
    if(!canCreate(preview,get('confirm').checked,get('consent').checked,busy,attempted))return;busy=true;attempted=true;stopped=false;controls();get('stop').disabled=false;get('stop').hidden=!preview.feedback.length;
    try{const first=await post('create',{token:preview.token,confirmed:true,consent:get('consent').checked});progress(first);
      const result=await copySequence(preview,first,data=>post('copy',data),progress,()=>stopped);
      if(result.done)message(tr('completed',result.name,result.copied));else if(stopped&&result.verified)message(tr('stopped',result.copied,result.total));
    }catch(ex){message(tr('uncertain')+'\n'+ex.message,true);}finally{busy=false;get('stop').hidden=true;controls();}
  });
  get('stop').addEventListener('click',()=>{stopped=true;get('stop').disabled=true;});
  for(const key of ['confirm','consent'])get(key).addEventListener('change',controls);
  get('close').addEventListener('click',()=>{if(!busy)root.close();});root.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  window.addEventListener('beforeunload',e=>{if(root.open&&(busy||!attempted)){e.preventDefault();e.returnValue='';}});
});
