'use strict';

// The published Canadian catalog is a price schedule, not a live bank-rate
// estimate. Sign that exact schedule so storefront, cart and payment agree.
const {createHmac,timingSafeEqual}=require('node:crypto');
const {reference}=require('../display-pricing');
const SOURCE='PURE published catalog';
const SERIES='PURE_CAD_CATALOG_V1';
const QUOTE_TTL_MS=30*60*1000;
const DOMAIN='PURE:catalog-price:v1\0';
const FX_PPM=Math.round(reference.usdToCad*1000000);
const invalid=()=>{throw Object.assign(Error('Your price needs to be refreshed. Review the updated total before placing your order.'),{status:409});};
const schedule=fx=>fx?.source===SOURCE&&fx.series===SERIES&&fx.fx_ppm===FX_PPM&&fx.rate_date===reference.rateDate;
function signature(value,secret){return createHmac('sha256',secret).update(DOMAIN).update(value).digest();}
function encode(payload,secret){const value=Buffer.from(JSON.stringify(payload)).toString('base64url');return 'cfx1.'+value+'.'+signature(value,secret).toString('base64url');}
function decode(token,secret,now){
 if(typeof token!=='string'||token.length>2048)invalid();
 const match=/^cfx1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{43})$/.exec(token);if(!match)invalid();
 const content=Buffer.from(match[1],'base64url'),supplied=Buffer.from(match[2],'base64url');
 if(content.toString('base64url')!==match[1]||supplied.toString('base64url')!==match[2]||!timingSafeEqual(supplied,signature(match[1],secret)))invalid();
 let data;try{data=JSON.parse(content.toString('utf8'));}catch{invalid();}
 if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).sort().join()!==['v','from','to','fx_ppm','source','series','rate_date','quoted_at','expires_at'].sort().join()
  ||data.v!==1||data.from!=='USD'||data.to!=='CAD'||!schedule(data))invalid();
 const quoted=Date.parse(data.quoted_at),expires=Date.parse(data.expires_at);
 if(!Number.isFinite(quoted)||!Number.isFinite(expires)||new Date(quoted).toISOString()!==data.quoted_at||new Date(expires).toISOString()!==data.expires_at
  ||expires-quoted!==QUOTE_TTL_MS||quoted>now+120000)invalid();
 return data;
}
async function resolve({token,strict=false,env=process.env,now}={}){
 const time=now===undefined?Date.now():typeof now==='function'?now():now;
 const clock=time instanceof Date?time.getTime():time;
 if(!Number.isSafeInteger(clock)||clock<0)throw Error('Invalid price quote clock.');
 const secret=env.CHECKOUT_RATE_LIMIT_SECRET;
 if(typeof secret!=='string'||secret.length<32)throw Object.assign(Error('Checkout pricing is temporarily unavailable.'),{status:503});
 if(token!==undefined&&token!==null&&token!==''){
  const data=decode(token,secret,clock);
  if(Date.parse(data.expires_at)>clock){const {v,from,to,...quote}=data;return {...quote,token};}
  if(strict)invalid();
 }else if(strict)invalid();
 const data={v:1,from:'USD',to:'CAD',fx_ppm:FX_PPM,source:SOURCE,series:SERIES,rate_date:reference.rateDate,
  quoted_at:new Date(clock).toISOString(),expires_at:new Date(clock+QUOTE_TTL_MS).toISOString()};
 const {v,from,to,...quote}=data;return {...quote,token:encode(data,secret)};
}
module.exports={resolve,schedule,SOURCE,SERIES,FX_PPM,QUOTE_TTL_MS};
