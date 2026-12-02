'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const cryptoPayout=require('../lib/partner-crypto-payout');
const from='0x'+'1'.repeat(40),to='0x'+'2'.repeat(40),other='0x'+'3'.repeat(40);
const tx='0x'+'a'.repeat(64),blockHash='0x'+'b'.repeat(64),finalHash='0x'+'c'.repeat(64);
const env={POLYGON_USDC_RPC_URL:'https://primary.example/rpc',POLYGON_USDC_SECONDARY_RPC_URL:'https://secondary.example/rpc'};
const at=Date.parse('2026-12-02T12:00:02Z'),hex=n=>'0x'+BigInt(n).toString(16),topic=a=>'0x'+a.slice(2).padStart(64,'0');
function fixture(){
 const log={address:cryptoPayout.TOKEN_ADDRESS,topics:[cryptoPayout.TRANSFER_TOPIC,topic(from),topic(to)],data:'0x'+(123450000n).toString(16).padStart(64,'0'),
  transactionHash:tx,blockHash,blockNumber:'0x20',logIndex:'0xa',removed:false};
 return{chain:'0x89',receipt:{transactionHash:tx,blockHash,blockNumber:'0x20',status:'0x1',logs:[log]},
  transaction:{hash:tx,blockHash,blockNumber:'0x20',chainId:'0x89'},
  finalized:{hash:finalHash,number:'0x28',timestamp:hex(at/1000+1)},
  block:{hash:blockHash,number:'0x20',timestamp:hex(at/1000),transactions:[tx]}};
}
function batch(){return{id:'11111111-1111-4111-8111-111111111111',status:'processing',method:'usdc_polygon',version:2,currency:'USD',amount_cents:12345,
 sender_address:from,destination:{address:to},chain_id:137,token_address:cryptoPayout.TOKEN_ADDRESS,processing_at:new Date(at-1000).toISOString()};}
function transport(primary,secondary=structuredClone(primary)){
 const requests=[];
 const fetchImpl=async(url,options)=>{
  const body=JSON.parse(options.body),s=url.includes('secondary')?secondary:primary;
  requests.push(body.method);assert.equal(options.method,'POST');assert.equal(options.redirect,'error');
  let result;
  if(body.method==='eth_chainId')result=s.chain;
  else if(body.method==='eth_getTransactionReceipt')result=s.receipt;
  else if(body.method==='eth_getTransactionByHash')result=s.transaction;
  else if(body.method==='eth_getBlockByNumber')result=body.params[0]==='finalized'?s.finalized:s.block;
  else throw Error('Unexpected RPC method');
  return new Response(JSON.stringify({jsonrpc:'2.0',id:1,result}),{status:200,headers:{'Content-Type':'application/json'}});
 };
 return{fetchImpl,requests};
}
async function verify(b=batch(),s=fixture(),secondary){const t=transport(s,secondary);return{proof:await cryptoPayout.verify(b,tx,{env,fetchImpl:t.fetchImpl,now:at+5000}),requests:t.requests};}
test('exact native-USDC receipt is independently finalized and never signs or sends',async()=>{
 const {proof,requests}=await verify();
 assert.equal(proof.amount_units,'123450000');assert.equal(proof.from_address,from);assert.equal(proof.to_address,to);
 assert.equal(proof.chain_id,137);assert.equal(proof.log_index,10);assert.equal(proof.block_timestamp,new Date(at).toISOString());
 assert.equal(proof.finalized_block_number,40);assert.equal(proof.verified_at,new Date(at+5000).toISOString());
 assert.equal(requests.length,10);assert.ok(requests.every(m=>/^eth_(chainId|get)/.test(m)));
});
test('same-second mining is accepted but a block in the preceding second is rejected',async()=>{
 const b=batch();b.processing_at=new Date(at+789).toISOString();await verify(b);
 b.processing_at=new Date(at+1000).toISOString();await assert.rejects(verify(b),/predates/);
});
test('each RPC must independently finalize the containing block',async()=>{
 const s=fixture(),second=structuredClone(s);second.finalized.number='0x21';
 assert.equal((await verify(batch(),s,second)).proof.finalized_block_number,33);
 second.finalized.number='0x1f';await assert.rejects(verify(batch(),s,second),/not finalized/);
});
test('wrong chain, failed, mismatched and ambiguous transfers remain unpaid',async t=>{
 const cases=[
  ['wrong chain',s=>s.chain='0x1',/not on Polygon/],
  ['failed transaction',s=>s.receipt.status='0x0',/failed/],
  ['wrong token',s=>s.receipt.logs[0].address=other,/No exact/],
  ['wrong sender',s=>s.receipt.logs[0].topics[1]=topic(other),/No exact/],
  ['wrong destination',s=>s.receipt.logs[0].topics[2]=topic(other),/No exact/],
  ['wrong amount',s=>s.receipt.logs[0].data='0x'+(123449999n).toString(16).padStart(64,'0'),/No exact/],
  ['removed event',s=>s.receipt.logs[0].removed=true,/invalid USDC/],
  ['wrong receipt transaction',s=>s.receipt.transactionHash=finalHash,/references disagree/],
  ['different transaction block',s=>s.transaction.blockHash=finalHash,/blocks disagree/],
  ['noncanonical block',s=>s.block.hash=finalHash,/canonical/],
  ['transaction absent from block',s=>s.block.transactions=[],/in its block/],
  ['wrong event block',s=>s.receipt.logs[0].blockHash=finalHash,/references disagree/],
  ['duplicate matching events',s=>s.receipt.logs.push({...s.receipt.logs[0],logIndex:'0xb'}),/multiple matching/],
  ['pending receipt',s=>s.receipt=null,/not confirmed/]
 ];
 for(const [name,change,error]of cases)await t.test(name,async()=>{const s=fixture();change(s);await assert.rejects(verify(batch(),s),error);});
});
test('independent endpoints must agree on the actual transfer event',async()=>{
 const s=fixture(),second=structuredClone(s);second.receipt.logs[0].logIndex='0xb';
 await assert.rejects(verify(batch(),s,second),/results disagree/);
});
test('prepared payouts and unsupported snapshot parameters cannot be verified',async()=>{
 for(const change of [b=>b.status='prepared',b=>b.chain_id=1,b=>b.token_address=other,b=>b.sender_address=to,b=>b.amount_cents=9999,b=>b.currency='CAD']){
  const b=batch();change(b);await assert.rejects(verify(b));
 }
});
test('verification requires two independent HTTPS endpoints and bounded responses',async()=>{
 assert.equal(cryptoPayout.configuration({POLYGON_USDC_RPC_URL:'https://same.example/one',POLYGON_USDC_SECONDARY_RPC_URL:'https://same.example/two'}).ready,false);
 assert.equal(cryptoPayout.configuration({POLYGON_USDC_RPC_URL:'http://primary.example',POLYGON_USDC_SECONDARY_RPC_URL:env.POLYGON_USDC_SECONDARY_RPC_URL}).ready,false);
 const fetchImpl=async()=>new Response('{}',{headers:{'content-length':'999999999'}});
 await assert.rejects(cryptoPayout.verify(batch(),tx,{env,fetchImpl}),/temporarily unavailable/);
});
