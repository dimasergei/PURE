import { createHash, createHmac } from 'node:crypto';
import { OperatorError, equalSecret } from './guard';
import type { JsonObject } from './operator-store';

export function verifyHook(raw:Buffer,headers:Record<string,unknown>,env:NodeJS.ProcessEnv=process.env,now=Date.now()):{provider:'stripe'|'shippo';eventId:string;digest:string;payload:JsonObject}{
  if(raw.length>1048576)throw new OperatorError('PAYLOAD_TOO_LARGE','The webhook exceeds its size limit.',413);
  const fingerprint=createHash('sha256').update(raw).digest('hex');
  if(headers['stripe-signature']&&headers['shippo-auth-signature'])throw new OperatorError('AMBIGUOUS_SIGNATURE','Send one provider signature.',400);
  if(typeof headers['stripe-signature']==='string'){
    if(!env.OPERATOR_STRIPE_WEBHOOK_SECRET)throw new OperatorError('WEBHOOK_NOT_CONFIGURED','The operator Stripe endpoint signing secret is not configured.',503);
    let event:any;
    try{event=require('stripe').webhooks.constructEvent(raw,headers['stripe-signature'],env.OPERATOR_STRIPE_WEBHOOK_SECRET,300);}catch{throw new OperatorError('INVALID_SIGNATURE','The Stripe signature is invalid.',400);}
    if(typeof event.id!=='string'||!event.id.startsWith('evt_'))throw new OperatorError('INVALID_EVENT','The Stripe event ID is invalid.',400);
    return {provider:'stripe',eventId:event.id,digest:fingerprint,payload:event};
  }
  if(typeof headers['shippo-auth-signature']==='string'){
    if(!env.SHIPPO_WEBHOOK_SECRET)throw new OperatorError('WEBHOOK_NOT_CONFIGURED','Shippo HMAC verification is not configured.',503);
    const parts=String(headers['shippo-auth-signature']).split(',').map(p=>p.trim());
    const timestamp=parts.find(p=>p.startsWith('t='))?.slice(2),signatures=parts.filter(p=>p.startsWith('v1=')).map(p=>p.slice(3));
    if(!timestamp||!/^\d{10}$/.test(timestamp)||Math.abs(now/1000-Number(timestamp))>300)throw new OperatorError('INVALID_SIGNATURE','The Shippo signature is expired or invalid.',400);
    const expected=createHmac('sha256',env.SHIPPO_WEBHOOK_SECRET).update(timestamp+'.').update(raw).digest('hex');
    if(!signatures.some(sig=>/^[a-f0-9]{64}$/i.test(sig)&&equalSecret(sig.toLowerCase(),expected)))throw new OperatorError('INVALID_SIGNATURE','The Shippo signature is invalid.',400);
    let payload:any;try{payload=JSON.parse(raw.toString('utf8'));}catch{throw new OperatorError('INVALID_EVENT','The signed payload is invalid JSON.',400);}
    if(!payload||typeof payload.event!=='string'||typeof payload.test!=='boolean'||!payload.data||typeof payload.data!=='object')throw new OperatorError('INVALID_EVENT','The signed Shippo event is invalid.',400);
    return {provider:'shippo',eventId:'shippo:'+fingerprint,digest:fingerprint,payload};
  }
  throw new OperatorError('SIGNATURE_REQUIRED','A verified Stripe or Shippo signature is required.',400);
}
