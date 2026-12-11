"""Rendered release checks. Run against a staged storefront with Python Playwright installed.

python tests/storefront-release/verify.py https://PREVIEW --screenshots work/screenshots
Browser executables may be selected with CHROMIUM_EXECUTABLE or WEBKIT_EXECUTABLE.
For a protected preview, PURE_PREVIEW_STORAGE_STATE points to a local Playwright
storage state file containing only its access cookie. The state is never written back.
"""
import argparse
import asyncio
import json
import os
import re
import sys
from pathlib import Path
from urllib.parse import urljoin, urlsplit

from playwright.async_api import async_playwright, expect


ROUTES = (
    "/", "/shop", "/collections/peptide-blends", "/search?q=cagrilintide",
    "/product/cagrilintide", "/product/ara-290", "/product/bpc-tb-500", "/product/bac-3",
    "/volume-pricing", "/cart", "/checkout", "/my-account", "/shipping-policy",
    "/research-documentation", "/research-documentation/what-are-peptides",
)
RETIRED = ("/collections/finished-cosmetics", "/collections/face-care",
           "/collections/body-care", "/collections/hair-care")
HEIGHTS = {320: 568, 375: 667, 390: 844, 430: 932, 768: 1024, 1440: 900}
WIDTHS = tuple(HEIGHTS)
RATING = re.compile(r"No reviews yet|[1-5]\.\d/5 · [1-9]\d* reviews?")
CAPTURES = {"/": "home", "/shop": "shop", "/product/cagrilintide": "cagrilintide",
            "/volume-pricing": "volume-pricing", "/cart": "cart"}


def issue_message(exc):
    return str(exc).strip().split("Call log:")[0][:500]


async def inspect_page(page, route, reduced):
    await expect(page.locator("main").first).to_be_visible()
    width = await page.evaluate("""() => ({
        viewport: document.documentElement.clientWidth,
        actual: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)
    })""")
    assert width["actual"] <= width["viewport"] + 1, f"Horizontal overflow: {width}"
    bad = await page.evaluate("""async () => {
        const images = Array.from(document.images).filter(img =>
            img.getClientRects().length && (img.currentSrc || img.getAttribute('src')));
        await Promise.all(images.map(async image => {
            image.loading = 'eager';
            try { await image.decode(); } catch {}
        }));
        return images.filter(img => !img.naturalWidth).map(img => img.currentSrc || img.src);
    }""")
    assert not bad, f"Broken images: {bad[:5]}"
    if route == "/shop" or route.startswith("/product/"):
        clipped = await page.evaluate("""() => {
            return [...document.querySelectorAll('.product-image, .detail-image')].flatMap(stage => {
                const image = stage.querySelector('img');
                if (!image?.naturalWidth || !stage.clientHeight || !stage.clientWidth) return [];
                const rect = stage.getBoundingClientRect(), picture = image.getBoundingClientRect();
                return (picture.top < rect.top - 2 || picture.bottom > rect.bottom + 2 ||
                    picture.left < rect.left - 2 || picture.right > rect.right + 2)
                    ? [image.alt] : [];
            });
        }""")
        assert not clipped, f"Product artwork clipped by its frame: {clipped[:4]}"
    if route == "/" and reduced:
        running = await page.evaluate("""() => Array.from(document.querySelectorAll('main section:first-of-type *'))
            .flatMap(node => node.getAnimations()).filter(a => a.playState === 'running' &&
                a.effect?.getTiming()?.iterations === Infinity).map(a => a.animationName)""")
        assert not running, f"Continuous hero motion with reduced motion: {running}"
    if route.startswith("/product/"):
        detail = page.locator("[data-detail-product]").first
        await expect(detail).to_be_visible()
        await expect(page.get_by_role("tab", name=re.compile("reviews", re.I))).to_have_count(1)
        rating = detail.locator("[data-product-rating]").first
        await expect(rating).to_be_visible()
        await expect(rating).to_have_text(RATING)
    if route == "/volume-pricing":
        await expect(page.locator("main [data-bulk-id]").first).to_be_attached()
    if route == "/shop":
        card = page.locator("[data-shop-card]:visible").first
        await expect(card).to_be_visible()
        rating = card.locator("[data-product-rating]")
        await expect(rating).to_be_visible()
        await expect(rating).to_have_text(RATING)
        await expect(card.locator("[data-quick-add]")).to_be_visible()


async def exercise_card(page):
    card = page.locator('[data-shop-card="retatrutide"]:visible').first
    picker = card.locator("[data-pure-card-size]")
    await picker.select_option(index=1)
    size = await picker.input_value()
    await expect(card.locator(".product-image")).to_have_attribute("href", re.compile(r"[?&]size="))
    await expect(card.locator(".product-image img")).to_have_attribute("alt", re.compile(re.escape(size)))
    await card.locator("[data-quick-add]").click()
    await expect(card.locator(".card-feedback")).to_contain_text(re.compile("added to your cart", re.I))
    assert await page.evaluate("""size => (window.AltaStore?.cart || []).some(
        row => row.id === 'retatrutide' && row.size === size && row.qty === 1)""", size)


async def navigate_menu(page, screenshots, prefix):
    storefront = await page.locator("html[data-storefront='tesound']").count()
    opener = (
        page.locator(".ts2nav button.burger")
        if storefront else page.get_by_role("button", name=re.compile(r"open (?:navigation|menu)", re.I)).first
    )
    panel_id = await opener.get_attribute("aria-controls")
    assert panel_id, "Navigation opener needs aria-controls"
    toggle = page.locator(f'button[aria-controls="{panel_id}"]').first
    await opener.click()
    await expect(toggle).to_have_attribute("aria-expanded", "true")
    panel = page.locator(f'[id="{panel_id}"]')
    destination = panel.locator('a[href="#buy"]') if storefront else panel.get_by_role("link", name=re.compile("Volume Pricing", re.I))
    await expect(destination.first).to_be_visible()
    assert not await panel.get_by_role("link", name=re.compile("wholesale|cosmetic", re.I)).count()
    if screenshots:
        await page.screenshot(path=screenshots / f"{prefix}-menu.png")
    for key in ("Tab", "Shift+Tab", "Shift+Tab"):
        await page.keyboard.press(key)
        focused = await panel.evaluate(
            "(node) => node.contains(document.activeElement) || document.activeElement?.getAttribute('aria-controls') === node.id"
        )
        assert focused, f"Focus escaped menu with {key}"
    await page.keyboard.press("Escape")
    await expect(toggle).to_have_attribute("aria-expanded", "false")
    await expect(toggle).to_be_focused()


async def exercise_detail(page):
    detail = page.locator("[data-detail-product]").first
    await detail.locator('[data-size-choice="10mg"]').click()
    await expect(page).to_have_url(re.compile(r"[?&]size=10mg"))
    await expect(page.locator("#detail-size")).to_have_value("10mg")
    await expect(detail.locator(".detail-image img").first).to_have_attribute("alt", re.compile("10mg"))
    qty = page.locator("#detail-quantity")
    add = detail.locator("[data-add-product]").first
    await expect(add).to_contain_text(re.compile(r"\d+[.]\d{2}"))
    def cents(label):
        amount = re.search(r"([\d,]+)[.](\d{2})", label)
        assert amount, f"Missing formatted amount in {label}"
        return int(amount[1].replace(",", "")) * 100 + int(amount[2])
    unit = cents(await add.inner_text())
    assert unit == cents(await page.locator("#detail-price").inner_text())
    await qty.fill("2")
    assert cents(await add.inner_text()) == 2 * unit, "Cart action total differs from selected retail price"
    assert await add.is_enabled(), "Expected available Cagrilintide size to be purchasable"
    await add.click()
    await page.wait_for_function("""() => (window.AltaStore?.cart || []).some(
        line => line.id === 'cagrilintide' && line.size === '10mg' && line.qty === 2)""")
    await detail.locator("[data-zoom]").click()
    await expect(page.locator("dialog.pure-product-zoom")).to_be_visible()
    await page.keyboard.press("Escape")
    await expect(detail.locator("[data-zoom]")).to_be_focused()
    await detail.locator("[data-product-rating]").first.click()
    reviews = page.get_by_role("tab", name=re.compile("reviews", re.I))
    await expect(reviews).to_have_attribute("aria-selected", "true")
    await reviews.focus()
    await page.keyboard.press("Home")
    await expect(page.get_by_role("tab").first).to_have_attribute("aria-selected", "true")


async def inspect_width(browser, engine, width, args, sem, mobile_profile):
    async with sem:
        reduced = width in (320, 768)
        context = await browser.new_context(
            storage_state=os.getenv("PURE_PREVIEW_STORAGE_STATE"),
            viewport={"width": width, "height": HEIGHTS.get(width, 900)},
            user_agent=mobile_profile["user_agent"] if width < 768 else None,
            is_mobile=width < 768, has_touch=width < 1024,
            reduced_motion="reduce" if reduced else "no-preference", locale="en-CA",
        )
        # A returning, eligible visitor. Guest/cart state is isolated to this context.
        await context.add_cookies([{"name": "pure_age", "value": "21-v1", "url": args.origin}])
        results = []
        for route in args.routes:
            issues = []
            page = await context.new_page()
            page.set_default_timeout(6500)
            page.on("pageerror", lambda error: issues.append("Runtime: " + issue_message(error)))
            page.on("console", lambda msg: issues.append("Console: " + msg.text[:300]) if msg.type == "error" else None)
            page.on("response", lambda response: issues.append(
                f"{response.status} {response.request.resource_type} {urlsplit(response.url).path}"
            ) if response.status >= 400 else None)
            page.on("requestfailed", lambda req: issues.append(
                f"Blocked {req.resource_type}: {urlsplit(req.url).path} ({req.failure})"
            ) if req.resource_type in {"image", "stylesheet", "script"} and
                not re.search(r"abort|cancel", req.failure or "", re.I) else None)
            label = f"{engine}-{width}"
            try:
                response = await page.goto(urljoin(args.origin, route), wait_until="load", timeout=45000)
                assert response and response.ok, f"Page HTTP {response.status if response else 'unavailable'}"
                await inspect_page(page, route, reduced)
                capture = args.screenshots and engine == args.engines[0] and width in (390, 1440)
                if capture and route in CAPTURES:
                    await page.screenshot(path=args.screenshots / f"{label}-{CAPTURES[route]}.png")
                if route in ("/", "/my-account") and width == 390:
                    await navigate_menu(page, args.screenshots if capture and route == "/" else None, label)
                if route == "/shop" and width in (390, 1440):
                    await exercise_card(page)
                if route == "/product/cagrilintide" and width in (390, 1440):
                    await exercise_detail(page)
            except Exception as error:
                issues.append(issue_message(error))
            finally:
                await page.close()
            messages = list(dict.fromkeys(issues))
            results.append({"browser": engine, "width": width, "route": route, "issues": messages})
            print(f"{label} {route}: {messages if messages else 'PASS'}", flush=True)
        if width == args.widths[0]:
            for route in RETIRED:
                response = await context.request.get(urljoin(args.origin, route))
                issues = [] if response.status in (404, 410) else [f"Retired collection returned {response.status}"]
                results.append({"browser": engine, "width": width, "route": route, "issues": issues})
        await context.close()
        return results


async def main(args):
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    sem = asyncio.Semaphore(args.workers)
    results = []
    async with async_playwright() as pw:
        for engine in args.engines:
            executable = os.getenv(engine.upper() + "_EXECUTABLE")
            browser = await getattr(pw, engine).launch(executable_path=executable)
            try:
                mobile = pw.devices["iPhone 13" if engine == "webkit" else "Pixel 7"]
                batches = await asyncio.gather(*(inspect_width(browser, engine, width, args, sem, mobile)
                                                 for width in args.widths))
                results.extend(result for batch in batches for result in batch)
            finally:
                await browser.close()
    if args.report:
        args.report.write_text(json.dumps(results, indent=2) + "\n")
    failures = sum(bool(row["issues"]) for row in results)
    print(f"{len(results)} checks, {failures} failed")
    return int(bool(failures))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origin", help="Staged storefront origin with its normal API configuration")
    parser.add_argument("--engines", nargs="+", choices=["chromium", "webkit"], default=["chromium", "webkit"])
    parser.add_argument("--widths", nargs="+", type=int, default=WIDTHS)
    parser.add_argument("--routes", nargs="+", default=ROUTES)
    parser.add_argument("--workers", type=int, default=2)
    parser.add_argument("--screenshots", type=Path)
    parser.add_argument("--report", type=Path)
    sys.exit(asyncio.run(main(parser.parse_args())))
