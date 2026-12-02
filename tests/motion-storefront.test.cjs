'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {describe, it} = require('node:test');
const {JSDOM} = require('jsdom');
const customerConfig = require('../api/customer-config');
const catalog = require('../lib/catalog.json');
const {site} = require('../lib/public-site.cjs');
const reports = require('../data/supplier-coas.json').reports;
const {rewrites} = require('../vercel.json');
const publicRoot = path.resolve(__dirname, '../public-build');
const {routes, queryRoute} = require('../motion/motion-routes.cjs');
const isPublished = fs.existsSync(path.join(publicRoot, '_next/static'));

// The legacy build runs tests before Next exports and publishes its static assets.
const skip = !isPublished && process.env.PURE_EXPECT_MOTION_PUBLISH !== '1'
  ? 'Run after the motion storefront has been published to public-build.'
  : false;

function checkDocument(html, route, canonicalPath, verify) {
  const canonical = new URL(canonicalPath, site.origin).href;
  const dom = new JSDOM(html, {url: canonical});
  try {
    const page = dom.window.document;
    const wrappers = page.querySelectorAll('#pure-storefront-document');
    assert.equal(wrappers.length, 1, route + ' must have one motion storefront boundary');
    const wrapper = wrappers[0];
    assert.equal(wrapper.dataset.pureRoute, route);
    assert.equal(wrapper.querySelectorAll('main').length, 1, route + ' main landmark');
    assert(page.body.classList.contains('pure-motion-store'), route + ' body theme');
    assert.equal(page.head.querySelectorAll('title').length, 1, route + ' title count');
    assert(page.title.trim(), route + ' title');
    assert.equal(page.head.querySelectorAll('link[rel=canonical]').length, 1, route + ' canonical count');
    assert.equal(page.head.querySelector('link[rel=canonical]').href, canonical);
    assert.equal(page.head.querySelector('meta[property="og:url"]')?.content, canonical);
    assert(page.head.querySelector('meta[name="description"]')?.content.trim(), route + ' description');
    verify(page, wrapper);
  } finally {
    dom.window.close();
  }
}

async function queryPage(publicPath, search) {
  const rule = rewrites.find(item => item.source === publicPath);
  assert(rule, publicPath + ' public rewrite');
  const url = new URL(rule.destination, site.origin);
  assert.equal(url.pathname, '/api/customer-config');
  new URLSearchParams(search).forEach((value, key) => url.searchParams.set(key, value));
  const response = {
    headers: {}, code: 0, body: '',
    setHeader(key, value) { this.headers[key.toLowerCase()] = value; },
    status(code) { this.code = code; return this; },
    end(body) { this.body = body; }
  };
  await customerConfig({method: 'GET', url: url.pathname + url.search}, response);
  assert.equal(response.code, 200);
  assert.match(response.headers['content-type'], /text\/html/);
  return response.body;
}

describe('published motion storefront', {skip}, () => {
  it('serves each public route with its own canonical, product data and loadable Next chunks', () => {
    const products = new Map(catalog.map(product => ['product/' + product.id, product]));
    const views = routes.filter(route => route !== queryRoute);
    assert(views.includes(''), 'the optional catch-all includes the homepage');
    assert.deepEqual(new Set(views.filter(route => route.startsWith('product/'))), new Set(products.keys()));
    const chunks = new Set();
    for (const route of views) {
      const html = fs.readFileSync(path.join(publicRoot, (route || 'index') + '.html'), 'utf8');
      checkDocument(html, route || 'home', '/' + route, (page, wrapper) => {
        const assets = [...page.querySelectorAll('script[src^="/_next/static/"]')];
        assert(assets.length > 0, (route || 'home') + ' Next runtime');
        assets.forEach(script => chunks.add(new URL(script.src).pathname));
        const product = products.get(route);
        if (!product) return;
        const graph = [...page.querySelectorAll('script[type="application/ld+json"]')]
          .flatMap(script => { const json = JSON.parse(script.textContent); return json['@graph'] || [json]; });
        const record = graph.find(item => item['@type'] === 'Product');
        assert.equal(record?.url, site.origin + '/' + route);
        assert.equal(record.name, product.name);
        assert(wrapper.querySelector('main h1')?.textContent.includes(product.name), route + ' product heading');
      });
    }
    for (const chunk of chunks) assert(fs.statSync(path.join(publicRoot, decodeURIComponent(chunk))).size > 0, chunk);
  });

  it('renders a real shopping link and the catalog vial before campaign or motion scripts start', () => {
    const html = fs.readFileSync(path.join(publicRoot, 'index.html'), 'utf8');
    checkDocument(html, 'home', '/', (page, wrapper) => {
      const stage = wrapper.querySelector('main [data-atlas-hero]');
      assert.equal(wrapper.querySelectorAll('main h1').length, 1);
      assert.equal(wrapper.querySelectorAll('main [data-pure-home-pending]').length, 0);
      assert.equal(stage?.querySelector('[data-story-shop]')?.getAttribute('href'), '/shop');
      assert.match(stage?.textContent || '', /laboratory research only/i);
      assert.equal(wrapper.querySelectorAll('[data-atlas-select]').length, 4);
      assert(wrapper.querySelector('[data-atlas-home] [data-home-bulk]'));
      assert(wrapper.querySelector('[data-atlas-home] a[href*="coas/search"]'));
      assert.doesNotMatch(stage.textContent, /buy one|get one|bogo/i);
      const asset = stage.querySelector('.ah-vial-motion img');
      assert.equal(asset.getAttribute('src'), '/motion-media/bpc-157-5mg.webp');
      assert.deepEqual([asset.width, asset.height], [492, 1167]);
      assert(fs.statSync(path.join(publicRoot, asset.getAttribute('src'))).size > 0);
    });
  });

  it('preserves head metadata and inline content without rendering whitespace sibling nodes before hydration', () => {
    const {hydrationHead} = require('../motion/motion-routes.cjs');
    const tags = [
      '<meta name="description" content="First &amp; second">',
      '<!-- Keep the documented order -->',
      '<style media="screen">.word::before { content: ">   <"; }\n</style>',
      '<script type="application/ld+json">\n{"description":">   <"}\n</script>',
      '<link rel="stylesheet" href="/atlas-support.css">'
    ];
    assert.equal(hydrationHead('\n  ' + tags.join('\n  ') + '\n'), tags.join(''));
    for (const route of ['faq', 'local', 'shipping-policy', 'privacy-policy', 'terms-and-conditions']) {
      const page = new JSDOM(fs.readFileSync(path.join(publicRoot, route + '.html'), 'utf8'));
      const stray = [...page.window.document.head.childNodes].filter(node => node.nodeType === 3 && !node.textContent.trim());
      assert.equal(stray.length, 0, route);
      page.window.close();
    }
  });

  it('serves filtered catalog and original certificate links inside the published query shell', async () => {
    const report = reports.find(row => row.id === 'pd-retatrutide-glp-3-20mg');
    assert(report);
    const id = '202607-PRO-005';
    const reportHtml = await queryPage('/coas/search', {q: id});
    checkDocument(reportHtml, queryRoute, '/coas', (page, wrapper) => {
      assert.equal(page.head.querySelector('meta[name=robots]')?.content, 'noindex,follow');
      const archive = wrapper.querySelector('#pure-query-main [data-coa-archive]');
      assert.equal(archive.querySelector('input[name=q]').value, id);
      const rows = archive.querySelectorAll('.pc-reports tbody tr');
      assert.equal(rows.length, 1);
      assert(rows[0].textContent.includes(report.report_id));
      assert.deepEqual([...rows[0].querySelectorAll('[data-label=Report] a')].map(a => a.href), report.document_pages);
    });

    const shopHtml = await queryPage('/shop/browse', {q: report.product});
    checkDocument(shopHtml, queryRoute, '/shop', (page, wrapper) => {
      assert.equal(page.head.querySelector('meta[name=robots]')?.content, 'noindex,follow');
      const cards = wrapper.querySelectorAll('[data-public-catalog] .pc-grid .pc-card');
      assert.equal(cards.length, 1);
      assert.equal(new URL(cards[0].querySelector('a').href).pathname, '/product/' + report.product_id);
    });
  });
});
