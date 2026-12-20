// node summarize.mjs < example.json > summary.json
// Use the independently expected subject. Only explicit access denials use 401/403.
// Set http=0 for tool, transport or authentication flow failures.
import {readFileSync} from 'node:fs';
function aggregate({id,subject,http,rows}){
  const error={id,status:'ERROR'};
  if(!Array.isArray(rows))return error;
  if([401,403].includes(http)&&rows.length===0)return {id,status:'DENIED',http};
  if(http!==200)return error;
  const orders=new Set(),result={id,status:'RETURNED',uls:0,chw:0,other:0,masked:0,total:null,
    identityMatch:!!(rows.length&&typeof subject==='string'&&subject.trim()),uniqueOrders:true};
  for(const {order_id:key,plant_code:plant,estimated_loss_krw:value,end_user:user} of rows){
    result.identityMatch&&=user===subject;
    result.uniqueOrders&&=typeof key==='string'&&!!key.trim()&&!orders.has(key);
    orders.add(key);
    result[plant==='ULS'?'uls':plant==='CHW'?'chw':'other']++;
    if(value===null)result.masked++;
    else if(Number.isSafeInteger(value)&&value>=0)result.total=(result.total??0)+value;
    else return error;
  }
  return result;
}
try{
  const {source,route,tool,checkedAt,checks}=JSON.parse(readFileSync(0,'utf8'));
  console.log(JSON.stringify({version:1,source,route,tool,checkedAt,results:checks.map(aggregate)}));
}catch{console.error('Invalid input. See example.json.');process.exitCode=1;}
