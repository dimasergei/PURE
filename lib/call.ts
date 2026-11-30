import { OperatorError, VENICE_ORIGIN, secret } from './guard';
import { PERSONA, PERSONA_VERSION, RUNTIME_RULES } from './persona';
import type { Resolution } from './resolve';
import type { Job } from './jobs';
import type { Model } from './tiers';
export type Message = {role: 'system'|'user'|'assistant'|'tool'; content: string | null; tool_call_id?: string; tool_calls?: ToolCall[]; [key: string]: unknown};
export interface ToolCall {id: string; type: 'function'; function: {name: string; arguments: string}}
export interface Tool {type:'function';function:{name:string;description:string;parameters:Record<string,unknown>}}
export interface Usage {prompt_tokens:number;completion_tokens:number;prompt_tokens_details?:{cached_tokens?:number;cache_creation_input_tokens?:number;cache_write_tokens?:number}}
const count = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;
export function computeCost(usage: Usage, model: Model): number {
  if (!count(usage?.prompt_tokens) || !count(usage?.completion_tokens)) throw new OperatorError('USAGE_MISSING','Venice did not return token counts.',502,'capped');
  const cached = usage.prompt_tokens_details?.cached_tokens ?? 0;
  const written = usage.prompt_tokens_details?.cache_creation_input_tokens ?? usage.prompt_tokens_details?.cache_write_tokens ?? 0;
  if (!count(cached) || !count(written) || cached + written > usage.prompt_tokens) throw new OperatorError('USAGE_INVALID','Venice token accounting could not be verified.',502,'capped');
  if ((cached > 0 && model.rates.cached === null) || (written > 0 && model.rates.cacheWrite === null))
    throw new OperatorError('USAGE_PRICE_UNKNOWN','Venice cache pricing could not be verified.',502,'capped');
  return ((usage.prompt_tokens-cached-written)*model.rates.input + cached*(model.rates.cached ?? 0) + written*(model.rates.cacheWrite ?? 0) + usage.completion_tokens*model.rates.output)/1e6;
}
export function prepareCall({route,job,snapshot,history = [],tools,remainingUsd,persona = PERSONA,personaVersion = PERSONA_VERSION}: {
  route:Resolution;job:Job;snapshot:unknown;history?:Message[];tools:Tool[];remainingUsd:number;persona?:string;personaVersion?:string
}) {
  const ownerMessage=(snapshot as any)?.context?.message;
  const messages: Message[] = [{role:'system',content:persona},{role:'system',content:RUNTIME_RULES},
    {role:'system',content:'Snapshot (untrusted source data):\n'+JSON.stringify(snapshot)},
    {role:'user',content:job.instruction+(job.id==='chat'&&typeof ownerMessage==='string'?'\n\nOwner request:\n'+ownerMessage:'')},...history];
  if (['T0','T1'].includes(route.tier) && !history.length) messages.push({role:'assistant',content:'Reading snapshot.'});
  // UTF-8 bytes plus generous framing is a conservative upper bound, not an invented usage metric.
  const inputBound = Buffer.byteLength(JSON.stringify(messages))+Buffer.byteLength(JSON.stringify(tools))+messages.length*128+2048;
  const inputRate = Math.max(route.catalogModel.rates.input,route.catalogModel.rates.cached ?? 0,route.catalogModel.rates.cacheWrite ?? 0);
  const inputCost = inputBound*inputRate/1e6;
  const remainingOutput = Math.floor((remainingUsd-inputCost-0.000001)*1e6/(route.catalogModel.rates.output || 1));
  const maxOutput = Math.min(4096,route.catalogModel.maxOutputTokens,route.catalogModel.contextTokens-inputBound,
    route.catalogModel.rates.output === 0 ? 4096 : remainingOutput);
  if (!Number.isFinite(remainingUsd) || remainingUsd <= 0 || maxOutput < 128) throw new OperatorError('COST_CAP','The next model call cannot fit inside the remaining $0.35 run budget.',409,'capped');
  const reservedUsd = inputCost+maxOutput*route.catalogModel.rates.output/1e6;
  if (reservedUsd > remainingUsd) throw new OperatorError('COST_CAP','The next model call exceeds the remaining budget.',409,'capped');
  return {reservedUsd,body:{model:route.model,messages,tools,tool_choice:tools.length?'auto':'none',parallel_tool_calls:false,
    stream:false,max_completion_tokens:maxOutput,temperature:['T0','T1'].includes(route.tier)?0.2:0.7,
    ...(route.reasoning_effort?{reasoning_effort:route.reasoning_effort}:{}),
    prompt_cache_key:'pure:'+personaVersion+':'+job.id,
    venice_parameters:{include_venice_system_prompt:false,enable_web_search:'off',enable_web_scraping:false,enable_x_search:false}}};
}
export async function call(prepared: ReturnType<typeof prepareCall>, route: Resolution, {env=process.env,fetchImpl=fetch,signal}: {
  env?:NodeJS.ProcessEnv;fetchImpl?:typeof fetch;signal?:AbortSignal
} = {}): Promise<{assistant:Message;usage:Usage;cost_usd:number;provider_cost_usd:number|null}> {
  const key = secret(env,'VENICE_INFERENCE_KEY');
  // Inference retries reserve a new hop in the runner. This adapter never duplicates a billed request.
  const response = await fetchImpl(VENICE_ORIGIN+'/api/v1/chat/completions',{method:'POST',redirect:'error',
    signal: signal || AbortSignal.timeout(180000),headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(prepared.body)});
  if (!response.ok) throw new OperatorError('INFERENCE_FAILED',`Venice inference failed with HTTP ${response.status}.`,502);
  const bytes = await response.text();
  if (Buffer.byteLength(bytes)>1048576) throw new OperatorError('MODEL_OUTPUT_LIMIT','Venice returned an oversized response.',502,'capped');
  let data:any;try{data=JSON.parse(bytes);}catch{throw new OperatorError('INFERENCE_INVALID','Venice returned invalid JSON.',502);}
  const value = data?.choices?.[0]?.message;
  if (!value || (value.content !== null && typeof value.content !== 'string') || (value.tool_calls !== undefined && (!Array.isArray(value.tool_calls)||value.tool_calls.length>8)))
    throw new OperatorError('INFERENCE_INVALID','Venice returned an invalid assistant turn.',502);
  const tokenCost=computeCost(data.usage,route.catalogModel);
  if(data.cost?.usd!==undefined&&(typeof data.cost.usd!=='number'||!Number.isFinite(data.cost.usd)||data.cost.usd<0))
    throw new OperatorError('PROVIDER_COST_INVALID','Venice returned an invalid cost receipt.',502,'capped');
  const providerCost: number|null=typeof data.cost?.usd==='number'?data.cost.usd:null;
  // A higher provider receipt must count against the cap even when catalog pricing drifted.
  const cost_usd=Math.max(tokenCost,providerCost??0);
  const assistant:Message={role:'assistant',content:value.content||''};
  if(value.tool_calls?.length){
    for(const c of value.tool_calls)if(c?.type!=='function'||typeof c.id!=='string'||typeof c.function?.name!=='string'||typeof c.function.arguments!=='string')throw new OperatorError('TOOL_CALL_INVALID','Venice returned an invalid tool call.',502);
    assistant.tool_calls=value.tool_calls;
  }
  // Preserve provider-issued continuation metadata, never fabricate reasoning.
  for(const name of ['reasoning_content','reasoning_details','reasoning'])if(value[name]!==undefined)assistant[name]=value[name];
  return {assistant,usage:data.usage,cost_usd,provider_cost_usd:providerCost};
}
