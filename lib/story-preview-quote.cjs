'use strict';

const {parseBody} = require('./checkout-security');
const {itemsFromCatalog} = require('./manual-commerce');
const {selection} = require('./delivery-options');
const catalog = require('./catalog.json');
const checkoutConfig = require('../config/checkout.json');

const origin = 'https://getpurelabs.com';
const endpoint = origin + '/api/customer-config?checkout=';
const qaDatabase = 'https://sjkctzhxytraaxeyfsea.supabase.co';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const error = (status, message) => Object.assign(Error(message), {status});
const unavailable = () => error(503, 'Live preview pricing is temporarily unavailable.');

function enabled(env) {
  if (env.VERCEL_ENV !== 'preview') return false;
  // Match the credential selection in inventory-db.js.
  const key = env.SUPABASE_URL === qaDatabase ? env.QA_SUPABASE_SERVICE_ROLE_KEY : env.SUPABASE_SERVICE_ROLE_KEY;
  return !(env.SUPABASE_URL && key);
}

function onlyKeys(object, keys) {
  if (!object || typeof object !== 'object' || Array.isArray(object) ||
      Object.keys(object).some(key => !keys.includes(key))) {
    throw error(400, 'Use only anonymous catalog selections for preview pricing.');
  }
}

function cartBody(input) {
  const body = parseBody(input);
  onlyKeys(body, ['items', 'country', 'delivery', 'coupon', 'guest', 'method_id', 'bulk_order']);
  if (body.bulk_order !== undefined && (body.bulk_order !== true || body.guest || body.method_id != null || body.coupon)) {
    throw error(400, 'Choose an anonymous bulk estimate without a coupon or payment method.');
  }
  if (body.guest !== undefined && body.guest !== true) throw error(400, 'Choose anonymous preview checkout.');
  if (body.method_id != null && (body.guest !== true || typeof body.method_id !== 'string' || !uuid.test(body.method_id))) {
    throw error(400, 'Choose an available guest card.');
  }
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 60) throw error(400, 'Choose between 1 and 60 product sizes.');
  for (const line of body.items) onlyKeys(line, ['id', 'size', 'qty']);
  const items = itemsFromCatalog(body.items, catalog).map(({id, size, qty}) => ({id, size, qty}));
  const country = body.country === undefined ? 'US' : body.country;
  if (!checkoutConfig.shipping_countries.includes(country)) throw error(400, 'Choose a supported shipping country.');
  if (body.delivery !== undefined) onlyKeys(body.delivery, ['shipping', 'extras']);
  const delivery = selection(body.delivery);
  const coupon = body.coupon === undefined ? '' : body.coupon;
  if (coupon !== '' && coupon !== checkoutConfig.promotions.coupon) throw error(400, 'This coupon is unavailable in the preview.');
  return {items, country, delivery, coupon, ...(body.bulk_order ? {bulk_order:true} : {}), ...(body.guest ? {guest:true} : {}), ...(body.method_id ? {method_id:body.method_id} : {})};
}

async function read(fetchPublic, query, body) {
  const response = await fetchPublic(endpoint + query, {
    method:body ? 'POST' : 'GET', redirect:'error', credentials:'omit', cache:'no-store',
    signal:AbortSignal.timeout(10000),
    ...(body ? {headers:{Origin:origin, 'Content-Type':'application/json'}, body:JSON.stringify(body)} : {}),
  });
  if (!response.ok) {
    if (body && [400, 409].includes(response.status)) throw error(response.status, 'This selection is unavailable for the chosen destination.');
    throw unavailable();
  }
  return response.json();
}

async function publicSettings(fetchPublic) {
  const data = await read(fetchPublic, 'public');
  if (!Array.isArray(data.guest_methods) || !Array.isArray(data.methods) || !Array.isArray(data.config?.shipping_countries) ||
      !Array.isArray(data.delivery_options) || !data.shipping_zones) throw unavailable();
  const methods = data.methods.filter(method => method && data.guest_methods.includes(method.id) && uuid.test(method.id) &&
    method.active !== false && method.kind === 'hosted_link' && method.currency === 'USD' &&
    method.native_provider === 'pure_gateway' && ['goods', 'both'].includes(method.sale_scope) && Array.isArray(method.countries)
  ).map(({id, label, kind, currency, native_provider, sale_scope, countries}) => ({id, label, kind, currency, native_provider, sale_scope, countries}));
  const guestMethods = methods.map(method => method.id);
  const paymentOptions = (data.payment_options || []).filter(option =>
    option?.key === 'card' && option.status === 'available' && guestMethods.includes(option.method_id)
  );
  return {
    config:data.config, terms:data.terms, shipping_zones:data.shipping_zones, delivery_options:data.delivery_options,
    methods, guest_methods:guestMethods, payment_options:paymentOptions, nmi:null,
    capabilities:{card:false, card_method_id:null, apple_pay:false, google_pay:false},
    preview_read_only:true,
  };
}

async function handle(req, res, mode, fetchPublic = fetch) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Vary', 'Origin, Authorization, Cookie');
  try {
    const expected = mode === 'public' ? 'GET' : 'POST';
    if (!['public', 'cart'].includes(mode) || req.method !== expected) {
      res.setHeader('Allow', expected);
      throw error(405, 'Method not allowed.');
    }
    if (req.headers.authorization !== undefined) throw error(403, 'Only anonymous preview pricing is available.');
    if (mode === 'public') return res.status(200).json(await publicSettings(fetchPublic));
    const host = req.headers.host;
    if (typeof host !== 'string' || !/^[a-z0-9.-]+(?::[0-9]+)?$/i.test(host) ||
        req.headers.origin !== 'https://' + host) throw error(403, 'Origin not allowed.');
    if (String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase() !== 'application/json') throw error(415, 'JSON required.');
    const body = cartBody(req.body);
    if (body.method_id) {
      const {methods} = await publicSettings(fetchPublic);
      if (!methods.some(method => method.id === body.method_id && method.countries.includes(body.country))) {
        throw error(409, 'This guest card is unavailable for the selected destination.');
      }
    }
    const quote = await read(fetchPublic, 'cart', body);
    if (quote?.estimate !== true || quote.currency !== 'USD' || quote.quote || quote.fx_quote || quote.pricing?.fx ||
        quote.request_only || !Number.isSafeInteger(quote.total_cents) || quote.total_cents < 0 ||
        quote.pricing?.delivery?.country !== body.country || !Array.isArray(quote.pricing?.lines) ||
        (quote.method_id ?? null) !== (body.method_id ?? null)) throw unavailable();
    return res.status(200).json({...quote, preview_read_only:true});
  } catch (cause) {
    const expected = [400, 403, 405, 409, 413, 415].includes(cause?.status);
    return res.status(expected ? cause.status : 503).json({error:expected ? cause.message : unavailable().message});
  }
}

module.exports = {enabled, handle};
