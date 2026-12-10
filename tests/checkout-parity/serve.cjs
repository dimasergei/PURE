'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const port = Number(process.env.CHECKOUT_PARITY_PORT || 43183);
const checkout = require('../../lib/direct-checkout');
const {itemsFromCatalog} = require('../../lib/manual-commerce');
const catalog = require('../../lib/catalog.json');
const config = require('../../config/checkout.json');
const conversion = require('../../config/conversion.json');
const delivery = require('../../config/delivery-options.json');
const zones = require('../../config/shipping-zones.json');

const brandDir = '/assets/payment-brands/';
const artDir = '/assets/products-pure/';
const assets = new Set([
  '/tests/checkout-parity/fixture.html', '/styles.css', '/storefront-base.css', '/storefront-v2.css',
  '/reference-ui.css', '/account-experience.css', '/checkout-reference.css', '/cart-reference.css',
  '/assets/fonts/archivo-latin-variable.woff', '/display-pricing.js', '/locale.js', '/products.js', '/product-images.js',
  '/direct-checkout-client.js', '/membership-checkout.js', '/checkout-reference.js', '/cart-reference.js',
  ...[brandDir, artDir].flatMap(dir => fs.readdirSync(path.join(root, dir)).filter(file => file.endsWith('.svg')).map(file => dir + file))
]);
const contentTypes = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.woff':'font/woff'};
const balances = {points:120, credit_cents:250};
const card = {id:'a0000000-0000-4000-8000-000000000001', label:'Card', active:true, kind:'hosted_link', native_provider:'pure_gateway', version:1, currency:'USD', countries:['US','CA'], sale_scope:'goods'};
const paramsOf = req => new URL(req.headers.referer || '/', 'http://127.0.0.1').searchParams;

async function fixtureApi(req, url) {
  const options = paramsOf(req);
  if (req.method === 'GET' && url.searchParams.get('display_locale') === 'country') {
    return require('../../lib/display-locale').country({headers:{'x-vercel-ip-country':'US'}});
  }
  const operation = url.searchParams.get('checkout');
  if (req.method === 'GET' && ['public','customer'].includes(operation)) {
    const provider = options.get('provider');
    const methods = provider === 'off' ? [] : provider === 'hosted'
      ? [{...card,native_provider:'rampex',rampex_provider:'hosted'}] : [card];
    return {config:{...config,currency:'USD'}, shipping_zones:zones, delivery_options:delivery,
      methods, guest_methods:methods.map(m => m.id), terms:{conversion}, balances};
  }
  if (req.method !== 'POST' || operation !== 'cart') throw Error('Only local checkout previews are available.');
  let raw = '';
  for await (const part of req) {
    raw += part;
    if(raw.length > 32768) throw Error('Fixture request too long.');
  }
  const body = JSON.parse(raw);
  if(body.action || body.coupon || body.method_id && body.method_id !== card.id) throw Error('Unsupported fixture operation.');
  const items = itemsFromCatalog(body.items, catalog);
  const record = {kind:'goods', request:{items, address:{country:body.country}, checkout:{coupon:'', points:0, credit_cents:0, delivery:body.delivery}}};
  const fx = await require('../../lib/storefront-fx').resolve({env:{CHECKOUT_RATE_LIMIT_SECRET:'local-checkout-parity-deterministic-fixture'}});
  return checkout.price(record, card, null, balances, null, delivery, null, null, false, null, fx);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (url.pathname === '/api/customer-config') {
    res.setHeader('Content-Type','application/json');
    try {return res.end(JSON.stringify(await fixtureApi(req, url)));}
    catch(error){res.statusCode=400;return res.end(JSON.stringify({error:error.message}));}
  }
  if(req.method!=='GET'||!assets.has(url.pathname)){res.writeHead(404);return res.end('Unknown fixture resource');}
  const target = path.join(root, url.pathname);
  const data = await fs.promises.readFile(target).catch(() => null);
  if(!data){res.writeHead(404);return res.end('Missing fixture asset');}
  res.setHeader('Content-Type',contentTypes[path.extname(target)]);
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'none'; frame-src 'none'; base-uri 'none'");
  res.end(data);
});
server.listen(port,'127.0.0.1',()=>process.stdout.write('Local checkout fixture ready on port '+port+'\n'));
