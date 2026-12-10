'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {sitemap, publicResourceIndex} = require('../redesign/integration/resource-discovery.cjs');
const manifest = require('../redesign/release-manifest.json');
const origin = 'https://getpurelabs.com';
const pages = manifest.pages.filter(page => page.indexable);

test('public resource links come from the canonical release, including new tools', () => {
  const tool = {...pages.find(page => page.url.startsWith('/research-tools/')), url: '/research-tools/new-calculator'};
  const index = publicResourceIndex([...pages, tool], origin);
  for (const [, url] of index.matchAll(/\]\((https:[^)]+)\)/g)) {
    assert.ok([tool.url, '/sitemap.xml', '/research-guides.xml', ...pages.map(page => page.url)].includes(new URL(url).pathname));
  }
  assert.ok(index.includes(origin + tool.url));
  assert.throws(() => publicResourceIndex(pages.filter(row => row.url !== '/coas'), origin), /requires a published canonical/);
});
test('only reciprocal alternatives for a published language enter the sitemap', () => {
  const en = pages.find(page => page.url === '/buying-in-canada');
  const fr = pages.find(page => page.url === '/fr/guide-achat-canada');
  const links = [en, fr].map(page => ({language: page.language, href: origin + page.url}));
  const alternatives = new Map([[en.url, links], [fr.url, links]]);
  const xml = sitemap([en, fr], alternatives, origin, String);
  assert.equal((xml.match(/<xhtml:link /g) || []).length, 4);
  assert.throws(() => sitemap([en, fr], new Map([[en.url, links]]), origin, String), /reciprocal/);
  assert.throws(() => sitemap([en], alternatives, origin, String), /Invalid language alternative/);
});
