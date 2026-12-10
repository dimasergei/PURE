'use strict';
// Local source and runtime checks for the checkout parity workflow.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const root=path.resolve(__dirname,'../..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');

const checkout=read('checkout-reference.js');
const cart=read('cart-reference.js');
const checkoutCss=read('checkout-reference.css');
const cartCss=read('cart-reference.css');

test('PAR-01: cart has a separately scrollable product body and an anchored checkout footer',()=>{
 assert.match(cart,/(?:class|data-[\w-]+)=["'][^"']*(?:cart__body|nlc-scrollable-items)/,
  'Introduce an explicit product-scroll region; do not put all content inside the scrolling root.');
 assert.match(cartCss,/(?:cart__body|nlc-scrollable-items)\s*\{[^}]*min-height\s*:\s*0[^}]*overflow-y\s*:\s*auto/s,
  'Products/recommendations must have overflow-y:auto and min-height:0.');
 assert.match(cartCss,/(?:cart__checkout|nlc-cart-checkout)\s*\{[^}]*(?:flex\s*:\s*none|flex-shrink\s*:\s*0)/s,
  'Bottom coupon, total, CTA and wallets must not shrink away or scroll with products.');
 assert.doesNotMatch(cartCss,/#ap-cart-content\s*\{[^}]*overflow\s*:\s*auto/s,
  'Root must not scroll the footer out of view.');
});

test('PAR-02: protection help is a real inline disclosure with no diamond placeholder',()=>{
 assert.doesNotMatch(checkout, /♢/, 'Replace text diamond with an approved icon.');
 assert.doesNotMatch(checkout, /href=["']\/shipping-protection\.html["']\s+target=/,
  'Read more must not navigate away from checkout.');
 assert.match(checkout, /aria-expanded|data-nlx-accordion/,
  'Disclosure button needs an expandable state.');
 assert.match(checkout, /aria-controls|data-nlx-panel/,
  'Disclosure button needs its own panel.');
});

test('PAR-03: Priority explains inline and Cold Chain is absent',()=>{
 assert.doesNotMatch(checkout, /window\.alert\(/,
  'Blocking browser alerts interrupt checkout; replace with inline accordions.');
 assert.match(checkout, /data-nlx-info/);
 assert.match(checkout, /aria-expanded/);
 assert.doesNotMatch(checkout, /cold_chain|cold-chain-disclosure/);
});

test('PAR-04: membership, balance and bulk dispatch once to their dedicated handlers',async t=>{
 for(const [suffix,expected] of [['?plan=vip','member'],['?balance=1','standard'],['?bulk=1','standard']]){
  const dom=new JSDOM('<main></main>',{url:'https://example.test/checkout'+suffix,runScripts:'outside-only'});
  t.after(()=>dom.window.close());
  const w=dom.window,calls=[];
  w.DirectCheckout={checkout:()=>calls.push('standard')};
  w.PureMembershipCheckout={checkout:()=>calls.push('member')};
  w.eval(checkout);
  await w.DirectCheckout.checkout(w.document.querySelector('main'),{}, {id:'local-member'});
  assert.deepEqual(calls,[expected]);
 }
});

test('PAR-05: existing balances require an eligible signed-in account and membership additions require an explicit action', t=>{
 assert.match(checkout,/hasBalance=!guest&&.*?balances\?\.points.*?balances\?\.credit_cents/);
 assert.match(checkout,/paymentCurrency\(\)==='CAD'\?'<span>Points and store credit are unavailable/);
 assert.match(checkout,/href="\/checkout\?balance=1">Use existing balance/);
 const dom=new JSDOM('<section></section>',{runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const w=dom.window,section=w.document.querySelector('section'),selected=[];
 w.eval(read('membership-checkout.js'));
 const config={memberships_enabled:true,plans:{vip:{name:'PURE WHITE',monthly_cents:1500}}};
 const actions={onAdd:plan=>selected.push([plan.plan,plan.period])};
 w.PureMembershipCheckout.offer(section,{},config,actions);
 assert.equal(section.hidden,true);
 w.PureMembershipCheckout.offer(section,{membership_offer:{plans:{vip:{total_savings_cents:0}}}},config,actions);
 const add=section.querySelector('[data-pm-add]');
 assert.equal(section.hidden,false);
 assert.match(add.textContent,/Add PURE WHITE/);
 assert.deepEqual(selected,[]);
 add.click();assert.deepEqual(selected,[['vip','monthly']]);
});

test('PAR-06: payment brand marks are sanctioned image/icon assets or provider-owned',()=>{
 assert.doesNotMatch(checkout, /\['mastercard','●●'\]/,
  'Two circles are not the Mastercard brand logo.');
 assert.doesNotMatch(checkout, /\['amex','AMERICAN EXPRESS'\]/,
  'Plain text is not an authentic Amex payment mark.');
 assert.match(checkout, /<img|<svg|providerBrand|paymentBrandIcon/,
  'Use proper image/SVG/provider marks with alt labels; no brand-mimicking text spans.');
});

test('PAR-07: wallet controls are gated by the eligible card route and never collect credentials in the drawer',()=>{
 assert.doesNotMatch(checkout,/class="nlx-wallet-button"\s+disabled/);
 assert.match(checkout,/data-nlx-wallet="apple"/);
 assert.match(checkout,/data-nlx-wallet="google"/);
 assert.match(checkout,/const pageCard=card\?\.native_provider==='pure_gateway'/);
 assert.match(checkout,/control\.disabled=!card\|\|pageCard\|\|onePayment\|\|!!lastPlaced/);
 assert.match(checkout,/if\(pageCard&&state.wallet\)state.wallet=null/);
 assert.match(checkout,/DirectCheckout\.openHostedPayment\(/);
 assert.match(read('direct-checkout-client.js'),/gatewayPaymentUrl\(payment.redirect_url,method.gateway_origin\)/);
 assert.doesNotMatch(checkout,/<input[^>]*(?:cc-number|cc-csc)/);
});

test('PAR-08: optional paid services do not carry into unrelated orders',()=>{
 assert.doesNotMatch(checkout,/localStorage\.getItem\('ap-shipping-extras'\)/,
  'Do not silently restore extras from a previous unrelated checkout.');
 assert.doesNotMatch(cart,/localStorage\.getItem\('ap-shipping-extras'\)/,
  'Do not silently preselect stale extras when a new cart is created.');
});

test('PAR-09: checkout inherits the storefront brand family and its real variable font asset',()=>{
 assert.match(checkoutCss,/\.nlx-checkout-root\s*\{[^}]*font-family\s*:\s*inherit\b/);
 const brand=read('pure-brand.css');
 const font=brand.match(/@font-face\s*\{[^}]*font-family:\s*'Archivo';[^}]*url\('([^']+)'\)[^}]*font-weight:\s*100 900/s);
 assert.ok(font,'Brand declares its variable Archivo family');
 assert.ok(fs.statSync(path.join(root,font[1])).size>0,'The shared font file exists');
 assert.match(read('styles.css'),/--font:\s*"Archivo",\s*Arial,\s*sans-serif/);
});

test('PAR-10: estimated dates and cutoff are sourced, not fabricated',()=>{
 const deliveryApi=path.join(root,'lib/delivery-estimates.js');
 assert.ok(fs.existsSync(deliveryApi),
  'Implement validated carrier/dispatch estimate adapter, or show no unsupported dates.');
 const src=fs.readFileSync(deliveryApi,'utf8');
 assert.match(src,/cutoffAtISO/);
 assert.match(src,/estimatedFromISO/);
 assert.match(src,/timezone/);
 assert.match(src,/source/);
});

test('PAR-11: compact shipping summary includes an actionable in-page cross-sell',()=>{
 assert.match(checkout,/Researchers also bought|Recommended for your research|data-nlx-cross-sell/,
  'Show actual eligible product suggestions on shipping step.');
 assert.match(checkout,/data-nlx-cross-sell-add|addItems/,
  'The add buttons must update cart and server quote, not merely decorate the page.');
});

test('PAR-12: the contrastful primary control requires a method, a verified total, both consents and a single placement handler',()=>{
 assert.match(checkoutCss,/\.nlx-primary\s*\{[^}]*background\s*:\s*#111(?:;|\b)/);
 assert.match(checkoutCss,/\.nlx-primary\s*\{[^}]*color\s*:\s*white/);
 assert.match(checkout,/type="button" class="nlx-primary" data-nlx-place disabled/);
 assert.match(checkout,/button.disabled=!\(method&&currentPreview&&!loadingPreview&&!onePayment&&!lastPlaced&&form.elements.ruo\?\.checked&&form.elements.responsibility\?\.checked\)/);
 assert.match(checkout,/PAYMENT UNAVAILABLE/);
 assert.match(checkout,/DirectCheckout.confirmationMoney\(currentPreview,method\)/);
 assert.equal([...checkout.matchAll(/view\('\[data-nlx-place\]',form\)\.addEventListener\('click'/g)].length,1);
 assert.equal([...checkout.matchAll(/checkoutApi\(\{\.\.\.body,action:'place',quote:q.quote/g)].length,1);
});
