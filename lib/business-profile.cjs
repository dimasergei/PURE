'use strict';

const profile = require('../config/business-profile.json');
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
const phoneURL = value => { const digits=String(value).replace(/\D/g,''); return '+'+(digits.length===10?'1':'')+digits; };

function organizationSchema(site) {
  const home = new URL('/', site.origin).href;
  return {
    '@type':'Organization', '@id':home+'#organization', name:site.name, url:home,
    description:'PURE supplies laboratory research compounds from Waterloo, Ontario, with Canadian ordering, local pickup and product documentation.',
    logo:new URL('/apple-touch-icon-pure.png',home).href,
    email:site.support.email, telephone:phoneURL(site.company.phone),
    sameAs:profile.profiles.map(item=>item.url),
    location:{'@type':'Place',name:'Waterloo, Ontario, Canada',address:{'@type':'PostalAddress',addressLocality:profile.location.city,addressRegion:profile.location.region,addressCountry:profile.location.country}},
    contactPoint:{'@type':'ContactPoint',contactType:'Customer support',email:site.support.email,telephone:phoneURL(site.company.phone),url:new URL('/contact',home).href},
    hasMerchantReturnPolicy:{'@type':'MerchantReturnPolicy','@id':new URL('/refund-policy#returns',home).href,applicableCountry:profile.location.country,merchantReturnLink:new URL('/refund-policy',home).href}
  };
}

function aboutContent(site,local) {
  const areaNames=new Intl.ListFormat('en-CA',{type:'conjunction'}).format(local.service_areas);
  return `<header class="pure-business-intro"><p class="ap-eyebrow">ABOUT PURE</p><h1 id="pure-about-title">Research compounds from Waterloo, Ontario.</h1><p>PURE supplies research peptides, blends and laboratory supplies. We prepare and fulfill orders from Waterloo and help customers confirm the product, strength, documentation and delivery arrangements for their order.</p><p><a class="ap-button" href="/shop">Explore the catalogue</a> <a class="ap-button ap-button-secondary" href="/contact">Contact PURE</a></p></header>
  <div class="pure-business-grid"><section aria-labelledby="pure-about-orders"><h2 id="pure-about-orders">Ordering across Canada</h2><p>Product pages list each vial size and its current price. Canadian orders use the same Canadian price through the order summary and payment page. Available shipping services and the final total are confirmed at checkout.</p><p>Eligible Canadian merchandise orders qualify for free economy and standard shipping from <span data-cad-cents="${site.shipping.freeThresholdCents}" data-price-trim-whole="true">${escape(site.shipping.freeThresholdLabel)}</span> after discounts. Processing and carrier transit are separate; review the <a href="/shipping-policy">shipping policy</a> for estimates and conditions.</p><p><a href="/bulk-orders">Bulk ordering</a> combines strengths of the same compound toward its quantity tier. The builder shows the actual unit prices and total.</p></section>
  <section aria-labelledby="pure-about-local"><h2 id="pure-about-local">Waterloo pickup and local delivery</h2><p>Arrange pickup in Waterloo or ask about local delivery in ${escape(areaNames)}. We confirm availability, price and timing before payment.</p><p>${escape(local.pickup_instructions)} ${escape(local.customer_hours || '')}</p><p><a href="/local">Arrange a local order</a></p></section>
  <section aria-labelledby="pure-about-testing"><h2 id="pure-about-testing">Product documentation</h2><p>The <a href="/coas">testing library</a> identifies the supplier sample, strength, reported lot and available original laboratory documents. A supplier report describes the sample named on that report. Its presence does not establish which lot will be assigned to your order.</p><p>Ask for the lot identifier and matching report before relying on a result for a particular vial. Our <a href="/research-documentation/reading-a-coa">annotated certificate guide</a> shows how to read an actual report and distinguish measured results from untested properties.</p></section>
  <section aria-labelledby="pure-editorial-process"><h2 id="pure-editorial-process">How we publish product information</h2><p>PURE publishes this site and its <a href="/research-documentation">documentation guides</a>. We distinguish catalogue specifications, supplier reports and findings in cited scientific sources. Each guide identifies its publication or update date and links to the sources used.</p><p>We correct unsupported statements and record the limits of the underlying evidence. Supplier reports and cited papers are not endorsements of PURE. To report an error, send the page address and the relevant source through our <a href="/corrections-policy">corrections process</a>.</p></section></div>
  <section class="pure-business-contact" aria-labelledby="pure-about-contact"><h2 id="pure-about-contact">Reach PURE</h2><dl><div><dt>Business location</dt><dd>Waterloo, Ontario, Canada</dd></div><div><dt>Email</dt><dd><a href="mailto:${escape(site.support.email)}">${escape(site.support.email)}</a></dd></div><div><dt>Phone</dt><dd><a href="tel:${escape(phoneURL(site.company.phone))}">${escape(site.company.phone)}</a></dd></div></dl><nav aria-label="PURE social profiles">${profile.profiles.map(item=>'<a href="'+escape(item.url)+'" rel="me noopener" target="_blank">'+escape(item.name)+'</a>').join('')}</nav><p>For an existing order, include your order number and checkout email. For a documentation request, include the compound, vial size and lot identifier if available.</p><p><a href="/refund-policy">Returns and refunds</a> · <a href="/shipping-policy">Shipping and fulfillment</a> · <a href="/contact">Support form</a></p><p>${escape(site.ruo)}</p></section>`;
}

module.exports={organizationSchema,aboutContent};
