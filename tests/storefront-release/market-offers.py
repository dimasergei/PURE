#!/usr/bin/env python3
"""Compare served and hydrated variant offers to an isolated cart estimate.

Serve the compiled Vercel routes and a local cartPreview using the normal
signed storefront-fx resolver with a test key, isolated DB and mock providers.
Only loopback origins are accepted. No order or payment endpoint is called.
"""
import argparse
import asyncio
import json
import os
from decimal import Decimal
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlparse

from playwright.async_api import async_playwright


READ = """(raw) => {
  const d = raw === null ? document : new DOMParser().parseFromString(raw, 'text/html');
  const size = d.querySelector('#detail-size').value;
  const graphs = Array.from(d.querySelectorAll('script[type="application/ld+json"]'), n => JSON.parse(n.textContent));
  const nodes = graphs.flatMap(g => g['@graph'] || [g]);
  const group = nodes.find(n => n['@type'] === 'ProductGroup');
  const variants = group ? group.hasVariant : nodes.filter(n => n['@type'] === 'Product');
  const variant = variants.find(v => v.size === size);
  const panel = d.querySelector('[data-detail-product]');
  return {
    size, market: d.documentElement.dataset.offerCurrency,
    textPrice: panel.querySelector('#detail-price .pure-price-value').textContent.trim(),
    label: panel.querySelector('[data-pure-currency-label]').textContent.trim(),
    title: d.title, heading: d.querySelector('main h1').textContent.trim(),
    canonical: d.querySelector('link[rel="canonical"]').href,
    price: variant.offers.price, currency: variant.offers.priceCurrency,
    url: variant.offers.url, availability: variant.offers.availability,
    controls: Boolean(panel.querySelector('[data-add-product]'))
  };
}"""


def cents(value):
    return int(Decimal(value) * 100)


async def measure(ctx, base, market, product, variant, sem):
    code = product["id"]
    size = variant["size"]
    path = ("/ca" if market == "CA" else "") + "/product/" + code
    location = path + "?" + urlencode({"size": size})
    row = {"market": market, "id": code, "size": size, "errors": []}
    async with sem:
        page = await ctx.new_page()
        page.on("pageerror", lambda e: row["errors"].append(str(e)))
        try:
            response = await page.goto(base + location, wait_until="load", timeout=45000)
            assert response.status == 200, response.status
            assert "noindex" in (response.headers.get("x-robots-tag") or "").lower(), location
            original = await page.evaluate(READ, await response.text())
            await page.evaluate("async () => { await window.AltaLocale?.ready; }")
            hydrated = await page.evaluate(READ, None)
            assert original == hydrated, {"source": original, "hydrated": hydrated}
            s = hydrated
            currency = "CAD" if market == "CA" else "USD"
            assert s["size"] == size and s["market"] == currency and s["label"] == currency, s
            assert s["currency"] == currency and s["availability"] == "https://schema.org/InStock" and s["controls"], s
            assert s["canonical"] == "https://getpurelabs.com" + path, s
            offer_url = urlparse(s["url"])
            assert offer_url.netloc == "getpurelabs.com" and offer_url.path == path, s["url"]
            expected_query = {} if len(product["variants"]) == 1 else {"size": [size]}
            assert parse_qs(offer_url.query, keep_blank_values=True) == expected_query, s["url"]
            displayed = cents(s["textPrice"].replace(",", "").replace("$", "").strip())
            assert displayed == cents(s["price"]), s
            quote = await ctx.request.post(base + "/api/customer-config?checkout=cart", data={
                "country": market, "items": [{"id": code, "size": size, "qty": 1}],
                "delivery": {"shipping": "economy", "extras": []}
            }, headers={"Origin": base}, max_redirects=0)
            assert quote.status == 200, (quote.status, (await quote.text())[:150])
            value = await quote.json()
            assert value["estimate"] is True and value["currency"] == currency, currency
            line = value["pricing"]["lines"][0]
            assert line["size"] == size and line["id"] == code and line["qty"] == 1, line
            row.update(display_cents=displayed, quoted_unit_cents=line["unit_price_cents"],
                       quote_currency=value["currency"], payable_cents=value["total_cents"])
            assert displayed == line["unit_price_cents"] == value["subtotal_cents"], row.copy()
        except Exception as exc:
            row["errors"].append(str(exc)[:1000])
        finally:
            await page.close()
    return row


async def main(args):
    base = args.origin.rstrip("/")
    address = urlparse(base)
    if address.scheme != "http" or address.hostname != "127.0.0.1" or not address.port or address.path:
        raise ValueError("Use the local isolated fixture on http://127.0.0.1:PORT")
    catalog = json.loads((Path(__file__).resolve().parents[2] / "lib/catalog.json").read_text())
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(executable_path=os.getenv("CHROMIUM_EXECUTABLE"), args=["--no-sandbox"])
        results = []
        sem = asyncio.Semaphore(args.workers)
        for market in ("US", "CA"):
            ctx = await browser.new_context(viewport={"width": 390, "height": 844}, reduced_motion="reduce",
                                            extra_http_headers={"x-vercel-ip-country": market, "DNT": "1"})
            async def guard(route):
                if not route.request.url.startswith(base + "/") or route.request.method not in ("GET", "HEAD"):
                    return await route.abort()
                await route.continue_()
            await ctx.route("**/*", guard)
            pending = [measure(ctx, base, market, product, variant, sem)
                       for product in catalog for variant in product["variants"]]
            for future in asyncio.as_completed(pending):
                results.append(await future)
            await ctx.close()
        await browser.close()
    results.sort(key=lambda r: (r["market"], r["id"], r["size"]))
    failed = [r for r in results if r["errors"]]
    args.report.write_text(json.dumps({"tested": len(results), "failed": len(failed), "rows": results}, indent=2))
    print(json.dumps({"tested": len(results), "failures": len(failed), "examples": failed[:2]}))
    return bool(failed)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origin")
    parser.add_argument("--workers", type=int, default=3, choices=range(1, 9))
    parser.add_argument("--report", required=True, type=Path)
    raise SystemExit(asyncio.run(main(parser.parse_args())))
