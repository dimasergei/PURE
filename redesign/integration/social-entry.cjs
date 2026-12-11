'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {site} = require('../../config/site.ts');
const {esc} = require('./shell.cjs');
const introductions = require('./product-intros.json');

// The single compounds in the featured homepage set. No sales ranking is implied.
const featured = ['bpc-157', 'retatrutide', 'ghk-cu'];
const notice = 'Laboratory research only. Not for human or animal use.';
const arrow = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>';

function shortPath(id, market) {
  if (!/^[a-z0-9-]+$/.test(id)) throw Error('Invalid product ID in share link.');
  return market + '/p/' + id;
}

function shortRedirects(catalog) {
  return catalog.flatMap(({id}) => ['', '/ca'].map(market => ({
    source: shortPath(id, market), destination: market + '/product/' + id, statusCode: 301
  })));
}

function addCss(document, path) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = path;
  document.head.append(link);
}

function renderStart(document, context, assets, candidates) {
  const brand = document.querySelector('.pure-site-header .pure-site-brand').innerHTML;
  const cards = featured.map(id => {
    const product = context.byId.get(id);
    const size = product.variants[0].size;
    const source = context.images.get(JSON.stringify([id, size]));
    const intro = introductions[id];
    const words = intro.trim().split(/\s+/).length;
    if (words < 12 || words > 20 || !source ||
        !context.reports.some(row => row.product_id === id && row.size === size)) {
      throw Error('Check the featured compound introduction, image and sample report for ' + id);
    }
    const thumbs = candidates?.get(source)?.split(', ').filter(url => / (96|240)w$/.test(url)).join(', ');
    return `<li><a class="start-compound" href="/product/${id}">
      <img src="${esc(source)}"${thumbs ? ' srcset="' + esc(thumbs) + '" sizes="72px"' : ''} alt="" width="72" height="97">
      <div><h2>${esc(product.name)}</h2><p data-plain-intro>${esc(intro)}</p></div>${arrow}
    </a></li>`;
  });

  // /start borrows the package support template. Strip its unrelated schema,
  // navigation and runtimes. This landing page works without JavaScript.
  for (const node of document.head.querySelectorAll('script,style,noscript,link[rel="stylesheet"],link[rel="preload"]:not([data-pure-font-preload])')) node.remove();
  document.title = 'Explore Research Peptides | PURE Labs';
  document.querySelector('meta[name="description"]').content = 'Explore BPC-157, Retatrutide and GHK-Cu, compare vial sizes and read supplier sample reports. ' + notice;
  document.querySelector('meta[property="og:locale"]').content = 'en_US';
  for (const meta of document.querySelectorAll('meta[property="og:image"],meta[name="twitter:image"]')) {
    meta.content = site.origin + '/assets/pure-link-preview.jpeg';
  }
  document.body.className = 'pure-start';
  document.body.dataset.purePage = '/start';
  document.body.innerHTML = `<main id="view">
    <div class="start-brand">${brand}</div>
    <h1>Research peptides</h1>
    <ul class="start-compounds">${cards.join('')}</ul>
    <ul class="labs-trust" aria-label="Documentation and shipping">
      <li>Original lab reports for supplier samples</li>
      <li>See shipping policy for delivery information</li>
    </ul>
    <a class="start-cta" href="/shop">Shop the full catalog ${arrow}</a>
    <p class="start-notice">${notice}</p>
  </main>`;
  // Use the catalog's exact vial cutout without loading the whole store stylesheet.
  const styles = fs.readFileSync(path.join(__dirname, '../package/site/assets/store.css'), 'utf8');
  const mask = styles.match(/--hero-mask:\s*(polygon\([\d%.,\s]+\))/)?.[1];
  if (mask) document.querySelector('.start-compounds').style.setProperty('--hero-mask', mask);
  addCss(document, assets['social-entry.css']);
}

function installSocialEntry(document, route, context, assets, imageCandidates) {
  if (route === '/start') return renderStart(document, context, assets, imageCandidates);
  const match = /^(\/ca)?\/product\/([^/]+)$/.exec(route);
  if (!match) return;
  const product = context.byId.get(match[2]);
  const link = site.origin + shortPath(product.id, match[1] || '');
  const name = product.form === 'supply' ? product.name + ' ' + product.variants[0].size : product.name;
  const caption = name + ' at PURE Labs. ' + introductions[product.id] + ' ' + notice;
  const reviews = document.querySelector('[data-detail-product] .detail-copy [data-product-rating]');
  const actions = document.createElement('div');
  actions.className = 'pure-product-actions';
  reviews.before(actions);
  actions.append(reviews);
  actions.insertAdjacentHTML('beforeend', `<details class="pure-product-share" data-product-share data-share-url="${esc(link)}" data-share-caption="${esc(caption)}">
    <summary aria-label="Share ${esc(name)}"><svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 8l5-5 5 5M6 11H4v10h16V11h-2"/></svg>Share</summary>
    <label>Caption and short link<textarea readonly rows="5">${esc(caption + '\n' + link)}</textarea></label>
    <button type="button" data-copy-share hidden>Copy caption and link</button>
    <span role="status"></span>
  </details>`);
  addCss(document, assets['product-share.css']);
  const script = document.createElement('script');
  script.src = assets['product-share.js'];
  script.defer = true;
  document.head.append(script);
}

module.exports = {installSocialEntry, shortRedirects};
