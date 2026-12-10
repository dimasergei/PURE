#!/usr/bin/env python3
"""Follow every published product link with the optional catalog payload interrupted.

Run against a local release with Python Playwright. No orders or API writes are sent.
"""
import argparse
import asyncio
import json
import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.async_api import async_playwright


async def run(args):
    base = args.origin.rstrip('/')
    if urlsplit(base).hostname not in ('127.0.0.1', 'localhost', '::1'):
        raise ValueError('Use a local release fixture.')
    expected = {row['id']: '/product/' + row['id'] for row in json.loads(args.catalog.read_text())}
    result = {'origin': base, 'engine': args.engine, 'blockedCatalogData': [], 'visited': {}, 'errors': []}
    async with async_playwright() as pw:
        executable = args.executable or os.getenv(args.engine.upper() + '_EXECUTABLE')
        browser = await getattr(pw, args.engine).launch(executable_path=executable)
        context = await browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True,
                                            service_workers='block', extra_http_headers={'DNT': '1', 'Sec-GPC': '1'})
        await context.add_init_script("Object.defineProperty(navigator, 'globalPrivacyControl', {get: () => true});")
        await context.add_cookies([{'name': 'pure_age', 'value': '21-v1', 'url': base}])

        async def route_request(route):
            url = urlsplit(route.request.url)
            if '/catalog-data.' in url.path and url.path.endswith('.js'):
                result['blockedCatalogData'].append(url.path)
                await route.abort()
            elif route.request.method in ('GET', 'HEAD', 'OPTIONS') and url.netloc == urlsplit(base).netloc:
                await route.continue_()
            else:
                await route.abort()

        await context.route('**/*', route_request)
        page = await context.new_page()
        def record_error(exc):
            result['errors'].append({'path': urlsplit(page.url).path, 'type': type(exc).__name__,
                                     'message': str(exc).splitlines()[0][:180]})

        page.on('pageerror', record_error)
        try:
            await page.goto(base + '/shop', wait_until='load')
            links = await page.locator('#catalog-results [data-shop-card]').evaluate_all("""cards => cards.map(card => ({
                id: card.dataset.shopCard, href: card.querySelector('h2 a, h3 a')?.getAttribute('href'),
                disabled: !!card.querySelector('[data-quick-add]:disabled')
            }))""")
            if not result['blockedCatalogData']:
                result['errors'].append('The catalog payload was never requested.')
            if {row['id']: row['href'] for row in links} != expected or len(links) != len(expected):
                result['errors'].append('Catalog fallback links differ from the source catalog.')
            if not all(row['disabled'] for row in links):
                result['errors'].append('Quick-add remained enabled without complete pricing data.')
            for row in links:
                pid = row['id']
                if pid not in expected:
                    continue
                # Reload the source document for each visit, avoiding browser-dependent
                # Back/Forward Cache restoration of the prior keyboard focus.
                if result['visited']:
                    await page.goto(base + '/shop', wait_until='load')
                await asyncio.wait_for(page.evaluate('async () => { await window.AltaLocale?.ready; }'), 15)
                card = page.locator('#catalog-results [data-shop-card="' + pid + '"]')
                result['lastAttempted'] = pid
                link = card.locator('h2 a, h3 a').first
                async with page.expect_response(lambda r: r.request.is_navigation_request() and urlsplit(r.url).path == expected[pid]) as event:
                    await link.focus()
                    await link.press('Enter')
                response = await event.value
                await page.locator('main h1').wait_for(state='visible')
                await page.wait_for_load_state('load')
                await asyncio.wait_for(page.evaluate('async () => { await window.AltaLocale?.ready; }'), 15)
                if response.status != 200 or urlsplit(page.url).path != expected[pid]:
                    result['errors'].append('Failed product navigation: ' + pid)
                result['visited'][pid] = response.status
            if len(result['visited']) != len(expected):
                result['errors'].append('Did not visit every catalog product.')
        except Exception as exc:
            result['errors'].append(type(exc).__name__ + ': ' + str(exc).splitlines()[0])
            result['lastPath'] = urlsplit(page.url).path
        finally:
            await browser.close()
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(result, indent=2) + '\n')
    print(json.dumps({'engine': args.engine, 'products': len(result['visited']), 'errors': result['errors']}))
    return bool(result['errors'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('origin')
    parser.add_argument('--catalog', type=Path, default=Path(__file__).resolve().parents[1] / 'lib/catalog.json')
    parser.add_argument('--engine', choices=['chromium', 'webkit'], default='chromium')
    parser.add_argument('--executable')
    parser.add_argument('--report', required=True, type=Path)
    raise SystemExit(asyncio.run(run(parser.parse_args())))
