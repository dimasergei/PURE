'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const defaults = require('../config/local-presence.json');
const catalog = require('../lib/catalog.json');
const escape = value => String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));

// URLs are owner-supplied, real destinations. Never substitute a Maps search
// for a review link or infer a place ID from the business name.
function googleURL(value, type) {
  if (!value) return null;
  let url;
  try { url = new URL(value); } catch { throw Error('Invalid Google ' + type + ' URL.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) throw Error('Invalid Google ' + type + ' URL.');
  const review = (url.hostname === 'g.page' && /^\/(?:r\/)?[^/]+\/review\/?$/.test(url.pathname)) ||
    (url.hostname === 'search.google.com' && url.pathname === '/local/writereview' && !!url.searchParams.get('placeid'));
  const maps = (['google.com', 'www.google.com'].includes(url.hostname) && /^\/maps(?:\/|$)/.test(url.pathname)) ||
    (url.hostname === 'maps.app.goo.gl' && url.pathname.length > 1) || (url.hostname === 'g.page' && url.pathname.length > 1);
  if (!(type === 'review' ? review : maps)) throw Error('Unrecognized Google ' + type + ' URL.');
  return url.href;
}

function localBusinessSchema(site, config = defaults) {
  const address = config.public_address;
  if (address) for (const key of ['street', 'city', 'region', 'postal_code', 'country']) {
    if (typeof address[key] !== 'string' || !address[key].trim()) throw Error('Incomplete confirmed local business address.');
  }
  const maps = googleURL(config.google_maps_url, 'maps');
  const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  const hours = config.opening_hours ?? [];
  if (!Array.isArray(hours)) throw Error('Confirmed opening hours must be an array.');
  const openingHoursSpecification = hours.map(entry => {
    if (!entry || !Array.isArray(entry.days) || !entry.days.length ||
      new Set(entry.days).size !== entry.days.length || entry.days.some(day => !weekdays.includes(day)) ||
      typeof entry.opens !== 'string' || !timePattern.test(entry.opens) ||
      typeof entry.closes !== 'string' || !timePattern.test(entry.closes)) {
      throw Error('Invalid confirmed local business opening hours.');
    }
    return { '@type': 'OpeningHoursSpecification', dayOfWeek: entry.days.map(day => 'https://schema.org/' + day),
      opens: entry.opens, closes: entry.closes };
  });
  const areas = config.service_areas ?? [];
  if (!Array.isArray(areas) || areas.some(area => typeof area !== 'string' || !area.trim() || area.trim().length > 120 || /[\u0000-\u001f\u007f]/.test(area))) {
    throw Error('Invalid confirmed local business service areas.');
  }
  const areaNames = areas.map(area => area.trim());
  if (new Set(areaNames.map(area => area.toLowerCase())).size !== areaNames.length) throw Error('Duplicate confirmed local business service area.');
  const areaServed = areaNames.map(name => ({ '@type': 'City', name }));
  // A region or a shipping destination does not establish a customer-facing location.
  if (!address) return null;
  return {
    '@type': 'LocalBusiness', '@id': site.origin + '/local#business', name: site.name,
    url: site.origin + '/local', telephone: site.company.phone, email: site.support.email,
    address: { '@type': 'PostalAddress', streetAddress: address.street, addressLocality: address.city,
      addressRegion: address.region, postalCode: address.postal_code, addressCountry: address.country },
    ...(maps ? { hasMap: maps } : {}),
    ...(openingHoursSpecification.length ? { openingHoursSpecification } : {}),
    ...(areaServed.length ? { areaServed } : {})
  };
}

function buildLocalPresence(out, site, config = defaults) {
  const source = fs.readFileSync(path.join(out, 'shipping-policy.html'), 'utf8');
  const dom = new JSDOM(source);
  const doc = dom.window.document;
  const existing = doc.querySelector('main');
  if (!existing) throw Error('Missing public page shell for local presence.');
  const review = googleURL(config.google_review_url, 'review');
  localBusinessSchema(site, config); // Validate any explicitly configured premises.
  const phone = String(site.company.phone).replace(/[^\d+]/g, '');
  const email = site.support.email;
  const featuredProducts = ['bpc-157', 'tb-500', 'ghk-cu', 'tirzepatide', 'retatrutide']
    .map(id => catalog.find(product => product.id === id))
    .filter(Boolean);
  const catalogRows = featuredProducts.map(product => {
    const url = '/product/' + encodeURIComponent(product.id);
    const sizes = product.variants.map(variant => escape(variant.size.replace(/(\d)(mg|mcg|mL)$/i, '$1 $2')));
    return `<tr><th scope="row"><a href="${url}">${escape(product.name)}</a></th><td>${sizes.join(', ')}</td></tr>`;
  }).join('');
  const main = doc.createElement('main');
  main.id = 'pure-local-main';
  main.className = 'pure-local';
  main.setAttribute('aria-labelledby', 'pure-local-title');
  main.innerHTML = `
    <header class="pure-local-hero">
      <p class="pure-local-eyebrow">PURE · ${escape(config.region_name)}</p>
      <h1 id="pure-local-title">Research peptides in Waterloo</h1>
      <p class="pure-local-lead">PURE ships orders from Waterloo, Ontario, by carrier. Enter your shipping address at checkout to compare available services and rates before you pay.</p>
      <div class="pure-local-actions">
        <a class="pure-local-button" href="/shipping-policy">Shipping rates and timelines</a>
        <a class="pure-local-button pure-local-button--secondary" href="/track-order">Track an order</a>
      </div>
    </header>
    <div class="pure-local-grid">
      <section class="pure-local-card" aria-labelledby="local-catalog-title">
        <h2 id="local-catalog-title">Research peptide catalog</h2>
        <p>Select a compound to check its current sizes and prices.</p>
        <table class="pure-local-catalog" aria-labelledby="local-catalog-title"><thead><tr><th scope="col">Compound</th><th scope="col">Listed vial sizes</th></tr></thead><tbody>${catalogRows}</tbody></table>
        <p><a href="/shop">Browse the full research catalog</a></p>
      </section>
      <section class="pure-local-card" aria-labelledby="local-testing-title">
        <h2 id="local-testing-title">Testing and lot reports</h2>
        <p>Our <a href="/coas">testing records</a> identify the supplier’s submitted sample and its listed strength. If your lab needs documentation for the lot it will receive, send the compound name and size to <a href="/contact">PURE support</a> and ask for the assigned lot and matching report.</p>
        <p>When your order arrives, compare the batch identifier on its label with the identifier on the document. The <a href="/research-documentation/reading-a-coa">guide to reading a certificate of analysis</a> explains how to check the sample, method and result.</p>
      </section>
    </div>
    <div class="pure-local-grid">
      <section class="pure-local-card" aria-labelledby="local-contact-title">
        <h2 id="local-contact-title">Order support</h2>
        <p>For help with a shipment, include your order number when you <a href="/contact">contact PURE</a>.</p>
        <dl class="pure-local-meta">
          <div><dt>Phone</dt><dd><a href="tel:${escape(phone.startsWith('+') ? phone : '+1' + phone)}">${escape(site.company.phone)}</a></dd></div>
          <div><dt>Email</dt><dd><a href="mailto:${escape(email)}">${escape(email)}</a></dd></div>
        </dl>
        <p class="pure-local-note pure-local-eligibility">${escape(site.ruo)} Purchasers must be ${site.minimumAge}+ and meet applicable requirements.</p>
      </section>
      <section class="pure-local-card pure-local-questions" aria-labelledby="local-questions-title">
        <h2 id="local-questions-title">Shipping questions</h2>
        <details><summary>How much does shipping cost?</summary><p>Checkout shows the rates for your address and the final total before payment. See the <a href="/shipping-policy">shipping policy</a> for current rates and free shipping eligibility.</p></details>
        <details><summary>When does the transit estimate start?</summary><p>Transit begins when the carrier receives your parcel. Allow time for processing after payment as well as transit to your address.</p></details>
        <details><summary>How do I track my shipment?</summary><p>After dispatch, check your shipment email for tracking details. If you ordered while signed in, you can also <a href="/track-order">track your order online</a>.</p></details>
      </section>
    </div>
    ${review ? '<section class="pure-local-share-card pure-local-review" aria-labelledby="local-review-title"><h3 id="local-review-title">Share your experience.</h3><p>If you’ve ordered from PURE, you’re welcome to leave an honest review. Every experience matters.</p><a class="pure-local-button pure-local-button--secondary" href="' + escape(review) + '" target="_blank" rel="noopener noreferrer">Review PURE on Google</a><p class="pure-local-note">Google reviews are optional and do not earn rewards or store credit.</p></section>' : ''}`;
  existing.replaceWith(main);
  doc.body.classList.remove('pure-policy-page');
  doc.body.classList.add('pure-local-page');
  for (const link of doc.querySelectorAll('a[href="#pure-policy-main"],a[href="#ap-main"]')) link.setAttribute('href', '#pure-local-main');
  for (const link of doc.querySelectorAll('link[href^="/pure-policy.css"]')) link.remove();
  const css = doc.createElement('link'); css.rel = 'stylesheet'; css.href = '/local-engagement.css?v=20261209'; doc.head.append(css);
  const analyticsScripts = [...doc.querySelectorAll('script[src]')].filter(script => script.getAttribute('src').split('?')[0] === '/marketing-analytics.js');
  if (!analyticsScripts.length) {
    const analytics = doc.createElement('script'); analytics.src = '/marketing-analytics.js'; analytics.defer = true; doc.head.append(analytics);
  }
  for (const duplicate of analyticsScripts.slice(1)) duplicate.remove();
  fs.writeFileSync(path.join(out, 'local.html'), dom.serialize());
  dom.window.close();
  fs.copyFileSync(path.join(__dirname, '..', 'local-engagement.css'), path.join(out, 'local-engagement.css'));
  // The native metadata build can run in an existing output directory.
  for (const file of ['local-inquiry.js', 'local-engagement.js']) fs.rmSync(path.join(out, file), {force: true});
}

module.exports = { buildLocalPresence, localBusinessSchema, googleURL };
