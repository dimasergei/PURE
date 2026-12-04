'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const header = require('./header.cjs');
const hero = require('./stage.cjs');
const { site } = require('../config/site.ts');
const { checkoutCampaign } = require('../lib/campaign-window');
const catalog = require('./catalog.cjs');
const programs = require('./programs.cjs');
const closing = require('./closing.cjs');
const commerce = require('./commerce.cjs');

const modules = ['page', 'catalog', 'programs', 'closing', 'commerce'];

// Runs as the parser reaches the catalog, before its cards or forms initialize.
function positionTrustStrip() {
  const main = document.getElementById('ob-main');
  const strip = main.querySelector('.ob-trust');
  const featured = document.getElementById('products');
  main.querySelector('[data-ob-trust-fallback]').remove();
  const desktop = window.matchMedia('(min-width: 768px)');
  function place() {
    if (desktop.matches ? strip.nextElementSibling === featured : strip.previousElementSibling === featured) return;
    const focused = strip.contains(document.activeElement) ? document.activeElement : null;
    if (desktop.matches) featured.before(strip);
    else featured.after(strip);
    if (focused && focused !== document.activeElement) focused.focus({preventScroll:true});
  }
  place();
  desktop.addEventListener('change', place);
}

function addTrustStrip(doc) {
  const shipping = new Intl.NumberFormat('en-US', {style:'currency', currency:site.currency.base, minimumFractionDigits:0}).format(site.shipping.freeThresholdCents / 100);
  const trust = `<ul class="ob-trust" role="list" aria-label="Research and shipping information">
    <li>${site.testing.reportCount} third-party reports</li><li>Fulfilled-lot COAs on request</li>
    <li><a href="/shipping-policy.html">Free shipping from ${shipping}</a></li><li>${site.minimumAge}+ research use</li></ul>`;
  const featured = doc.getElementById('products');
  featured.insertAdjacentHTML('beforebegin', trust);
  featured.insertAdjacentHTML('afterend', '<noscript data-ob-trust-fallback>' + trust + '</noscript>');
  const order = doc.createElement('script');
  order.setAttribute('data-obsidian', '');
  order.textContent = '(' + positionTrustStrip.toString() + ')()';
  doc.getElementById('catalog').prepend(order);
}

function build(outputDir = path.resolve('public-build')) {
  const index = path.join(outputDir, 'index.html');
  const dom = new JSDOM(fs.readFileSync(index, 'utf8'));
  const doc = dom.window.document;
  const retained = [...doc.body.querySelectorAll(
    '#ap-age-dialog, #ap-cart-dialog, #ap-search-dialog, #ap-toast'
  )];
  const currency = doc.querySelector('#currency-select')?.closest('.pure-currency-control');
  if (retained.length !== 4 || !currency) throw new Error('The production storefront shell changed. Review dialogs and currency before publishing.');
  const scripts = [...doc.body.querySelectorAll('script')].filter(script => !script.hasAttribute('data-obsidian'));
  doc.head.querySelectorAll('[data-obsidian]').forEach(node => node.remove());
  doc.head.querySelector('meta[name="viewport"]').insertAdjacentHTML('afterend', hero.preloads);
  require('./preview-offer.cjs')(doc);
  doc.body.className = 'ob-site';
  const campaign = checkoutCampaign();
  const cards = catalog.featuredCards(campaign.eligible_variants);
  const featured = `<section class="oc-catalog oc-featured" id="products" aria-labelledby="oc-featured-title" data-campaign-end="${campaign.ends_at || ''}"${cards ? '' : ' hidden'}>
    <div class="oc-wrap"><div class="oc-head"><h2 id="oc-featured-title">Featured products</h2></div>
    <div class="oc-grid">${cards}</div></div></section>`;
  doc.body.innerHTML = header() + '<main id="ob-main">' + hero() + featured + catalog() + programs() + closing() + '</main>';
  addTrustStrip(doc);
  doc.querySelector('.obc-to-top').before(currency);
  doc.body.append(...retained);
  doc.body.insertAdjacentHTML('beforeend', commerce());
  doc.body.append(...scripts);
  const target = path.join(outputDir, 'obsidian');
  fs.mkdirSync(target, { recursive: true });
  const accountSdk = scripts.find(script => script.getAttribute('src')?.startsWith('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@') ||
    script.getAttribute('src') === '/obsidian/supabase.js');
  if (accountSdk) {
    const sdk = path.join(path.dirname(require.resolve('@supabase/supabase-js')), 'umd', 'supabase.js');
    fs.copyFileSync(sdk, path.join(target, 'supabase.js'));
    accountSdk.src = '/obsidian/supabase.js';
    accountSdk.defer = true;
    // Reuse the storefront's cached, lockfile-pinned SDK throughout payment.
    for (const filename of ['account.html', 'pay.html']) {
      const page = path.join(outputDir, filename);
      const html = fs.readFileSync(page, 'utf8');
      const externalSdk = /src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2(?:\.\d+){0,2}"/g;
      fs.writeFileSync(page, html.replace(externalSdk, 'src="/obsidian/supabase.js"'));
    }
  }
  fs.mkdirSync(path.join(target, 'media'), {recursive: true});
  for (const image of ['hero-keyframe.webp', 'hero-keyframe-mobile.webp', 'card-keyframe.webp', 'studio.webp']) {
    fs.copyFileSync(path.join(__dirname, 'media', image), path.join(target, 'media', image));
  }

  function copyAndLoad(file, source) {
    fs.copyFileSync(source, path.join(target, file));
    const css = file.endsWith('.css');
    const node = doc.createElement(css ? 'link' : 'script');
    node.setAttribute('data-obsidian', '');
    if (css) {
      node.rel = 'stylesheet';
      node.href = '/obsidian/' + file;
      doc.head.append(node);
    } else {
      node.defer = true;
      node.src = '/obsidian/' + file;
      doc.body.append(node);
    }
  }
  for (const name of modules) {
    for (const extension of ['css', 'js']) {
      const file = name + '.' + extension;
      copyAndLoad(file, path.join(__dirname, file));
    }
  }
  commerce.prepareCheckout(outputDir);
  require('./payment-surfaces.cjs')(outputDir);
  require('./checkout-finish.cjs')(outputDir);
  require('./account-finish.cjs')(outputDir);
  require('./shell.cjs')(outputDir);
  fs.writeFileSync(index, dom.serialize());
  require('./flow-depth.cjs')(outputDir);
  require('./surface-styles.cjs')(outputDir);
  dom.window.close();
}

if (require.main === module) build();
module.exports = {build, addTrustStrip};
