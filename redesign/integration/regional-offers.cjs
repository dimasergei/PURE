'use strict';

const {productSchema} = require('../../seo-build.cjs');
const {publicPriceMarkup} = require('../../lib/public-price-markup.cjs');
const {storefrontStock, stockText} = require('../../lib/product-availability.cjs');
const pricing = require('../../display-pricing.js');
const quantity = require('../../quantity-pricing.js');

const marketPath = (id, currency) => (currency === 'CAD' ? '/ca' : '') + '/product/' + id;
const amount = (usd, currency) => currency === 'CAD' ? pricing.cadCents(usd) : usd;

function prepareOffer(document, product, currency, context, origin) {
  const route = marketPath(product.id, currency);
  const primary = origin + marketPath(product.id, 'USD');
  const canonical = origin + route;
  document.documentElement.dataset.offerCurrency = currency;
  document.documentElement.dataset.offerCadPpm = String(Math.round(pricing.reference.usdToCad*1000000));
  document.documentElement.dataset.offerRateDate = pricing.reference.rateDate;
  // Head content originates in the verified native product. Rebase its node
  // IDs and references together; the product data comes from the quote catalog.
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    const graph = JSON.parse(script.textContent.replaceAll(primary, canonical));
    if (!graph['@graph']) continue;
    graph['@graph'] = graph['@graph'].map(node => {
      if (!['ProductGroup','Product'].includes(node['@type'])) return node;
      return productSchema(product, canonical, currency, v => origin + context.images.get(JSON.stringify([product.id, v.size])), 'PURE Labs');
    });
    script.removeAttribute('data-pure-offer-source-usd');
    script.textContent = JSON.stringify(graph).replaceAll('<','\\u003c');
  }
  document.querySelectorAll('[data-pure-currency-label]').forEach(n => {n.textContent = currency;});
  for (const node of document.querySelectorAll('[data-usd-cents]')) {
    const cents = Number(node.dataset.usdCents);
    const value = node.querySelector('.pure-price-value');
    if (value && Number.isSafeInteger(cents)) value.textContent = pricing.formatUsdCents(cents, {currency, trimWhole:node.dataset.priceTrimWhole==='true'});
  }
  // Keep navigation, report links and related materials in the served market.
  if (currency === 'CAD') {
    for (const link of document.querySelectorAll('a[href^="/product/"]')) {
      const href = link.getAttribute('href');
      const id = href.slice('/product/'.length).split(/[?#]/, 1)[0];
      if (context.byId.has(id)) link.setAttribute('href', '/ca' + href);
    }
  }
  const row = document.createElement('nav');
  row.className = 'pure-offer-markets';
  row.setAttribute('aria-label', 'Regional prices');
  ['USD','CAD'].forEach(code => {
    const link = document.createElement('a');
    link.dataset.marketOffer=code;
    link.textContent = code==='CAD'?'Canada (CAD)':'United States (USD)';
    if (code===currency)link.setAttribute('aria-current','page');
    row.append(link);
  });
  document.querySelector('.retail-currency').after(row);
}

function selectOffer(document, product, variant, currency, context) {
  const query = variant.size === product.variants[0].size ? '' : '?size=' + encodeURIComponent(variant.size);
  const usd = Math.round(variant.price*100), bulk = Math.round((variant.bulk_price ?? variant.price)*100);
  const doc = document.querySelector('[data-detail-product]');
  doc.querySelector('#detail-price').innerHTML = publicPriceMarkup(usd,{currency}) + ' <small>per unit</small>';
  for (const n of doc.querySelector('#detail-size').options) n.toggleAttribute('selected',n.value===variant.size);
  for (const n of doc.querySelectorAll('[data-size-choice],[data-gallery-choice]')) {
    const selected=(n.dataset.sizeChoice || n.dataset.galleryChoice)===variant.size;
    if(n.type==='radio') n.toggleAttribute('checked',selected);
    else n.setAttribute('aria-pressed',String(selected));
  }
  for(const n of document.querySelectorAll('[data-selected-size]'))n.textContent=variant.size;
  const availability = storefrontStock(product.id,variant);
  doc.querySelector('[data-variant-availability]').textContent = stockText(availability.stock) + (availability.confirmedOn ? ' · Confirmed '+availability.confirmedOn : '');
  for (const button of document.querySelectorAll('[data-add-product]')) {
    button.textContent = availability.stock === 'in_stock'
      ? 'Add to cart · ' + pricing.formatUsdCents(usd,{currency})
      : stockText(availability.stock);
  }
  const sticky=document.querySelector('[data-sticky-selection]');
  if(sticky)sticky.textContent=variant.size+' · Qty 1';
  const image=doc.querySelector('.detail-image img');
  const src=context.images.get(JSON.stringify([product.id,variant.size]));
  if(src && image.getAttribute('src')!==src){
    image.setAttribute('src',src);
    const payload = JSON.parse(document.getElementById('pure-commerce-data').textContent);
    const full=payload.products.find(p=>p.id===product.id)?.variants.find(v=>v.size===variant.size);
    if(full?.srcset)image.setAttribute('srcset',full.srcset);else image.removeAttribute('srcset');
  }
  image.alt='PURE Labs '+product.name+' '+variant.size+' packaging';
  const preview=context.artwork.get(src);
  for(const name of ['og:image','twitter:image','og:image:alt','twitter:image:alt','og:image:width','og:image:height']){
    const meta=document.querySelector('meta[property="'+name+'"],meta[name="'+name+'"]');
    if(!meta)continue;
    if(name.endsWith(':image'))meta.content=new URL(preview.image,document.querySelector('link[rel=canonical]').href).href;
    else if(name.endsWith(':alt'))meta.content=image.alt;
    else meta.content=String(name.endsWith(':width')?preview.width:preview.height);
  }
  for(const n of document.querySelectorAll('[data-market-offer]')) n.href=marketPath(product.id,n.dataset.marketOffer)+query;
  const target='product='+encodeURIComponent(product.id)+'&size='+encodeURIComponent(variant.size);
  for(const n of document.querySelectorAll('[data-volume-link]'))n.href='/volume-pricing?'+target;
  const plan=doc.querySelector('[data-monthly-selection]');if(plan)plan.href='/subscribe-and-save?'+target;
  const report=doc.querySelector('#detail-reports');if(report){
    const id=doc.querySelector('#detail-size option[selected]')?.dataset.reportId;
    report.href='/coas?'+target+(id?'#report-'+encodeURIComponent(id):'');
    const label=report.querySelector('[data-report-link-label]');
    if(label)label.textContent=(id?'Supplier sample report · ':'No exact supplier report · ')+variant.size;
  }
  for(const n of doc.querySelectorAll('[data-pure-bulk-estimate]')){
    const units=Number(n.dataset.bulkUnits),gross=amount(bulk,currency)*units;
    const discounted=gross-quantity.bulkDiscountCents(gross,units);
    n.dataset.bulkUsdCents=String(bulk);
    n.textContent=new Intl.NumberFormat(currency==='CAD'?'en-CA':'en-US',{style:'currency',currency,currencyDisplay:'narrowSymbol'}).format(discounted/units/100);
  }
}

module.exports = {marketPath,prepareOffer,selectOffer};
