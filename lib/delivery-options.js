'use strict';
const defaults=require('../config/delivery-options.json');
const zones=require('../config/shipping-zones.json');
const fail=m=>{throw Object.assign(Error(m),{status:400});};
function selection(value){
 if(value?.shipping==='pickup'){
  if(!Array.isArray(value.extras)||value.extras.length)fail('Shipping upgrades cannot be combined with local pickup.');
  const at=value.pickup_at;
  if(typeof at!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.000)?Z$/.test(at)||!Number.isFinite(Date.parse(at)))fail('Choose an available pickup time.');
  const iso=new Date(at).toISOString();
  if(iso!==at&&iso.replace('.000Z','Z')!==at)fail('Choose an available pickup time.');
  return {shipping:'pickup',extras:[],pickup_at:iso};
 }
 if(value===undefined)return{shipping:'economy',extras:[]};if(!value||typeof value!=='object'||!['economy','standard','express','next_day'].includes(value.shipping)||!Array.isArray(value.extras)||value.extras.length>2||new Set(value.extras).size!==value.extras.length||value.extras.some(x=>!['priority','protection'].includes(x)))fail('Review the delivery options.');return{shipping:value.shipping,extras:[...value.extras].sort()};}
function countryRates(country){
 if(typeof country!=='string'||!/^[A-Z]{2}$/.test(country))fail('Choose a valid shipping country.');
 if(zones.unavailable_countries.includes(country))fail('Shipping is not available for the selected country.');
 return zones[country]||zones.OTHER;
}
function price(value,free,options=defaults,country='US'){const s=selection(value);
 if(s.shipping==='pickup'){
  if(country!=='CA')fail('Local pickup is available at the Waterloo location.');
  return {selection:s,shipping_cents:0,country,rate_version:zones.version,extras:[],extras_cents:0,total_cents:0};
 }
 const rows=[s.shipping,...s.extras].map(id=>options.find(x=>x.id===id));if(rows.some(x=>!x?.enabled))fail('A selected delivery option is unavailable.');const rates=countryRates(country);
 if(!Number.isSafeInteger(rates[s.shipping]))fail('The shipping service is unavailable for this destination.');
 const shipping=free&&['US','CA'].includes(country)&&(['economy','standard'].includes(s.shipping)||country==='US'&&s.shipping==='express')?0:rates[s.shipping];const extras=rows.slice(1).map(x=>({id:x.id,label:x.label,amount_cents:x.price_cents}));return{selection:s,shipping_cents:shipping,country,rate_version:zones.version,extras,extras_cents:extras.reduce((n,x)=>n+x.amount_cents,0),total_cents:shipping+extras.reduce((n,x)=>n+x.amount_cents,0)};}
async function load(db){const r=await db.from('commerce_delivery_options').select('id,kind,label,price_cents,enabled,description');if(r.error)throw Object.assign(Error('Delivery options are unavailable.'),{status:503});return r.data.filter(option=>option.id!=='cold_chain');}
module.exports={defaults,selection,price,load,countryRates,zones};
