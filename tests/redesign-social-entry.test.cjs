'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const {installSocialEntry, shortRedirects} = require('../redesign/integration/social-entry.cjs');
const {installShell} = require('../redesign/integration/shell.cjs');
const catalog = require('../lib/catalog.json');
const introductions = require('../redesign/integration/product-intros.json');
const context = {
  byId: new Map(catalog.map(product => [product.id,product])),
  images: new Map(require('../assets/products-pure/manifest.json').map(row =>
    [JSON.stringify([row.product_id, row.size]), '/' + row.file])),
  reports: require('../data/supplier-coas.json').reports
};
const assets = {'product-share.css':'/product-share.css','product-share.js':'/product-share.js','social-entry.css':'/social-entry.css'};
const shareClient = fs.readFileSync('redesign/client/product-share.js', 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

test('The social landing page has three documented products, one CTA and no navigation runtime', t => {
  const dom = new JSDOM(fs.readFileSync('redesign/package/site/support/index.html'));
  t.after(() => dom.window.close());
  const {document} = dom.window;
  const candidates = new Map([...context.images.values()].map(src => [src,'/small.webp 96w, /medium.webp 240w, /big.webp 800w']));
  installShell(document, '/start');
  installSocialEntry(document, '/start', context, assets, candidates);
  assert.equal(document.querySelector('header,nav,footer,script,dialog'),null);
  assert.equal(document.querySelectorAll('link[rel=stylesheet]').length,1);
  assert.equal(document.querySelectorAll('main h1').length,1);
  assert.equal(document.querySelectorAll('a').length,4);
  assert.equal(document.querySelector('.start-cta').getAttribute('href'), '/shop');
  assert.match(document.body.textContent,/Laboratory research only\. Not for human or animal use\./);
  assert.match(document.querySelector('.labs-trust').textContent,/supplier samples/);
  const links = [...document.querySelectorAll('.start-compound')];
  assert.deepEqual(links.map(a => a.getAttribute('href')),['/product/bpc-157','/product/retatrutide','/product/ghk-cu']);
  for (const link of links) {
    const id = link.getAttribute('href').split('/').at(-1);
    const product = context.byId.get(id);
    const text = link.querySelector('[data-plain-intro]').textContent;
    assert.equal(text,introductions[id]);
    assert.ok(text.split(/\s+/).length >= 12 && text.split(/\s+/).length <= 20);
    assert.ok(context.reports.some(row => row.product_id === id && row.size === product.variants[0].size));
    assert.equal(link.querySelector('img').getAttribute('srcset'),'/small.webp 96w, /medium.webp 240w');
  }
});

test('Short links map every catalog product to its own market and do not accept arbitrary targets', () => {
  const rules = shortRedirects(catalog);
  assert.equal(new Set(rules.map(rule => rule.source)).size,2*catalog.length);
  for (const product of catalog) for (const prefix of ['', '/ca']) {
    const source = prefix + '/p/' + product.id;
    assert.deepEqual(rules.find(rule => rule.source === source),
      {source,destination:prefix + '/product/' + product.id,statusCode:301});
  }
  assert.throws(() => shortRedirects([{id:'../account'}]), /Invalid product/);
});

function fixture(t, route = '/product/bpc-157') {
  const dom = new JSDOM('<main data-detail-product="bpc-157"><div class="detail-copy"><a data-product-rating="bpc-157" href="#reviews">Reviews</a></div><select id="detail-size"><option>5mg</option><option>10mg</option></select></main>',
    {url:'https://preview.example'+route+'?qty=10&utm_source=private#reviews', runScripts:'outside-only'});
  t.after(() => dom.window.close());
  const {window} = dom;
  const doc = window.document;
  installSocialEntry(doc,route,context,assets);
  const node = doc.querySelector('[data-product-share]');
  assert.equal(doc.querySelectorAll('[data-product-rating]').length,1);
  const field = node.querySelector('textarea');
  assert.ok(field.readOnly);
  assert.match(field.value,/Laboratory research only\. Not for human or animal use\./);
  assert.ok(!field.value.includes('preview.example'));
  window.eval(shareClient);
  return {window,node,field,summary:node.querySelector('summary'),copy:node.querySelector('button'),size:doc.querySelector('select')};
}

test('Native sharing preserves the Canadian market and only includes the chosen size', async t => {
  const {window,node,summary,size} = fixture(t,'/ca/product/bpc-157');
  let request;
  window.navigator.share = async payload => {request = payload;};
  size.selectedIndex = 1;
  summary.click();
  await settle();
  assert.equal(node.open,false);
  assert.equal(request.url,'https://getpurelabs.com/ca/p/bpc-157?size=10mg');
  assert.ok(request.text.includes(introductions['bpc-157']));
  assert.ok(request.text.includes('Laboratory research only.'));
  assert.equal(node.querySelector('textarea').value, request.text + '\n' + request.url);
});

test('Desktop fallback lets a user preview and copy the caption, or select it when clipboard access is blocked', async t => {
  const {window,node,field,summary,copy,size} = fixture(t);
  let copied;
  window.navigator.clipboard = {writeText:async value => {copied = value;}};
  summary.click();
  assert.ok(node.open);
  assert.equal(copied,undefined);
  assert.ok(field.value.endsWith('https://getpurelabs.com/p/bpc-157'));
  size.selectedIndex = 1;
  size.dispatchEvent(new window.Event('change'));
  assert.ok(field.value.endsWith('/p/bpc-157?size=10mg'));
  copy.click();
  await settle();
  assert.equal(copied,field.value);
  assert.equal(node.querySelector('[role=status]').textContent,'Caption and link copied.');
  window.navigator.clipboard.writeText = async () => {throw Error('Blocked');};
  copy.click();
  await settle();
  assert.equal(field.selectionStart,0);
  assert.equal(field.selectionEnd,field.value.length);
  assert.equal(node.querySelector('[role=status]').textContent,'Copy the selected caption and link.');
});

test('Cancelling a native sheet is final, while an unavailable sheet leaves a manual fallback', async t => {
  const {window,node,summary} = fixture(t);
  window.navigator.share = async () => {throw new window.DOMException('Cancelled','AbortError');};
  summary.click();
  await settle();
  assert.equal(node.open,false);
  window.navigator.share = async () => {throw new window.DOMException('Blocked','NotAllowedError');};
  summary.click();
  await settle();
  assert.ok(node.open);
});
