#!/usr/bin/env python3
"""Render sitemap pages in a mobile browser, compare served HTML, and exercise read-only controls.

Requires Python 3.10+, playwright and Chromium. Example:
  python scripts/crawl-rendered-storefront.py https://getpurelabs.com --report rendered.json
Use --canonical-origin to test an alternate preview origin serving the production canonicals.
The run sets Global Privacy Control and Do Not Track. Any attempted measurement request to a
known configured destination fails the check. The browser allows only GET, HEAD and OPTIONS requests.
"""
import argparse
import asyncio
import json
import os
import re
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import parse_qs, urljoin, urlsplit

from playwright.async_api import async_playwright


MEASUREMENT_HOSTS = {
    "connect.facebook.net", "measure.getpurelabs.com", "track.getpurelabs.com",
    "www.google-analytics.com", "www.googletagmanager.com", "www.merchant-center-analytics.goog",
}


def normalized(value):
    return " ".join(value.split())


def origin_of(url):
    url = urlsplit(url)
    return f"{url.scheme}://{url.netloc}"


class Metadata(HTMLParser):
    """Read metadata from the original navigation response, before any script ran."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.values = {key: [] for key in ("title", "h1", "canonical", "description", "robots", "lang", "alternates", "ogLocale")}
        self.schema = []
        self.in_head = False
        self.block = None
        self.parts = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "html":
            self.values["lang"].append(attrs.get("lang") or "")
        if tag == "head":
            self.in_head = True
        if tag == "h1" or (self.in_head and tag == "title"):
            self.block = tag
            self.parts = []
        elif tag == "script" and attrs.get("type", "").lower() == "application/ld+json":
            self.block = "script"
            self.parts = []
        elif self.in_head and tag == "link" and "canonical" in (attrs.get("rel") or "").lower().split():
            self.values["canonical"].append(attrs.get("href", ""))
        elif self.in_head and tag == "link" and "alternate" in (attrs.get("rel") or "").lower().split() and "hreflang" in attrs:
            self.values["alternates"].append([attrs["hreflang"], attrs.get("href") or ""])
        elif self.in_head and tag == "meta":
            if (attrs.get("property") or "").lower() == "og:locale":
                self.values["ogLocale"].append(normalized(attrs.get("content") or ""))
            name = (attrs.get("name") or "").lower()
            if name in ("description", "robots"):
                self.values[name].append(normalized(attrs.get("content") or ""))

    def handle_data(self, text):
        if self.block:
            self.parts.append(text)

    def handle_endtag(self, tag):
        if tag == "head":
            self.in_head = False
        if self.block == tag:
            if tag == "script":
                self.schema.append("".join(self.parts))
            else:
                self.values[tag].append(normalized("".join(self.parts)))
            self.block = None


INSPECT = """() => {
    const clean = s => s.trim().replace(/\\s+/g, ' ');
    const select = (s,read) => Array.from(document.querySelectorAll(s), read);
    const text = el => clean(el.textContent);
    const attr = key => el => clean(el.getAttribute(key) || '');
    const box = el => el.getBoundingClientRect();
    const visible = el => box(el).width > 0 && box(el).height > 0 && getComputedStyle(el).visibility !== 'hidden';
    const main = document.querySelector('main');
    const seen = new Set();
    const duplicateIds = [];
    for (const el of document.querySelectorAll('[id]')) {
        if (seen.has(el.id)) duplicateIds.push(el.id);
        seen.add(el.id);
    }
    return {
        duplicateIds,
        meta: {
            title: select('head title', text), h1: select('h1', text),
            lang: [document.documentElement.lang],
            alternates: select('head link[rel~="alternate" i][hreflang]', el => [el.hreflang, el.getAttribute('href') || '']),
            ogLocale: select('head meta[property="og:locale" i]', attr('content')),
            canonical: select('head link[rel~="canonical" i]', attr('href')),
            robots: select('head meta[name="robots" i]', attr('content')),
            description: select('head meta[name="description" i]', attr('content'))
        },
        schema: select('script[type="application/ld+json" i]', el => el.textContent),
        mainVisible: !!main && visible(main) && !!main.innerText.trim(),
        h1Visible: select('h1', visible).some(Boolean),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        brokenImages: select('img', img => visible(img) && img.complete && img.currentSrc &&
            !img.naturalWidth ? new URL(img.currentSrc).pathname : null).filter(Boolean)
    };
}"""


CONTROLS = """() => {
    const checks = {};
    const detail = document.querySelector('[data-detail-product]');
    if (detail) {
        const field = detail.querySelector('#detail-quantity');
        const plus = detail.querySelector('[data-step="1"]');
        const add = detail.querySelector('[data-add-product]');
        const before = Number(field?.value);
        plus?.click();
        checks.quantity = !!field && !!plus && Number(field.value) === before + 1;
        const choice = [...detail.querySelectorAll('[data-size-choice]')].find(
            node => node.dataset.sizeChoice !== detail.querySelector('#detail-size')?.value);
        if (choice) {
            choice.click();
            checks.variant = detail.querySelector('#detail-size').value === choice.dataset.sizeChoice &&
                new URL(location.href).searchParams.get('size') === choice.dataset.sizeChoice;
        }
        const reviews = document.querySelector('[role="tab"][data-product-tab="reviews"]');
        reviews?.click();
        checks.reviewsTab = !!reviews && reviews.getAttribute('aria-selected') === 'true';
        const availability = detail.querySelector('[data-variant-availability]')?.textContent || '';
        const orderable = /^(Available to order|Stock unconfirmed)/.test(availability);
        checks.cartAction = !!add && !!availability && add.disabled !== orderable &&
            (orderable ? add.textContent.startsWith('Add to cart') : !!add.textContent.trim());
    }
    const catalog = document.querySelector('#catalog-search');
    if (catalog) {
        const cards = [...document.querySelectorAll('#catalog-results [data-shop-card]')];
        const name = cards[0]?.querySelector('h2, h3')?.textContent.trim();
        const search = query => {
            catalog.value = query;
            catalog.dispatchEvent(new Event('input', {bubbles: true}));
        };
        search('no-matching-catalog-product-12345');
        const hidesMissing = cards.every(card => card.hidden);
        search(name || '');
        checks.catalogFilter = !!name && hidesMissing && !cards[0].hidden;
    }
    const reportProduct = document.querySelector('#report-product');
    if (reportProduct) {
        const reports = [...document.querySelectorAll('#report-results [data-pure-report]')];
        const product = reports[0]?.dataset.reportProduct;
        reportProduct.value = product || '';
        reportProduct.dispatchEvent(new Event('change', {bubbles: true}));
        checks.reportFilter = !!product && reports.every(report =>
            report.hidden === (report.dataset.reportProduct !== product));
    }
    const filter = document.querySelector('[data-pr-category]:not([data-pr-category="all"])');
    if (filter) {
        filter.click();
        checks.resourceFilter = filter.getAttribute('aria-pressed') === 'true';
    }
    const calculator = document.querySelector('form[data-lab-tool]');
    if (calculator) {
        for (const input of calculator.querySelectorAll('input[type="number"]'))
            input.value = input.name === 'stockConcentration' ? '10' : '2';
        const sequence = calculator.querySelector('input[name="sequence"]');
        if (sequence) sequence.value = 'GA'; // Use the published, two-residue worked example.
        // The local calculator handles submit in JS. Never fall back to an HTTP submission.
        const event = new Event('submit', {bubbles:true, cancelable:true});
        const handled = !calculator.dispatchEvent(event);
        const result = calculator.querySelector('[data-lab-result] .lab-result-value');
        checks.calculator = handled && !!result && (!sequence || result.textContent === '146.1445 g/mol');
    }
    if (location.pathname === '/volume-pricing')
        checks.volumeBuilder = !!document.querySelector('main [data-bulk-id]');
    return checks;
}"""


async def sitemap_paths(ctx, base, canonical):
    page = await ctx.new_page()
    seen, paths = set(), set()
    pending = ["/sitemap.xml"]
    try:
        while pending:
            path = pending.pop()
            if path in seen:
                continue
            seen.add(path)
            response = await page.goto(base + path, wait_until="commit")
            if response is None or response.status != 200:
                raise ValueError(f"Sitemap unavailable: {path}")
            tree = ET.fromstring(await response.body())
            kind = tree.tag.split("}")[-1]
            if kind not in ("sitemapindex", "urlset"):
                raise ValueError(f"Unexpected sitemap XML root: {kind}")
            for entry in tree:
                loc = entry.findtext("{*}loc")
                if not loc or origin_of(loc) not in (base, canonical):
                    raise ValueError("Unexpected sitemap origin")
                target = urlsplit(loc)
                if target.query or target.fragment:
                    raise ValueError("Unexpected sitemap query or fragment")
                if kind == "sitemapindex":
                    pending.append(target.path)
                else:
                    paths.add(target.path or "/")
    finally:
        await page.close()
    if not paths:
        raise ValueError("Empty sitemap")
    return sorted(paths)


async def inspect_page(ctx, base, canonical, path, semaphore):
    async with semaphore:
        row = {"path": path, "errors": [], "controls": {}}
        page = await ctx.new_page()
        page.set_default_timeout(9000)
        resource_counts = Counter()
        asset_errors = set()
        runtime_errors = set()
        console_errors = set()
        active = True

        def error_message(msg):
            # Report exception categories, not private response bodies or raw network URLs.
            if msg.type == "error":
                console_errors.add("resource" if "load" in msg.text.lower() else "console")

        def failed_resource(req, status):
            if not active:
                return
            if urlsplit(req.url).hostname in MEASUREMENT_HOSTS:
                asset_errors.add("measurement attempted with privacy controls enabled")
                return
            if req.resource_type not in ("script", "stylesheet", "font", "image", "fetch", "xhr"):
                return
            if req.failure and any(s in req.failure.lower() for s in ("abort", "cancel")):
                return
            u = urlsplit(req.url)
            endpoint = u.path if origin_of(req.url) == base else "external:" + (u.hostname or "")
            asset_errors.add(f"{req.resource_type} {status} {endpoint}")

        def response_received(response):
            if not active:
                return
            resource_counts[response.request.resource_type] += 1
            if response.status >= 400:
                failed_resource(response.request, response.status)

        page.on("pageerror", lambda event: runtime_errors.add(type(event).__name__))
        page.on("console", error_message)
        page.on("response", response_received)
        page.on("requestfailed", lambda req: failed_resource(req, "unavailable"))
        try:
            stage = "navigation"
            response = await page.goto(base + path, wait_until="load", timeout=35000)
            if not response:
                raise ValueError("missing navigation response")
            row["status"] = response.status
            if response.status != 200:
                row["errors"].append("non-200 document")
            if origin_of(page.url) != base or urlsplit(page.url).path != path:
                row["errors"].append("redirected sitemap page")
            stage = "metadata comparison"
            parser = Metadata()
            parser.feed((await response.body()).decode("utf-8", errors="replace"))
            # Locale.ready resolves after the country hint and any required FX request.
            # Compare the hydrated page after those asynchronous adjustments as well as load.
            await asyncio.wait_for(page.evaluate("async () => { await window.AltaLocale?.ready; }"), timeout=15)
            snapshot = await page.evaluate(INSPECT)
            if snapshot["duplicateIds"]:
                row["errors"].append("duplicate DOM IDs")
                row["duplicateIds"] = snapshot["duplicateIds"]
            meta = snapshot["meta"]
            row["changed"] = [key for key, values in parser.values.items() if values != meta[key]]
            if row["changed"]:
                row["errors"].append("metadata changed on hydration")
                row["metadataChanges"] = {
                    key: {"before": parser.values[key], "after": meta[key]} for key in row["changed"]
                }
            try:
                before = [json.loads(block) for block in parser.schema]
                after = [json.loads(block) for block in snapshot["schema"]]
                row["structuredDataBlocks"] = len(after)
                if after != before:
                    row["errors"].append("structured data changed on hydration")
            except json.JSONDecodeError:
                row["errors"].append("invalid JSON-LD")
            if meta["canonical"] != [urljoin(canonical, path)]:
                row["errors"].append("rendered canonical mismatch")
            if any("noindex" in directive.lower() for directive in meta["robots"]):
                row["errors"].append("rendered noindex on sitemap page")
            if len(meta["h1"]) != 1 or not snapshot["h1Visible"] or not snapshot["mainVisible"]:
                row["errors"].append("missing single visible heading or main")
            if snapshot["overflow"] > 1:
                row["errors"].append(f"horizontal overflow: {snapshot['overflow']}px")
            if snapshot["brokenImages"]:
                row["brokenImages"] = sorted(set(snapshot["brokenImages"]))
                row["errors"].append("broken visible image")
            stage = "product readiness"
            if path.startswith("/product/"):
                # Give asynchronous pricing and review lookups time to settle before exercising controls.
                await page.wait_for_function("""() => {
                    const el = document.querySelector('[data-detail-product] [data-product-rating]');
                    return window.AltaLocale?.countryReady && el && el.textContent.trim() !== 'Product reviews';
                }""", timeout=10000)
            stage = "control interaction"
            row["controls"] = await page.evaluate(CONTROLS)
            expected = {
                "/coas": "reportFilter",
                "/research-documentation": "resourceFilter",
                "/faq": "resourceFilter",
                "/volume-pricing": "volumeBuilder",
                "/research-tools/unit-conversion": "calculator",
                "/research-tools/molar-concentration": "calculator",
                "/research-tools/mass-concentration": "calculator",
                "/research-tools/dilution": "calculator",
                "/research-tools/peptide-molecular-weight": "calculator",
            }.get(path)
            if path == "/shop" or path.startswith("/shop/"):
                expected = "catalogFilter"
            if expected and expected not in row["controls"]:
                row["errors"].append(f"missing control: {expected}")
            for check, passed in row["controls"].items():
                if not passed:
                    row["errors"].append(f"control: {check}")
        except Exception as exc:
            row["errors"].append(f"{stage} failed ({type(exc).__name__})")
        finally:
            active = False
            await page.close()
        row["responses"] = dict(resource_counts)
        if runtime_errors:
            row["errors"].append("JavaScript exception")
        if console_errors:
            row["console"] = sorted(console_errors)
            row["errors"].append("console error")
        if asset_errors:
            row["failedResources"] = sorted(asset_errors)
            row["errors"].append("resource or API request failed")
        return row


async def crawl(args):
    base = args.base.rstrip("/")
    canonical = args.canonical_origin.rstrip("/")
    if not all(re.fullmatch(r"https?://[^/?#@]+", url) for url in (base, canonical)):
        raise ValueError("Use bare HTTP(S) origins")
    async with async_playwright() as p:
        engine = getattr(p, args.engine)
        executable = args.executable or os.getenv(args.engine.upper() + "_EXECUTABLE")
        browser = await engine.launch(executable_path=executable)
        profile = p.devices["Pixel 7" if args.engine == "chromium" else "iPhone 13"]
        ctx = await browser.new_context(
            viewport={"width": args.width, "height": 844},
            device_scale_factor=profile["device_scale_factor"],
            is_mobile=True,
            has_touch=True,
            user_agent=profile["user_agent"],
            locale=args.locale,
            service_workers="block",
            storage_state=args.state,
            extra_http_headers={"DNT": "1", "Sec-GPC": "1"},
        )

        await ctx.add_init_script("""(() => {
            Object.defineProperty(navigator, 'globalPrivacyControl', {get: () => true});
            Object.defineProperty(navigator, 'doNotTrack', {get: () => '1'});
        })()""")

        async def only_reads(route):
            if urlsplit(route.request.url).hostname in MEASUREMENT_HOSTS:
                return await route.abort("blockedbyclient")
            if route.request.method not in ("GET", "HEAD", "OPTIONS"):
                return await route.abort("blockedbyclient")
            url = urlsplit(route.request.url)
            if args.delay_data_ms and origin_of(route.request.url) == base and (
                "/catalog-data." in url.path or ("display_locale" in parse_qs(url.query) and url.path == "/api/customer-config")
            ):
                await asyncio.sleep(args.delay_data_ms / 1000)
            await route.continue_()

        await ctx.route("**/*", only_reads)
        await ctx.add_cookies([{"name": "pure_age", "value": "21-v1", "url": base}])
        try:
            paths = await sitemap_paths(ctx, base, canonical)
            if args.paths:
                missing = set(args.paths) - set(paths)
                if missing:
                    raise ValueError("Requested sample path absent from sitemap: " + str(sorted(missing)))
                paths = sorted(set(args.paths))
            limit = asyncio.Semaphore(args.workers)
            tasks = [inspect_page(ctx, base, canonical, path, limit) for path in paths]
            rows = []
            for future in asyncio.as_completed(tasks):
                row = await future
                rows.append(row)
                if len(rows) % 50 == 0:
                    print(f"{len(rows)}/{len(paths)} rendered", flush=True)
            rows.sort(key=lambda row: row["path"])
        finally:
            await browser.close()
    counts = Counter(category for row in rows for category in row["errors"])
    controls = Counter(control for row in rows for control, passed in row["controls"].items() if passed)
    responses = Counter()
    for row in rows:
        responses.update(row["responses"])
    summary = {
        "engine": args.engine,
        "viewport": f"{args.width}x844",
        "pages": len(rows),
        "passed": sum(not row["errors"] for row in rows),
        "errors": dict(counts),
        "responses": dict(responses),
        "controlsPassed": dict(controls),
        "privacySignals": ["DNT", "Sec-GPC"],
    }
    report = {"origin": base, "utc": datetime.now(timezone.utc).isoformat(), "summary": summary, "pages": rows}
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False))
    return 1 if counts else 0


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("base", help="Origin that serves HTML and its sitemap")
    cli.add_argument("--canonical-origin", default="https://getpurelabs.com")
    cli.add_argument("--report", type=Path, required=True)
    cli.add_argument("--state", type=Path, help="Optional private Playwright storage state for an authorized protected preview")
    cli.add_argument("--engine", choices=["chromium", "webkit"], default="chromium")
    cli.add_argument("--executable", help="System browser path (defaults to Playwright-managed browser)")
    cli.add_argument("--locale", default="en-CA", help="Browser locale for the release check")
    cli.add_argument("--width", type=int, choices=range(320, 1921), default=390, metavar="CSS_PX")
    cli.add_argument("--delay-data-ms", type=int, choices=range(0, 5001), default=0, metavar="0–5000", help="Delay first-party catalog and locale reads to exercise hydration")
    cli.add_argument("--workers", type=int, choices=range(1, 9), default=4)
    cli.add_argument("--paths", nargs="+", help="Optional sitemap routes for a spot check")
    raise SystemExit(asyncio.run(crawl(cli.parse_args())))
