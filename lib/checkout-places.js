'use strict';

const {parseBody, isAllowedOrigin, rateKey} = require('./checkout-security');
const {networkKey} = require('./guest-checkout');
const {inventoryDb} = require('./inventory-db');
const base = 'https://places.googleapis.com/v1/places';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const unavailable = 'Address suggestions are unavailable. Enter your address manually.';

function options(operation, body) {
  const {country, sessionToken, input, placeId} = body;
  if (!['CA','US'].includes(country) || typeof sessionToken !== 'string' || !uuid.test(sessionToken)) return null;
  if (operation === 'autocomplete' && typeof input === 'string') {
    const query = input.trim();
    if (query.length < 3 || query.length > 200 || /[\x00-\x1f\x7f]/.test(query)) return null;
    return {
      url: base + ':autocomplete', method: 'POST',
      mask: 'suggestions.placePrediction.placeId,suggestions.placePrediction.text.text',
      payload: {input: query, includedRegionCodes: [country.toLowerCase()], languageCode:'en', sessionToken}
    };
  }
  if (operation === 'details' && typeof placeId === 'string' && /^[A-Za-z0-9_-]{1,1024}$/.test(placeId)) {
    const params = new URLSearchParams({sessionToken, languageCode:'en'});
    return {url: base + '/' + placeId + '?' + params, method:'GET', mask:'addressComponents'};
  }
  return null;
}

function addressFrom(components, selectedCountry) {
  if (!Array.isArray(components)) return null;
  const get = (type, field = 'longText') => components.find(item => item.types?.includes(type))?.[field] || '';
  const country = get('country', 'shortText');
  const street = get('route');
  if (country !== selectedCountry || !street) return null;
  const postalCode = [get('postal_code'), get('postal_code_suffix')].filter(Boolean).join('-');
  return {
    line1: [get('street_number'), street].filter(Boolean).join(' '),
    line2: get('subpremise'),
    city: get('locality') || get('postal_town') || get('sublocality_level_1') || get('administrative_area_level_3'),
    region: get('administrative_area_level_1', 'shortText'),
    postalCode, country
  };
}

async function handle(req, res, operation, deps = {}) {
  const env = deps.env || process.env;
  res.setHeader('Cache-Control','no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow','POST');
    return res.status(405).end();
  }
  if (!['autocomplete','details'].includes(operation)) return res.status(404).end();
  try {
    if (!isAllowedOrigin(req.headers.origin, env.SITE_URL)) return res.status(403).end();
    if (String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase() !== 'application/json') return res.status(415).end();
    const body = parseBody(req.body);
    const request = options(operation, body);
    if (!request) return res.status(400).json({error:'Invalid address lookup.'});
    const apiKey = env.GOOGLE_PLACES_API_KEY;
    const limit = Number(env.GOOGLE_PLACES_MONTHLY_LIMIT ?? 10000);
    if (!apiKey || !Number.isSafeInteger(limit) || limit < 1 || limit > 10000) return res.status(503).json({error:unavailable});
    // Reserve every attempt, including failures. Google may bill before a timeout.
    const started = Date.now();
    const {data, error} = await (deps.db || inventoryDb()).rpc('pure_reserve_places_request', {
      p_operation:operation, p_month_limit:limit,
      p_peer_hash:rateKey('checkout-places:' + networkKey(req, env), env.CHECKOUT_RATE_LIMIT_SECRET)
    });
    if (error || Date.now() - started > 10000) return res.status(503).json({error:unavailable});
    if (data !== true) return res.status(429).json({error:unavailable});
    const headers = {'X-Goog-Api-Key':apiKey, 'X-Goog-FieldMask':request.mask};
    if (request.payload) headers['Content-Type'] = 'application/json';
    const response = await (deps.fetch || fetch)(request.url, {
      method:request.method, headers, redirect:'error', signal:AbortSignal.timeout(4500),
      ...(request.payload ? {body:JSON.stringify(request.payload)} : {})
    });
    if (!response.ok) return res.status(503).json({error:unavailable});
    const place = await response.json();
    if (operation === 'autocomplete') {
      const suggestions = (place.suggestions || []).slice(0,5)
        .map(item => ({placeId:item.placePrediction?.placeId, text:item.placePrediction?.text?.text}))
        .filter(item => item.placeId && item.text);
      return res.status(200).json({suggestions});
    }
    const address = addressFrom(place.addressComponents, body.country);
    if (!address) return res.status(422).json({error:'Enter the street address manually.'});
    return res.status(200).json({address});
  } catch (error) {
    return res.status([400,413].includes(error.status) ? error.status : 503).json({error:unavailable});
  }
}

module.exports = {handle};
