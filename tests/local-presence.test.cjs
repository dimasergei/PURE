'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const {buildLocalPresence, localBusinessSchema, googleURL} = require('../scripts/local-presence-build.cjs');
const confirmed = require('../config/local-presence.json');
const site = {name:'PURE', origin:'https://getpurelabs.com',company:{phone:'647-792-9074'},support:{email:'support@getpurelabs.com'},minimumAge:21,ruo:'For laboratory research only.'};
const base = {region_name:'Waterloo Region',public_address:null,customer_hours:null,pickup_instructions:null,delivery_area:null,google_maps_url:null,google_review_url:null};

function fixture(t, config=base) {
  const out=fs.mkdtempSync(path.join(os.tmpdir(),'pure-local-'));
  t.after(()=>fs.rmSync(out,{recursive:true,force:true}));
  fs.writeFileSync(path.join(out,'shipping-policy.html'),'<!doctype html><html><head><title>Policy</title><link rel="stylesheet" href="/pure-policy.css"></head><body class="ap-site pure-policy-page"><a href="#pure-policy-main">Skip to content</a><main id="pure-policy-main"><h1>Policy</h1></main><footer><a href="/contact">Contact us</a></footer><script src="/storefront-v2.js"></script></body></html>');
  fs.writeFileSync(path.join(out,'admin-orders.html'),'<footer><a href="/contact">Contact us</a></footer>');
  buildLocalPresence(out,site,config);
  const dom=new JSDOM(fs.readFileSync(path.join(out,'local.html'),'utf8'));
  t.after(()=>dom.window.close());
  return {out,doc:dom.window.document};
}

test('unknown Google and premises details are not fabricated in the public page',t=>{
  const {out,doc}=fixture(t);
  assert.equal(doc.querySelector('#ap-main'),null,'client router cannot replace local page');
  assert.equal(doc.querySelector('a[href="#pure-local-main"]').textContent,'Skip to content');
  assert.equal(doc.querySelector('a[href*="g.page"]'),null);
  assert.equal(doc.querySelector('address'),null);
  assert.equal(localBusinessSchema(site,base),null);
  assert.match(doc.querySelector('main').textContent,/before an order is placed/);
  assert.match(doc.querySelector('main').textContent,/ask about free local delivery/i);
  assert.equal(doc.querySelector('form[data-local-inquiry] [name="message"]').maxLength,3600);
  assert.equal(doc.querySelector('form[data-local-inquiry] [name="consent"]').required,true);
  assert.equal(doc.querySelector('form[data-local-inquiry]').method,'post');
  assert.equal(doc.querySelector('form[data-local-inquiry] button[type="submit"]').disabled,true);
  assert.equal(doc.querySelectorAll('footer a[href="/local"]').length,1);
  assert.equal(doc.querySelectorAll('script[src="/marketing-analytics.js"]').length,1);
  assert.equal(fs.readFileSync(path.join(out,'admin-orders.html'),'utf8').includes('/local'),false);
  for(const asset of ['local-inquiry.js','local-engagement.js','local-engagement.css'])assert.ok(fs.existsSync(path.join(out,asset)));
  buildLocalPresence(out,site,base);
  const second=new JSDOM(fs.readFileSync(path.join(out,'local.html'),'utf8'));
  assert.equal(second.window.document.querySelectorAll('footer a[href="/local"]').length,1);
  assert.equal(second.window.document.querySelectorAll('script[src="/marketing-analytics.js"]').length,1);
  second.window.close();
});

test('a real confirmed review URL is available to every visitor without rewards or rating gates',t=>{
  const {doc}=fixture(t,{...base,google_review_url:'https://g.page/r/confirmed-fixture/review'});
  const link=doc.querySelector('.pure-local-review a');
  assert.equal(link.href,'https://g.page/r/confirmed-fixture/review');
  assert.equal(link.getAttribute('rel'),'noopener noreferrer');
  assert.match(doc.querySelector('.pure-local-review').textContent,/honest review/);
  assert.match(doc.querySelector('.pure-local-review').textContent,/do not earn rewards or store credit/);
  assert.equal(doc.querySelector('.pure-local-review select, .pure-local-review input'),null);
  assert.doesNotMatch(doc.querySelector('.pure-local-review').textContent,/5.star|five.star|\$50/i);
});

test('only actual HTTPS Google destinations can be configured',()=>{
  for(const value of ['javascript:alert(1)','https://google.com.evil.test/maps/place/pure','https://evil.test/review','https://g.page@evil.test/r/id/review','https://www.google.com/maps/search/PURE'])assert.throws(()=>googleURL(value,'review'));
  assert.equal(googleURL(null,'review'),null);
  assert.equal(googleURL('https://maps.app.goo.gl/fixture','maps'),'https://maps.app.goo.gl/fixture');
});

test('premises schema requires a complete confirmed address and never invents ratings or hours',()=>{
  assert.throws(()=>localBusinessSchema(site,{...base,public_address:{city:'Waterloo'}}),/Incomplete/);
  const schema=localBusinessSchema(site,{...base,public_address:{street:'1 Test Street',city:'Waterloo',region:'ON',postal_code:'N2L 1A1',country:'CA'}});
  assert.equal(schema.address.streetAddress,'1 Test Street');
  assert.equal(schema.aggregateRating,undefined);
  assert.equal(schema.openingHoursSpecification,undefined);
  assert.equal(schema.areaServed,undefined);
});

test('service-area schema publishes confirmed availability without a street address',()=>{
  const schema=localBusinessSchema(site,confirmed);
  assert.equal(schema['@type'],'Service');
  assert.equal(schema.provider['@id'],site.origin+'/#organization');
  assert.equal(schema.address,undefined);
  assert.deepEqual(schema.hoursAvailable,[
    {'@type':'OpeningHoursSpecification',dayOfWeek:['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'].map(day=>'https://schema.org/'+day),opens:'09:00',closes:'19:00'}
  ]);
  assert.deepEqual(schema.areaServed,['Waterloo','Kitchener','Cambridge'].map(name=>({'@type':'City',name})));
  assert.equal(schema.aggregateRating,undefined);
  assert.equal(schema.hasMap,undefined);
});

test('invalid or duplicate confirmed hours and service areas fail instead of publishing misleading schema',()=>{
  for(const opening_hours of [
    'Monday 9–5',
    [{days:['Funday'],opens:'09:00',closes:'21:00'}],
    [{days:['Monday','Monday'],opens:'09:00',closes:'21:00'}],
    [{days:[],opens:'09:00',closes:'21:00'}],
    [{days:['Monday'],opens:'29:00',closes:'21:00'}],
    [{days:['Monday'],opens:'09:00',closes:'18:90'}],
    [{days:['Monday'],opens:900,closes:'21:00'}]
  ])assert.throws(()=>localBusinessSchema(site,{...confirmed,opening_hours}),/opening hours/);
  for(const service_areas of ['Waterloo',[''],['Waterloo',' waterloo '],['Waterloo\nCity'],[null]])
    assert.throws(()=>localBusinessSchema(site,{...confirmed,service_areas}),/service area/);
});

test('confirmed local page offers free discreet delivery, confirmed arrangements and inquiry-before-payment copy',t=>{
  const {doc}=fixture(t,confirmed);
  const text=doc.querySelector('main').textContent;
  assert.match(text,/Free local delivery in Waterloo, Kitchener and Cambridge/);
  assert.match(text,/Timing and availability are confirmed before payment/);
  assert.match(text,/Discreet packaging/);
  assert.match(text,/Pickup is by prior arrangement/);
  assert.match(text,/Daily, 9 a\.m\. to 7 p\.m\. Eastern/);
  assert.doesNotMatch(text,/walk.ins|street address|visit PURE/i);
  assert.equal(doc.querySelector('address'),null);
  assert.equal(doc.querySelector('[data-local-service="delivery"]').textContent,'Arrange free delivery');
  assert.equal(doc.querySelector('[name="service"] option[value="delivery"]').textContent,'Free local delivery');
  assert.match(text,/before an order is placed/);
  assert.match(text,/catalogue listing is not a local stock reservation/i);
  assert.match(text,/preparation time and the delivery window separately/);
  assert.match(text,/Sending this form does not reserve stock or collect payment/);
  assert.equal(doc.querySelector('.pure-local-review a').href, confirmed.google_review_url);
  assert.doesNotMatch(text,/same.day|guaranteed delivery|5.star/i);
});

test('Waterloo catalog, pickup questions and canonical metadata are available without JavaScript', t => {
  const {out, doc} = fixture(t, confirmed);
  const catalog = require('../lib/catalog.json');
  const table = doc.querySelector('table[aria-labelledby="local-catalog-title"]');
  const ids = ['bpc-157', 'tb-500', 'ghk-cu', 'tirzepatide', 'retatrutide'];
  const rows = [...table.tBodies[0].rows];
  assert.deepEqual(rows.map(row => row.querySelector('a').getAttribute('href')), ids.map(id => '/product/' + id));
  for (const [index, row] of rows.entries()) {
    const product = catalog.find(item => item.id === ids[index]);
    assert.equal(row.querySelector('a').textContent, product.name);
    assert.deepEqual(row.cells[1].textContent.replaceAll(' ', '').split(','), product.variants.map(variant => variant.size));
  }
  assert.ok(doc.querySelector('main a[href="/coas"]'));
  assert.ok(doc.querySelector('main a[href="/research-documentation/reading-a-coa"]'));

  fs.mkdirSync(path.join(out, 'assets'));
  for (const name of ['pure-packaging-studio.webp', 'pure-link-preview.jpeg']) {
    fs.copyFileSync(path.join(__dirname, '../assets', name), path.join(out, 'assets', name));
  }
  const publicSite = require('../config/site.ts').site;
  require('../seo-build.cjs').buildHeadSEO(out, publicSite);
  const dom = new JSDOM(fs.readFileSync(path.join(out, 'local.html'), 'utf8'));
  t.after(() => dom.window.close());
  const published = dom.window.document;
  const canonical = publicSite.origin + '/local';
  assert.equal(published.querySelector('link[rel="canonical"]').href, canonical);
  assert.match(published.title, /Research Peptides in Waterloo/);
  assert.match(published.querySelector('meta[name="description"]').content, /Waterloo, Ontario/);
  const graph = JSON.parse(published.querySelector('script[type="application/ld+json"]').textContent)['@graph'];
  assert.equal(graph.find(node => node['@type'] === 'Service').url, canonical);
  const questions = [...doc.querySelectorAll('main details summary')].map(summary => summary.textContent);
  assert.deepEqual(questions, [
    'Can I pick up a peptide order today?',
    'How do I check delivery for my postal code?',
    'Can I order research peptides for delivery in Kitchener?',
    'How do Cambridge orders work?'
  ]);
  assert.deepEqual(graph.find(node => node['@type'] === 'FAQPage').mainEntity.map(item => item.name), questions);
  const sitemap = new JSDOM(fs.readFileSync(path.join(out, 'sitemap.xml'), 'utf8'), {contentType: 'application/xml'});
  t.after(() => sitemap.window.close());
  assert.equal([...sitemap.window.document.querySelectorAll('loc')].filter(loc => loc.textContent === canonical).length, 1);
});
