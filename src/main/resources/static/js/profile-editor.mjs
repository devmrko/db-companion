import {t} from './i18n.mjs';
import {profileField,booleanValue,validateTypedValue,credentialChoices,attachProfileHelp} from './profile-fields.mjs';
import {objectPicker} from './profile-objects.mjs';
import {validSources} from './semantic-context.mjs';
import {semanticPicker} from './semantic-picker.mjs';
import {linkChoices} from './memory-policy.mjs';
import {embeddingPicker} from './embedding-picker.mjs';
import {profileCatalogueField} from './profile-catalogue-field.mjs';
export const profileBytes = value => new TextEncoder().encode(value).length;
export function validateProfileValue(attribute,value,maxBytes=32767) {
  if(['memory_store_name','guardrail'].includes(attribute)&&value==='')return '';
  if (!value || !value.trim()) return t('ui.db6144584361', "값을 입력해 주세요. 빈 값 저장이나 속성 삭제는 지원하지 않습니다.");
  if (!value.isWellFormed() || value.includes('\0')) return t('ui.276b201421c0', "올바르지 않은 문자가 있습니다.");
  if (profileBytes(value)>maxBytes) return t('ui.2c41f4ca8f42', "내용은 UTF-8 기준 32,767바이트 이내로 입력해 주세요. 입력은 자르지 않습니다.");
  const typed=validateTypedValue(attribute,value);if(typed)return typed;
  if(attribute==='semantic_source'&&!validSources(value))return t('semanticContext.invalidSources','Enter a JSON array of unique source names.');
  if (attribute==='object_list') {
    try { if (!Array.isArray(JSON.parse(value))) return t('ui.69ae71398505', "object_list는 JSON 배열로 입력해 주세요."); }
    catch { return t('ui.ddcee732ecb8', "object_list는 올바른 JSON 배열로 입력해 주세요."); }
  }
  return '';
}
export const profileRetryAllowed = status => status===400;
export const profileRestoreAllowed=(original,current,version)=>Boolean(original&&current&&version&&current.version===version&&JSON.stringify(original.target)===JSON.stringify(current.target)&&!validateProfileValue(original.target.attribute,original.value));

function mount(dialog) {
  const find=name=>dialog.querySelector(`[data-pe-${name}]`);
  const fields=find('fields'), value=find('value'), save=find('save'), close=find('close'), message=find('message');
  let state=null, original=null, savedVersion=null, initial='', pending=null, generation=0, saving=false, locked=false, reload=false, control=value, cleanup=()=>{};
  let returnToMemory=false,checkingSource=false;
  const show=(text,error=false)=>{message.textContent=text; message.hidden=!text; message.className=error?'app-alert is-error':'app-alert';};
  const currentValue=()=>control.type==='checkbox'?String(control.checked):control.value;
  const dirty=()=>state && currentValue()!==initial;
  const count=()=>{find('bytes').textContent=profileBytes(currentValue()); save.disabled=!state||saving||locked||checkingSource||(!dirty()&&state.target.attribute!=='embedding_model');};
  const element=(tag,text,className)=>{const node=document.createElement(tag);if(text)node.textContent=text;if(className)node.className=className;return node;};
  function prepare(data) {
    checkingSource=false;
    cleanup();cleanup=()=>{};find('raw').append(value);find('raw').querySelector('details')?.remove();find('control').replaceChildren();
    const attr=data.target.attribute,spec=profileField(attr),host=find('control');
    const help=dialog.querySelector('[data-sql-help-for="profiles"]');
    if(help)help.dataset.sqlHelpOperation=attr==='model'?'model':attr==='object_list'?'objects':'options';
    let type=spec.type;
    if(['memory_store_name','guardrail'].includes(attr))type='select';
    // Keep unfamiliar existing representations intact instead of silently converting them.
    if(type==='boolean'&&booleanValue(data.value)===null){
      if(data.value==null){type='select';spec.choices=['true','false'];}else type='multiline';
    }
    if(['text','suggest','number','integer'].includes(type)&&/[\r\n]/.test(data.value??''))type='multiline';
    value.value=data.value??(type==='objects'?'[]':'');control=value;find('raw').hidden=!['multiline','objects'].includes(type);
    find('counter').hidden=!['multiline','objects'].includes(type);
    dialog.classList.toggle('app-profile-editor-compact',!['multiline','objects'].includes(type));
    if(['model','region','oci_compartment_id'].includes(attr)){
      dialog.classList.remove('app-profile-editor-compact');cleanup=profileCatalogueField(host,value,data,read,count);
    }else if(attr==='embedding_model') {
      cleanup=embeddingPicker(host,value,data,read,count,find('csrf'));
    }else if(['memory_store_name','guardrail'].includes(attr)) {
      control=element('select',null,'form-select');host.append(control);
      const pendingOption=element('option','목록을 불러오는 중…');pendingOption.value=data.value??'';control.append(pendingOption);
      const select=control;select.disabled=true;
      let active=true;cleanup=()=>{active=false;};
      read('/ai-profiles/memory-policy?'+new URLSearchParams({schema:data.target.schema,profile:data.target.profile})).then(status=>{
        if(!active)return;select.replaceChildren();
        const empty=element('option','연결 해제 (미연결)');empty.value='';select.append(empty);
        const names=linkChoices(attr,status);
        if(attr==='memory_store_name'&&!names.length){
          host.append(element('p','생성된 Memory Store가 없습니다. 임베딩 모델 저장만으로는 저장소가 생성되지 않습니다. 아래 버튼에서 저장소를 만든 뒤 이 프로필에 연결하세요.','app-config-notice'));
          const create=element('button','Memory Store 생성으로 이동','btn app-btn app-btn-primary');create.type='button';
          create.addEventListener('click',()=>{reload=false;dialog.close();document.dispatchEvent(new CustomEvent('memory-store-create-requested'));});host.append(create);
        }
        if(attr==='guardrail'&&!names.length){
          host.append(element('p','연결할 활성 Guardrail이 없습니다. 정책을 생성한 뒤 이 프로필에 연결하세요.','app-config-notice'));
          const create=element('button','Guardrail 생성으로 이동','btn app-btn app-btn-primary');create.type='button';
          create.addEventListener('click',()=>{reload=false;dialog.close();document.dispatchEvent(new CustomEvent('guardrail-create-requested'));});host.append(create);
        }
        if(data.value&&!names.includes(data.value)){const old=element('option',data.value+' (연결 불가)');old.value=data.value;old.disabled=true;select.append(old);}
        for(const name of names){const option=element('option',name);option.value=name;select.append(option);}
        select.value=names.includes(data.suggestedValue)?data.suggestedValue:data.value??'';select.disabled=false;count();
      }).catch(error=>{if(active)show(error.message,true);});
      select.addEventListener('change',count);
    }else if(attr==='semantic_source') {
      cleanup=semanticPicker(host,value,data,read,count,async signal=>{
        checkingSource=true;count();
        const current=state;
        const url=new URL(dialog.dataset.url,location.origin);
        for(const [key,item] of Object.entries(current.target))url.searchParams.set(key,item);
        const latest=await read(url,{signal});
        if(signal.aborted)return;
        if(!current.version||latest.version!==current.version||latest.value!==current.value||
            Object.entries(current.target).some(([key,item])=>latest.target?.[key]!==item)){
          locked=true;count();
          throw new Error(t('profileRestore.stale','저장 이후 값이 바뀌었습니다. 창을 닫고 최신 값과 이력을 확인하세요.'));
        }
        checkingSource=false;count();
      });
      const details=element('details'),summary=element('summary',t('ui.7e7265068560','JSON 직접 편집'));details.append(summary);
      find('raw').append(details);details.append(value);
    }else if(type==='boolean') {
      const row=element('div',null,'form-check form-switch app-profile-switch');control=element('input',null,'form-check-input');control.type='checkbox';control.setAttribute('role','switch');control.checked=booleanValue(data.value)==='true';
      const status=element('span',String(control.checked));status.setAttribute('aria-live','polite');control.addEventListener('change',()=>{status.textContent=String(control.checked);count();});row.append(control,status);host.append(row);
    }else if(type==='select'||type==='credential') {
      control=element('select',null,'form-select app-select');
      const choices=type==='credential'?credentialChoices(data.value,data.choices):[...new Set([data.value,...spec.choices])].filter(v=>v!==null&&v!==undefined).map(v=>({value:v,label:v,disabled:false}));
      const empty=element('option',t('ui.33ae8967881d', "선택하세요"));empty.value='';empty.disabled=true;control.append(empty);
      for(const item of choices){const option=element('option',item.label);option.value=item.value;option.disabled=item.disabled;control.append(option);}
      control.value=data.value??'';host.append(control);control.addEventListener('change',count);
      if(type==='credential'&&!data.choices.length)host.append(element('p',t('ui.aba766fd1bc9', "활성 Credential이 없습니다."),'app-muted app-editor-note'));
    }else if(type==='objects') {
      cleanup=objectPicker(host,value,data,read,count,dialog.dataset.url);
      const details=element('details',null,'app-profile-json-editor'),summary=element('summary',t('ui.7e7265068560', "JSON 직접 편집"));details.append(summary);
      find('raw').append(details);details.append(value);
    }else if(type!=='multiline') {
      control=element('input',null,'form-control');control.type=['integer','number'].includes(type)&&attr!=='seed'?'number':'text';
      if(type==='integer')control.inputMode='numeric';if(type==='number')control.inputMode='decimal';
      for(const key of ['min','max','step'])if(spec[key])control.setAttribute(key,spec[key]);
      control.value=data.value??'';
      if(attr==='max_tokens'&&data.value==null)control.placeholder=t('assistant.tokens.default','기본값 (미설정)');
      if(control.value!==(data.value??'')){control.type='text';control.value=data.value??'';}
      host.append(control);control.addEventListener('input',count);
      if(type==='suggest'){
        const list=element('datalist');list.id='profile-value-suggestions';control.setAttribute('list',list.id);
        for(const item of data.choices){const option=element('option');option.value=item;list.append(option);}host.append(list);
      }
    }
    control.id=control===value?'profile-attribute-value':'profile-typed-value';
    control.setAttribute('aria-label',attr);find('label').htmlFor=control.id;
    find('help').replaceChildren();attachProfileHelp(find('help'),attr);
    initial=currentValue();
  }
  async function read(url,options={}) {
    const response=await fetch(url,{cache:'no-store',credentials:'same-origin',...options});
    if(response.redirected||response.status===401) throw new Error(t('ui.43956c4e70d1', "로그인 세션이 만료되었습니다. 입력을 복사한 뒤 다시 로그인해 주세요."));
    if(!response.headers.get('content-type')?.includes('application/json')) throw new Error(t('ui.1930407cf479', "응답을 확인하지 못했습니다. HTTP {0}", response.status));
    const data=await response.json();
    if(!response.ok) throw Object.assign(new Error(data.error||`HTTP ${response.status}`),{status:response.status});
    return data;
  }
  document.querySelectorAll('[data-edit-profile-attribute]').forEach(button=>button.addEventListener('click',async()=>{
    returnToMemory=button.dataset.editProfileAttribute==='embedding_model'&&!!button.closest('[data-memory-policy]');
    pending?.abort(); pending=new AbortController(); const id=++generation;
    cleanup();cleanup=()=>{};find('raw').append(value);find('raw').querySelector('details')?.remove();find('control').replaceChildren();find('help').replaceChildren();
    control=value;state=null;original=null;savedVersion=null;find('restore').hidden=true; locked=false; reload=false; fields.disabled=true; value.value=''; initial=''; save.textContent=t('ui.5fb926229090','저장');count();
    find('raw').hidden=true;find('counter').hidden=true;
    find('object').textContent=`${dialog.dataset.schema}.${dialog.dataset.profile}`;
    find('label').textContent=button.dataset.editProfileAttribute; find('hint').textContent='';
    show(t('ui.8bf609c884ca', "불러오는 중…")); dialog.showModal();
    const url=new URL(dialog.dataset.url,location.origin);
    for(const [key,item] of Object.entries({schema:dialog.dataset.schema,profile:dialog.dataset.profile,attribute:button.dataset.editProfileAttribute})) url.searchParams.set(key,item);
    try {
      const data=await read(url,{signal:pending.signal}); if(id!==generation||!dialog.open)return;
      prepare({...data,suggestedValue:button.dataset.profileSuggestedValue});state=data;original=data;
      fields.disabled=false; count(); show(''); if(control===value&&profileField(data.target.attribute).type==='objects')find('control').querySelector('select')?.focus();else control.focus();
    } catch(error){if(error.name!=='AbortError'&&id===generation)show(error.message,true);}
  }));
  value.addEventListener('input',count);
  find('form').addEventListener('submit',async event=>{
    event.preventDefault(); if(!state||saving||locked||checkingSource||save.disabled)return;
    const submitted=currentValue(), invalid=validateProfileValue(state.target.attribute,submitted,state.maxBytes);
    if(invalid){show(invalid,true);return;}
    const csrf=find('csrf'); saving=true; close.disabled=true; fields.disabled=true; count(); show(t('ui.88daaeedfe4c', "저장 중…"));
    try {
      const result=await read(dialog.dataset.url,{method:'POST',headers:{'Content-Type':'application/json',[csrf.dataset.csrfHeader]:csrf.value},
        body:JSON.stringify({...state.target,value:submitted,version:state.version})});
      locked=true; reload=result.verified; if(result.verified)initial=submitted; show(result.verified&&state.target.attribute==='embedding_model'?`저장 확인 완료 · embedding_model = ${submitted}\n${result.message}`:result.message,!result.verified);
      if(result.verified&&state.target.attribute==='embedding_model')save.textContent='저장 확인 완료';
      if(result.verified){
        const url=new URL(dialog.dataset.url,location.origin);for(const [key,item] of Object.entries(state.target))url.searchParams.set(key,item);
        const latest=await read(url);savedVersion=latest.value===submitted?latest.version:null;
        if(savedVersion)document.dispatchEvent(new CustomEvent('profile-attribute-saved',{detail:{...latest.target,value:latest.value}}));
        find('restore').hidden=!profileRestoreAllowed(original,latest,savedVersion)||latest.value===original.value;
        if(returnToMemory&&savedVersion){
          reload=false;
          for(const button of document.querySelectorAll('[data-edit-profile-attribute="embedding_model"]')){
            const cell=button.closest('tr')?.cells[1];if(cell)cell.textContent=latest.value;
          }
          dialog.close();
        }
      }
    } catch(error){locked=!profileRetryAllowed(error.status);show(error.message,true);}
    finally{saving=false;close.disabled=false;fields.disabled=false;count();}
  });
  find('restore').addEventListener('click',async()=>{
    if(saving||!savedVersion)return;saving=true;close.disabled=true;fields.disabled=true;count();
    try{
      const url=new URL(dialog.dataset.url,location.origin);for(const [key,item] of Object.entries(state.target))url.searchParams.set(key,item);
      const latest=await read(url);
      if(!profileRestoreAllowed(original,latest,savedVersion))throw new Error(t('profileRestore.stale','저장 이후 값이 바뀌었습니다. 창을 닫고 최신 값과 이력을 확인하세요.'));
      state=latest;prepare({...latest,value:original.value});initial=latest.value;locked=false;find('restore').hidden=true;savedVersion=null;
      show(t('profileRestore.review','이 창을 열었을 때의 값입니다. 내용을 확인하고 저장하면 해당 속성만 복구합니다. 창을 닫으면 이 복구 준비는 사라집니다.'));
    }catch(error){locked=true;show(error.message,true);}finally{saving=false;close.disabled=false;fields.disabled=false;count();}
  });
  const canClose=()=>!saving && (!dirty() || confirm(t('ui.1e0b7aee0c56', "입력을 닫을까요? 저장 결과를 확인하고 필요한 내용은 먼저 복사해 주세요.")));
  close.addEventListener('click',()=>{if(canClose())dialog.close();});
  dialog.addEventListener('cancel',event=>{if(!canClose())event.preventDefault();});
  dialog.addEventListener('close',()=>{++generation;pending?.abort();cleanup();if(reload)location.reload();});
}
if(typeof document!=='undefined')document.querySelectorAll('[data-profile-editor]').forEach(mount);
