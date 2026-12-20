import {t} from './i18n.mjs';

const msg=(key,...args)=>t('accessCheck.'+key,key,...args);
const integer=value=>/^(0|[1-9]\d*)$/.test(value)?Number(value):NaN;

// Criteria are authored here, independently of any observations. Keep them in the current view.
export function mountCriteria(host,make,onChange){
  const mode=make('select',undefined,'form-select');
  const invalidate=()=>onChange(mode.value==='custom');
  mode.setAttribute('data-access-mode','');
  function option(select,value,key){
    const o=make('option',msg(key));o.value=value;select.append(o);
  }
  option(mode,'sample','sampleMode');option(mode,'custom','customMode');
  const label=(title,control)=>{
    const wrapper=make('label',undefined,'app-field');
    wrapper.append(make('span',title),control);return wrapper;
  };
  const editor=make('section');
  host.append(label(msg('mode'),mode),editor);
  let read;
  mode.addEventListener('change',()=>{
    invalidate();
    editor.hidden=mode.value!=='custom';
    if(!editor.hidden&&!read)read=build();
  });
  function build(){
    const input=(parent,key,title,value='',numeric=false)=>{
      const field=make('input',undefined,'form-control');
      field.dataset.accessField=key;field.autocomplete='off';
      field.maxLength=numeric?16:64;field.value=value;
      if(numeric)field.inputMode='numeric';
      parent.append(label(title,field));
      return field;
    };
    const group=()=>make('div',undefined,'app-creation-grid');
    const header=group(),list=make('div');
    const route=input(header,'route',msg('route')),tool=input(header,'tool',msg('tool'));
    const scopes=input(header,'scopes',msg('scopeNames')),columns=input(header,'columns',msg('columnNames'));
    scopes.maxLength=columns.maxLength=780;
    const sum=make('select',undefined,'form-select');sum.dataset.accessField='sum';
    header.append(label(msg('sumField'),sum));
    const names=field=>field.value.trim()?field.value.split(',').map(s=>s.trim()):[];
    const rows=[];
    const button=(key,action)=>{
      const b=make('button',msg(key),'btn app-btn app-btn-secondary');
      b.type='button';b.addEventListener('click',action);return b;
    };
    const lastValues=new WeakMap();
    function configure(){
      const previous=sum.value;
      sum.replaceChildren();option(sum,'','noSum');
      for(const name of names(columns).slice(0,12)){
        const o=make('option',name);o.value=name;sum.append(o);
      }
      sum.value=names(columns).includes(previous)?previous:'';
      lastValues.set(sum,sum.value);
      rows.forEach(row=>row.update());
    }
    const add=button('addCase',()=>addRow(false));
    function addRow(denied){
      if(rows.length>=32)return;
      invalidate();
      const box=make('fieldset',undefined,'app-inspection'),line=group(),fields=group();
      const id=input(line,'id',msg('caseId'));
      const rule=make('select',undefined,'form-select');
      rule.dataset.accessField='rule';
      for(const [value,key] of [['allow','allow'],['deny','reject'],['401','reject401'],['403','reject403'],['rpc','rejectRpc']])
        option(rule,value,key);
      rule.value=denied?'deny':'allow';line.append(label(msg('outcome'),rule));
      let counts=new Map(),masked=new Map(),total;
      function controls(names,old,key,title){
        return new Map(names.slice(0,12).map(name=>[name,
          input(fields,key,msg(title,name),old.get(name)?.value??'0',true)]));
      }
      function update(){
        fields.hidden=rule.value!=='allow';
        fields.replaceChildren();
        counts=controls(names(scopes),counts,'count','scopeCount');
        masked=controls(names(columns),masked,'masked','maskField');
        const previous=total?.dataset.column===sum.value?total.value:'';
        total=undefined;
        if(sum.value){
          total=input(fields,'total',msg('sumValue',sum.value),previous);
          total.dataset.column=sum.value;total.maxLength=17;
        }
      }
      function readMap(fields){
        return Object.fromEntries([...fields].map(([key,field])=>[key,integer(field.value)]));
      }
      rule.addEventListener('change',update);
      const row={update,read(){
        const key=id.value.trim();
        if(rule.value==='rpc')return {id:key,denied:true,rpcCode:-32001};
        if(rule.value!=='allow')return {id:key,denied:true,http:rule.value==='deny'?0:Number(rule.value)};
        const expected={id:key,counts:readMap(counts),masked:readMap(masked)};
        if(total)expected.total=total.value===''?null:/^-?(0|[1-9]\d*)$/.test(total.value)?Number(total.value):NaN;
        return expected;
      }};
      rows.push(row);
      const remove=button('removeCase',()=>{
        const index=rows.indexOf(row);if(index<0)return;
        invalidate();rows.splice(index,1);box.remove();add.disabled=false;
      });
      box.append(line,fields,remove);list.append(box);update();add.disabled=rows.length>=32;
    }
    editor.append(make('p',msg('criteriaHelp'),'app-filter-message'),header,list,add);
    // A text field can emit change on blur after its input was already used for a report.
    function edit({target}){
      if(lastValues.get(target)===target.value)return;
      lastValues.set(target,target.value);
      invalidate();
      if(target===scopes||target===columns)configure();
      if(target===sum)rows.forEach(row=>row.update());
    }
    editor.addEventListener('input',edit);
    editor.addEventListener('change',edit);
    configure();addRow(false);addRow(true);
    return ()=>({route:route.value.trim(),tool:tool.value.trim(),scopes:names(scopes),columns:names(columns),
      sumColumn:sum.value,cases:rows.map(row=>row.read())});
  }
  return ()=>mode.value==='custom'?read():undefined;
}
