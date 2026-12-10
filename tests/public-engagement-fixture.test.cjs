'use strict';

// Research-only measurement design. Nothing in the storefront imports this file.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');

test('isolated engagement fixture counts only coarse public actions once per document', async t => {
  const dom = new JSDOM(`<a href="/shop/research-peptides?search=private">Catalog</a>
    <a href="/research-documentation/reading-a-coa#lot-private">Guide</a>
    <a href="/product/bpc-157?size=5mg">Product</a>
    <form data-lab-tool="peptide-molecular-weight"><input name="sequence">
      <button type="submit">Calculate</button><div data-lab-error hidden></div>
      <div data-lab-result hidden></div></form>`, {
    url: 'https://fixture.invalid/research-tools/peptide-molecular-weight',
    runScripts: 'outside-only'
  });
  t.after(() => dom.window.close());
  const {window} = dom;
  const {document} = window;
  window.fetch = () => assert.fail('No network in the measurement fixture');
  const events = new Set();
  const pages = new Map([
    ['/shop/research-peptides', 'collection_selection'],
    ['/research-documentation/reading-a-coa', 'documentation_navigation']
  ]);
  document.addEventListener('click', event => {
    event.preventDefault();
    const a = event.target.closest('a[href]');
    if (!a) return;
    const target = new URL(a.href);
    if (target.origin === window.location.origin && pages.has(target.pathname)) {
      events.add(pages.get(target.pathname));
    }
  });
  for (const file of ['laboratory-calculations.js', 'research-tools.js']) {
    window.eval(fs.readFileSync(require.resolve('../' + file), 'utf8'));
  }
  await new Promise(resolve => setImmediate(resolve));
  const form = document.querySelector('form');
  const result = form.querySelector('[data-lab-result]');
  form.addEventListener('submit', () => {
    if (!result.hidden) events.add('tool_use');
  });
  for (const link of document.links) {
    link.click();
    link.click();
  }
  assert.deepEqual([...events], ['collection_selection', 'documentation_navigation']);
  const submit = () => form.dispatchEvent(new window.Event('submit', {bubbles:true, cancelable:true}));
  submit();
  assert.equal(events.has('tool_use'), false, 'an invalid calculation never reaches the result stage');
  form.elements.sequence.value = 'GA';
  submit();
  submit();
  assert.deepEqual([...events], ['collection_selection', 'documentation_navigation', 'tool_use']);
  assert.equal(window.dataLayer, undefined);
  assert.equal(window.pureGA4Layer, undefined);
});
