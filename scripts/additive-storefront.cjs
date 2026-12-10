'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const {researchFaqs} = require('../lib/research-faq.cjs');

function homeFaq(site) {
  return [
    ['Who can order from PURE?', 'Research materials are for laboratory research by purchasers aged '+site.minimumAge+' or older who meet applicable local requirements. '+site.ruo],
    ['Where can I find a certificate of analysis?', 'Search Lab Testing & COAs by compound, strength, laboratory or report ID. The archive links to original supplier reports.'],
    ['Does a supplier report identify my fulfillment lot?', site.testing.scope+' Contact support with your order number to request documentation for your assigned lot.'],
    ['How do I compare sizes and prices?', 'Select Compare on up to four compounds. Open the comparison to review their available sizes and listed prices together.'],
    ['Which destinations qualify for free shipping?', site.shipping.freeSummary],
    ['When should I expect my order?', site.shipping.processingEstimate+' '+site.shipping.transitEstimate],
    ['Is shipping protection optional?',site.shipping.protectionSummary],
    ['Where can I review quantity pricing?', 'Bulk Orders lets you select quantities by compound and strength and review the applicable merchandise tier before checkout.'],
    ['Can I see my subscription or order history?', 'Sign in to Account with the email used for your order. Open Subscription to manage recurring orders or Orders to review purchases.'],
    ['What is the returns window?', site.returns.summary]
  ].map(([question,answer])=>({question,answer}));
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function buildAddedPages(out, site) {
  const policyShell = fs.readFileSync(path.join(out, 'shipping-policy.html'), 'utf8');
  const shopShell = fs.readFileSync(path.join(out, 'shop.html'), 'utf8');

  function metadata(doc, route, title, description) {
    const address = new URL('/' + route, site.origin || 'https://getpurelabs.com').href;
    doc.title = title + ' | PURE';
    const meta = doc.querySelector('meta[name="description"]') || doc.head.appendChild(doc.createElement('meta'));
    meta.name = 'description';
    meta.content = description;
    const canonical = doc.querySelector('link[rel="canonical"]') || doc.head.appendChild(doc.createElement('link'));
    canonical.rel = 'canonical';
    canonical.href = address;
    for (const [selector,value] of [
      ['meta[property="og:title"],meta[name="twitter:title"]',doc.title],
      ['meta[property="og:description"],meta[name="twitter:description"]',description],
      ['meta[property="og:url"]',address]
    ]) {
      for (const element of doc.querySelectorAll(selector)) element.content = value;
    }
    for (const oldSchema of doc.head.querySelectorAll('script[type="application/ld+json"]')) oldSchema.remove();
  }

  function writePolicy(route, title, description, label, body, schema) {
    const dom = new JSDOM(policyShell);
    const doc = dom.window.document;
    metadata(doc, route, title, description);
    const content = doc.querySelector('main#pure-policy-main .pure-policy-content');
    const kicker = content.querySelector('[data-pure-policy-label]');
    const heading = content.querySelector('#pure-policy-title');
    kicker.textContent = label;
    heading.textContent = title;
    content.replaceChildren(kicker, heading);
    content.insertAdjacentHTML('beforeend',body);
    if (schema) {
      const script = doc.createElement('script');
      script.type = 'application/ld+json';
      script.textContent = JSON.stringify(schema).replace(/</g,'\\u003c');
      doc.head.append(script);
    }
    const file = path.join(out, route + '.html');
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, dom.serialize());
    dom.window.close();
  }

  writePolicy('about','About PURE',
    'Meet PURE, a research-material supplier in Waterloo, Ontario. Explore our catalog, documentation approach, Canadian pricing and customer support.',
    'RESEARCH, RECONSIDERED.',
    `<p class="pure-policy-lead">Research materials. Clear details. A direct line to the people behind your order.</p>
    <p>PURE is a research-material supplier based in Waterloo, Ontario. We bring research compounds, product documentation and ordering tools together for laboratories and research teams. Our catalog includes peptides, related compounds and laboratory supplies, with the available strengths and per-unit prices shown on each product page.</p>
    <h2>Built around the order details</h2>
    <p>Start with the compound and strength your laboratory requires. Compare the available options, review the listing and check the documentation before ordering. For larger requirements, our <a href="/bulk-orders">bulk-order builder</a> groups quantities across strengths of the same compound and shows the applicable volume pricing. For repeated orders, <a href="/subscribe-and-save">Subscribe &amp; Save</a> lets you build a monthly selection.</p>
    <p>Prices default to Canadian dollars, with a currency selector for other preferences. Checkout identifies the actual payment currency and total before you pay. Shipping options depend on the delivery address; the <a href="/shipping-policy">shipping policy</a> explains the current offer, available services and delivery estimates.</p>
    <h2>Documentation you can review</h2>
    <p>Our <a href="/coas">Testing page</a> links available supplier reports by compound and strength. Each report applies to the sample identified in that document. A supplier report does not, by itself, establish the lot assigned to a particular PURE order.</p>
    <p>If your laboratory requires documentation for its assigned lot, contact us before ordering or include your order number when requesting the report. We distinguish the product listing, supplier documentation and fulfillment-lot information so you can assess the evidence relevant to your work.</p>
    <p>Our <a href="/research-documentation">research-documentation guides</a> explain how to read a certificate of analysis, compare identity and purity measurements, and check report traceability. To report a possible error, see our <a href="/corrections-policy">corrections policy</a>.</p>
    <h2>Support from Waterloo</h2>
    <p>Have a question about a strength, documentation, an existing order or delivery? Email <a href="mailto:${escapeHtml(site.support.email)}">${escapeHtml(site.support.email)}</a> or use <a href="/contact">Contact PURE</a>. For local arrangements in Waterloo, Kitchener or Cambridge, see <a href="/local">local ordering</a> and confirm availability before visiting.</p>
    <p>After an order ships, use the tracking details in your shipment email or <a href="/track-order">Track Order</a>. Your account keeps your order history and available plan-management options together. Our <a href="/faq">frequently asked questions</a> cover common ordering questions, and the <a href="/shipping-protection">shipping-protection terms</a> explain that optional checkout service.</p>
    <h2>Our research-use boundary</h2>
    <p>${escapeHtml(site.ruo)} PURE’s research compounds are not offered for personal treatment, ingestion, injection or other human or veterinary use. Review the <a href="/research-use-policy">research-use policy</a>, <a href="/medical-disclaimer">medical disclaimer</a> and product-specific information before purchase.</p>
    <p>For the commercial details, see our <a href="/commercial-terms">checkout terms</a>, <a href="/refund-policy">return and refund policy</a> and <a href="/privacy-policy">privacy policy</a>.</p>
    <p><a class="ap-button" href="/shop">Explore the catalog</a></p>`,
    {'@context':'https://schema.org','@type':'AboutPage','@id':site.origin+'/about#webpage',
      url:site.origin+'/about',name:'About PURE',inLanguage:'en-CA',
      about:{'@id':site.origin+'/#organization'},isPartOf:{'@id':site.origin+'/#website'}});

  const faq = homeFaq(site);
  writePolicy('faq','Frequently asked questions',
    'Answers about research materials, laboratory evidence, calculators, shipping, order tracking, returns and PURE account features.',
    'CUSTOMER SUPPORT',
    '<h2 id="ordering-questions">Ordering and support</h2>' + faq.map(({question,answer}) => '<details><summary>' + escapeHtml(question) + '</summary><p>' +
      escapeHtml(answer) + '</p></details>').join('') +
    '<p><a href="/coas">Lab Testing &amp; COAs</a> · <a href="/contact">Contact PURE</a></p>' +
    '<section id="learning-questions" aria-labelledby="learning-heading"><h2 id="learning-heading">Learning questions</h2><p>Understand laboratory records and calculations. Each answer links to further reading and its primary references.</p>' +
    researchFaqs.map(item => '<details id="' + escapeHtml(item.id) + '"><summary>' + escapeHtml(item.question) + '</summary>' + item.answer +
      (item.related?.length ? '<p>Continue reading: ' + item.related.map(link => '<a href="' + escapeHtml(link.href) + '">' + escapeHtml(link.label) + '</a>').join(' · ') + '</p>' : '') + '</details>').join('') +
    '<p><a href="/research-documentation">Browse research resources</a> · <a href="/research-tools">Laboratory calculators</a> · <a href="/research-glossary">Scientific glossary</a></p></section>',
    {'@context':'https://schema.org','@type':'FAQPage',mainEntity:faq.map(({question,answer})=>({
      '@type':'Question',name:question,acceptedAnswer:{'@type':'Answer',text:answer}
    }))});

  // The baseline router reads location.pathname on every refresh. For this entry
  // only, run the very same shop renderer while preserving /cart in the address bar.
  const dom = new JSDOM(shopShell);
  const doc = dom.window.document;
  metadata(doc,'cart','Your cart','Review your saved PURE cart, available shipping and order total.');
  let robots = doc.querySelector('meta[name="robots"]');
  if (!robots) {robots=doc.createElement('meta');robots.name='robots';doc.head.append(robots);}
  robots.content='noindex,follow';
  const client = doc.querySelector('script[src^="/storefront-v2.js"]');
  const source = fs.readFileSync(path.join(out,'storefront-v2.js'),'utf8');
  const shopRoute = "const route=()=>location.pathname.replace(/\\.html$/,'').replace(/\\/$/,'')||'/';";
  if (!client || !source.includes(shopRoute)) throw Error('Unable to use original shop client for the cart entry.');
  fs.writeFileSync(path.join(out,'saved-cart-storefront.js'),source.replace(shopRoute,"const route=()=>'/shop';"));
  client.src=client.getAttribute('src').replace('/storefront-v2.js','/saved-cart-storefront.js');
  const entry = doc.createElement('script');
  entry.src='/saved-cart-entry.js';
  doc.body.append(entry);
  fs.writeFileSync(path.join(out,'cart.html'),dom.serialize());
  fs.copyFileSync(path.join(__dirname,'saved-cart-entry.js'),path.join(out,'saved-cart-entry.js'));
  dom.window.close();
}

module.exports = {buildAddedPages};
