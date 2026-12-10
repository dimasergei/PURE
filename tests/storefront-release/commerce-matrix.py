"""Run 96 guest-commerce checks on an isolated, built storefront. No external writes.

Example: python tests/storefront-release/commerce-matrix.py http://127.0.0.1:43911 /tmp/commerce.json
CHROMIUM_EXECUTABLE and WEBKIT_EXECUTABLE can select installed browser binaries.
"""

import argparse, asyncio, importlib.util, json, os, re, sys
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from playwright.async_api import async_playwright, expect

spec = importlib.util.spec_from_file_location("checks", Path(__file__).with_name("verify.py"))
checks = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checks)
routes = [
    "/",
    "/shop",
    "/product/cagrilintide",
    "/cart",
    "/checkout",
    "/my-account",
    "/volume-pricing",
    "/shipping-policy",
]


async def inspect_case(browser, pw, engine, width, origin, selected_routes):
    result = []
    mobile = width < 768
    profile = pw.devices["Pixel 7" if engine == "chromium" else "iPhone 13"]
    context = await browser.new_context(
        viewport={"width": width, "height": checks.HEIGHTS[width]},
        device_scale_factor=1,
        user_agent=profile["user_agent"] if mobile else None,
        is_mobile=mobile,
        has_touch=mobile,
        service_workers="block",
        locale="en-CA",
        reduced_motion="reduce" if width in (320, 768) else "no-preference",
        ignore_https_errors=True,
    )
    # An isolated, returning eligible guest per width. Cart state is client-only.
    await context.add_cookies([{"name": "pure_age", "value": "21-v1", "url": origin}])
    blocked = []

    async def guard(route):
        p = urlsplit(route.request.url)
        if route.request.method in ("GET", "HEAD", "OPTIONS") or (
            route.request.method == "POST"
            and p.netloc == urlsplit(origin).netloc
            and p.path == "/api/customer-config"
            and parse_qs(p.query, keep_blank_values=True) == {"checkout": ["cart"]}
        ):
            return await route.continue_()
        blocked.append([route.request.method, p.path])
        await route.abort()

    await context.route("**/*", guard)
    for path in selected_routes:
        page = await context.new_page()
        page.set_default_timeout(11000)
        faults = []
        notes = []
        step = "load"
        page.on("pageerror", lambda err: faults.append("runtime " + str(err)[:155]))

        def status(response):
            if response.headers.get("x-pure-test-fault") == "cart-retry":
                return
            if response.status >= 400 and urlsplit(response.url).netloc == urlsplit(origin).netloc:
                faults.append(
                    "HTTP "
                    + str(response.status)
                    + " "
                    + urlsplit(response.url).path
                    + " "
                    + ",".join(parse_qs(urlsplit(response.url).query, keep_blank_values=True).keys())
                )

        page.on("response", status)
        try:
            link = origin + path + ("?product=bpc-157&size=10mg" if path == "/volume-pricing" else "")
            resp = await page.goto(link, wait_until="load", timeout=60000)
            assert resp and resp.ok, "document did not return success"
            step = "layout"
            await checks.inspect_page(page, path, width in (320, 768))
            gate = page.locator("#ap-age-dialog[open]")
            if await gate.is_visible():
                await gate.locator('[data-action="age-confirm"]').click()
            if path == "/":
                step = "menu, motion"
                if mobile:
                    await checks.navigate_menu(page, None, engine)
                else:
                    assert await page.locator('header a[href="/volume-pricing"]').count()
                if width in (320, 768):
                    await expect(page.locator(".hero")).to_have_class(re.compile("pure-motion-paused"))
                    await expect(page.locator(".hero h1")).to_have_attribute("data-hero-settled", "")
                else:
                    await page.wait_for_function(
                        """() => { const title=document.querySelector('.hero h1'); const words=[...title.querySelectorAll('.hero-word')]; return words.length>0 && words.every(word=>word.getBoundingClientRect().width>0 && Number(getComputedStyle(word).opacity)>.95 && word.getAnimations().every(a=>a.playState!=='running')); }""",
                        timeout=11000,
                    )
                    assert not await page.locator(".hero.pure-motion-paused").count()
                notes.append("navigation and reduced/full motion")
            elif path == "/shop":
                step = "strength and card add"
                assert await page.locator("[data-shop-card]").count() == 45
                await checks.exercise_card(page)
                card = page.locator('[data-shop-card="retatrutide"]')
                await card.locator("[data-quick-add]").click()
                await page.wait_for_function(
                    "() => window.AltaStore.cart.some(line=>line.id==='retatrutide' && line.qty===2)"
                )
                notes.append("45 cards, second strength, repeated add merged into one line")
            elif path == "/product/cagrilintide":
                step = "product strength, qty, total, reviews"
                await checks.exercise_detail(page)
                notes.append("10mg × 2, matching price, cart, zoom, reviews")
            elif path == "/cart":
                step = "guest cart"
                await expect(page.locator(".nlc-cart-lines")).to_contain_text("Cagrilintide")
                await expect(page.locator(".nlc-cart-lines")).to_contain_text("Retatrutide")
                await expect(page.locator('a.nlc-proceed[href="/checkout"]')).to_be_visible()
                proceed = page.locator("a.nlc-proceed")
                await expect(proceed).to_contain_text(re.compile(r"\d+[.]\d{2}"))

                # Force one failed estimate after editing a persisted line. No private action is sent.
                async def interrupt_quote(route):
                    await route.fulfill(
                        status=503,
                        headers={"Content-Type": "application/json", "X-Pure-Test-Fault": "cart-retry"},
                        body='{"error":"Fixture unavailable"}',
                    )

                await page.route("**/api/customer-config?checkout=cart", interrupt_quote, times=1)
                line = page.locator(".nlc-line").filter(has_text="Retatrutide")
                await line.locator('[data-step="1"]').click()
                retry = page.locator("[data-nlc-retry]")
                await expect(retry).to_be_visible()
                await expect(line.locator("input[readonly]")).to_have_value("3")
                assert not re.search(
                    r"\d+[.]\d{2}", await proceed.inner_text()
                ), "Failed estimate left a stale total"
                def signed_estimate(response):
                    return "checkout=cart" in response.url and response.request.method == "POST" and response.ok

                async with page.expect_response(signed_estimate) as recovered:
                    await retry.click()
                quote = await (await recovered.value).json()
                assert any(item["id"] == "gift-bac-3" for item in quote["pricing"]["bundled_items"])
                await expect(page.locator("[data-nlc-add-on]")).to_be_hidden()
                await expect(proceed).to_contain_text(re.compile(r"\d+[.]\d{2}"))
                await expect(retry).to_have_count(0)
                notes.append("persisted cart, quantity edit, stale amount cleared, failed estimate recovered")
                # A bundled gift and a paid recommendation are mutually exclusive.
                # Lower the order below that threshold using the normal cart controls.
                for name in ("Retatrutide", "Retatrutide", "Cagrilintide"):
                    cart_line = page.locator(".nlc-line").filter(has_text=name)
                    async with page.expect_response(signed_estimate):
                        await cart_line.locator('[data-step="-1"]').click()
                rows = page.locator(".nlc-rec")
                await expect(rows).to_have_count(2)
                for row in await rows.all():
                    button = row.locator('button[data-action="add"]')
                    product_id = await button.get_attribute("data-id")
                    size = await button.get_attribute("data-size")
                    expected = await page.evaluate("""([id,size]) => {
                      const variant = AltaStore.product(id).variants.find(item => item.size === size);
                      const currency = AltaLocale.effectiveCurrency;
                      return {price: PureDisplayPricing.formatUsdCents(Math.round(variant.price * 100), {currency}),
                              currency};
                    }""", [product_id, size])
                    price = row.locator(".nlc-rec-prices")
                    await expect(price.locator("b")).to_have_text(expected["price"])
                    await expect(price.locator("[data-display-currency]")).to_have_text(expected["currency"])
                notes.append("included supply on qualifying order; two correctly priced and labeled paid add-ons below threshold")
            elif path == "/checkout":
                step = "carrier estimate"
                await expect(page.locator("main")).to_contain_text("Cagrilintide", timeout=16000)
                answer = await page.evaluate(
                    """async () => {const cfg=await fetch('/api/customer-config?checkout=public').then(r=>r.json());const result=await fetch('/api/customer-config?checkout=cart',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({country:'CA',items:[{id:'cagrilintide',size:'10mg',qty:2}],delivery:{shipping:'standard',extras:[]}})});const q=await result.json();return {status:result.status,estimate:q.estimate,currency:q.currency,shipping:q.shipping_cents,subtotal:q.subtotal_cents,total:q.total_cents,methods:cfg.delivery_options.filter(o=>o.enabled&&o.kind==='shipping').map(o=>o.id),other:cfg.delivery_options.filter(o=>o.enabled&&/pickup|local_delivery/.test(o.id)).map(o=>o.id)}}"""
                )
                assert (
                    answer["status"] == 200
                    and answer.get("estimate") == True
                    and answer["currency"] == "CAD"
                    and answer["total"] >= answer["subtotal"] > 0
                    and answer["methods"]
                    and not answer["other"]
                ), str(answer)
                assert not await page.locator(
                    'main input[value*="pickup"],main input[value="local_delivery"]'
                ).count()
                notes.append("guest shipping estimate " + json.dumps(answer, separators=(",", ":")))
            elif path == "/my-account":
                step = "guest account sign-in"
                await expect(page.locator('main a[href="/account/signup"]').first).to_be_visible()
                await page.locator('main a[href="/account/login"]').first.click()
                await expect(page.locator("#login")).to_be_visible(timeout=18000)
                await expect(page.locator('#login input[type="password"]')).to_be_visible()
                assert "/account/login" in page.url or "/my-account" in page.url
                notes.append("unsigned guest reached sign-in")
            elif path == "/volume-pricing":
                step = "cross-strength volume tiers and checkout"
                await expect(page.locator("#ap-bulk-query")).to_have_value("BPC-157")
                await page.locator('[data-bulk-product="bpc-157"] [data-delta="10"]').click()
                await page.locator('[data-bulk-product="bpc-157"] [data-bulk-id="bpc-157"]').fill("9")
                assert not await page.locator('[data-action="bulk-checkout"]').is_enabled()
                await page.locator('[data-action="bulk-size"][data-size="5mg"]').click()
                await page.locator('[data-bulk-product="bpc-157"] [data-delta="10"]').click()
                await page.locator('[data-bulk-product="bpc-157"] [data-bulk-id="bpc-157"]').fill("1")
                assert await page.locator('[data-action="bulk-checkout"]').is_enabled()
                await page.locator('[data-action="bulk-size"][data-size="10mg"]').click()
                units = page.locator('[data-bulk-product="bpc-157"] [data-bulk-id="bpc-157"]')
                await units.fill("48")
                await expect(page.locator('[data-bulk-threshold="50"]')).to_have_attribute(
                    "data-tier-active", "false"
                )
                await units.fill("49")
                await expect(page.locator('[data-bulk-threshold="50"]')).to_have_attribute(
                    "data-tier-active", "true"
                )
                # On phones the fixed summary toggle reveals the checkout link.
                toggle = page.locator('[data-action="bulk-open-summary"]')
                if await toggle.is_visible():
                    await toggle.click()
                await page.locator('[data-action="bulk-checkout"]').click()
                await expect(page.locator('form[data-bulk-order="true"]')).to_be_visible(timeout=18000)
                await expect(page.locator(".dc-summary")).to_contain_text("BPC-157")
                await expect(page.locator(".dc-summary")).to_contain_text("Bulk savings", timeout=15000)
                assert await page.locator('.dc-summary a[href*="returnTo="]').count()
                notes.append("10- and 50-unit tiers across strengths, anonymous bulk quote")
            elif path == "/shipping-policy":
                step = "shipping terms"
                text = await page.locator("main").inner_text()
                assert re.search("carrier|tracking", text, re.I)
                assert not re.search("schedule (a )?pickup|same.day local delivery", text, re.I)
                notes.append("carrier and tracking terms")
        except Exception as ex:
            faults.append(step + ": " + str(ex).split("Call log:")[0].split("Actual value:")[0].strip()[:270])
        finally:
            await page.close()
        row = {
            "engine": engine,
            "width": width,
            "route": path,
            "issues": list(dict.fromkeys(faults)),
            "verified": notes,
        }
        print(json.dumps(row), flush=True)
        result.append(row)
    await context.close()
    return {"rows": result, "guarded_requests": blocked}


async def run(args):
    origin = args.origin.rstrip("/")
    if urlsplit(origin).hostname not in ("127.0.0.1", "localhost", "::1"):
        raise ValueError("Run commerce acceptance against the isolated loopback fixture")
    rows = []
    blocked = []
    selected_routes = ["/shop", "/product/cagrilintide", "/cart"] if args.cart_recheck else routes
    async with async_playwright() as pw:
        for engine in args.engines:
            opts = {"executable_path": os.getenv(engine.upper() + "_EXECUTABLE")}
            browser = await getattr(pw, engine).launch(**opts)
            for i in range(0, len(args.widths), 2):
                cases = await asyncio.gather(
                    *(inspect_case(browser, pw, engine, w, origin, selected_routes) for w in args.widths[i : i + 2])
                )
                for case in cases:
                    rows += case["rows"]
                    blocked += case["guarded_requests"]
            await browser.close()
    data = {
        "origin": origin,
        "checked": len(rows),
        "failed": sum(bool(r["issues"]) for r in rows),
        "guarded_requests": blocked,
        "rows": rows,
    }
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(data, indent=2) + "\n")
    print(data["checked"], "checks;", data["failed"], "failed;", len(blocked), "guarded requests")
    return data["failed"] > 0


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("origin")
    p.add_argument("report", type=Path)
    p.add_argument("--cart-recheck", action="store_true", help="Run the cart setup and edit/recovery flow only")
    p.add_argument("--widths", type=int, nargs="+", default=[320, 375, 390, 430, 768, 1440])
    p.add_argument("--engines", nargs="+", default=["chromium", "webkit"])
    sys.exit(asyncio.run(run(p.parse_args())))
