'use strict';
const {organizationSchema} = require('../../lib/business-profile.cjs');
const {site} = require('../../config/site.ts');
const brandText = value => value.replace(/\bPURE\b(?! Labs\b)/g, 'PURE Labs');
function applyBrand(document, route) {
  document.title = brandText(document.title.trim());
  if (!document.title.includes('PURE Labs')) document.title += ' | PURE Labs';
  for (const heading of document.querySelectorAll('h1, .guide-meta, .ap-eyebrow')) {
    if (heading.textContent.includes('PURE Labs')) continue;
    const walker = document.createTreeWalker(heading,4);
    while (walker.nextNode()) walker.currentNode.data = brandText(walker.currentNode.data);
  }
  for (const image of document.querySelectorAll('img[alt]')) {
    image.alt = brandText(image.alt);
    if (image.alt && image.closest('[data-shop-card],.detail-image,.hero-stage') && !image.alt.includes('PURE Labs')) image.alt='PURE Labs '+image.alt;
  }
  const description = document.querySelector('meta[name="description"]');
  if (description) description.content=brandText(description.content);
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    const data=JSON.parse(script.textContent);
    function visit(node) {
      if (!node || typeof node !== 'object') return;
      if (['Organization','Brand','WebSite'].includes(node['@type']) && node.name==='PURE') node.name='PURE Labs';
      if (node['@type']==='Organization' && route==='/' && node['@id']===site.origin+'/#organization') Object.assign(node,organizationSchema(site));
      for (const value of Object.values(node)) visit(value);
    }
    visit(data);
    script.textContent=JSON.stringify(data).replaceAll('<','\\u003c');
  }
}
function trustStrip() {
  return '<nav class="labs-trust" aria-label="Reports and shipping"><a href="/testing-process">Third-party tests on listed samples</a><a href="/coas">Original lab PDFs</a><a href="/shipping-policy">Ontario to eligible US &amp; Canadian addresses</a><a href="/shipping-policy">Free standard shipping from US$100 or CA$150</a></nav>';
}
module.exports={applyBrand,trustStrip};
