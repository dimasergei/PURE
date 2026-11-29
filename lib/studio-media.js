'use strict';
const {problem,request}=require('./studio-network');
const ORIGIN='https://openrouter.ai',ID=/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/;
async function json(path,body,ctx,max=2097152){
  const key=(ctx.env||process.env).OPENROUTER_API_KEY;if(typeof key!=='string'||!key||/\s/.test(key))throw problem('NOT_CONFIGURED','Connect OpenRouter first.',503);
  if(!path.startsWith('/api/v1/'))throw problem('INVALID_PROVIDER_PATH','Invalid media endpoint.');
  const response=await(ctx.fetchImpl||fetch)(ORIGIN+path,{method:body?'POST':'GET',redirect:'error',signal:ctx.signal,headers:{Authorization:'Bearer '+key,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const chunks=[];let size=0;
  if(!response.ok){await response.body?.cancel().catch(()=>{});throw problem(response.status===429?'FREE_CAPACITY_UNAVAILABLE':'MEDIA_PROVIDER_ERROR',response.status===429?'The image service is rate limited. Try again later.':'The image service could not complete this request.',response.status===429?429:502);}
  const reader=response.body.getReader();try{for(;;){const{value,done}=await reader.read();if(done)break;size+=value.length;if(size>max)throw problem('MEDIA_TOO_LARGE','The generated image exceeds the size limit.',413);chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw problem('MEDIA_RESPONSE','The image service returned an invalid response.',502);}
}
function quoteEndpoint(endpoint,prompt,referenceCount){
  if(!endpoint?.provider_tag||!Array.isArray(endpoint.pricing)||!endpoint.pricing.length)return null;
  const maxima=new Map();
  for(const line of endpoint.pricing){
    const price=Number(line.cost_usd);if(!Number.isFinite(price)||price<0)return null;let units;
    if(price===0)units=0;else if(line.billable==='output_image'&&line.unit==='image')units=1;
    else if(['input_image','input_reference'].includes(line.billable)&&!referenceCount)units=0;
    else if(['input_image','input_reference'].includes(line.billable)&&line.unit==='image')units=referenceCount;
    else if(line.billable==='input_text'&&line.unit==='token')units=Buffer.byteLength(prompt);else return null;
    const key=line.billable+':'+line.unit;maxima.set(key,Math.max(maxima.get(key)||0,units*price));
  }
  return [...maxima.values()].reduce((a,b)=>a+b,0);
}
async function generate({prompt,name='Generated image',reference_ids=[],aspect_ratio='1:1',background='opaque',model_id,allow_paid=false},ctx){
  if(typeof prompt!=='string'||!prompt.trim()||prompt.length>6000||reference_ids.length>3)throw problem('INVALID_IMAGE_REQUEST','Provide an image prompt and up to three reference images.');
  if(allow_paid&&ctx.run?.routing?.allow_paid!==true)throw problem('PAID_IMAGE_BLOCKED','Enable paid use for this task before generating a paid image.',403);
  const catalog=await json('/api/v1/images/models',null,ctx);if(!Array.isArray(catalog.data))throw problem('MEDIA_RESPONSE','The image catalogue is unavailable.',502);
  const candidates=catalog.data.filter(m=>ID.test(m.id||'')&&(!model_id||m.id===model_id)&&(allow_paid||m.id.endsWith(':free'))&&(!reference_ids.length||m.supported_parameters?.input_references?.max>=reference_ids.length));
  if(!candidates.length)throw problem('FREE_IMAGE_UNAVAILABLE',allow_paid?'No compatible image model is available.':'No compatible free image model is currently available. Paid image generation requires explicit paid use for this task.',409);
  candidates.sort((a,b)=>(Number(!a.id.endsWith(':free'))-Number(!b.id.endsWith(':free')))||Number(!/seedream|recraft|flux.*schnell/i.test(a.id))-Number(!/seedream|recraft|flux.*schnell/i.test(b.id))||a.id.localeCompare(b.id));
  const choices=[];
  for(const model of candidates.slice(0,12)){
    const endpoints=await json('/api/v1/images/models/'+model.id+'/endpoints',null,ctx);
    for(const endpoint of endpoints.endpoints||[]){const maximum=quoteEndpoint(endpoint,prompt,reference_ids.length),params=endpoint.supported_parameters||{};
      if(maximum===null||maximum>(allow_paid ? 0.5 : 0)||(!allow_paid&&maximum!==0)||reference_ids.length&&(params.input_references?.max||0)<reference_ids.length)continue;
      if(params.aspect_ratio?.values&&!params.aspect_ratio.values.includes(aspect_ratio))continue;
      if(background==='transparent'&&!params.background?.values?.includes('transparent'))continue;
      choices.push({model,endpoint,maximum});
    }
    if(choices.some(c=>c.maximum===0))break;
  }
  choices.sort((a,b)=>a.maximum-b.maximum);const route=choices[0];
  if(!route)throw problem('IMAGE_BUDGET_UNAVAILABLE','No image endpoint has verified pricing within the permitted budget. No image request was sent.',409);
  return generateSelected(route,{prompt,name,reference_ids,aspect_ratio,background},ctx);
}
async function generateSelected(route,{prompt,name,reference_ids,aspect_ratio,background},ctx){
  const files=ctx.files||require('./studio-files').createStudioFiles({store:ctx.store,db:ctx.db,ownerHash:ctx.actor.owner_hash});
  const prepared=reference_ids.length?await files.getContext({ids:reference_ids,maxCharacters:0}):{parts:[]};
  const refs=prepared.parts.filter(p=>p.type==='image_url').map(p=>p.image_url.url);
  if(refs.length!==reference_ids.length)throw problem('IMAGE_REFERENCE_REQUIRED','Every reference must be an uploaded image.');
  const params=route.endpoint.supported_parameters||{},payload={model:route.model.id,prompt,n:1,response_format:'b64_json',provider:{only:[route.endpoint.provider_tag],allow_fallbacks:false},...(refs.length?{input_references:refs}:{})};
  if(params.aspect_ratio)payload.aspect_ratio=aspect_ratio;if(params.background)payload.background=background;
  if(params.output_format?.values?.includes('png'))payload.output_format='png';if(params.resolution?.values?.includes('1K'))payload.resolution='1K';
  const generated=await json('/api/v1/images',payload,ctx,16777216),image=generated.data?.[0];
  if(!image)throw problem('IMAGE_EMPTY','The image service returned no image.',502);
  const mime=image.media_type||'image/png';if(!['image/png','image/jpeg','image/webp'].includes(mime))throw problem('IMAGE_FORMAT_UNSUPPORTED','The generated format cannot be stored as a raster image.',502);
  let bytes;
  if(typeof image.b64_json==='string')bytes=Buffer.from(image.b64_json,'base64');
  else if(typeof image.url==='string'){const download=await(ctx.request||request)(image.url,{signal:ctx.signal,maxBytes:12582912},ctx);if(download.status!==200)throw problem('IMAGE_DOWNLOAD_FAILED','The generated image could not be downloaded.',502);bytes=download.body;}
  else throw problem('IMAGE_EMPTY','The image service returned no downloadable image.',502);
  const reported=generated.usage?.cost;
  if(reported!==undefined&&(typeof reported!=='number'||!Number.isFinite(reported)||reported<0))throw problem('INVALID_MEDIA_COST','The image service returned invalid billing information. Review the provider request before retrying.',502);
  const cost=reported===undefined?route.maximum:reported;
  const suffix=mime==='image/jpeg'?'jpg':mime==='image/webp'?'webp':'png';
  const file=await files.createArtifact({requestId:require('./studio-tools').stableUuid('image:'+ctx.idempotency_key),name:require('./studio-artifacts').nameFor(name,suffix),mime,content:bytes,projectId:ctx.run?.project_id||null,threadId:ctx.run?.thread_id||null,runId:ctx.run_id||ctx.run?.id});
  const saved=file.file||file;
  return {content:{file:saved,model:route.model.id,cost_usd:cost,...(cost>route.maximum+1e-9?{billing_discrepancy:true,note:'The provider reported more than its quoted price. Review account billing before another generation.'}:{})},artifact_ids:[saved.id],cost_usd:cost,receipt:{model:route.model.id,file_id:saved.id,quoted_max_usd:route.maximum}};
}
module.exports={generate,quoteEndpoint,json};
