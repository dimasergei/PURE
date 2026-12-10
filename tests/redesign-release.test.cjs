'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {inspectPage, issueCollector, localUrl, pageFile} = require('../redesign/verify.cjs');

const record = {url: '/research-example', canonical: '/research-example', title: 'Example | PURE', description: 'A published example.', owner: 'integrated', indexable: true};
const valid = '<!doctype html><html><head><title>Example | PURE</title><meta name="description" content="A published example."><meta name="robots" content="index,follow"><link rel="canonical" href="https://getpurelabs.com/research-example"><script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage"}</script></head><body><main><h1>Example</h1><section id="method">Method</section></main></body></html>';

test('release metadata gate accepts a crawlable canonical document', () => {
  const dom = new JSDOM(valid); const issues = issueCollector();
  const result = inspectPage(dom.window.document, record, issues.add);
  assert.equal(result.canonical, 'https://getpurelabs.com/research-example');
  assert.ok(result.ids.has('method'));
  assert.deepEqual(issues.values(), []);
  dom.window.close();
});

test('release gate accumulates independent metadata and hydration failures across pages', () => {
  const issues = issueCollector();
  const broken = valid.replace('content="index,follow"', 'content="noindex,follow"')
    .replace('https://getpurelabs.com/research-example', 'https://getpurelabs.com/wrong')
    .replace('{"@context":"https://schema.org","@type":"WebPage"}', '{invalid')
    .replace('</head>', '<script src="/assets/pure-design/store.js"></script></head>')
    .replace('</main>', '<h1>Another heading</h1><p id="method">Repeated ID</p></main>');
  for (const url of ['/research-example', '/another-example']) {
    const dom = new JSDOM(broken);
    inspectPage(dom.window.document, {...record, url, canonical: url}, issues.add);
    dom.window.close();
  }
  const errors = issues.values();
  for (const code of ['canonical-mismatch', 'indexable-blocked', 'jsonld-parse', 'legacy-spa', 'heading-count', 'duplicate-id']) assert.ok(errors.some(error => error.code === code), code);
  assert.equal(errors.find(error => error.code === 'legacy-spa').routes.length, 2);
  assert.equal(errors.find(error => error.code === 'duplicate-id').routes.length, 2);
});

test('release resolver uses public namespace output and keeps relative anchors on their page', () => {
  assert.equal(pageFile('/tmp/release-output', {url: '/', owner: 'integrated'}), '/tmp/release-output/__pure_design/pages/index.html');
  assert.equal(pageFile('/tmp/release-output', {url: '/product/bpc-157', owner: 'integrated'}), '/tmp/release-output/__pure_design/pages/product/bpc-157/index.html');
  assert.equal(pageFile('/tmp/release-output', {url: '/checkout', owner: 'native'}), '/tmp/release-output/account.html');
  assert.equal(localUrl('#method', '/research-example').pathname, '/research-example');
  assert.equal(localUrl('https://www.getpurelabs.com/coas', '/').pathname, '/coas');
  assert.equal(localUrl('https://example.org/reference', '/'), null);
  assert.equal(localUrl('mailto:support@getpurelabs.com', '/'), null);
  assert.equal(localUrl('data:image/svg+xml;base64,test', '/'), null);
});
