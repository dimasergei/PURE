#!/usr/bin/env node
'use strict';

// Isolated rendering review of the built app. Synthetic records, local HTTP,
// fake speech/pickers, no production session, model calls, or device access.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { checkAssets, serve } = require('./studio-performance-review.cjs');
const { id } = require('../tests/helpers/admin-studio-work-fixture.cjs');
const output = path.resolve(process.env.PURE_UI_OUTPUT || 'build/studio-mobile-polish');
const engine = process.env.PURE_UI_BROWSER || 'chromium';
const content = `## Launch overview

The research and calculations are ready.

| Competitor | Rating | Reviews | Notes |
|---|---:|---:|---|
| Example Company | 3.3 | 164 | Clear product details and customer support information. |
| Alpha Omega | 2.6 | 13 | Short names and numbers stay readable on the phone. |
| Northline | 3.8 | 72 | Longer notes wrap at natural word boundaries. |

### Margin math

| Line | Amount |
|---|---:|
| Landed cost including packaging, delivery and testing | $5.50 |
| Sell price | $32.00 |
| Gross | $26.50 |
| Affiliate 25% | − $8.00 |
| **Contribution** | **$18.50** |

\\* A note with a literal asterisk.

Files can be hidden and reopened from Files & library.`;

async function review(browser, width) {
  const host = await serve(), errors = [];
  host.api.mode = 'complete';
  host.api.models[1].reasoning_effort_options = ['low', 'medium', 'high'];
  host.api.threads.push({ id: id(1), title: 'Mobile design review', focus: 'general', model: 'test/paid', context: '', version: 1, messages: [{ role: 'user', content: 'Show me the launch overview.', status: 'completed', request_id: id(2) }, { role: 'assistant', content, status: 'completed', request_id: id(2), model: 'test/paid' }], active_run_id: null, active_request: null, created_at: '2026-12-01T00:00:00Z' });
  for (let n = 0; n < 3; n++) host.api.files.push({ id: id(20 + n), thread_id: id(1), name: ['pure-launch-overview.csv', 'pure-fulfillment-options.csv', 'pure-creator-outreach.csv'][n], mime: 'text/csv', size: 4096, status: 'ready', kind: 'artifact', extraction: { status: 'ready' } });
  const context = await browser.newContext({ viewport: { width, height: 690 }, colorScheme: 'dark', isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' });
  context.on('request', request => { if (new URL(request.url()).origin !== host.origin) { errors.push('Unexpected external request'); void context.close(); } });
  await context.addInitScript(() => {
    localStorage.setItem('pure-admin-theme', 'dark');
    document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.dataset.pureNative = 'ios';
      const style = document.createElement('link'); style.rel = 'stylesheet'; style.href = '/admin-mobile-app.css'; document.head.append(style);
    }, { once: true });
    window.__pickerCalls = [];
    window.PureNativeFiles = { pick(source) { window.__pickerCalls.push(source); return Promise.resolve([]); } };
    window.SpeechRecognition = class { start() { this.onstart?.(); } abort() {} stop() { this.onend?.(); } };
    window.Audio = class { play() { this.onplaying?.(); return Promise.resolve(); } pause() {} load() {} removeAttribute(name) { delete this[name]; } };
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  const shot = name => page.screenshot({ path: path.join(output, width + '-' + name + '.png') });
  const openThread = async () => { await page.locator('#st-history-open').click(); await page.locator('#st-thread-list button').filter({ hasText: 'Mobile design review' }).click(); await page.locator('.st-table-wrap').first().waitFor(); };
  try {
    await page.goto(host.origin + '/admin-studio.html');
    await page.waitForFunction(() => window.PureAdminAuth?.authenticated && !document.getElementById('st-input').disabled && [...document.styleSheets].some(sheet => sheet.href?.endsWith('/admin-mobile-app.css')));
    assert.equal(await page.locator('#st-model-label').textContent(), 'GPT-6.2 Astra');
    await page.locator('[data-mode="work"]').click(); assert.match(await page.locator('#st-model-open').getAttribute('title'), /DeepSeek V4.1 Flash Uncensored/);
    await page.locator('[data-mode="chat"]').click();
    await openThread();
    await page.locator('.st-artifact').last().waitFor();
    const tables = await page.locator('.st-table-wrap').evaluateAll(elements => elements.map(element => ({ viewport: element.clientWidth, content: element.scrollWidth, bodyWidth: document.body.scrollWidth, screen: innerWidth, words: [...element.querySelectorAll('th,td')].map(cell => ({ text: cell.textContent, break: getComputedStyle(cell).wordBreak })), numeric: [...element.querySelectorAll('.st-cell-numeric')].map(cell => { const range = document.createRange(); range.selectNodeContents(cell); return { text: cell.textContent, lines: new Set([...range.getClientRects()].map(rect => Math.round(rect.y))).size }; }) })));
    assert.ok(tables[0].content > tables[0].viewport, 'Wide tables must scroll within their own region.');
    for (const table of tables) {
      assert.ok(table.bodyWidth <= table.screen + 1, 'Tables must not widen the whole page.');
      assert.ok(table.words.every(cell => cell.break !== 'break-all'), 'Words must retain natural wrapping.');
      assert.ok(table.numeric.every(cell => cell.lines === 1), 'Numbers and currency must stay on one line.');
    }
    await page.locator('.st-table-wrap').first().scrollIntoViewIfNeeded();
    await shot('table');
    await page.locator('.st-table-wrap').first().evaluate(element => { element.scrollLeft = 160; });
    assert.ok(await page.locator('.st-table-wrap').first().evaluate(element => element.scrollLeft > 0));
    await shot('table-scrolled');
    await page.locator('#st-artifacts').scrollIntoViewIfNeeded();
    const cardHeights = await page.locator('.st-artifact').evaluateAll(elements => elements.map(element => Math.round(element.getBoundingClientRect().height)));
    assert.ok(cardHeights.every(height => height <= 120), 'File cards should remain compact.');
    await shot('files');
    const hiddenName = host.api.files[0].name;
    await page.getByRole('button', { name: 'Hide ' + hiddenName + ' from conversation', exact: true }).click();
    assert.equal(await page.locator('.st-artifact').count(), 2);
    assert.equal(host.api.files.length, 3, 'Closing a card must not delete a stored file.');
    await page.reload(); await page.waitForFunction(() => window.PureAdminAuth?.authenticated && !document.getElementById('st-input').disabled); await openThread();
    await page.locator('.st-artifact').last().waitFor(); assert.equal(await page.locator('.st-artifact').count(), 2);
    await page.locator('#st-history-open').click(); await page.locator('[data-st-files]').click();
    const savedRow = page.locator('.st-resource-row').filter({ hasText: hiddenName });
    await savedRow.getByRole('button', { name: 'Show ' + hiddenName + ' in conversation', exact: true }).click();
    await page.locator('#st-dialog-close').click(); assert.equal(await page.locator('.st-artifact').count(), 3);
    await page.locator('#st-model-open').click(); await page.getByLabel('Filter models').selectOption('all'); await page.locator('[data-model="test/paid"]').click();
    await page.locator('#st-add-open').click(); await page.locator('#st-think-harder').waitFor();
    await page.locator('#st-add-menu').evaluate(async element => { await Promise.all(element.getAnimations().map(animation => animation.finished)); });
    const menu = await page.locator('#st-add-menu').evaluate(element => ({ labels: [...element.querySelectorAll('button:not([hidden])')].map(button => button.textContent.trim()), rect: { left: element.getBoundingClientRect().left, right: element.getBoundingClientRect().right }, blur: getComputedStyle(element).backdropFilter, screen: innerWidth }));
    assert.deepEqual(menu.labels, ['Camera', 'Photos', 'Files', 'Think harder']);
    assert.ok(menu.rect.left >= 0 && menu.rect.right <= menu.screen);
    assert.match(menu.blur, /blur/); await shot('plus-menu');
    for (const [source, selector] of [['camera', '#st-camera-open'], ['photos', '#st-photos-open'], ['files', '#st-attach-open']]) {
      if (await page.locator('#st-add-open').getAttribute('aria-expanded') !== 'true') await page.locator('#st-add-open').click();
      await page.locator(selector).click(); await page.locator('#st-add-menu').waitFor({ state: 'hidden' });
      assert.equal(await page.evaluate(() => window.__pickerCalls.at(-1)), source);
    }
    await page.locator('#st-voice-conversation').click(); await page.locator('.st-voice-orb[data-state="listening"]').waitFor();
    const inlineVoice = await page.locator('#st-voice-session').evaluate(element => ({ visible: !element.hidden, modal: document.getElementById('st-dialog').open, inert: document.getElementById('st-app').inert, height: element.getBoundingClientRect().height, composerBottom: document.getElementById('st-composer').getBoundingClientRect().bottom, viewport: innerHeight, orbBorder: getComputedStyle(element.querySelector('.st-voice-orb')).borderWidth }));
    assert.equal(inlineVoice.visible, true); assert.equal(inlineVoice.modal, false); assert.equal(inlineVoice.inert, false); assert.ok(inlineVoice.height <= 160, 'Inline voice should leave the conversation visible.'); assert.ok(inlineVoice.composerBottom <= inlineVoice.viewport); assert.equal(inlineVoice.orbBorder, '0px');
    await shot('voice'); await page.getByRole('button', { name: 'End conversation', exact: true }).click(); await page.locator('#st-voice-session').waitFor({ state: 'hidden' });
    await page.evaluate(() => { history.replaceState(null, '', '/admin-studio.html#connections'); dispatchEvent(new CustomEvent('pure-studio-route', { detail: { hash: '#connections' } })); });
    await page.locator('#st-workspace-tab-connections[aria-selected="true"]').waitFor(); await shot('connections');
    await page.locator('#st-dialog-close').click();
    assert.deepEqual(errors, []); assert.deepEqual(host.failures, []);
    return { width, status: 'passed', tables, cardHeights, menu, inlineVoice, limitations: 'Synthetic speech and picker adapters; no hardware or real model calls.' };
  } catch (error) { await shot('failure'); throw error; }
  finally { await context.close(); await host.close(); }
}
async function main() {
  await checkAssets(); await fs.mkdir(output, { recursive: true });
  const browser = await require('playwright')[engine].launch({ headless: true, ...(engine === 'chromium' && process.env.PURE_CHROME_PATH ? { executablePath: process.env.PURE_CHROME_PATH } : {}) });
  const report = { engine, synthetic: true, cases: [] };
  try { for (const width of [390, 320]) report.cases.push(await review(browser, width)); }
  finally { await browser.close(); await fs.writeFile(path.join(output, 'results.json'), JSON.stringify(report, null, 2) + '\n'); }
  console.log(JSON.stringify(report));
}
main().catch(error => { console.error(error.stack); process.exitCode = 1; });
