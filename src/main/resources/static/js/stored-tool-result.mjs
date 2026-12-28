import {jsonTree} from './json-view.mjs';

/** Preview verified array-of-object output shapes, keeping original numeric lexemes. */
export function storedToolRows(source) {
  let tree=jsonTree(source);
  // Only an explicit successful envelope with a complete result can be compared.
  const envelope=tree?.kind==='object'?new Map(tree.entries):null;
  const success=envelope?.size===2 && tree.entries.length===2 && envelope.has('result')
    && envelope.get('status')?.kind==='string' && envelope.get('status').value.toLowerCase()==='success';
  for(let depth=0;tree&&depth<5;depth++) {
    if(tree.kind==='array') {
      const columns=[],rows=[];
      for(const [,row] of tree.entries) {
        if(row.kind!=='object'||new Set(row.entries.map(([key])=>key)).size!==row.entries.length
            ||row.entries.some(([,value])=>value.entries))return null;
        for(const [key] of row.entries)if(!columns.includes(key))columns.push(key);
        if(columns.length>40)return null;
      }
      for(const [,row] of tree.entries.filter((_,index)=>index<200)) {
        const values=new Map(row.entries);
        rows.push(columns.map(key=>({value:!values.has(key)?'—':values.get(key).kind==='null'?null:values.get(key).value,truncated:false})));
      }
      const truncated=tree.entries.length>200;
      const comparable=success && depth===1 && !truncated && columns.length>0
        && tree.entries.every(([,row])=>row.entries.length===columns.length);
      return {columns,rows,truncated,comparable};
    }
    if(tree.kind!=='object')return null;
    const results=tree.entries.filter(([key])=>key==='result');
    if(results.length!==1)return null;
    const value=results[0][1];
    if(value.entries){tree=value;continue;}
    if(value.kind!=='string')return null;
    tree=jsonTree(value.value);
    // Native SQL tools can return a JSON string containing another encoded JSON string.
    if(!tree)try{tree=jsonTree(JSON.parse('"'+value.value+'"'));}catch{return null;}
  }
  return null;
}
