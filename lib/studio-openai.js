'use strict';

// Server-only direct OpenAI Responses API integration. No key, raw error body,
// or native reasoning item is exposed to the browser. Catalog entries must be
// both listed by the authenticated account and in the reviewed pricing table.
// https://developers.openai.com/api/docs/models/all
// https://developers.openai.com/api/docs/guides/reasoning
const base = require('./studio-provider');
const ORIGIN = 'https://api.openai.com';
const PREFIX = 'openai/';
// Reviewed provider capabilities, not inferred from a model's name.
// https://developers.openai.com/api/docs/models
// https://developers.openai.com/api/docs/models/gpt-5.5
const FRONTIER_EFFORTS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
// Standard global prices in USD/million tokens. Conservative bounds include
// long-context and cache-write rates. No speculative or unpriced models.
const PROFILES = Object.freeze({
  'gpt-6-luna': { name: 'GPT-6 Luna', context: 1050000, input: .10, output: .50, cache: .01, boundInput: .50, boundOutput: .75, effort: 'low', efforts: ['none', ...FRONTIER_EFFORTS], code: false },
  'gpt-6.1-terra': { name: 'GPT-6.1 Terra', context: 1050000, input: 1, output: 5, cache: .05, boundInput: 5, boundOutput: 7.5, effort: 'low', efforts: ['none', ...FRONTIER_EFFORTS], code: false },
  'gpt-6.2-sol': { name: 'GPT-6.2 Sol', context: 1050000, input: 2, output: 10, cache: .10, boundInput: 10, boundOutput: 15, effort: 'low', efforts: FRONTIER_EFFORTS, code: true },
  'gpt-6.2-astra': { name: 'GPT-6.2 Astra', context: 1050000, input: 8, output: 40, cache: .40, boundInput: 40, boundOutput: 60, effort: 'low', efforts: FRONTIER_EFFORTS, code: true },
  'gpt-5.5': { name: 'GPT-5.5', context: 1050000, input: 5, output: 30, cache: .50, boundInput: 25, boundOutput: 45, effort: 'low', efforts: ['none', 'low', 'medium', 'high', 'xhigh'], code: true },
  'gpt-4.1-mini': { name: 'GPT-4.1 mini (legacy)', context: 1047576, input: .40, output: 1.60, cache: .10, boundInput: .40, boundOutput: 1.60, effort: null, code: false },
  'gpt-5-mini': { name: 'GPT-5 mini (legacy)', context: 400000, input: .25, output: 2, cache: .025, boundInput: .25, boundOutput: 2, effort: 'low', efforts: ['low', 'medium', 'high'], code: false }
});
const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
const validId = x => typeof x === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(x);
const validName = x => typeof x === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(x);
const fail = (...args) => base.error(...args);
function key(env = process.env) {
  const k = typeof env.OPENAI_API_KEY === 'string' ? env.OPENAI_API_KEY.trim() : '';
  return k && k.length <= 4096 && !/\s/.test(k) ? k : '';
}
function profile(modelId) {
  const id = typeof modelId === 'string' && modelId.startsWith(PREFIX) ? modelId.slice(PREFIX.length) : '';
  return own(PROFILES,id) ? { id, ...PROFILES[id] } : null;
}
function modelRecord(id) {
  const p = own(PROFILES,id) ? PROFILES[id] : null;
  if (!p) return null;
  const unit = n => n / 1000000;
  return { id: PREFIX+id, provider: 'openai', name: p.name, context_length:p.context,
    architecture:{input_modalities:['text','image'],output_modalities:['text']},
    supported_parameters:['tools','tool_choice','parallel_tool_calls','max_output_tokens',...(p.effort ? ['reasoning','reasoning_effort'] : [])],
    ...(p.effort ? {reasoning_effort_options:[...p.efforts]} : {}),
    pricing:{prompt:unit(p.input),completion:unit(p.output),input_cache_read:unit(p.cache)},
    pricing_bounds:{prompt:unit(p.boundInput),completion:unit(p.boundOutput)},
    free:false,dynamic:false,optimized_for_code:p.code,top_provider:{max_completion_tokens:8192} };
}
function providerError(status, type='') {
  if (type === 'insufficient_quota' || type === 'billing_hard_limit_reached' || status === 402) return new base.StudioError(402,'PROVIDER_CREDITS','OpenAI reports insufficient API credit or an account spending limit.');
  if (status === 401) return new base.StudioError(401,'PROVIDER_AUTH','OpenAI did not accept the configured API key.');
  if (status === 403) return new base.StudioError(403,'PROVIDER_ACCESS','The OpenAI key or project does not permit this request.');
  if (status === 404) return new base.StudioError(404,'MODEL_UNAVAILABLE','The OpenAI model is not available to this project.');
  if (status === 429) return new base.StudioError(429,'PROVIDER_RATE_LIMITED','OpenAI is rate limited. Check the account rate limits before retrying.',true);
  if (type === 'context_length_exceeded') return new base.StudioError(400,'CONTEXT_TOO_LARGE','The selected OpenAI model cannot fit the supplied context.');
  if (status === 400 || status === 422) return new base.StudioError(status,'MODEL_REQUEST_REJECTED','OpenAI rejected the model request. Check the selected model and task parameters.');
  return new base.StudioError(502,'PROVIDER_UNAVAILABLE','OpenAI could not complete the request. Saved progress has been retained.',true);
}
async function readJson(response, limit=2097152) {
  const reader=response.body?.getReader(); if(!reader) fail(502,'PROVIDER_RESPONSE','OpenAI returned an unreadable response.');
  const chunks=[]; let bytes=0;
  try {
    for(;;){const part=await reader.read();if(part.done)break; bytes+=part.value.byteLength;if(bytes>limit)fail(502,'PROVIDER_RESPONSE','OpenAI returned an oversized response.');chunks.push(Buffer.from(part.value));}
    try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{fail(502,'PROVIDER_RESPONSE','OpenAI returned invalid JSON.');}
  } finally {await reader.cancel().catch(()=>{});}
}
async function rejectResponse(response) {
  let type='';try{const v=await readJson(response,16384);type=typeof v?.error?.code==='string'?v.error.code:'';}catch{}
  throw providerError(response.status,type);
}
async function catalog(deps={},signal) {
  const token=key(deps.env||process.env);
  if(!token)fail(503,'NOT_CONFIGURED','Add the OpenAI server API key.');
  const controller=new AbortController(), abort=()=>controller.abort();
  signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
  const timer=setTimeout(abort,10000);timer.unref?.();
  try {
    const response=await (deps.fetchImpl||fetch)(ORIGIN+'/v1/models',{method:'GET',redirect:'error',signal:controller.signal,headers:{Authorization:'Bearer '+token,Accept:'application/json'}});
    if(!response.ok)await rejectResponse(response);
    const value=await readJson(response);
    if(!Array.isArray(value?.data)||value.data.length>10000)fail(502,'PROVIDER_RESPONSE','OpenAI returned an invalid model catalogue.');
    return [...new Set(value.data.map(row=>row?.id))].filter(id=>typeof id==='string'&&own(PROFILES,id)).map(modelRecord);
  } catch(e){if(e?.studioSafe)throw e;if(signal?.aborted)fail(499,'STOPPED','The task was stopped.');throw providerError(502);}
  finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
function nativeItems(message, callIds) {
  const rows=message?.openai_items;
  if(!Array.isArray(rows)||rows.length>40||Buffer.byteLength(JSON.stringify(rows))>128000)return null;
  const ids=rows.filter(x=>x.type==='function_call').map(x=>x.call_id);
  if(ids.length!==callIds.length||ids.some((id,i)=>id!==callIds[i]))return null;
  // Only items generated by this adapter are stored, but validate again before replay.
  if(rows.some(x=>!x||!['reasoning','message','function_call'].includes(x.type)))return null;
  return rows;
}
function wireInput(messages, modelId) {
  // Shared pruning drops incomplete historical tool batches, so a provider
  // change never replays an unfinished or previously executed external action.
  const cleaned=base.wireMessages(messages,'');
  const input=[], ids=new Map();
  for(const m of cleaned){
    if(m.role==='tool'){
      const callId=ids.get(m.tool_call_id);
      if(callId)input.push({type:'function_call_output',call_id:callId,output:m.content||''});
      continue;
    }
    const calls=m.role==='assistant'?(m.tool_calls||[]):[];
    const previous=calls.length&&messages.find(x=>x.role==='assistant'&&x.provider==='openai'&&x.model===modelId&&x.tool_calls?.[0]?.id===calls[0].id);
    const replay=previous&&nativeItems(previous,calls.map(x=>x.id));
    if(replay){input.push(...replay);for(const c of calls)ids.set(c.id,c.id);continue;}
    let content=m.content;
    if(Array.isArray(content))content=content.map(part=>{
      if(part.type==='text')return {type:'input_text',text:part.text};
      if(part.type==='image_url'&&m.role==='user')return {type:'input_image',image_url:part.image_url.url,detail:part.image_url.detail||'auto'};
      fail(400,'PROVIDER_PARAMETER_MISMATCH','This file type must be extracted before sending it to OpenAI.');
    });
    if(content&&(typeof content==='string'?content.trim():content.length))input.push({role:m.role==='system'?'developer':m.role,content});
    for(const c of calls){
      const callId=validId(c.id)?c.id:'call_'+require('node:crypto').createHash('sha256').update(c.id).digest('hex').slice(0,40);
      ids.set(c.id,callId);input.push({type:'function_call',call_id:callId,name:c.function.name,arguments:c.function.arguments});
    }
  }
  return input;
}
function requestBody({route,messages,tools=[]}) {
  const p=profile(route.model_id);
  if(!p||route.provider!=='openai'||route.cost_kind!=='paid'||route.policy?.allow_paid!==true||(route.policy.budget_usd!=null&&(!Number.isFinite(route.policy.budget_usd)||route.policy.budget_usd<=0)))fail(403,'PAID_MODEL_BLOCKED','Explicit OpenAI credit approval and a supported model are required.');
  const body={model:p.id,input:wireInput(messages,route.model_id),stream:true,store:false,service_tier:'default',max_output_tokens:route.max_tokens};
  if(route.policy.reasoning_effort && !p.efforts?.includes(route.policy.reasoning_effort))fail(400,'PROVIDER_PARAMETER_MISMATCH','This model does not support the selected reasoning level.');
  if(p.effort){body.reasoning={effort:route.policy.reasoning_effort||p.effort};body.include=['reasoning.encrypted_content'];}
  if(tools.length){body.tools=tools.map(t=>({type:'function',name:t.function.name,description:t.function.description,parameters:t.function.parameters,strict:false}));body.tool_choice='auto';body.parallel_tool_calls=false;}
  return body;
}
function outputResult(response, route) {
  if(response?.status!=='completed'||!Array.isArray(response.output)||response.output.length>40)fail(502,'PROVIDER_RESPONSE','OpenAI did not return a completed response.');
  const p=profile(route.model_id), usage=response.usage||{}, totals={};
  for(const [source,target] of [['input_tokens','prompt_tokens'],['output_tokens','completion_tokens'],['total_tokens','total_tokens']]){
    if(Number.isSafeInteger(usage[source])&&usage[source]>=0)totals[target]=usage[source];
  }
  // Upper-bound accounting, not a claim about OpenAI's actual credit balance.
  if(Number.isSafeInteger(totals.prompt_tokens)&&Number.isSafeInteger(totals.completion_tokens))totals.cost=Math.ceil(totals.prompt_tokens*p.boundInput+totals.completion_tokens*p.boundOutput)/1000000;
  const calls=[],items=[],texts=[],seen=new Set();
  for(const row of response.output){
    if(!row||typeof row!=='object')fail(502,'PROVIDER_RESPONSE','OpenAI returned an invalid output item.');
    if(row.type==='reasoning'){
      if(validId(row.id)&&typeof row.encrypted_content==='string'&&row.encrypted_content.length<=128000)items.push({type:'reasoning',id:row.id,summary:[],encrypted_content:row.encrypted_content});
      continue;
    }
    if(row.type==='message'&&row.role==='assistant'&&Array.isArray(row.content)){
      const parts=[];
      for(const part of row.content){
        if(part.type==='output_text'&&typeof part.text==='string'){texts.push(part.text);parts.push({type:'output_text',text:part.text,annotations:[]});}
        else if(part.type==='refusal'&&typeof part.refusal==='string'){texts.push(part.refusal);parts.push({type:'refusal',refusal:part.refusal});}
        else fail(502,'PROVIDER_RESPONSE','OpenAI returned an unsupported message item.');
      }
      if(parts.length)items.push({type:'message',role:'assistant',...(validId(row.id)?{id:row.id}:{}),status:'completed',content:parts});
      continue;
    }
    if(row.type==='function_call'){
      if(!validId(row.call_id)||seen.has(row.call_id)||!validName(row.name)||typeof row.arguments!=='string'||Buffer.byteLength(row.arguments)>32768||calls.length>=16)fail(502,'INVALID_TOOL_CALL','OpenAI returned an invalid tool request.');
      try{const args=JSON.parse(row.arguments);if(!args||typeof args!=='object'||Array.isArray(args))throw new Error();}catch{fail(502,'INVALID_TOOL_CALL','OpenAI returned incomplete tool arguments.');}
      seen.add(row.call_id);calls.push({id:row.call_id,type:'function',function:{name:row.name,arguments:row.arguments}});
      items.push({type:'function_call',...(validId(row.id)?{id:row.id}:{}),call_id:row.call_id,name:row.name,arguments:row.arguments,status:'completed'});
      continue;
    }
    fail(502,'PROVIDER_RESPONSE','OpenAI returned an unsupported output item.');
  }
  const content=texts.join('').replace(/\u0000/g,'\ufffd');
  if(Buffer.byteLength(content)>64000||calls.length&&Buffer.byteLength(JSON.stringify(items))>128000)fail(409,'OUTPUT_LIMIT','The OpenAI response exceeded the saved task size limit.',true);
  if(!content.trim()&&!calls.length)fail(502,'EMPTY_RESPONSE','OpenAI returned no answer or tool request.');
  return {assistant:{role:'assistant',provider:'openai',model:route.model_id,content:content||null,...(calls.length?{tool_calls:calls,openai_items:items}:{})},
    usage:totals,generation_id:validId(response.id)?response.id:null,actual_model:route.model_id,finish_reason:calls.length?'tool_calls':'stop'};
}
async function consume(response,route,{signal,onEvent=async()=>{}}={}) {
  if(!response.body?.getReader||!/text\/event-stream/i.test(response.headers?.get('content-type')||''))fail(502,'PROVIDER_RESPONSE','OpenAI did not return a valid stream.');
  const reader=response.body.getReader(), decoder=new TextDecoder('utf8',{fatal:true});
  let pending='',partial='',generation=null,result=null,received=0;
  const cancel=()=>void reader.cancel().catch(()=>{});signal?.addEventListener('abort',cancel,{once:true});
  async function dispatch(block){
    const raw=block.split(/\r?\n/).filter(l=>l.startsWith('data:')).map(l=>l.slice(5).replace(/^ /,'')).join('\n');
    if(!raw||raw==='[DONE]')return;
    let e;try{e=JSON.parse(raw);}catch{fail(502,'PROVIDER_RESPONSE','OpenAI returned an invalid stream event.');}
    if(validId(e.response?.id))generation=e.response.id;
    if(e.type==='response.output_text.delta'||e.type==='response.refusal.delta'){
      if(typeof e.delta!=='string')fail(502,'PROVIDER_RESPONSE','OpenAI returned an invalid text event.');
      const part=e.delta.replace(/\u0000/g,'\ufffd');if(Buffer.byteLength(partial+part)>64000)fail(409,'OUTPUT_LIMIT','The response reached the Studio size limit.',true);
      partial+=part;await onEvent({type:'text_delta',text:part});
    }
    if(e.type==='response.completed'){
      result=outputResult(e.response,route);
      const full=result.assistant.content||'';
      if(!full.startsWith(partial))fail(502,'PROVIDER_RESPONSE','OpenAI returned inconsistent final text.');
      if(full.length>partial.length){await onEvent({type:'text_delta',text:full.slice(partial.length)});partial=full;}
    }else if(e.type==='response.incomplete')fail(409,'OUTPUT_LIMIT','OpenAI returned an incomplete response. Saved partial text is available.',true);
    else if(e.type==='response.failed'||e.type==='error')throw providerError(502,typeof e.response?.error?.code==='string'?e.response.error.code:typeof e.code==='string'?e.code:'');
  }
  try{
    for(;;){
      if(signal?.aborted)fail(499,'STOPPED','The task was stopped.');
      const {done,value}=await reader.read();if(signal?.aborted)fail(499,'STOPPED','The task was stopped.');
      if(done){pending+=decoder.decode();if(pending.trim())await dispatch(pending);break;}
      received+=value.byteLength;if(received>4194304)fail(502,'PROVIDER_RESPONSE','OpenAI returned an oversized stream.');
      pending+=decoder.decode(value,{stream:true});let match;
      while((match=/\r?\n\r?\n/.exec(pending))){const block=pending.slice(0,match.index);pending=pending.slice(match.index+match[0].length);await dispatch(block);if(result)return result;}
      if(pending.length>1048576)fail(502,'PROVIDER_RESPONSE','OpenAI returned an oversized stream event.');
    }
    if(!result)fail(502,'STREAM_INTERRUPTED','OpenAI disconnected before completing its response.',true);
    return result;
  }catch(e){if(!e?.studioSafe)e=providerError(502);Object.assign(e,{partial_text:partial,generation_id:generation,usage:{}});throw e;}
  finally{signal?.removeEventListener('abort',cancel);await reader.cancel().catch(()=>{});}
}
async function streamTurn(args,deps={}) {
  const token=key(deps.env||process.env);
  if(!token)fail(503,'NOT_CONFIGURED','Add the OpenAI server API key.');
  const body=requestBody(args);
  // Do not auto-retry an inference request: an interrupted POST might be billed.
  try{
    const response=await (deps.fetchImpl||fetch)(ORIGIN+'/v1/responses',{method:'POST',redirect:'error',signal:args.signal,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'text/event-stream'},body:JSON.stringify(body)});
    if(!response.ok)await rejectResponse(response);
    return await consume(response,args.route,args);
  }catch(e){if(e?.studioSafe)throw e;if(args.signal?.aborted)fail(499,'STOPPED','The task was stopped.');throw providerError(502);}
}
module.exports={key,catalog,profile,modelRecord,requestBody,wireInput,outputResult,consume,streamTurn};
