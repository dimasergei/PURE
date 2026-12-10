'use strict';

// Observe the result of the store's existing card requests. Never read a
// request body, log a URL, save customer identifiers or retry a request.
function observeCardRequest(fetchImpl,env,write=console.warn){
 const origin=require('./pure-gateway').gatewayOrigin(env);
 const operations=new Map(['create','status','lookup'].map(op=>[origin+'/api/payments/'+op,op]));
 let event=null;
 const request=async(url,options)=>{
  const operation=origin&&operations.get(url);
  if(!operation)return fetchImpl(url,options);
  const started=Date.now();
  event={operation,status:null,result:'connection_error'};
  try{
   const response=await fetchImpl(url,options);
   const status=response?.status;
   event.status=Number.isInteger(status)&&status>=100&&status<=599?status:null;
   event.result=response?.ok?'unconfirmed_response':'http_error';
   return response;
  }catch(e){
   if(e?.name==='TimeoutError'||e?.name==='AbortError')event.result='timeout';
   throw e;
  }finally{event.elapsed_ms=Math.max(0,Date.now()-started);}
 };
 const report=()=>{
  if(!event)return;
  try{write('[checkout] card verification incomplete',JSON.stringify(event));}catch{}
 };
 return {request,report,lookupUnavailable:()=>event?.operation==='lookup'&&[404,405].includes(event.status)};
}
async function monitorCardStart(fetchImpl,env,start,write){
 const trace=observeCardRequest(fetchImpl,env,write);
 try{
  const outcome=await start(trace.request);
  if(outcome?.state==='unknown')trace.report();
  return outcome;
 }catch(err){trace.report();throw err;}
}
module.exports={observeCardRequest,monitorCardStart};
