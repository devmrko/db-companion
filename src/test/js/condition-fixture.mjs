import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {matchesContext,contextRequest,scopeLines} from '../../main/resources/static/js/query-context.mjs';
const source=readFileSync('src/main/resources/static/js/select-ai-test.mjs','utf8');
// Evaluate only the real, source-controlled click handler in a synthetic DOM closure.
// No browser, database, generated SQL or external provider is used by these tests.
const start="get('condition-review').addEventListener('click',async()=>{";
const body=source.split(start)[1]?.split('\n  });')[0];
assert.ok(body,'the actual condition-review handler must exist');
export function conditionFixture(){
  const nodes=new Map(),calls=[],fixed=[],inputValues=new Map();let error='',closed=0,shown=0;
  const node=name=>{if(!nodes.has(name))nodes.set(name,{value:'',textContent:'',checked:false});return nodes.get(name);};
  node('question').value='  original question  ';node('condition-free').value='group by day';
  const context={busy:false,remoteRunning:false,conditionOriginal:node('question').value,selected:'P',prepared:null,
    reusing:false,retest:null,testOwner:'APP',
    contextToggle:{checked:false},contextRequest,matchesContext,scopeLines,reviewedContext:null,
    get:node,root:{querySelectorAll:()=>fixed,querySelector:selector=>inputValues.get(selector.match(/="([^"]+)"/)?.[1])},
    conditionError:value=>error=value,controls:()=>{},message:()=>{},t:(key,fallback,...args)=>fallback.replace(/\{(\d+)\}/g,(all,index)=>args[index]??all),evidence:{request:()=>({useOntology:false,evidenceHash:null})},
    glossary:{request:()=>({glossary:{enabled:false}}),enabled:()=>false,adopt:value=>context.terms=value},
    conditionDialog:{close:()=>closed++},dialog:{showModal:()=>shown++},
    post:async(path,payload)=>{calls.push({path,payload});return {preview:{token:'token',source:'final reviewed source',profile:{selection:{owner:'APP',name:'P'},provider:'oci',model:'M'}}};}
  };
  context.evidence.enabled=()=>false;
  context.evidence.adopt=value=>context.snapshot=value;
  vm.createContext(context);const click=vm.runInContext('(async()=>{'+body+'\n})',context);
  return {context,node,calls,fixed,inputValues,click,error:()=>error,closed:()=>closed,shown:()=>shown};
}
