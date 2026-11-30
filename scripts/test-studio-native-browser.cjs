// Isolated disposable Chrome profile; no user sessions or live Studio claims.
const { chromium } = require("../companion/node_modules/playwright"),
  fs = require("node:fs/promises"),
  path = require("node:path"),
  os = require("node:os"),
  assert = require("node:assert/strict");
(async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-extension-"));
  let ctx;
  try {
    const ext = path.join(dir, "ext");
    await fs.cp(path.resolve("chrome-extension"), ext, { recursive: true });
    const m = JSON.parse(await fs.readFile(ext + "/manifest.json"));
    m.host_permissions.push("http://*/*","https://*/*");delete m.optional_host_permissions; // test-profile install grants; owner grant tested separately
    await fs.writeFile(ext + "/manifest.json", JSON.stringify(m));
    ctx = await chromium.launchPersistentContext(dir + "/profile", {
      channel: "chromium",
      headless: true,
      args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext],
    });
    await ctx.route("https://fixture.test/**", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: '<button onclick="this.textContent=\'Done\'">Go</button><input aria-label="Field"><input type=password><input type=file aria-label="Upload"><a download="report.txt" href="/report.txt">Download</a>',
      }),
    );
    const worker =
      ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
    await worker.evaluate(async () => {
      await db.set({ enabled: true });
      globalThis.fetch = async () => new Response("{}");
    });
    const job = (op, args = {}) =>
      worker.evaluate(
        ([op, args]) =>
          act({ id: "fixture", run_id: "one", operation: op, args }, epoch),
        [op, args],
      );
    await worker.evaluate(async()=>{await db.set({stopped:true,enabled:false,token:'fixture'});await reconnect();if(await read('enabled'))throw Error('Restart overrode emergency stop');await db.set({stopped:false});await reconnect();if(!await read('enabled'))throw Error('Reconnect failed');});
    const original = ctx.pages()[0];
    const next = ctx.waitForEvent("page");
    await job("browser_open", { url: "https://fixture.test/" });
    const page = await next;
    await page.waitForURL("https://fixture.test/");
    let snap = await job("browser_snapshot");
    assert.equal(snap.elements.length, 4);
    await page.evaluate(()=>{for(let i=0;i<90;i++){const b=document.createElement('button');b.textContent='extra '+i;document.body.append(b);}document.body.append('x'.repeat(8000));});
    snap=await job('browser_snapshot');assert.equal(snap.next_offset,40);assert.equal(snap.next_text_offset,3500);
    const later=await job('browser_snapshot',{offset:80,text_offset:7000});assert.equal(later.elements.length,14);assert.equal(later.next_offset,null);assert.ok(later.text.includes('xxx'));
    snap=await job('browser_snapshot');const old = snap.elements[0].ref;
    snap = await job("browser_click", { selector: old });
    assert.equal(snap.elements[0].label, "Done");
    snap = (await job("browser_click", { selector: old })).snapshot;
    assert.equal(snap.elements[0].label, "Done");
    const shot = await job("browser_screenshot");
    assert.ok(shot.shot.startsWith("/9j/"));
    await job("browser_fill", {
      selector: snap.elements[1].ref,
      text: "hello",
    });
    assert.equal(await page.locator("input").first().inputValue(), "hello");
    snap = await job("browser_snapshot");
    await worker.evaluate(() =>
      chrome.storage.session.set({
        upload: {
          origin: "https://fixture.test",
          name: "audit.txt",
          mime: "text/plain",
          data: btoa("safe fixture"),
          expires: Date.now() + 60000,
        },
      }),
    );
    snap = await job("browser_upload", {
      selector: snap.elements[2].ref,
      path: "audit.txt",
    });
    assert.equal(
      await page.locator("[type=file]").evaluate((el) => el.files[0].name),
      "audit.txt",
    );
    const download = page.waitForEvent("download");
    await job("browser_download", {
      selector: snap.elements[3].ref,
      path: "report.txt",
    });
    assert.equal((await download).suggestedFilename(), "report.txt");
    await job("browser_scroll", { direction: "down", pixels: 100 });
    await job("browser_open", { url: "https://fixture.test/second" });
    await job("browser_select", { index: 0 });
    assert.equal((await job("browser_tabs")).tabs.length, 2);
    assert.equal(original.url(), "about:blank");assert.ok((await job('browser_accessibility')).roles.length);await page.evaluate(()=>document.body.insertAdjacentHTML('afterbegin','<select><option value="one">One</option><option value="two">Two</option></select>'));const select=(await job('browser_snapshot')).elements.find(el=>el.tag==='select');await job('browser_choose',{selector:select.ref,value:'two'});assert.equal(await page.locator('select').inputValue(),'two');await job('browser_select',{index:1});await job('browser_close');await job('browser_select',{index:0});assert.equal((await job('browser_tabs')).tabs.length,1);
    await assert.rejects(
      job("browser_open", { url: "chrome://settings/" }),
      /Grant/,
    );
    await worker.evaluate(async () => {
      const s = (await chrome.storage.session.get("scope:one"))["scope:one"];
      await chrome.tabs.ungroup(s.id);
    });
    await assert.rejects(job("browser_snapshot"), /left its Studio group/);
    await worker.evaluate(() => db.set({ enabled: false }));
    await assert.rejects(job("browser_tabs"), /Stopped/);
    await worker.evaluate(async () => {
      let sent = [];
      globalThis.fetch = async (url, opts) => {
        sent.push([url, JSON.parse(opts.body)]);
        return new Response("{}");
      };
      const journal = {
        job_id: "fixture",
        claim_token: "fake",
        status: "completed",
        result: { ok: true },
      };
      await db.set({ token: "fixture", journal });
      await tick();
      if (
        sent.length !== 1 ||
        !sent[0][0].endsWith("device_result") ||
        sent[0][1].job_id !== journal.job_id ||
        sent[0][1].result.ok !== true ||
        (await read("journal"))
      )
        throw Error("Result replay failed");
    });
    console.log(
      "PASS: isolated Chrome MV3 worker, opening/grouping, inspect, click, fill, stale ref, tab switching, origin grant, group removal and stop",
    );
  } finally {
    await ctx?.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
