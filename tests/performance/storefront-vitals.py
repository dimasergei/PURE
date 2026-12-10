"""Repeatable cold-context lab measurements. Requires Python Playwright and installed browsers.

Example: python tests/performance/storefront-vitals.py https://getpurelabs.com --output /tmp/pure-vitals.json
Use CHROMIUM_EXECUTABLE or WEBKIT_EXECUTABLE to choose an installed browser.
"""
import argparse
import asyncio
import json
import math
import os
import statistics
from pathlib import Path
from urllib.parse import urlsplit
from playwright.async_api import async_playwright

ROUTES = ("/", "/shop", "/shop/research-peptides", "/product/cagrilintide", "/coas",
          "/research-tools/peptide-molecular-weight", "/volume-pricing")
PROFILES = ("android-chromium", "desktop-chromium", "iphone-webkit")
OBSERVER = """withAttribution => {
    const types = PerformanceObserver.supportedEntryTypes;
    const result = window.__pureLab = {types, lcp:null, cls:null, inp:null, image:null, longTasks:types.includes('longtask') ? 0 : null};
    if (withAttribution) result.attribution = {lcp:null, events:[]};
    function selector(element) {
        if (!element) return null;
        return element.localName + (element.id ? '#' + element.id : '') + [...element.classList].map(c => '.' + c).join('');
    }
    let windowStart = 0, lastShift = 0, cumulative = 0;
    function observe(type, fn, options = {}) {
        if (!types.includes(type)) return;
        new PerformanceObserver(entries => entries.getEntries().forEach(fn)).observe({type, buffered:true, ...options});
    }
    if(types.includes('layout-shift')) result.cls=0;
    observe('largest-contentful-paint', e => {
        result.lcp=e.startTime;
        result.image=e.element?.localName || null;
        if (withAttribution) {
            result.attribution.lcp = {element:selector(e.element), size_px2:e.size,
                resource:e.url ? new URL(e.url, location.href).pathname : null,
                load_ms:e.loadTime, render_ms:e.renderTime};
        }
    });
    observe('layout-shift', e => {
        if(e.hadRecentInput) return;
        if(e.startTime - lastShift > 1000 || e.startTime - windowStart > 5000) {cumulative=0;windowStart=e.startTime;}
        lastShift=e.startTime;cumulative+=e.value;result.cls=Math.max(result.cls,cumulative);
    });
    observe('event', e => {
        if (!e.interactionId) return;
        result.inp=Math.max(result.inp || 0,e.duration);
        if (withAttribution) {
            result.attribution.events.push({name:e.name, target:selector(e.target), interaction_id:e.interactionId,
                duration_ms:e.duration, input_delay_ms:e.processingStart-e.startTime,
                processing_ms:e.processingEnd-e.processingStart,
                presentation_ms:Math.max(0, e.startTime+e.duration-e.processingEnd)});
        }
    }, {durationThreshold:16});
    observe('first-input', e => {result.inp=Math.max(result.inp || 0,e.duration);});
    observe('longtask', () => result.longTasks++);
}"""

async def navigate(browser, profile, emulation, origin, path, interaction, attribution=False):
    mobile = profile != "desktop-chromium"
    context = await browser.new_context(
        viewport={"width":390 if mobile else 1440, "height":844 if mobile else 900},
        user_agent=emulation["user_agent"] if mobile else None, is_mobile=mobile, has_touch=mobile,
        device_scale_factor=2 if mobile else 1, locale="en-CA", service_workers="block")
    await context.add_init_script("(" + OBSERVER + ")(" + json.dumps(attribution) + ")")
    page = await context.new_page()
    # Both Chromium profiles use CDP network shaping; WebKit has no equivalent.
    if profile.endswith("chromium"):
        session = await context.new_cdp_session(page)
        await session.send("Network.enable")
        await session.send("Network.setCacheDisabled", {"cacheDisabled": True})
        await session.send("Network.emulateNetworkConditions", {
            "offline":False,"latency":100 if mobile else 25,
            "downloadThroughput":(4000 if mobile else 20000)*1000/8,
            "uploadThroughput":(1500 if mobile else 10000)*1000/8})
        await session.send("Emulation.setCPUThrottlingRate", {"rate":3 if mobile else 1})
    try:
        response = await page.goto(origin+path,wait_until="domcontentloaded" if interaction == "catalog" else "load",timeout=90000)
        if not response or not response.ok:
            raise ValueError("Document did not load")
        if interaction == "catalog":
            # Earliest usable search and filter. Use physical key events so Event Timing
            # records input processing and presentation, including concurrent startup.
            search = page.locator("#catalog-search")
            await search.press_sequentially("BPC-157", delay=30)
            await page.wait_for_function("() => document.querySelector('#catalog-results [data-shop-card][hidden]')")
            group = page.locator("#catalog-category")
            await group.focus()
            await group.press("ArrowDown")
            await group.press("Enter")
            if not await group.input_value():
                raise AssertionError("The real category control did not change")
        else:
            await page.evaluate("() => Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,5000))])")
            await page.wait_for_timeout(1300)
            locator=page.locator(".pure-site-menu-toggle" if mobile else "[data-pure-search-toggle]").first
            await locator.click(timeout=10000)
        await page.wait_for_timeout(350)
        return await page.evaluate(r"""() => {
            const s=window.__pureLab, resources=performance.getEntriesByType('resource');
            const same=resources.filter(e=>new URL(e.name).origin===location.origin);
            const nav=performance.getEntriesByType('navigation')[0];
            if (s.attribution) {
                const lcpResource=s.attribution.lcp?.resource;
                s.attribution.resources=same.filter(entry => {
                    const path=new URL(entry.name).pathname;
                    return path===lcpResource || /\.woff2?$/.test(path);
                }).map(entry => ({path:new URL(entry.name).pathname, initiator:entry.initiatorType,
                    start_ms:entry.startTime, end_ms:entry.responseEnd}));
                s.attribution.menu_expanded=document.querySelector('.pure-site-menu-toggle')?.getAttribute('aria-expanded') ?? null;
            }
            return {...(s.attribution ? {attribution:s.attribution} : {}), lcp_ms:s.lcp, cls:s.cls, interaction_ms:s.inp,
                fcp_ms:performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null,
                ttfb_ms:nav.responseStart, encoded_bytes:same.reduce((n,e)=>n+e.encodedBodySize,nav.encodedBodySize || 0),
                requests:same.length+1,lcp_element:s.image,long_tasks:s.longTasks, supported:s.types};
        }""")
    finally:
        await context.close()

def summarize(rows):
    summary={}
    for profile,path in sorted(set((row["profile"],row["path"]) for row in rows)):
        subset=[row for row in rows if row["profile"]==profile and row["path"]==path]
        values={}
        for key in ("lcp_ms","cls","interaction_ms","fcp_ms","ttfb_ms","encoded_bytes","requests","long_tasks"):
            numbers=sorted(row[key] for row in subset if row.get(key) is not None)
            values[key]=({"median":round(statistics.median(numbers),3),"p75":round(numbers[math.ceil(.75*len(numbers))-1],3),
                         "worst":round(max(numbers),3),"n":len(numbers)} if numbers else None)
        summary[profile+" "+path]=values
    return summary

async def main(args):
    releases = [(args.origin, args.output)]
    if args.compare_origin:
        releases.append((args.compare_origin.rstrip("/"), args.compare_output))
    rows, invalid, versions = {}, {}, {}
    def case_key(row):
        return row["profile"], row["path"], row["run"]

    for origin, output in releases:
        output.parent.mkdir(parents=True, exist_ok=True)
        previous = {}
        if args.resume and output.is_file():
            previous = json.loads(output.read_text())
            if previous.get("origin") != origin or previous.get("interaction") != args.interaction or bool(previous.get("attribution")) != args.attribution:
                raise ValueError(f"{output} belongs to another origin or action")
            versions.update(previous["browser_versions"])
        rows[origin] = {}
        invalid[origin] = previous.get("invalid_trials", [])
        for row in previous.get("runs", []):
            if row.get("failure") or row.get("lcp_ms") is None or row.get("interaction_ms") is None:
                invalid[origin].append(row)
            else:
                rows[origin][case_key(row)] = row

    async with async_playwright() as pw:
        for profile in args.profiles:
            engine = "chromium" if profile.endswith("chromium") else "webkit"
            browser = await getattr(pw, engine).launch(executable_path=os.getenv(engine.upper() + "_EXECUTABLE"))
            if profile in versions and versions[profile] != browser.version:
                raise ValueError(f"{profile} browser changed since the first measurement")
            versions[profile] = browser.version
            device = pw.devices["iPhone 13" if engine == "webkit" else "Pixel 7"]
            try:
                for run in range(1, args.runs + 1):
                    for index, path in enumerate(args.routes):
                        # Alternate which build is measured first on every route and repetition.
                        order = releases if (run + index) % 2 else reversed(releases)
                        for origin, output in order:
                            key = (profile, path, run)
                            if key in rows[origin]:
                                continue
                            try:
                                result = await navigate(browser, profile, device, origin, path, args.interaction, args.attribution)
                                if result["lcp_ms"] is None or result["interaction_ms"] is None:
                                    result["failure"] = "Browser supplied no LCP or interaction observation"
                            except Exception as exc:
                                result = {"failure": type(exc).__name__, "detail": str(exc).splitlines()[0]}
                            row = dict(profile=profile, path=path, run=run, **result)
                            rows[origin][key] = row
                            samples = list(rows[origin].values())
                            report = {"origin": origin, "interaction": args.interaction, "attribution":args.attribution, "browser_versions": versions,
                                      "runs": samples, "invalid_trials": invalid[origin], "summary": summarize(samples)}
                            output.write_text(json.dumps(report, indent=2) + "\n")
                            print(origin, profile, path, run, result.get("lcp_ms"), result.get("cls"),
                                  result.get("interaction_ms"), result.get("failure", ""), flush=True)
            finally:
                await browser.close()
    return int(any("failure" in row for values in rows.values() for row in values.values()))

if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("origin");ap.add_argument("--output",type=Path,required=True)
    ap.add_argument("--runs",type=int,default=3)
    ap.add_argument("--profiles",nargs="+",choices=PROFILES,default=list(PROFILES))
    ap.add_argument("--routes",nargs="+",choices=ROUTES,default=list(ROUTES))
    ap.add_argument("--interaction",choices=("menu","catalog"),default="menu")
    ap.add_argument("--resume", action="store_true", help="Keep valid trials in existing output and repeat missing or failed observations")
    ap.add_argument("--attribution", action="store_true",
                    help="Record the final LCP element, font/image request timing and Event Timing phases")
    ap.add_argument("--compare-origin", help="Alternate the baseline with a second isolated storefront")
    ap.add_argument("--compare-output", type=Path, help="Write the second storefront's measurements here")
    options=ap.parse_args();options.origin=options.origin.rstrip("/")
    if bool(options.compare_origin) != bool(options.compare_output):
        ap.error("Use --compare-origin and --compare-output together")
    if options.compare_origin:
        if any(urlsplit(url).hostname not in ("127.0.0.1", "localhost", "::1") for url in (options.origin, options.compare_origin)):
            ap.error("Paired comparisons use the two isolated storefronts on loopback")
        if options.compare_origin.rstrip("/") == options.origin or options.output.resolve() == options.compare_output.resolve():
            ap.error("The two storefronts must have distinct origins and report paths")
    if options.interaction=="catalog" and options.routes!=["/shop"]:ap.error("Use --routes /shop with --interaction catalog")
    if urlsplit(options.origin).scheme not in ("http","https") or not 1<=options.runs<=20:ap.error("Invalid origin or run count")
    raise SystemExit(asyncio.run(main(options)))
