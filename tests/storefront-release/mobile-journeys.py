"""Exercise native home bookmarks, shopping history and report navigation on a built loopback storefront."""

import argparse
import asyncio
import json
import os
from pathlib import Path
from urllib.parse import urlsplit
from playwright.async_api import async_playwright, expect

BASELINE_TARGETS = {
    "catalog": "/shop/research-peptides",
    "coas": "/coas",
    "subscribe": "/subscribe-and-save",
    "memberships": "/memberships",
    "bulk": "/volume-pricing",
    "pickup": "/shipping-policy",
}


async def check_control(control):
    metrics = await control.evaluate(
        """e=>{
              // The browser computes color-mix() as color(srgb ...), whose channels are 0–1.
              // Resolve all CSS color syntaxes and translucent ancestor fills in the browser.
              const canvas=document.createElement('canvas');
              canvas.width=canvas.height=1;
              const ctx=canvas.getContext('2d',{willReadFrequently:true});
              const paint=color=>{ctx.fillStyle=color;ctx.fillRect(0,0,1,1);};
              const luminance=()=>{
                const rgb=Array.from(ctx.getImageData(0,0,1,1).data).slice(0,3)
                  .map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
                return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
              };
              const layers=[];
              for(let n=e;n;n=n.parentElement) layers.unshift(getComputedStyle(n).backgroundColor);
              paint('#fff');
              layers.forEach(paint);
              const b=luminance();
              paint(getComputedStyle(e).color);
              const a=luminance();
              return {control:e.id||e.className,contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),
                height:e.getBoundingClientRect().height};
            }"""
    )
    assert metrics["contrast"] >= 4.5 and metrics["height"] >= 44, metrics
    return metrics


async def check_home_menu(page):
    toggle = page.locator(".ts2nav button.burger")
    await toggle.focus()
    await page.keyboard.press("Enter")
    await expect(toggle).to_have_attribute("aria-expanded", "true")
    menu = page.locator(".ts2nav .menu")
    link = menu.locator('a[href="#buy"]').first
    await expect(link).to_be_visible()
    await link.focus()
    await page.keyboard.press("Escape")
    await expect(toggle).to_have_attribute("aria-expanded", "false")
    await expect(toggle).to_be_focused()
    await page.keyboard.press("Enter")
    await link.click()
    await expect(toggle).to_have_attribute("aria-expanded", "false")
    await expect(page.locator(":target")).to_have_attribute("id", "buy")


async def check_home_purchase(page, origin):
    buy = page.locator("#buy")
    await buy.locator('[data-product-id="tirzepatide"]').click()
    await buy.locator('[data-strength="30mg"]').click()
    await expect(buy.locator('[data-strength="30mg"]')).to_have_attribute("aria-pressed", "true")
    await buy.locator("[data-add]").click()
    drawer = page.locator("[data-bag]")
    await expect(drawer).to_be_visible()
    await expect(drawer.locator("[data-bag-lines] .line")).to_contain_text("30 mg")
    await drawer.locator('[data-line-change="1"]').click()
    await expect(drawer.locator("[data-bag-lines] .lq > span")).to_have_text("2")
    await page.reload(wait_until="load")
    await page.locator(".ts2nav [data-bag-open]").click()
    await expect(drawer.locator("[data-bag-lines] .lq > span")).to_have_text("2")
    lines = await page.evaluate("JSON.parse(localStorage.getItem('pp-cart'))")
    assert [(line["id"], line["size"], line["qty"]) for line in lines] == [("tirzepatide", "30mg", 2)]
    await drawer.locator("[data-checkout]").click()
    await page.wait_for_url(origin + "/checkout")
    return {"id": lines[0]["id"], "size": lines[0]["size"], "quantity": lines[0]["qty"], "checkout": urlsplit(page.url).path}


async def check_catalog_menu(page):
    """Opening the phone sheet deep in a long catalog must preserve the underlying page."""
    toggle = page.locator(".pure-site-menu-toggle")
    sheet = page.locator("dialog.pure-shop-sheet")
    # Scrolling to an existing card also waits for its content-visibility layout.
    await page.locator("[data-shop-card]").nth(25).scroll_into_view_if_needed()
    await toggle.evaluate("e => e.focus({preventScroll: true})")
    position = await page.evaluate("scrollY")
    assert position > 0
    await page.keyboard.press("Enter")
    await expect(sheet).to_be_visible()
    assert await sheet.evaluate("e => e.matches(':modal')")
    close = sheet.locator("[data-mobile-menu-close]")
    await expect(close).to_be_focused()
    assert abs(await page.evaluate("scrollY") - position) <= 1
    await sheet.locator("a").last.focus()
    await page.keyboard.press("Tab")
    await expect(sheet.locator("a").first).to_be_focused()
    await page.keyboard.press("Escape")
    await expect(sheet).to_be_hidden()
    await expect(toggle).to_be_focused()
    assert abs(await page.evaluate("scrollY") - position) <= 1


async def run_case(pw, engine, origin, output, baseline):
    opts = {"executable_path": os.getenv(engine.upper() + "_EXECUTABLE")}
    browser = await getattr(pw, engine).launch(**opts)
    context = await browser.new_context(
        viewport={"width": 390, "height": 844},
        device_scale_factor=1,
        is_mobile=True,
        has_touch=True,
        reduced_motion="reduce",
        service_workers="block",
    )
    # Keep the private account handoff offline using the actual locked SDK.
    sdk = Path(__file__).resolve().parents[2] / "node_modules/@supabase/supabase-js/dist/umd/supabase.js"
    await context.route("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2",
                        lambda route: route.fulfill(path=sdk, content_type="application/javascript"))
    await context.add_cookies([{"name": "pure_age", "value": "21-v1", "url": origin}])
    page = await context.new_page()
    page.set_default_timeout(9000)
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)[:180]))
    result = {"engine": engine, "anchors": {}, "source": origin, "errors": errors}
    try:
        await page.goto(origin + "/", wait_until="load")
        if baseline:
            result["hero"] = await page.locator(".hero h1").inner_text()
            result["sample"] = await page.locator(".sample-evidence").inner_text()
            assert "99.23%" in result["sample"] and "KIZN072426" in result["sample"]
        else:
            result["hero"] = await page.locator(".ts2hero h1").inner_text()
            assert " ".join(result["hero"].split()) == "Pure Peptides. Nothing else."
            await check_home_menu(page)
            await expect(page.locator("#buy")).to_be_in_viewport()
            await page.goto(origin + "/", wait_until="load")
        await page.screenshot(path=output / (engine + "-home.png"), animations="disabled")
        if baseline:
            for name in BASELINE_TARGETS:
                await page.goto(origin + "/#" + name, wait_until="load")
                result["anchors"][name] = await page.locator("#" + name).count()
        else:
            links = await page.locator('.ts2nav .menu a[href^="#"]').evaluate_all(
                "links=>[...new Set(links.map(link=>link.hash.slice(1)))]"
            )
            assert "buy" in links and len(links) > 1
            for name in links:
                await page.goto(origin + "/#" + name, wait_until="load")
                target = page.locator(":target")
                await expect(target).to_have_attribute("id", name)
                await expect(target).to_be_in_viewport()
                await page.reload(wait_until="load")
                await expect(target).to_be_in_viewport()
                result["anchors"][name] = await target.count()
            for name in BASELINE_TARGETS:
                await page.goto(origin + "/#" + name, wait_until="load")
                await expect(page.locator(":target")).to_have_attribute("id", name)
                result["anchors"][name] = await page.locator("#" + name).count()
            result["homepage_cart"] = await check_home_purchase(page, origin)
        await page.goto(origin + "/shop", wait_until="load")
        await page.screenshot(path=output / (engine + "-shop.png"), animations="disabled")
        if not baseline:
            await check_catalog_menu(page)
        search = page.locator("#catalog-search")
        await search.fill("BPC.157 5 mg")
        card = page.locator('[data-shop-card="bpc-157"]')
        result["punctuated_query_match"] = await card.is_visible()
        if not baseline:
            await expect(card).to_be_visible()
            await page.locator("#catalog-category").select_option(await card.get_attribute("data-pure-group"))
            await page.locator("#catalog-sort").select_option("price")
            await card.locator("[data-pure-card-size]").select_option("10mg")
            await card.locator(".product-image").click()
            await expect(page.locator("#detail-size")).to_have_value("10mg")
            await page.go_back(wait_until="load")
            await expect(search).to_have_value("BPC.157 5 mg")
            await expect(page.locator("#catalog-sort")).to_have_value("price")
            await expect(card.locator("[data-pure-card-size]")).to_have_value("10mg")
            await expect(page.locator("#catalog-category")).to_have_value(
                await card.get_attribute("data-pure-group")
            )
            await search.fill("no-such-laboratory-material")
            await expect(page.locator("#catalog-empty")).to_be_visible()
            await page.locator("[data-reset-catalog]").click()
            assert await page.locator("[data-shop-card]:visible").count() == 45
            assert await page.locator("#catalog-count").get_attribute("aria-live") == "polite"
            await expect(search).to_be_focused()
        await search.fill("BPC.157 5 mg")
        await page.keyboard.press("Tab")
        await search.focus()
        await search.evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})")
        await page.screenshot(path=output / (engine + "-catalog-focus.png"), animations="disabled")
        result["search_focus_visible"] = await search.evaluate(
            "e=>e===document.activeElement && e.matches(':focus-visible')"
        )
        assert result["search_focus_visible"]
        await page.goto(origin + "/product/bpc-157?size=10mg", wait_until="load")
        link = page.locator("#detail-reports")
        await expect(link).to_be_visible()
        result["report_href"] = await link.get_attribute("href")
        if not baseline:
            result["report_control"] = await check_control(link)
        await page.screenshot(path=output / (engine + "-product.png"), animations="disabled")
        await link.focus()
        await link.scroll_into_view_if_needed()
        await page.screenshot(path=output / (engine + "-product-action.png"), animations="disabled")
        await link.click()
        await page.wait_for_load_state("load")
        if not baseline:
            report = page.locator(":target")
            await expect(report).to_have_attribute("data-report-product", "bpc-157")
            await expect(report).to_have_attribute("data-report-size", "10mg")
            await expect(report).to_be_focused()
            await expect(report.locator(".labs-chip")).to_have_text("Sample reference")
            table = report.locator("xpath=ancestor::table[1]")
            note = page.locator("#" + await table.get_attribute("aria-describedby"))
            await expect(note).to_be_visible()
            await expect(note).to_contain_text("supplier’s submitted sample")
            await expect(note).to_contain_text("compare the lot number on the vial with the original report")
            await expect(page.locator(".report-intake a[href='/contact']")).to_be_visible()
            assert await report.locator('a[href^="https://"]').count()
        await page.screenshot(path=output / (engine + "-selected-report.png"), animations="disabled")
        await page.goto(origin + "/volume-pricing")
        await expect(page.locator("#ap-bulk-query")).to_be_visible()
        await expect(page.locator("[data-bulk-id]").first).to_be_attached()
        await page.goto(origin + "/account", wait_until="load")
        await expect(page.get_by_role("link", name="Sign in", exact=True).first).to_be_visible()
        if not baseline:
            await page.goto(origin + "/#buy")
            target = page.locator("#buy [data-add]")
            await target.focus()
            outline = await target.evaluate("e=>getComputedStyle(e).outlineStyle")
            result["keyboard_outline"] = outline
        if engine == "chromium" and not baseline:
            compact = await browser.new_context(
                viewport={"width": 320, "height": 568},
                is_mobile=True,
                has_touch=True,
                reduced_motion="reduce",
            )
            small = await compact.new_page()
            await compact.add_cookies([{"name": "pure_age", "value": "21-v1", "url": origin}])
            result["compact_controls"] = {}
            controls = {
                "/": [".ts2nav .burger", ".ts2nav [data-bag-open]", "#buy [data-add]"],
                "/shop": ["#catalog-search", "#catalog-category", "#catalog-sort"],
                "/product/bpc-157": ["#detail-reports", ".pure-size-options label:has(input[data-size-choice])", "[data-add-product]"],
                "/volume-pricing": ["#ap-bulk-query"],
            }
            for path, selectors in controls.items():
                await small.goto(origin + path, wait_until="load")
                assert await small.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
                for selector in selectors:
                    node = small.locator(selector).first
                    await expect(node).to_be_visible()
                    result["compact_controls"][path + " " + selector] = await check_control(node)
                if path == "/product/bpc-157":
                    option = small.locator('.pure-size-options label:has(input[data-size-choice="10mg"])')
                    await check_control(option)
                    await option.click()
                    await expect(option.locator("input")).to_be_checked()
                    await expect(small.locator("#detail-size")).to_have_value("10mg")
        if engine == "chromium":
            desktop = await browser.new_context(
                viewport={"width": 1440, "height": 900}, reduced_motion="reduce"
            )
            await desktop.add_cookies([{"name": "pure_age", "value": "21-v1", "url": origin}])
            tab = await desktop.new_page()
            await tab.goto(origin + "/", wait_until="load")
            await tab.screenshot(path=output / "desktop-home.png", animations="disabled")
            if not baseline:
                link = tab.locator('.ts2nav a[href="#buy"]:visible').first
                async with desktop.expect_page() as opening:
                    await link.click(modifiers=["Control"])
                separate = await opening.value
                await separate.bring_to_front()
                await separate.wait_for_url("**/#buy", wait_until="domcontentloaded")
                await expect(separate.locator(":target")).to_have_attribute("id", "buy")
                await expect(separate.locator("#buy")).to_be_in_viewport()
                assert not urlsplit(tab.url).fragment
                await separate.close()
            await tab.goto(origin + "/shop", wait_until="load")
            await tab.locator("#catalog-search").focus()
            await tab.screenshot(path=output / "desktop-catalog-focus.png", animations="disabled")
            await tab.evaluate("document.documentElement.style.zoom='200%'")
            assert await tab.evaluate(
                "document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1"
            ), "200% zoom overflow"
            metrics = await check_control(tab.locator("#catalog-search"))
            result["search_accessibility"] = metrics
            assert metrics["contrast"] >= 4.5 and metrics["height"] >= 44
        assert not errors, errors
        return result
    finally:
        await browser.close()


async def main(args):
    args.output.mkdir(parents=True, exist_ok=True)
    rows = []
    async with async_playwright() as pw:
        for engine in args.engines:
            rows.append(await run_case(pw, engine, args.origin.rstrip("/"), args.output, args.baseline))
            (args.output / "journeys.json").write_text(json.dumps(rows, indent=2) + "\n")
            print(engine, "passed", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origin")
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--baseline", action="store_true")
    parser.add_argument(
        "--engines", nargs="+", choices=("chromium", "webkit"), default=["chromium", "webkit"]
    )
    arguments = parser.parse_args()
    if urlsplit(arguments.origin).hostname not in ("localhost", "127.0.0.1", "::1"):
        parser.error("These acceptance journeys run against the isolated storefront fixture")
    asyncio.run(main(arguments))
