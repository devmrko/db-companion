// Keep the exported example independent of the DB Companion runtime.
export function exampleCaller(sql,team){
  return `// prepare(question) returns a review. To require clarification, pass a second argument:
// {prompt: "…", choices: [{id: "a", label: "…", rule: "…"}, {id: "b", label: "…", rule: "…"}]}
// Use trusted application definitions. Show the choices and call choose(id) on the user's selection.
// Show the resulting prompt and target, then run(connection, approval) after explicit consent.
// Cancel on edits. Keep connections, approvals and team conversation IDs isolated per user.
const sql=${JSON.stringify(sql)};
const team=${Boolean(team)};
const valid=text=>typeof text==="string"&&text.trim()&&!text.includes("\\0");
export function prepare(question,clarification=null){
  if(!valid(question)||question.length>16000)throw Error("Invalid question");
  let active=true;
  const cancel=()=>{active=false;};
  if(clarification===null)return review(question,cancel,()=>active);
  const {prompt,choices}=clarification;
  if(!valid(prompt)||!Array.isArray(choices)||!choices.length||
    choices.some(c=>!c||![c.id,c.label,c.rule].every(valid))||
    new Set(choices.map(c=>c.id)).size!==choices.length)throw Error("Invalid clarification");
  const options=choices.map(({id,label,rule})=>({id,label,rule}));
  let chosen=false;
  return {state:"CHOOSE",cancel,prompt,choices:options.map(c=>({...c})),choose(id){
    if(!active||chosen)throw Error("Start a new request");
    const c=options.find(v=>v.id===id);
    if(!c)throw Error("Select a listed option");
    const request=review(question+"\\n"+prompt+" "+c.label+"\\n"+c.rule,cancel,()=>active);
    chosen=true;
    return request;
  }};
}
function review(input,cancel,active){
  const prompt=team?input:"Generate SQL for this question:\\n"+input;
  if(prompt.length>16000)throw Error("Prompt too long");
  return Object.freeze({state:"REVIEW",cancel,sql,prompt,team,async run(connection,approval={}){
    if(!active()||approval.consent!==true)throw Error("One-time cost and data consent required");
    const binds=team?{human_input:prompt,conversation_id:approval.conversationId}:{question:prompt};
    if(team&&(approval.allowTeamExecution!==true||typeof binds.conversation_id!=="string"||!binds.conversation_id.trim()))
      throw Error("Team execution consent and per-user conversation ID required");
    cancel();
    return connection.execute(sql,binds);
  }});
}
`;
}
