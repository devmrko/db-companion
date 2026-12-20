import {assistantApi,assistantPost} from './ai-assistant.mjs';
import {t} from './i18n.mjs';
const label=k=>t('scottSetup.'+k,k);
const tablesPresent=s=>s?.objects.includes('EMP:TABLE')&&s.objects.includes('DEPT:TABLE');
const ready=s=>s?.canInstall===true&&!s.objects.length&&!s.missing.length;

export async function mountScottSetup(root,{request='status',guard=()=>{},report=()=>{}}={}){
  const get=k=>root.querySelector('[data-sc-'+k+']'),owner=root.dataset.owner;
  let plan=null,status=null,busy=false,cancelling=false;
  function controls(){
    root.setAttribute('aria-busy',String(busy));
    get('status').disabled=busy;
    get('verify').disabled=busy||!tablesPresent(status);
    get('preview').disabled=busy||!ready(status)||!!plan;
    get('install').disabled=busy||!plan||cancelling||!get('consent').checked;
    get('consent').disabled=busy||cancelling||!plan;
    get('cancel').disabled=busy||!plan;
  }
  async function api(path,body){
    guard();
    const value=await assistantApi('/db/scott-demo/'+path,body?assistantPost(get('csrf'),body):undefined);
    guard();
    if(path!=='cancel'&&value.owner!==owner)throw Error(label('owner'));
    return value;
  }
  function closeReview(){
    plan=null;cancelling=false;get('consent').checked=false;get('review').hidden=true;get('sql').textContent='';
  }
  async function revoke(){
    if(!plan)return;
    cancelling=true;get('consent').checked=false;controls();
    let response;
    try{response=await api('cancel',{token:plan.token});}catch{throw Error(label('cancelFailed'));}
    if(typeof response?.cancelled!=='boolean')throw Error(label('cancelFailed'));
    closeReview();
    get('message').textContent=label(response.cancelled?'cancelled':'expired');
  }
  async function discard(){
    if(busy)throw Error(label('working'));
    if(!plan)return;
    busy=true;
    try{await revoke();}finally{busy=false;controls();}
  }
  async function run(action){
    if(busy)return;
    busy=true;controls();get('message').textContent=label('working');
    try{guard();await action();}
    catch(e){get('message').textContent=e.message;}
    finally{busy=false;controls();}
  }
  const show=value=>{get('result').textContent=JSON.stringify(value,null,2);};
  async function refresh(){
    await revoke();
    status=null;get('result').textContent='';get('admin').hidden=true;get('admin-sql').textContent='';
    if(['ADMIN','SYS','SYSTEM'].includes(owner))throw Error(label('owner'));
    status=await api('status');
    show(status);get('admin-sql').textContent=status.adminSql.join('\n');get('admin').hidden=!status.adminSql.length;
    const key=ready(status)?'ready':tablesPresent(status)?'tablesFound':status.objects.length?'exists':'privileges';
    get('message').textContent=label(key);
    return key;
  }
  async function verify(){
    if(!tablesPresent(status))return;
    get('result').textContent='';
    const result=await api('verify');
    show(result);get('message').textContent=label(result.verified===true?'verified':'mismatch');
    return result.verified===true;
  }
  async function preview(){
    if(!ready(status)||plan)return;
    const value=await api('preview',{});
    if(!value.token||!value.statements?.length)throw Error(label('expired'));
    plan=value;get('consent').checked=false;
    get('sql').textContent=plan.statements.join(';\n\n')+';';
    get('review').hidden=false;get('message').textContent=label('warning');
  }
  async function install(){
    if(!plan||cancelling||!get('consent').checked||!ready(status))return;
    const token=plan.token;
    closeReview();status=null;get('result').textContent='';
    let installed;
    try{installed=await api('install',{token,confirmed:true});}
    catch(error){
      if(error.status&&error.status<500)throw error;
      // DDL may already be committed. Observe only; never replay the installation.
      try{
        await refresh();
        const matches=tablesPresent(status)&&await verify();
        get('message').textContent=label(matches?'recovered':status.objects.length?'incomplete':'absent');
      }catch{get('message').textContent=label('readFailed');}
      return;
    }
    try{
      const fresh=await api('status');
      if(!tablesPresent(fresh))throw Error(label('readFailed'));
      status=fresh;
      if(installed.verified!==true){show(installed);get('message').textContent=label('mismatch');return;}
      await verify();
    }catch{throw Error(label('readFailed'));}
  }
  for(const [name,action] of Object.entries({status:refresh,verify,preview,cancel:revoke,install}))
    get(name).addEventListener('click',()=>run(action));
  get('consent').addEventListener('change',controls);
  // A follow-up can use the same checked panel, but it can never submit the install token.
  async function respond(intent){
    await run(async()=>{
      let key;
      if(intent==='status'||!status||intent==='preview'&&!ready(status)||intent==='verify'&&!tablesPresent(status))
        key=await refresh();
      if(intent==='verify'&&tablesPresent(status))key=await verify()?'verified':'mismatch';
      if(intent==='preview'&&ready(status)){await preview();key='reviewPrompt';}
      if(key)report(label(key));
    });
  }
  await respond(request);
  return {discard,respond,active:()=>!!status&&root.isConnected,reviewing:()=>!!plan&&!cancelling&&!busy&&root.isConnected};
}

if(typeof document!=='undefined')document.querySelectorAll('[data-scott-setup]').forEach(root=>mountScottSetup(root));
