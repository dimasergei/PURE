'use strict';

// A preview-only, same-origin viewport for reviewing the actual delivered pages.
// It is never emitted by a local or production build and makes no API requests.
const fs = require('node:fs');
const path = require('node:path');

module.exports = function writePreviewReview(outputDirectory, environment = process.env.VERCEL_ENV) {
  const target = path.join(outputDirectory, '__pure_design', 'review.html');
  if (environment !== 'preview') {
    fs.rmSync(target, { force: true });
    return;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>PURE responsive release review</title>
<style>html{color-scheme:light;font:14px system-ui,sans-serif;background:#e6e9eb;color:#17252c}body{margin:0}header{padding:12px 18px;background:#102029;color:#fff;display:flex;align-items:center;gap:16px;flex-wrap:wrap}h1{font-size:15px;margin:0}label{display:flex;align-items:center;gap:7px}select,button{font:inherit;padding:7px 9px;border:1px solid #acb7bd;border-radius:4px;background:#fff;color:#17252c}main{padding:18px;overflow:auto}iframe{display:block;margin:0 auto;background:#fff;border:0;box-shadow:0 4px 24px #10202926;width:390px;height:844px}p{margin:0;font-size:12px;color:#c6d0d6}</style></head>
<body><header><h1>PURE · Responsive release review</h1><label>Page <select id="page"><option value="/">Home</option><option value="/shop">Catalogue</option><option value="/product/bpc-157?size=10mg">Product</option><option value="/cart">Cart</option><option value="/checkout">Checkout</option><option value="/research-documentation">Resources</option><option value="/research-documentation/what-are-peptides">Guide</option><option value="/research-tools/mass-concentration">Calculator</option><option value="/research-glossary">Glossary</option><option value="/faq">FAQ</option><option value="/coas">Testing</option><option value="/shipping-policy">Shipping</option><option value="/volume-pricing">Volume Pricing</option></select></label><label>Width <select id="width"><option>320</option><option>375</option><option selected>390</option><option>430</option><option>768</option><option>1024</option><option>1440</option></select></label><button id="load" type="button">Load page</button><p>Preview only · Same-origin pages · No orders are submitted by this viewer.</p></header>
<main><iframe id="review" title="Responsive website review" src="/"></iframe></main>
<script>const frame=document.getElementById('review');document.getElementById('width').addEventListener('change',event=>{frame.style.width=event.target.value+'px'});document.getElementById('load').addEventListener('click',()=>{frame.src=document.getElementById('page').value});</script></body></html>`, 'utf8');
};
