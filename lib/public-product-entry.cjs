'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {site} = require('./public-site.cjs');
const catalog = require('./catalog.json');
const images = require('../assets/products-pure/manifest.json');
const {detail} = require('../atlas-catalog.js');
const art = new Map(images.map(row => [row.product_id + ':' + row.size, '/' + row.file]));
const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

function price(value, options={}) {
  const text = new Intl.NumberFormat('en-US', {style:'currency',currency:'USD',minimumFractionDigits:options.trimWhole && Number.isInteger(value) ? 0 : 2}).format(value);
  return '<span class="pure-price" data-usd-cents="'+Math.round(value*100)+'" data-price-code="true" data-price-base="false" data-price-trim-whole="'+!!options.trimWhole+'"><span class="pure-price-value">'+text+'</span></span>';
}

function handle(req, res, params) {
  if (!['GET','HEAD'].includes(req.method)) {
    res.setHeader('Allow','GET, HEAD');
    return res.status(405).end();
  }
  const p = catalog.find(row => row.id === params.get('product'));
  if (!p) return res.status(404).end();
  const v = p.variants.find(row => row.size === params.get('size')) || p.variants[0];
  const url = '/product/' + encodeURIComponent(p.id), canonical = site.origin + url;
  const title = p.name + ' ' + v.size + ' | PURE';
  const related = catalog.filter(row => row.id !== p.id && row.group === p.group).slice(0,6);
  const markup = detail(p,v,{price,image:(item,size) => art.get(item.id+':'+size),groups:site.catalogGroups,ruo:site.ruo},related);
  const schema = {'@context':'https://schema.org','@type':'Product',name:p.name,description:p.blurb,sku:p.id,brand:{'@type':'Brand',name:'PURE'},url:canonical,image:site.origin + art.get(p.id+':'+v.size)};
  const meta = '<link rel="canonical" href="'+escape(canonical)+'"><meta name="description" content="'+escape(p.blurb)+'"><meta property="og:type" content="product"><meta property="og:title" content="'+escape(title)+'"><meta property="og:description" content="'+escape(p.blurb)+'"><meta property="og:url" content="'+escape(canonical)+'"><meta property="og:image" content="'+escape(schema.image)+'"><meta name="twitter:title" content="'+escape(title)+'"><meta name="twitter:description" content="'+escape(p.blurb)+'"><script type="application/ld+json">'+JSON.stringify(schema).replace(/</g,'\\u003c')+'</script>';
  const returnTo = url + '?size=' + encodeURIComponent(v.size);
  const html = fs.readFileSync(path.join(__dirname,'public-catalog-shell.html'),'utf8')
    .replace(/<title\b[^>]*>[^<]*<\/title>/i,() => '<title>'+escape(title)+'</title>')
    .replace(/<link\b(?=[^>]*\brel=["']canonical["'])[^>]*>/gi,'')
    .replace(/<meta\b(?=[^>]*\b(?:name|property)=["'](?:description|robots|og:(?:type|url|title|description|image)|twitter:(?:title|description|image))["'])[^>]*>/gi,'')
    .replace(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi,'')
    .replace('</head>',() => meta+'</head>')
    .replace(/(name="returnTo" value=")[^"]*/g,(_,opening)=>opening+escape(returnTo))
    .replace(/(age_gate=prompt(?:&amp;|&)returnTo=)[^"&]*/g,(_,opening)=>opening+encodeURIComponent(returnTo))
    .replace('id="pure-query-main"','id="ap-main"').replace('href="#pure-query-main"','href="#ap-main"')
    .replace('<!-- public-catalog-results -->',() => markup);
  res.setHeader('Content-Type','text/html; charset=utf-8');
  return res.status(200).end(req.method==='HEAD'?undefined:html);
}
module.exports = {handle, price};
