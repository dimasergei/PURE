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
  if (!address) {
    if (!areaServed.length) return null;
    return {
      '@type': 'Service', '@id': site.origin + '/local#service',
      name: 'Waterloo research supply pickup and local delivery', url: site.origin + '/local',
      provider: { '@type': 'Organization', '@id': site.origin + '/#organization', name: site.name,
        url: site.origin + '/', telephone: site.company.phone, email: site.support.email },
      areaServed, ...(openingHoursSpecification.length ? { hoursAvailable: openingHoursSpecification } : {})
    };
  }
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
  const maps = googleURL(config.google_maps_url, 'maps');
  const schema = localBusinessSchema(site, config); // Fail the build rather than publish incomplete premises.
  const deliveryConfirmed = Boolean(config.delivery_area && schema?.areaServed?.length);
  const serviceAreaNames = new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(schema?.areaServed?.map(area => area.name) || []);
  const address = config.public_address;
  const addressText = address ? [address.street, address.city + ', ' + address.region + ' ' + address.postal_code, address.country].join('<br>') : '';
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
      <p class="pure-local-lead">${deliveryConfirmed ? 'PURE offers research peptides for prearranged pickup in Waterloo and free local delivery in ' + escape(serviceAreaNames) + '.' : 'Contact PURE in Waterloo, Ontario, for research peptide pickup and local delivery enquiries.'} Choose a compound and vial size. We’ll confirm availability, price and timing before you pay.</p>
      <div class="pure-local-actions">
        <a class="pure-local-button" href="#local-request" data-local-service="pickup">Arrange pickup</a>
        <a class="pure-local-button pure-local-button--secondary" href="#local-request" data-local-service="delivery">${deliveryConfirmed ? 'Arrange free delivery' : 'Ask about delivery'}</a>
      </div>
    </header>
    <section class="pure-local-grid" aria-label="Local order options">
      <article class="pure-local-card"><h2>Waterloo pickup</h2><p>Send the compound name, vial size, quantity and preferred pickup time. We’ll confirm local availability and the total, then agree on collection details.</p><p>A catalogue listing is not a local stock reservation. Request confirmation for the exact size and quantity you need.</p><p class="pure-local-note">${escape(config.pickup_instructions || 'Wait for your pickup confirmation before travelling.')}</p></article>
      <article class="pure-local-card"><h2>${deliveryConfirmed ? 'Free local delivery' : 'Local delivery'}</h2>${deliveryConfirmed ? '<p>' + escape(config.delivery_area) + '</p><p class="pure-local-note">Discreet packaging. Send your postal code and preferred time so we can confirm your delivery.</p>' : '<p>Send your postal code to ask about free local delivery and discreet packaging. We’ll confirm coverage and timing before payment.</p><p class="pure-local-note">' + escape(config.delivery_area || 'Availability is confirmed for your address with each request.') + '</p>'}<p>Ask for preparation time and the delivery window separately. <a href="/shipping-policy">Carrier shipping estimates</a> apply after dispatch and do not set a local delivery time.</p></article>
    </section>
    <div class="pure-local-grid">
      <section class="pure-local-card" aria-labelledby="local-catalog-title">
        <h2 id="local-catalog-title">Research peptide catalog</h2>
        <p>Open a compound to check its listed sizes and prices. For pickup or delivery, ask PURE to confirm which sizes are available locally.</p>
        <table class="pure-local-catalog" aria-labelledby="local-catalog-title"><thead><tr><th scope="col">Compound</th><th scope="col">Listed vial sizes</th></tr></thead><tbody>${catalogRows}</tbody></table>
        <p><a href="/shop">Browse the full research catalog</a></p>
      </section>
      <section class="pure-local-card" aria-labelledby="local-testing-title">
        <h2 id="local-testing-title">Testing and lot reports</h2>
        <p>Our <a href="/coas">testing records</a> identify the supplier’s submitted sample and its listed strength. If your lab needs documentation for the lot it will receive, include the compound and size in your local request. Ask PURE to identify the assigned lot and its matching report.</p>
        <p>When collecting a vial, compare the batch identifier on its label with the identifier on the document. The <a href="/research-documentation/reading-a-coa">guide to reading a certificate of analysis</a> explains how to check the sample, method and result.</p>
      </section>
    </div>
    <section class="pure-local-grid" aria-label="Contact and local requests">
      <section class="pure-local-card" aria-labelledby="local-contact-title">
        <h2 id="local-contact-title">Waterloo pickup and delivery hours</h2><p>Call or email PURE to check a pickup time or ask about an existing local order.</p>
        <dl class="pure-local-meta"><div><dt>Phone</dt><dd><a href="tel:${escape(phone.startsWith('+') ? phone : '+1' + phone)}">${escape(site.company.phone)}</a></dd></div><div><dt>Email</dt><dd><a href="mailto:${escape(email)}">${escape(email)}</a></dd></div>${config.customer_hours ? '<div><dt>Pickup and delivery</dt><dd>' + escape(config.customer_hours) + '</dd></div>' : ''}</dl>
        ${address ? '<h3 class="pure-local-address-title">Visit PURE</h3><address>' + addressText.split('<br>').map(escape).join('<br>') + '</address>' : '<p class="pure-local-note">Collection location and time are provided with your confirmation.</p>'}
        ${maps ? '<div class="pure-local-actions"><a class="pure-local-button pure-local-button--secondary" href="' + escape(maps) + '" target="_blank" rel="noopener noreferrer">View on Google Maps</a></div>' : ''}
        <p class="pure-local-note pure-local-eligibility">${escape(site.ruo)} Purchasers must be ${site.minimumAge}+ and meet applicable requirements. Local arrangements do not change product eligibility.</p>
      </section>
      <section class="pure-local-card" aria-labelledby="local-request-title">
        <h2 id="local-request-title">Request pickup or delivery</h2><p>Your request goes directly to PURE. We confirm the items, total and timing before an order is placed. Sending this form does not reserve stock or collect payment.</p>
        <form id="local-request" class="pure-local-form" method="post" action="/local" data-local-inquiry>
          <label>Your name<input name="name" autocomplete="name" required maxlength="120"></label>
          <label>Email<input name="email" type="email" autocomplete="email" required maxlength="254"></label>
          <label>Organization <span class="pure-local-optional">Optional</span><input name="organization" autocomplete="organization" maxlength="180"></label>
          <label>How can we help?<select name="service"><option value="pickup">Local pickup</option><option value="delivery">${deliveryConfirmed ? 'Free local delivery' : 'Local delivery'}</option><option value="question">A local service question</option></select></label>
          <label>Postal code<input name="postal_code" autocomplete="postal-code" maxlength="7" autocapitalize="characters" aria-describedby="local-postal-hint"></label>
          <p class="pure-local-note" id="local-postal-hint" data-local-postal-hint>Optional. This helps us check your area.</p>
          <label>Details<textarea name="message" rows="4" required minlength="10" maxlength="3600" placeholder="Include the compound, vial size, quantity and preferred time. Add an order number if you have one."></textarea></label>
          <label class="pure-local-honeypot" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off" maxlength="300"></label>
          <label><input name="consent" type="checkbox" required><span>PURE may use these details to respond to this request. <a href="/privacy-policy">Privacy policy</a></span></label>
          <button class="pure-local-button" type="submit" disabled><span data-local-submit-label>Send request</span></button>
          <p class="pure-local-status" data-local-inquiry-status role="status" aria-live="polite"></p>
          <noscript><p>To arrange a local order, email <a href="mailto:${escape(email)}">${escape(email)}</a> or call <a href="tel:+1${escape(phone)}">${escape(site.company.phone)}</a>.</p></noscript>
        </form>
      </section>
    </section>
    <section class="pure-local-questions" aria-labelledby="local-questions-title">
      <h2 id="local-questions-title">Local ordering questions</h2>
      <details><summary>Can I pick up a peptide order today?</summary><p>Call PURE or use the <a href="#local-request" data-local-service="pickup">pickup request form</a> with your preferred time. Pickup today depends on local stock and an available collection time. Wait for confirmation before travelling.</p></details>
      <details><summary>How do I check delivery for my postal code?</summary><p>Select <a href="#local-request" data-local-service="delivery">local delivery</a> and enter your Canadian postal code and preferred time. We’ll confirm coverage for your address before payment. For a shipment by carrier, see the <a href="/shipping-policy">shipping options and timelines</a>.</p></details>
      ${deliveryConfirmed ? '<details><summary>Can I order research peptides for delivery in Kitchener?</summary><p>Yes. Kitchener is part of PURE’s local delivery area. Send the compound, strength, quantity and postal code using the <a href="#local-request" data-local-service="delivery">delivery request form</a>. We confirm stock, the total and the delivery window before payment. If you prefer to collect, pickup is arranged in Waterloo.</p></details><details><summary>How do Cambridge orders work?</summary><p>Cambridge is also covered by our local delivery service. Request a delivery window for your postal code, or arrange Waterloo pickup. Collection instructions are provided after confirmation. If a carrier shipment suits your order better, compare the services at checkout and read the <a href="/shipping-policy">processing and transit estimates</a>.</p></details>' : ''}
    </section>
    <section class="pure-local-share-card" id="share" aria-labelledby="local-share-title">
      <h2 id="local-share-title">Good experiences travel.</h2><p>Know a research team looking for local ordering? Share PURE’s local page.</p>
      <div class="pure-local-actions"><button type="button" class="pure-local-button" data-local-share>Share PURE</button><button type="button" class="pure-local-button pure-local-button--secondary" data-local-copy>Copy link</button></div>
      <p class="pure-local-status" data-local-share-status role="status" aria-live="polite"></p>
      ${review ? '<section class="pure-local-review" aria-labelledby="local-review-title"><h3 id="local-review-title">Share your experience.</h3><p>If you’ve ordered from PURE, you’re welcome to leave an honest review. Every experience matters.</p><a class="pure-local-button pure-local-button--secondary" href="' + escape(review) + '" target="_blank" rel="noopener noreferrer">Review PURE on Google</a><p class="pure-local-note">Google reviews are optional and do not earn rewards or store credit.</p></section>' : ''}
      <p class="pure-local-print-link">getpurelabs.com/local</p>
    </section>`;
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
  for (const file of ['local-inquiry.js', 'local-engagement.js']) {
    const script = doc.createElement('script'); script.src = '/' + file + '?v=20261209'; script.defer = true; doc.body.append(script);
  }
  fs.writeFileSync(path.join(out, 'local.html'), dom.serialize());
  dom.window.close();
  for (const file of ['local-inquiry.js', 'local-engagement.js', 'local-engagement.css']) fs.copyFileSync(path.join(__dirname, '..', file), path.join(out, file));

  // Add a discoverable link on every existing public footer without changing
  // unrelated markup, account routes, native app pages, or header menus.
  for (const relative of fs.readdirSync(out, { recursive: true }).filter(file => file.endsWith('.html') && !file.startsWith('admin-'))) {
    const file = path.join(out, relative); let html = fs.readFileSync(file, 'utf8');
    const footer = html.match(/<footer\b[^>]*>[\s\S]*?<\/footer>/i)?.[0];
    if (!footer || footer.includes('href="/local"')) continue;
    const updated = footer.replace(/(<a\b[^>]*href="\/contact(?:\.html)?"[^>]*>[\s\S]*?<\/a>)/i, '$1<a href="/local">Local pickup &amp; delivery</a>');
    if (updated !== footer) fs.writeFileSync(file, html.replace(footer, updated));
  }
}

module.exports = { buildLocalPresence, localBusinessSchema, googleURL };
