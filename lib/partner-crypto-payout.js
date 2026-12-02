'use strict';
// Receipt verification only. The owner signs and sends payouts outside PURE.
const {getAddress,id:eventId}=require('ethers');
const {CHAIN_ID,TOKEN}=require('./polygon-usdc');
const HASH=/^0x[a-f0-9]{64}$/i,TOPIC_ADDRESS=/^0x0{24}[a-f0-9]{40}$/i;
const TRANSFER_TOPIC=eventId('Transfer(address,address,uint256)').toLowerCase();
const TOKEN_ADDRESS=TOKEN.toLowerCase(),ZERO_ADDRESS='0x'+'0'.repeat(40);
function failure(status,message){throw Object.assign(new Error(message),{status,expose:true});}
function address(value,label='wallet address'){
 if(typeof value!=='string'||value.length!==42)failure(400,'Enter a valid '+label+'.');
 let normalized;try{normalized=getAddress(value).toLowerCase();}catch{failure(400,'Enter a valid '+label+'.');}
 if(normalized===ZERO_ADDRESS||normalized===TOKEN_ADDRESS)failure(400,'Enter a valid '+label+'.');return normalized;
}
function rpcUrl(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.hash?u.href:null;}catch{return null;}}
function configuration(env=process.env){
 const primary=rpcUrl(env.POLYGON_USDC_RPC_URL),secondary=rpcUrl(env.POLYGON_USDC_SECONDARY_RPC_URL);
 const host=value=>new URL(value).hostname.replace(/\.$/,'').toLowerCase();
 return{ready:!!(primary&&secondary&&host(primary)!==host(secondary)),primary,secondary};
}
function availability(env=process.env){const ready=configuration(env).ready;return{crypto_payout_available:ready,crypto_payout_error:ready?null:'USDC payout verification is temporarily unavailable.'};}
function requireAvailable(env=process.env){const c=configuration(env);if(!c.ready)failure(503,'USDC payout verification is temporarily unavailable. No payout has been sent by PURE.');return c;}
async function rpc(url,method,params,fetchImpl){
 const unavailable='Polygon verification is temporarily unavailable. Keep this payout processing and retry verification; do not send it again.';
 let response,data;
 try{
  response=await fetchImpl(url,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(10000)});
  const limit=method==='eth_getBlockByNumber'?1048576:262144,declared=response.headers?.get('content-length');
  if(declared&&(!/^\d+$/.test(declared)||Number(declared)>limit))throw Error('Response limit');
  const reader=response.body?.getReader();if(!reader)throw Error('Unbounded response');const chunks=[];let length=0;
  try{for(;;){const part=await reader.read();if(part.done)break;length+=part.value.byteLength;if(length>limit)throw Error('Response limit');chunks.push(Buffer.from(part.value));}}
  finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  data=JSON.parse(Buffer.concat(chunks,length).toString('utf8'));
 }catch{failure(503,unavailable);}
 if(!response.ok||data?.jsonrpc!=='2.0'||data.id!==1||data.error||!Object.hasOwn(data,'result'))failure(503,unavailable);return data.result;
}
function quantity(v){if(typeof v!=='string'||!/^0x[0-9a-f]+$/i.test(v)||v.length>66)failure(503,'Polygon returned an invalid transaction proof.');return BigInt(v);}
function safeQuantity(v){const n=quantity(v);if(n>BigInt(Number.MAX_SAFE_INTEGER))failure(503,'Polygon returned an invalid block reference.');return Number(n);}
function hash(v){if(typeof v!=='string'||!HASH.test(v))failure(503,'Polygon returned an invalid transaction proof.');return v.toLowerCase();}
function expectedBatch(batch){
 if(!batch||batch.method!=='usdc_polygon'||batch.status!=='processing')failure(409,'Start this USDC payout before verifying its transfer.');
 if(batch.currency!=='USD'||batch.chain_id!==CHAIN_ID||String(batch.token_address).toLowerCase()!==TOKEN_ADDRESS)failure(409,'This payout does not match native USDC on Polygon.');
 if(!Number.isSafeInteger(batch.amount_cents)||batch.amount_cents<10000)failure(409,'The saved payout amount is invalid.');
 const started=Date.parse(batch.processing_at);if(!Number.isFinite(started))failure(409,'This payout has no verified processing start.');
 const from=address(batch.sender_address,'sending wallet address'),to=address(batch.destination?.address,'recipient wallet address');
 if(from===to)failure(409,'The sending and recipient wallet addresses must differ.');return{from,to,started,amount:BigInt(batch.amount_cents)*10000n};
}
async function proofAt(url,txHash,expected,fetchImpl,now){
 const [chain,receipt,transaction,finalized]=await Promise.all([
  rpc(url,'eth_chainId',[],fetchImpl),rpc(url,'eth_getTransactionReceipt',[txHash],fetchImpl),
  rpc(url,'eth_getTransactionByHash',[txHash],fetchImpl),rpc(url,'eth_getBlockByNumber',['finalized',false],fetchImpl)
 ]);
 if(quantity(chain)!==BigInt(CHAIN_ID))failure(503,'The payout verification endpoint is not on Polygon.');
 if(!receipt||!transaction||!receipt.blockHash||!transaction.blockHash)failure(409,'This transfer is not confirmed yet. Keep this payout processing and retry verification; do not send it again.');
 if(hash(receipt.transactionHash)!==txHash||hash(transaction.hash)!==txHash)failure(503,'Polygon transaction references disagree.');
 if(quantity(receipt.status)!==1n)failure(409,'This transaction failed on Polygon and cannot complete the payout.');
 const blockNumber=safeQuantity(receipt.blockNumber),blockHash=hash(receipt.blockHash);
 if(hash(transaction.blockHash)!==blockHash||safeQuantity(transaction.blockNumber)!==blockNumber)failure(503,'Polygon transaction and receipt blocks disagree.');
 if(transaction.chainId!=null&&quantity(transaction.chainId)!==BigInt(CHAIN_ID))failure(409,'This transaction is not on Polygon.');
 if(!finalized||!HASH.test(finalized.hash||''))failure(503,'Polygon finality is temporarily unavailable.');
 const finalizedNumber=safeQuantity(finalized.number);
 if(finalizedNumber<blockNumber)failure(409,'This transfer is not finalized yet. Keep this payout processing and retry verification; do not send it again.');
 const block=await rpc(url,'eth_getBlockByNumber',[receipt.blockNumber,false],fetchImpl);
 if(!block||hash(block.hash)!==blockHash||safeQuantity(block.number)!==blockNumber)failure(409,'The transfer is not in the canonical Polygon block. Retry verification without sending again.');
 if(!Array.isArray(block.transactions)||!block.transactions.some(v=>typeof v==='string'&&v.toLowerCase()===txHash))failure(503,'Polygon did not confirm this transaction in its block.');
 const timestamp=safeQuantity(block.timestamp)*1000;
 if(!Number.isSafeInteger(timestamp)||timestamp>now+60000)failure(503,'Polygon returned an invalid transfer time.');
 if(timestamp<Math.floor(expected.started/1000)*1000)failure(409,'This transfer predates the payout processing step and cannot be used.');
 if(!Array.isArray(receipt.logs)||receipt.logs.length>2000)failure(503,'Polygon returned an invalid transfer receipt.');
 const matches=[];
 for(const log of receipt.logs){
  if(String(log.address).toLowerCase()!==TOKEN_ADDRESS||log.topics?.[0]?.toLowerCase()!==TRANSFER_TOPIC)continue;
  if(log.removed===true||!Array.isArray(log.topics)||log.topics.length!==3||!TOPIC_ADDRESS.test(log.topics[1])||!TOPIC_ADDRESS.test(log.topics[2])||!HASH.test(log.data||''))failure(503,'Polygon returned an invalid USDC transfer event.');
  const from='0x'+log.topics[1].slice(-40).toLowerCase(),to='0x'+log.topics[2].slice(-40).toLowerCase();
  if(from!==expected.from||to!==expected.to||quantity(log.data)!==expected.amount)continue;
  if(hash(log.transactionHash)!==txHash||hash(log.blockHash)!==blockHash||safeQuantity(log.blockNumber)!==blockNumber)failure(503,'Polygon transfer event references disagree.');
  matches.push(safeQuantity(log.logIndex));
 }
 if(matches.length!==1)failure(409,matches.length?'This transaction contains multiple matching transfers. Resolve the payout before recording it.':'No exact native USDC transfer matches the saved sending wallet, recipient, and payout amount.');
 return{type:'usdc_polygon_transfer',chain_id:CHAIN_ID,token_address:TOKEN_ADDRESS,tx_hash:txHash,log_index:matches[0],from_address:expected.from,to_address:expected.to,
  amount_units:expected.amount.toString(),block_number:blockNumber,block_hash:blockHash,block_timestamp:new Date(timestamp).toISOString(),finalized_block_number:finalizedNumber};
}
async function verify(batch,txHash,{env=process.env,fetchImpl=fetch,now=Date.now()}={}){
 if(typeof txHash!=='string'||!HASH.test(txHash))failure(400,'Enter the Polygon transaction hash.');
 const config=requireAvailable(env),expected=expectedBatch(batch),normalized=txHash.toLowerCase();
 const proofs=await Promise.all([config.primary,config.secondary].map(url=>proofAt(url,normalized,expected,fetchImpl,now)));
 const comparable=proof=>{const {finalized_block_number,...rest}=proof;return JSON.stringify(rest);};
 if(comparable(proofs[0])!==comparable(proofs[1]))failure(503,'Independent Polygon verification results disagree. Keep the payout processing and retry verification without sending again.');
 return{...proofs[0],finalized_block_number:Math.min(...proofs.map(p=>p.finalized_block_number)),verified_at:new Date(now).toISOString()};
}
module.exports={verify,address,availability,configuration,requireAvailable,failure,CHAIN_ID,TOKEN_ADDRESS,TRANSFER_TOPIC};
