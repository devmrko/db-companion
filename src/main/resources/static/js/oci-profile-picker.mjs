import {t} from './i18n.mjs';
import {mountOciIamGuide} from './oci-iam-guide.mjs';
import {publicRegions} from './embedding-catalog.mjs';
const tr=(key,...args)=>t('profileCreate.'+key,key,...args);
export async function cataloguePages(read,query,{signal}={}){
  const items=[],seen=new Set();let page='';
  for(let i=0;i<20;i++){
    signal?.throwIfAborted();
    const result=await read({...query,page});signal?.throwIfAborted();items.push(...result.items);
    if(!result.nextPage)return items;
    if(seen.has(result.nextPage))throw new Error(tr('pageLimit'));
    seen.add(result.nextPage);page=result.nextPage;
  }throw new Error(tr('pageLimit'));
}
export const modelFormat=vendor=>/^cohere$/i.test(vendor)?'COHERE':'GENERIC';
export function subscribedModelRegions(subscribed,discovery){
  const map=new Map();for(const region of subscribed){const rows=discovery.filter(model=>model.regions.includes(region.value));if(rows.length)map.set(region.value,rows);}return map;
}
/** Public metadata only, queried with the selected DB credential. No inference or IAM mutations. */
export function ociProfilePicker(host,{schema,getConfig,onChange,read,scope='chat',tenancyInput=null,credentialOptions=null,onCredential=()=>{}}){
  const compartmentOnly=scope==='compartment';
  let active=true,generation=0,identity='',models=new Map(),pending=null,compartments=[];
  const node=(tag,text,css)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(css)n.className=css;return n;};
  const title=node('h3',tr(compartmentOnly?'compartmentTitle':'catalogTitle')),help=node('p',tr(compartmentOnly?'compartmentHelp':'catalogHelp'),'app-muted');
  const heading=node('div',null,'app-catalog-heading'),callHelp=node('details',null,'app-dds-help'),callSummary=node('summary','?'),callBody=node('div');
  callHelp.dataset.ociCallHelp='';callSummary.setAttribute('aria-label',tr('callHelpTitle'));
  callBody.append(node('h3',tr('callHelpTitle')),node('pre',tr('callHelpFlow')));
  for(const key of ['callHelpWallet','callHelpIdentity','callHelpServer','callHelpInputs','callHelpPermissions','callHelpOptional'])callBody.append(node('p',tr(key)));
  callHelp.append(callSummary,callBody);heading.append(title,callHelp);
  const details=node('details',null,'app-disclosure'),summary=node('summary',tr('lookupSettings'));details.open=true;
  const settings=node('div',null,'app-disclosure-body app-creation-grid');details.append(summary,settings);
  const input=(label,type='input',parent=settings)=>{const wrap=node('label',null,'app-field'),control=node(type,null,type==='select'?'form-select':'form-control');wrap.append(node('span',label),control);control.setAttribute('aria-label',label);parent.append(wrap);return control;};
  let lookupCredential=null;
  if(credentialOptions){lookupCredential=input(tr('lookupCredential'),'select');lookupCredential.dataset.ociChoice='credential';for(const value of ['',...credentialOptions]){const option=node('option',value||tr('choose'));option.value=value;lookupCredential.append(option);}lookupCredential.value=getConfig().credential_name||'';}
  const tenancy=tenancyInput||input(tr('tenancy')),home=input(tr('homeRegion'));tenancy.placeholder='ocid1.tenancy.…';home.placeholder=tr('regionHint');tenancy.maxLength=255;home.maxLength=64;
  home.hidden=true;home.dataset.ociChoice='seed-manual';
  const seed=node('select',null,'form-select');seed.setAttribute('aria-label',tr('homeRegion'));seed.dataset.ociChoice='seed';home.before(seed);
  const seedRows=publicRegions().regions,manualSeed='__manual__';
  const syncSeed=()=>{const current=home.value,rows=[{id:'',city:tr('choose')},...seedRows];if(current&&!rows.some(row=>row.id===current))rows.push({id:current,city:tr('unverified')});seed.replaceChildren(...rows.map(row=>{const option=node('option',row.id?`${row.id} · ${row.city}`:row.city);option.value=row.id;return option;}));const option=node('option',tr('manual'));option.value=manualSeed;seed.append(option);seed.value=current;};syncSeed();
  settings.append(node('p',tr('seedHelp'),'app-muted'));
  settings.append(node('p',tr('lookupHelp'),'app-muted'));
  const actions=node('div',null,'app-editor-actions'),load=node('button',tr(compartmentOnly?'loadCompartments':'loadSubscriptions'),'btn app-btn app-btn-secondary');load.type='button';actions.append(load);
  const choices=node('div',null,'app-creation-grid'),compartment=input(tr('compartment'),'select',choices),region=input(tr('region'),'select',choices),model=input(tr('model'),'select',choices);
  for(const [key,control]of Object.entries({compartment,region,model}))control.dataset.ociChoice=key;
  if(compartmentOnly){region.parentElement.hidden=true;model.parentElement.hidden=true;}
  const status=node('p',tr('initial'),'app-filter-message');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const permission=node('details',null,'app-disclosure'),permissionBody=node('div',null,'app-disclosure-body');
  permission.append(node('summary',tr('catalogPermission')),permissionBody);permissionBody.dataset.iamMode='CATALOG';mountOciIamGuide(permissionBody);permission.hidden=true;
  const failures=node('ul',null,'app-muted');failures.hidden=true;
  const manual=node('details',null,'app-disclosure'),manualBody=node('div',null,'app-disclosure-body app-creation-grid');manual.append(node('summary',tr('manual')),manualBody);
  const manualCompartment=input('oci_compartment_id','input',manualBody),manualRegion=input('region','input',manualBody),manualModel=input('model','input',manualBody);
  const fields={oci_compartment_id:manualCompartment,region:manualRegion,model:manualModel};
  if(compartmentOnly){manualRegion.parentElement.hidden=true;manualModel.parentElement.hidden=true;}
  manualBody.append(node('p',tr('manualHelp'),'app-muted'));
  host.replaceChildren(heading,help,details,actions,choices,status,failures,permission,manual);
  const fill=(select,items,current)=>{select.replaceChildren();const placeholder=node('option',tr(items.length||current?'choose':select===compartment?'waitCompartments':select===region?'waitRegions':'waitModels'));placeholder.value='';select.append(placeholder);for(const row of items){const o=node('option',row.label);o.value=row.value;select.append(o);}if(current&&!items.some(row=>row.value===current)){const o=node('option',current+' · '+tr('unverified'));o.value=current;select.append(o);}select.value=current||'';select.disabled=!items.length&&!current;};
  const clear=()=>{models.clear();fill(region,[],getConfig().region);fill(model,[],getConfig().model);failures.replaceChildren();failures.hidden=true;};
  const snapshot=()=>({credential:getConfig().credential_name,tenancy:tenancy.value.trim(),homeRegion:home.value.trim()});
  const api=async(kind,extra={},signal,lookup=snapshot())=>{
    try{return await read('/ai-create/oci-catalog?'+new URLSearchParams({schema,...lookup,kind,...extra}),{signal});}
    catch(error){if(error.name==='AbortError')throw error;throw new Error(tr('lookupFailed',tr(kind==='COMPARTMENTS'?'compartmentStage':kind==='REGIONS'?'regionStage':'modelStage'),error.message));}
  };
  const failed=error=>{status.textContent=error.message;details.open=true;manual.open=true;permission.hidden=false;
    for(const [key,value]of Object.entries({compartment:compartment.value,region:home.value.trim()})){
      const field=permissionBody.querySelector(`[data-iam-field="${key}"]`);if(field&&!field.value)field.value=value;
    }
  };
  async function checkRegions(){
    if(compartmentOnly){onChange({oci_compartment_id:compartment.value});status.textContent=tr('compartmentSelected');return;}
    pending?.abort();pending=new AbortController();const stamp=++generation,signal=pending.signal,lookup=snapshot();clear();region.disabled=true;model.disabled=true;
    const selected=compartment.value;if(!selected){onChange({oci_compartment_id:'',region:'',model:''});clear();load.disabled=!getConfig().credential_name;status.textContent=tr('selectCompartment');return;}
    onChange(selected===getConfig().oci_compartment_id?{oci_compartment_id:selected}:{oci_compartment_id:selected,region:'',model:''});status.textContent=tr('checking');load.disabled=true;
    try{
      const results=await Promise.allSettled([
        cataloguePages(q=>api('REGIONS',q,signal,lookup),{},{signal}),
        cataloguePages(q=>api('DISCOVERY',{...q,compartment:selected},signal,lookup),{},{signal})
      ]);
      if(!active||stamp!==generation)return;
      const errors=results.filter(result=>result.status==='rejected');if(errors.length)throw new Error(errors.map(result=>result.reason.message).join('\n'));
      const [subscribed,discovery]=results.map(result=>result.value);permission.hidden=true;
      models=subscribedModelRegions(subscribed,discovery);const supported=subscribed.filter(item=>models.has(item.value));
      fill(region,supported,getConfig().region);status.textContent=supported.length?tr('regionsReady'):tr('none');
      if(models.has(region.value))fill(model,models.get(region.value),getConfig().model);
    }catch(error){if(error.name!=='AbortError'&&active&&stamp===generation)failed(error);}
    finally{if(active&&stamp===generation)load.disabled=!getConfig().credential_name;}
  }
  load.addEventListener('click',async()=>{
    tenancy.setCustomValidity(/^ocid1\.tenancy\.oc1\.[A-Za-z0-9.-]{1,240}$/.test(tenancy.value.trim())?'':tr('tenancy'));
    home.setCustomValidity(/^[a-z]{2}-[a-z]+-[1-9][0-9]?$/.test(home.value.trim())?'':tr('homeRegion'));
    if(!tenancy.checkValidity()||!home.checkValidity()){details.open=true;status.textContent=tr('lookupRequired');if(!tenancy.checkValidity())tenancy.reportValidity();else{home.hidden=false;seed.value=manualSeed;home.reportValidity();}return;}
    pending?.abort();pending=new AbortController();const stamp=++generation,signal=pending.signal,lookup=snapshot();load.disabled=true;status.textContent=tr('loading');clear();
    try{
      const rows=await cataloguePages(q=>api('COMPARTMENTS',q,signal,lookup),{},{signal});
      if(!active||stamp!==generation)return;
      rows.unshift({value:lookup.tenancy,label:tr('root')});compartments=rows;fill(compartment,rows,getConfig().oci_compartment_id);permission.hidden=true;
      status.textContent=tr('selectCompartment');
      if(compartment.value)await checkRegions();
    }catch(error){if(error.name!=='AbortError'&&active&&stamp===generation)failed(error);}
    finally{if(active&&stamp===generation)load.disabled=!getConfig().credential_name;}
  });
  compartment.addEventListener('change',checkRegions);
  region.addEventListener('change',()=>{onChange({region:region.value,model:''});fill(model,models.get(region.value)??[],'');});
  model.addEventListener('change',()=>{const row=(models.get(region.value)??[]).find(r=>r.value===model.value);if(row)onChange({model:row.value,oci_apiformat:modelFormat(row.vendor)});});
  for(const [key,field]of Object.entries(fields))field.addEventListener('input',()=>{pending?.abort();generation++;onChange({[key]:field.value});clear();load.disabled=!getConfig().credential_name;status.textContent=tr('settingsChanged');});
  const settingsChanged=()=>{pending?.abort();generation++;compartments=[];clear();fill(compartment,[],getConfig().oci_compartment_id);load.disabled=!getConfig().credential_name;permission.hidden=true;status.textContent=tr('settingsChanged');};
  tenancy.addEventListener('input',settingsChanged);home.addEventListener('input',settingsChanged);
  seed.addEventListener('change',()=>{home.hidden=seed.value!==manualSeed;if(home.hidden){home.value=seed.value;home.dispatchEvent(new Event('input',{bubbles:true}));}else home.focus();});
  lookupCredential?.addEventListener('change',()=>{onCredential(lookupCredential.value);update();});
  const update=()=>{
    const config=getConfig();host.hidden=config.provider!=='oci';
    if(compartmentOnly)compartment.required=!host.hidden;
    const next=config.provider+'\n'+config.credential_name;
    if(next!==identity){identity=next;settingsChanged();load.disabled=!config.credential_name;status.textContent=tr(config.credential_name?'initial':'credentialFirst');}
    for(const [key,field]of Object.entries(fields))if(document.activeElement!==field)field.value=config[key]??'';
    if(!home.value&&config.region){home.value=config.region;syncSeed();}
    if(compartmentOnly&&compartment.value!==(config.oci_compartment_id||''))fill(compartment,compartments,config.oci_compartment_id);
  };
  update();
  const contextGeneration=generation;
  read('/ai-create/oci-catalog/context').then(context=>{
    if(!active||generation!==contextGeneration)return;
    if(!tenancy.value&&document.activeElement!==tenancy)tenancy.value=context.tenancy||'';
    if(!home.value&&context.homeRegion){home.value=context.homeRegion;syncSeed();}
    if(lookupCredential&&!getConfig().credential_name&&[...lookupCredential.options].some(option=>option.value===context.credential)){lookupCredential.value=context.credential;onCredential(context.credential);}
    update();
  }).catch(()=>{/* Optional same-session lookup context must not block manual or catalogue input. */});
  return {update,invalidate(){settingsChanged();update();},dispose(){active=false;pending?.abort();generation++;tenancy.removeEventListener('input',settingsChanged);}};
}
