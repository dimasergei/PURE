'use strict';

const {site} = require('../../config/site.ts');
const {caGuide, frGuide, usGuide, equivalents, languageForRoute} = require('../../lib/public-markets.cjs');

const usGuideTitle = 'Buying Research Peptides in the United States | PURE';
const usGuideDescription = 'Check US ordering eligibility, USD totals, carrier options, customs charges and returns for research materials shipped from Waterloo, Ontario.';
const origin = 'https://getpurelabs.com';

const {reportCoverage} = require('./report-coverage.cjs');

function renderUSGuide(document) {
  const coverage = reportCoverage(require('../../lib/catalog.json'), require('../../data/supplier-coas.json').reports);
  const main = document.querySelector('main');
  main.innerHTML = `<section class="ed-page ed-national">
    <header class="ed-hero"><div><nav class="ed-crumbs" aria-label="Breadcrumb"><a href="/">Home</a> / US buying guide</nav>
    <h1>Buying research peptides in the United States</h1><p>PURE ships eligible research orders to US addresses from Waterloo, Ontario, Canada. Check the item, its supplier documentation and your laboratory’s receiving requirements before requesting a shipping quote.</p></div></header>
    <div class="ed-article">
    <section class="ed-box"><h2>Check the material and intended use</h2><p>Compare the named compound and vial size in the <a href="/shop/research-peptides">research peptide collection</a>. In the <a href="/coas">supplier report library</a>, check the product, strength, laboratory and sample identifier. Ask for the corresponding fulfilled lot if you need to connect that report to your order.</p><p>Laboratory research only. Not for human or animal use. Review the <a href="/research-use-policy">purchaser and use restrictions</a> and confirm your institution can receive the material at its US address.</p></section>
    <section class="ed-box"><h2>Which sizes have a supplier report?</h2>
    <p>The <a href="/coas">report library</a> lists ${coverage.reportCount} supplier reports covering ${coverage.coveredVariantCount} of ${coverage.variantCount} product and size combinations across the full catalog. Several reports can cover the same size.</p>
    <p>For example, a report for a 5 mg vial cannot establish the contents of a 10 mg vial. Even when the size matches, <a href="/research-documentation/reading-a-coa">read the certificate of analysis</a> and <a href="/research-documentation/report-traceability">compare the lot identifiers</a>. If the connection is missing, record the lot as unverified. Use the <a href="/research-documentation/supplier-checklist">supplier checklist</a> to document what you still need.</p></section>
    <section class="ed-box"><h2>Verify your US address and USD total</h2><p>Enter the receiving contact, street and suite or department, city, state and ZIP code. Use the address where the carrier can deliver the parcel. Checkout determines available services for the selected items and destination. A catalog listing alone does not establish US delivery eligibility.</p><p>The US catalog displays US dollars. Before payment, review the order currency, discounted merchandise subtotal, shipping, optional protection, applicable tax and final payable total. Your confirmed checkout quote governs the amount. See the <a href="/research-documentation/currency-and-order-totals">currency and order totals guide</a> and <a href="/payment-options">payment options</a>.</p></section>
    <section class="ed-box"><h2>Plan for dispatch and cross-border transit</h2><p>${site.shipping.processingEstimate} Transit begins when the carrier receives the parcel. Check the estimate for the service offered to your address. Customs review and the receiving location can affect arrival.</p><p>Import duties, brokerage or other destination charges may apply separately. Confirm requirements with your institution and carrier. Read the <a href="/shipping-policy">shipping policy</a> before payment and use <a href="/track-order">order tracking</a> after dispatch.</p></section>
    <section class="ed-box"><h2>Returns and receiving questions</h2><p>Check the <a href="/refund-policy">return eligibility, time limits and exclusions</a> before placing an order. Keep the order confirmation, packaging and vial identifiers. <a href="/contact">Contact PURE</a> if a carrier option is unavailable or the delivered material differs from your records.</p></section>
    </div></section>`;
  document.title = usGuideTitle;
  document.querySelector('meta[name="description"]').content = usGuideDescription;
  document.querySelectorAll('script[type="application/ld+json"]').forEach(script => script.remove());
  const url = origin + usGuide;
  const graph = document.createElement('script');
  graph.type = 'application/ld+json';
  graph.textContent = JSON.stringify({'@context':'https://schema.org','@graph':[
    {'@type':'WebPage','@id':url+'#webpage',url,name:usGuideTitle,description:usGuideDescription,inLanguage:'en-US',isPartOf:{'@id':origin+'/#website'},breadcrumb:{'@id':url+'#breadcrumbs'}},
    {'@type':'BreadcrumbList','@id':url+'#breadcrumbs',itemListElement:[
      {'@type':'ListItem',position:1,name:'Home',item:origin+'/'},{'@type':'ListItem',position:2,name:'US buying guide',item:url}
    ]},{'@type':'WebSite','@id':origin+'/#website',url:origin+'/',name:'PURE'}
  ]});
  document.head.append(graph);
}

function publishMarket(document, route, indexableRoutes) {
  const language = languageForRoute(route);
  const main = document.querySelector('main');
  document.documentElement.lang = language;
  if (indexableRoutes.has(route)) document.documentElement.dataset.publicLanguage = language;
  if (language === 'en-US' && main) {
    for (const node of main.querySelectorAll('[lang="en-CA"]')) {
      if (!node.closest('blockquote,cite,q,[hreflang]')) node.lang = language;
    }
  }
  for (const node of document.head.querySelectorAll('link[hreflang],meta[property="og:locale:alternate"]')) node.remove();
  if (route.startsWith('/ca/product/')) {
    const heading = main.querySelector('h1');
    if (!heading) throw Error('Canadian price page requires a product heading: ' + route);
    const label = heading.textContent.trim().replace(/ — Canadian pricing$/, '');
    heading.textContent = label + ' — Canadian pricing';
    document.title = label + ' Canadian Pricing | PURE';
    const description = document.querySelector('meta[name="description"]');
    const prefix = 'Compare ' + label + ' prices in CAD. ';
    if (!description.content.startsWith(prefix)) description.content = prefix + description.content;
  }
  const peers = equivalents(route, indexableRoutes);
  const fallback = peers['en-US'] || peers['en-CA'];
  const alternates = fallback ? {...peers, 'x-default':fallback} : peers;
  for (const [lang, path] of Object.entries(alternates)) {
    const link = document.createElement('link');
    link.rel = 'alternate';
    link.hreflang = lang;
    link.href = origin + path;
    document.head.append(link);
    if (lang !== language && lang !== 'x-default') {
      const meta = document.createElement('meta');
      meta.setAttribute('property','og:locale:alternate');
      meta.content = lang.replace('-', '_');
      document.head.append(meta);
    }
  }
  if (![usGuide, caGuide, frGuide, '/shop', '/shipping-policy', '/shop/research-peptides'].includes(route) || !main) return;
  main.querySelector('.pure-market-guides')?.remove();
  const french = route === frGuide;
  const nav = document.createElement('nav');
  nav.className = 'pure-market-guides';
  nav.setAttribute('aria-label', french ? 'Guides d’achat par pays' : 'Buying guides by destination');
  const guides = [[usGuide, french ? 'États-Unis (anglais)' : 'US buying guide'], [caGuide, french ? 'Canada (anglais)' : 'Canadian buying guide'], [frGuide, 'Guide canadien en français']];
  for (const [path, label] of guides.filter(([path]) => path !== route)) {
    const link = document.createElement('a');
    link.href = path;
    link.textContent = label;
    link.hreflang = languageForRoute(path);
    if (path === frGuide) link.lang = 'fr-CA';
    nav.append(link);
  }
  const intro = main.querySelector('.shop-intro,.ed-hero,.pure-policy-intro');
  if (intro) intro.after(nav);
  else main.append(nav);
}

module.exports = {renderUSGuide, publishMarket};
