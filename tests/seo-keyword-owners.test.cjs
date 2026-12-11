'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pages} = require('../redesign/release-manifest.json');
const lines = file => fs.readFileSync(path.join(__dirname, '../docs/seo', file), 'utf8').trimEnd().split(/\r?\n/);
const queries = lines('position-tracking/us-mobile.txt');

test('market imports retain the seeds and use the same unique phrases in the same order', () => {
  const seeds = lines('position-tracking-keywords.txt');
  assert.equal(seeds.length, 7);
  for (const seed of seeds) assert.ok(queries.includes(seed), seed);
  assert.equal(queries.length, 32);
  assert.equal(new Set(queries.map(query => query.trim().toLowerCase())).size, queries.length);
  for (const name of ['us-desktop','ca-mobile','ca-desktop']) {
    assert.deepEqual(lines('position-tracking/' + name + '.txt'), queries, name);
  }
});

test('each market and device maps every term to one published canonical with the correct language', () => {
  const owners = new Map(pages.filter(page => page.indexable && page.url === page.canonical)
    .map(page => ['https://getpurelabs.com' + page.url, page.language]));
  const [header,...rows] = lines('position-tracking/owners.csv');
  assert.equal(header, 'keyword,group,query_family,owner_url,owner_locale,search_engine,market,language,device,source,source_date,initial_position');
  const segments = new Map(['US-mobile','US-desktop','CA-mobile','CA-desktop'].map(key => [key, []]));
  for (const row of rows) {
    // The import uses simple unquoted fields, with no embedded commas.
    const fields = row.split(',');
    assert.equal(fields.length, 12, row);
    const [query,group,family,url,locale,engine,market,language,device,source,date,position] = fields;
    const segment = segments.get(market + '-' + device);
    assert.ok(segment && family && source, row);
    assert.match(group, /^(brand|supplier|catalog|tool|documentation)$/);
    assert.equal(engine, 'Google');
    assert.equal(language, 'English');
    assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(position, /^(unknown|[1-9]\d*)$/);
    assert.equal(owners.get(url), locale, row);
    if (query === 'bpc 157 5mg') assert.equal(locale, market === 'CA' ? 'en-CA' : 'en-US');
    segment.push(query);
  }
  for (const [key,terms] of segments) assert.deepEqual(terms, queries, key);
});
