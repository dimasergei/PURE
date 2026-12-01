'use strict';
// Explicit browser gate: node tests/studio-cloud-browser-transfer-chromium.cjs
// Requires the CI-installed Playwright Chromium; missing browsers must fail.
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const { randomBytes, createHash } = require('node:crypto');
const { chromium } = require('playwright');
const { uploadFile, MAX_UPLOAD } = require('../lib/studio-cloud-browser-transfer');
const html = `<!doctype html><meta charset="utf-8"><title>Private file upload fixture</title>
<form action="/upload" method="post" enctype="multipart/form-data">
<label for="attachment">Attachment</label><input type="file" id="attachment" name="attachment" accept="text/csv,.csv">
<button type="submit">Upload fixture</button></form>
<form><label for="secret-file">Private key</label><input type="file" id="secret-file"></form>
<script>
window.fixtureEvents = [];
for (const type of ['input', 'change']) document.addEventListener(type, event => {
  if (event.target.id === 'attachment') fixtureEvents.push({ type: event.type, composed: event.composed });
});
</script>`;

async function main() {
  let received;
  const server = http.createServer(async (request, response) => {
    if (request.method === 'GET' && request.url === '/') { response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); response.end(html); return; }
    if (request.method !== 'POST' || request.url !== '/upload') { response.writeHead(404); response.end(); return; }
    const chunks = []; let count = 0;
    for await (const chunk of request) { count += chunk.length; if (count > MAX_UPLOAD + 65536) { response.writeHead(413); response.end(); return; } chunks.push(chunk); }
    const body = Buffer.concat(chunks), start = body.indexOf('\r\n\r\n'), end = body.lastIndexOf('\r\n--');
    assert.ok(start >= 0 && end > start);
    const content = body.subarray(start + 4, end);
    received = { content, headers: body.subarray(0, start).toString('utf8'), contentType: request.headers['content-type'] };
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ uploaded: true, size: content.length, sha256: createHash('sha256').update(content).digest('hex') }));
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  let browser;
  try {
    browser = await chromium.launch({ headless: true, ...(process.env.PURE_CHROME_PATH ? { executablePath: process.env.PURE_CHROME_PATH } : {}) });
    const context = await browser.newContext(), page = await context.newPage(), cdp = await context.newCDPSession(page);
    const url = 'http://127.0.0.1:' + server.address().port + '/';
    await page.goto(url);
    const adapter = {
      async evaluate(fn, argument) {
        if (adapter.before) await adapter.before(argument);
        const tree = await cdp.send('Page.getFrameTree');
        const world = await cdp.send('Page.createIsolatedWorld', { frameId: tree.frameTree.frame.id, worldName: 'PURE Studio upload fixture', grantUniveralAccess: false });
        const result = await cdp.send('Runtime.evaluate', { expression: '(' + fn.toString() + ')(' + JSON.stringify(argument ?? null) + ')', contextId: world.executionContextId, returnByValue: true, awaitPromise: true, timeout: 3000 });
        assert.equal(result.exceptionDetails, undefined, 'Upload expression must work in a real isolated CDP world');
        return result.result.value;
      }
    };
    async function snapshot(id = 'attachment') {
      const nonce = randomBytes(18).toString('base64url');
      await adapter.evaluate(input => {
        const el = document.getElementById(input.id), clean = text => String(text || '').replace(/\s+/g, ' ').trim().slice(0, 180);
        const name = clean(el.getAttribute('aria-label') || [...el.labels].map(item => item.textContent).join(' ') || el.name || el.localName);
        globalThis.__pureStudioSnapshot = { nonce: input.nonce, href: location.href, origin: performance.timeOrigin, references: new Map([['1', { el, name, type: el.type, sensitive: false }]]) };
        return true;
      }, { nonce, id });
      return nonce;
    }
    const bytes = Buffer.from([0, 10, 13, 127, 128, 255]), file = { name: 'résumé.csv', mime: 'text/csv', size: bytes.length };
    let snapshotId = await snapshot(), effects = 0;
    assert.equal(await page.evaluate(() => typeof globalThis.__pureStudioSnapshot), 'undefined', 'The page must not see the isolated snapshot state');
    const result = await uploadFile(adapter, { snapshotId, ref: '1', file, bytes, onEffect: () => effects++ });
    assert.deepEqual(result, { uploaded: true, ...file }); assert.equal(effects, 1);
    assert.deepEqual(await page.evaluate(async () => {
      const file = document.querySelector('#attachment').files[0];
      return { name: file.name, mime: file.type, size: file.size, bytes: [...new Uint8Array(await file.arrayBuffer())], events: fixtureEvents };
    }), { name: file.name, mime: file.mime, size: file.size, bytes: [...bytes], events: [{ type: 'input', composed: true }, { type: 'change', composed: false }] });
    await Promise.all([page.waitForURL('**/upload'), page.locator('button[type="submit"]').click()]);
    assert.deepEqual(received.content, bytes); assert.match(received.headers, /filename="résumé\.csv"/); assert.match(received.contentType, /^multipart\/form-data; boundary=/);

    await page.goto(url); snapshotId = await snapshot();
    await page.locator('#attachment').evaluate(el => { el.accept = 'image/*'; });
    await assert.rejects(uploadFile(adapter, { snapshotId, ref: '1', file, bytes }), { code: 'BROWSER_FILE_TYPE_NOT_ACCEPTED' });
    assert.deepEqual(await page.evaluate(() => fixtureEvents), []);
    snapshotId = await snapshot('secret-file');
    await assert.rejects(uploadFile(adapter, { snapshotId, ref: '1', file, bytes }), { code: 'BROWSER_HANDOFF_REQUIRED' });
    assert.equal((await uploadFile(adapter, { snapshotId, ref: '1', file, bytes, human: true })).uploaded, true);

    await page.goto(url); snapshotId = await snapshot();
    adapter.before = async argument => { if (argument?.commit) await page.locator('#attachment').evaluate(el => { el.outerHTML = '<input id="attachment" type="file">'; }); };
    await assert.rejects(uploadFile(adapter, { snapshotId, ref: '1', file, bytes }), { code: 'BROWSER_STALE_REFERENCE' });
    assert.equal(await page.locator('#attachment').evaluate(el => el.files.length), 0);
    assert.deepEqual(await page.evaluate(() => fixtureEvents), []);
    delete adapter.before;

    await page.goto(url); snapshotId = await snapshot();
    const large = Buffer.alloc(MAX_UPLOAD, 0xb7), largeFile = { ...file, size: large.length };
    await uploadFile(adapter, { snapshotId, ref: '1', file: largeFile, bytes: large });
    assert.equal(await page.locator('#attachment').evaluate(el => el.files[0].size), MAX_UPLOAD);
    assert.deepEqual(await page.evaluate(() => fixtureEvents.map(event => event.type)), ['input', 'change']);
    await Promise.all([page.waitForURL('**/upload'), page.locator('button[type="submit"]').click()]);
    assert.deepEqual(received.content, large);
    console.log('Chromium CDP uploads passed: isolated native FileList, binary multipart submission, exact events, guards, stale-ref race, and 3 MiB limit.');
  } finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
}
main().catch(error => { console.error(error?.stack || error); process.exitCode = 1; });
