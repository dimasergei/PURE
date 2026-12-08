'use strict';
// Run data, never global prompt/persona or provider configuration.
const states=['pending','in_progress','implemented','tested','verified','blocked','completed'];
function extract(text){const rows=String(text).split(/\n+|(?<=[.!?;])\s+/).map(s=>s.replace(/^\s*(?:[-*•]|\d+[.)])\s*/,'').trim()).filter(s=>s.length>=8);if(rows.length<3||!/(implement|test|verify|deploy|build|mandatory|checklist|audit|requirements)/i.test(text))return null;return {items:rows.map((text,i)=>({id:i+1,text,state:'pending'})),receipts:{},stagnant:0};}
function update(board,a){
  const row=board.items.find(x=>x.id===a.id);if(!row)return {error:'Unknown objective'};
  const evidence=Object.hasOwn(board.receipts,a.receipt)?board.receipts[a.receipt]:null;
  if(['tested','verified','completed'].includes(a.state)&&(!evidence||!a.note?.trim()))return {
    error:'Provide an actual successful step receipt and describe what it establishes.',
    ...(!evidence?{available_receipts:Object.keys(board.receipts).filter(key=>/^tool:\d{1,9}:\d{1,2}$/.test(key)).slice(-20)}:{})
  };
  if(a.state==='blocked'&&!a.note?.trim())return {error:'Describe the specific blocker.'};
  Object.assign(row,{state:a.state,note:a.note||'',receipt:evidence?a.receipt:null});return {updated:row.id,state:row.state};
}
function steer(b,text){const m=/^remove objective (\d+)\s*$/i.exec(text.trim());if(m&&b.items.some(x=>x.id===Number(m[1]))){b.items.find(x=>x.id===Number(m[1])).withdrawn=true;}else b.items.push({id:b.items.length+1,text,state:'pending'});b.stagnant=0;}
function outstanding(b){return b.items.filter(x=>!x.withdrawn&&!['verified','completed'].includes(x.state));}
const tool={id:'objective_status',name:'objective_status',description:'Track the active Work checklist. With no arguments, inspect all items and recent evidence receipts. Never claim a test you did not run. Verified, tested and completed require an actual successful receipt for this objective and a specific note. Blockers never count as completion.',input_schema:{type:'object',properties:{id:{type:'integer',minimum:1},state:{type:'string',enum:states},receipt:{type:'string',maxLength:140},note:{type:'string',maxLength:500}},additionalProperties:false},cost_kind:'free',read_only:false,idempotent:true};module.exports={extract,update,outstanding,steer,tool};
