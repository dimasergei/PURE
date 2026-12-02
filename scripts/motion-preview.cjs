'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {checkoutCampaign} = require('../lib/campaign-window');
const {promotions} = require('../config/checkout.json');

const canonical = 'https://getpurelabs.com';
const clientEstimate = "await requestCampaign('checkout=cart',{items:[{id,size,qty:1}],country:'US',coupon:'BLACKFRIDAY10'}).catch(()=>null)";
const insertion = 'const quote=' + clientEstimate + ';';
const previewMarker = '/* Public campaign proof for this Vercel preview. */';

async function readCampaignProof(fetchPublic, now) {
  const documented = checkoutCampaign({}, now);
  if (!documented.ends_at || documented.ends_at !== promotions.christmas_bogo.ends_at) return null;

  async function read(query, options = {}) {
    const response = await fetchPublic(canonical + '/api/customer-config?' + query, {
      ...options, cache:'no-store', credentials:'omit', redirect:'error', signal:AbortSignal.timeout(10000),
    });
    if (!response.ok) throw Error('Canonical campaign verification returned HTTP ' + response.status + '.');
    return response.json();
  }
  const campaign = await read('campaign=window');
  const serverTime = Date.parse(campaign.server_time);
  if (!Number.isFinite(serverTime) || serverTime < Date.parse(promotions.christmas_bogo.starts_at) ||
      serverTime >= Date.parse(documented.ends_at) || campaign.ends_at !== documented.ends_at ||
      campaign.scope !== documented.scope || !Array.isArray(campaign.eligible_variants) ||
      JSON.stringify(campaign.eligible_variants) !== JSON.stringify(documented.eligible_variants)) return null;

  const first = documented.eligible_variants[0];
  const cut = first.indexOf(':');
  const item = {id:first.slice(0,cut), size:first.slice(cut+1), qty:1};
  // This endpoint returns an unsigned cart display estimate. It cannot create an invoice or start payment.
  const quote = await read('checkout=cart', {
    method:'POST', headers:{'Content-Type':'application/json', Origin:canonical},
    body:JSON.stringify({items:[item],country:'US',coupon:promotions.coupon}),
  });
  const pricing = quote.pricing, bonus = pricing?.bogo_campaign;
  if (quote.currency !== 'USD' || pricing?.coupon_code !== promotions.coupon ||
      !Number.isSafeInteger(pricing.coupon_discount_cents) || pricing.coupon_discount_cents <= 0 ||
      bonus?.ends_at !== documented.ends_at || !Array.isArray(bonus.free_units)) return null;
  const award = bonus.free_units.find(line => line.id === item.id && line.size === item.size && line.qty === 1);
  if (!award) return null;
  return {
    first, endsAt:documented.ends_at, verifiedAt:new Date(serverTime).toISOString(),
    // Publish only the three fields consumed by the original announcement validator.
    quote:{pricing:{coupon_discount_cents:pricing.coupon_discount_cents,
      bogo_campaign:{ends_at:bonus.ends_at,free_units:[{id:award.id,size:award.size,qty:award.qty}]}}},
  };
}

async function publish(publicRoot, {env=process.env, fetchPublic=fetch, now=Date.now()} = {}) {
  if (env.VERCEL_ENV !== 'preview' || env.SUPABASE_SERVICE_ROLE_KEY || env.QA_SUPABASE_SERVICE_ROLE_KEY) return false;
  const hosts = [...new Set([env.VERCEL_URL, env.VERCEL_BRANCH_URL].filter(
    value => typeof value === 'string' && /^[a-z0-9][a-z0-9-]*\.vercel\.app$/i.test(value)
  ).map(value => value.toLowerCase()))];
  if (!hosts.length) return false;

  // Input is always the normal build output, not the checkout or pricing service.
  const file = path.join(publicRoot, 'conversion-ui.js');
  const client = fs.readFileSync(file, 'utf8');
  if (client.includes(previewMarker)) return true;
  if (client.split(insertion).length !== 2) throw Error('Original campaign display verifier changed; update preview integration.');
  const proof = await readCampaignProof(fetchPublic, now);
  if (!proof) {
    console.log('No currently verified public Christmas campaign for this preview.');
    return false;
  }

  const source = [
    previewMarker,
    '  const previewProof=' + JSON.stringify(proof) + ';',
    '  const previewHost=' + JSON.stringify(hosts) + '.includes(location.hostname);',
    '  const useProof=previewHost&&key===previewProof.first&&campaign.ends_at===previewProof.endsAt&&',
    '    serverTime>=Date.parse(previewProof.verifiedAt)&&serverTime<end&&Date.now()+offset<end;',
    '  const quote=useProof?previewProof.quote:' + clientEstimate + ';',
  ].join('\n');
  fs.writeFileSync(file, client.replace(insertion, () => source));
  console.log('Published a read-only campaign proof for ' + proof.first + ' through ' + proof.endsAt + '.');
  return true;
}
module.exports = {publish};
