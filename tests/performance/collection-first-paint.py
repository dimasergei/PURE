"""Prove the public research collection heading paints before any application JS runs."""
import argparse
import asyncio
import json
import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.async_api import async_playwright


async def run(origin):
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_EXECUTABLE"))
        context = await browser.new_context(viewport={"width": 1440, "height": 900}, service_workers="block")
        page = await context.new_page()
        release_scripts = asyncio.Event()
        held = set()

        async def hold_script(route):
            if route.request.resource_type == "script":
                held.add(urlsplit(route.request.url).path)
                await release_scripts.wait()
            await route.continue_()

        await context.route("**/*", hold_script)
        await context.add_init_script("""new PerformanceObserver(list => {
            for (const entry of list.getEntries()) {
                window.__collectionLcp = {id:entry.element?.id, tag:entry.element?.localName,
                    size:entry.size, time:entry.startTime};
            }
        }).observe({type:'largest-contentful-paint', buffered:true})""")
        try:
            response = await page.goto(origin + "/shop/research-peptides", wait_until="commit")
            if not response or response.status != 200:
                raise AssertionError("Collection document did not return HTTP 200")
            await page.wait_for_function(
                "() => window.__collectionLcp?.tag === 'h1' && window.__collectionLcp.id === 'page-title'",
                timeout=10000)
            heading = page.locator('main h1')
            if not await heading.is_visible() or not held:
                raise AssertionError("Expected the heading to paint while application scripts were withheld")
            data = {"heading": await heading.inner_text(), "blocked_scripts": sorted(held),
                    "lcp": await page.evaluate("window.__collectionLcp")}
            release_scripts.set()
            await page.wait_for_load_state("load")
            if await heading.inner_text() != data["heading"]:
                raise AssertionError("Hydration replaced the visible page heading")
            return data
        finally:
            release_scripts.set()
            await context.close()
            await browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origin")
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    if urlsplit(args.origin).hostname not in ("127.0.0.1", "localhost", "::1"):
        parser.error("Use the compiled loopback storefront")
    result = json.dumps(asyncio.run(run(args.origin.rstrip("/"))), indent=2) + "\n"
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(result)
    print(result, end="")
