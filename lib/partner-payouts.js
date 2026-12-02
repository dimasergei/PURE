'use strict';
const cryptoPayout=require('./partner-crypto-payout');
const {failure}=cryptoPayout;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const BATCH_FIELDS='id,partner_id,status,version,method,amount_cents,currency,destination,sender_address,token_address,chain_id,processing_at,proof,reference';
function checked(result){
 if(result.error){
  const code=result.error.code;
  if(code==='P0002')failure(404,'This payout or partner is no longer available.');
  if(['22023','P0001','PT409','40001','23505','23514'].includes(code)){
   const message=typeof result.error.message==='string'?result.error.message:'';
   const safe=/^[A-Za-z][A-Za-z0-9 .,;:'()\/-]{3,220}$/.test(message)&&!message.includes('constraint')?message:'The payout details or balance changed. Refresh and review the payout.';
   failure(code==='22023'?400:409,safe);
  }
  failure(503,'Payout records are temporarily unavailable. Refresh before attempting another payout.');
 }
 return result.data;
}
function identifier(value){if(typeof value!=='string'||!UUID.test(value))failure(400,'Choose a valid payout.');return value;}
function version(value){if(!Number.isSafeInteger(value)||value<0)failure(400,'Refresh this payout before continuing.');return value;}
function method(value){if(!['bank','usdc_polygon'].includes(value))failure(400,'Choose bank transfer or native USDC on Polygon.');return value;}
async function overview(db,partner){const data=checked(await db.rpc('commerce_partner_payout_overview',{p_partner:partner}));return{preference:data?.preference||null,batches:Array.isArray(data?.batches)?data.batches:[]};}
async function savePreference(db,partner,body,termsVersion){
 const selected=method(body.method);
 if(body.accepted!==true||body.authorized!==true||body.terms_version!==termsVersion)failure(400,'Review and accept the current payout terms.');
 let recipient=null;
 if(selected==='usdc_polygon'){
  recipient=cryptoPayout.address(body.address,'Polygon wallet address');
  if(recipient!==cryptoPayout.address(body.confirm_address,'confirmation wallet address'))failure(400,'The wallet addresses must match.');
 }
 const preference=checked(await db.rpc('commerce_partner_save_payout_preference',{p_partner:partner,p_method:selected,p_address:recipient,p_terms_version:termsVersion,p_authorized:true}));
 return{payout_preference:preference};
}
async function loadBatch(db,id){const batch=checked(await db.from('commerce_partner_payout_batches').select(BATCH_FIELDS).eq('id',identifier(id)).maybeSingle());if(!batch)failure(404,'This payout no longer exists.');return batch;}
function reference(value){const text=typeof value==='string'?value.trim():'';if(text.length<8||text.length>180||/[\x00-\x1f\x7f]/.test(text))failure(400,'Enter the completed bank transfer reference (8–180 characters).');return text;}
async function complete(db,body,proof,ref,actor){
 const payout=checked(await db.rpc('commerce_complete_partner_payout',{p_id:identifier(body.id),p_version:version(body.version),p_reference:ref,p_proof:proof,p_actor:actor}));
 return{payout};
}
async function adminAction(db,body,{env=process.env,fetchImpl=fetch,actor='admin-payout:owner'}={}){
 const action=body.action;
 if(action==='record_payout')failure(409,'Refresh the page and prepare a payout before recording an external payment.');
 if(action==='prepare_payout'){
  const selected=method(body.method);let sender=null;
  if(selected==='usdc_polygon'){cryptoPayout.requireAvailable(env);sender=cryptoPayout.address(body.sender_address,'sending wallet address');}
  return{payout:checked(await db.rpc('commerce_prepare_partner_payout',{p_id:identifier(body.id),p_partner:identifier(body.partner_id),p_method:selected,p_sender_address:sender}))};
 }
 if(action==='read_payout_bank'){
  if(body.payout_purpose!==true)failure(400,'Confirm that these bank details are needed for this payout.');
  const saved=checked(await db.rpc('commerce_partner_read_payout_bank',{p_id:identifier(body.id)}));
  return{bank:saved?.encrypted_details?require('./partner-bank').decrypt(saved.encrypted_details,saved.partner_id,env):null};
 }
 if(action==='start_payout'){
  const batch=await loadBatch(db,body.id);
  if(batch.method==='usdc_polygon')cryptoPayout.requireAvailable(env);
  return{payout:checked(await db.rpc('commerce_start_partner_payout',{p_id:identifier(body.id),p_version:version(body.version)}))};
 }
 if(action==='cancel_payout'){
  if(body.funds_sent!==false)failure(400,'Confirm that no funds were sent before canceling this payout.');
  return{payout:checked(await db.rpc('commerce_cancel_partner_payout',{p_id:identifier(body.id),p_version:version(body.version),p_no_funds_sent:true}))};
 }
 if(action==='record_bank_payout'){
  if(body.funds_sent!==true)failure(400,'Confirm the bank transfer was completed and the recipient was verified.');
  const batch=await loadBatch(db,body.id);
  if(batch.method!=='bank'||!['processing','paid'].includes(batch.status))failure(409,'Start this bank payout before recording the transfer.');
  return complete(db,body,{type:'bank_manual',funds_sent:true},reference(body.reference),actor);
 }
 if(action==='verify_crypto_payout'){
  if(body.funds_sent!==true)failure(400,'Confirm that the USDC transfer was sent before verifying it.');
  const batch=await loadBatch(db,body.id),tx=typeof body.tx_hash==='string'?body.tx_hash.toLowerCase():'';
  if(!/^0x[a-f0-9]{64}$/.test(tx))failure(400,'Enter the Polygon transaction hash.');
  let proof;
  if(batch.status==='paid'){
   if(batch.method!=='usdc_polygon'||batch.proof?.tx_hash!==tx)failure(409,'This payout was already completed using a different transfer.');
   proof=batch.proof;
  }else proof=await cryptoPayout.verify(batch,tx,{env,fetchImpl});
  return complete(db,body,proof,'polygon:'+proof.tx_hash+':'+proof.log_index,actor);
 }
 failure(400,'Choose a supported payout action.');
}
module.exports={overview,savePreference,adminAction,checked};
