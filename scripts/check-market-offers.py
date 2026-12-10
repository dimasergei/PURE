#!/usr/bin/env python3
"""Check the source and hydrated offer for every catalog size at both regional product URLs.

Run on a compiled loopback preview: python scripts/check-market-offers.py http://127.0.0.1:43911
  --catalog lib/catalog.json --report /tmp/offers.json --executable /usr/bin/chromium
No forms are submitted. Only GET/HEAD/OPTIONS on the requested local origin are permitted.
"""
import argparse
import asyncio
import json
import os
import re
from decimal import Decimal
from pathlib import Path
from urllib.parse import parse_qs, quote, urlsplit

from lxml import html
from playwright.async_api import async_playwright


def cents(text):
    amounts = re.findall(r'\d[\d,]*(?:\.\d+)?', text or '')
    if len(amounts) != 1:
        raise ValueError('Expected one monetary amount.')
    value = Decimal(amounts[0].replace(',', '')) * 100
    if value != value.to_integral_value():
        raise ValueError('Offer price has a partial cent.')
    return int(value)


def products(value):
    if isinstance(value, list):
        for item in value:
            yield from products(item)
    elif isinstance(value, dict):
        if value.get('@type') == 'Product':
            yield value
        for nested in value.values():
            if isinstance(nested, (dict, list)):
                yield from products(nested)


def source_fields(body, size):
    doc = html.fromstring(body, parser=html.HTMLParser(encoding='utf-8'))
    graph = [json.loads(block) for block in doc.xpath('//script[@type="application/ld+json"]/text()')]
    candidates = [p for p in products(graph) if p.get('size') == size]
    if len(candidates) != 1:
        raise ValueError('Expected a unique structured product for selected size.')
    selected = doc.xpath('//*[@id="detail-size"]/option[@selected]/@value')
    if not selected:
        selected = doc.xpath('(//*[@id="detail-size"]/option)[1]/@value')
    field = lambda expr: (doc.xpath(expr) or [''])[0]
    return {'size': selected[0], 'cents': cents(field('//*[@id="detail-price"]//*[contains(@class, "pure-price-value")]/text()')),
            'label': field('//*[@data-detail-product]//*[@data-pure-currency-label]/text()').strip(),
            'currency': doc.get('data-offer-currency'), 'canonical': field('//link[@rel="canonical"]/@href'),
            'availability': field('//*[@data-variant-availability]/text()').strip(),
            'offer': candidates[0].get('offers')}


READ = """() => {
    const detail = document.querySelector('[data-detail-product]');
    return {size: document.querySelector('#detail-size')?.value,
        amount: document.querySelector('#detail-price .pure-price-value')?.textContent,
        label: detail?.querySelector('[data-pure-currency-label]')?.textContent.trim(),
        availability: detail?.querySelector('[data-variant-availability]')?.textContent.trim(),
        canonical: document.querySelector('link[rel=canonical]')?.getAttribute('href'),
        schema: [...document.querySelectorAll('script[type="application/ld+json"]')].map(s=>JSON.parse(s.textContent))};
}"""


async def inspect(context, semaphore, base, row, variant, currency):
    pid, size = row['id'], variant['size']
    route = ('/ca/product/' if currency == 'CAD' else '/product/') + pid
    href = route + '?size=' + quote(size, safe='')
    record = {'url': href, 'currency': currency, 'size': size, 'errors': []}
    async with semaphore:
        page = await context.new_page()
        page.on('pageerror', lambda error: record['errors'].append(type(error).__name__))
        try:
            response = await page.goto(base + href, wait_until='load', timeout=25000)
            if not response or response.status != 200:
                raise ValueError('Product URL did not return 200.')
            if 'noindex' not in (await response.header_value('x-robots-tag') or '').lower():
                record['errors'].append('Missing variant noindex header')
            source = source_fields(await response.body(), size)
            await asyncio.wait_for(page.evaluate('async () => { await window.AltaLocale?.ready; }'), timeout=12)
            shown = await page.evaluate(READ)
            visible = {'size': shown['size'], 'cents': cents(shown['amount']), 'label': shown['label'],
                       'availability': shown['availability'], 'canonical': shown['canonical']}
            for key in visible:
                if visible[key] != source[key]:
                    record['errors'].append('Source/render mismatch: ' + key)
            if source['size'] != size or source['currency'] != currency or source['label'] != currency:
                record['errors'].append('Source market or selection mismatch')
            if source['canonical'] != 'https://getpurelabs.com' + route:
                record['errors'].append('Incorrect canonical')
            offer = source['offer']
            if not isinstance(offer, dict):
                raise ValueError('Confirmed size lacks a single Offer.')
            offer_url = urlsplit(offer.get('url') or '')
            expected_query = {} if len(row['variants']) == 1 else {'size': [size]}
            if offer_url.netloc != 'getpurelabs.com' or offer_url.scheme != 'https' or offer_url.path != route or parse_qs(offer_url.query, keep_blank_values=True) != expected_query:
                record['errors'].append('Offer URL does not identify its market and exact size')
            if offer.get('priceCurrency') != currency or cents(str(offer.get('price'))) != source['cents']:
                record['errors'].append('Structured/visible price disagreement')
            if currency == 'USD' and source['cents'] != cents(str(variant['price'])):
                record['errors'].append('USD amount differs from base catalog')
            match = [item.get('offers') for item in products(shown['schema']) if item.get('size') == size]
            if match != [offer]:
                record['errors'].append('Hydrated Offer changed')
            stock = (offer.get('availability') or '').split('/')[-1]
            stock_caption = source['availability'].split(' · Confirmed ', 1)[0]
            if not stock_caption or (stock == 'InStock') != (stock_caption == 'Available to order'):
                record['errors'].append('Availability mismatch')
            record.update({'sourceCents': source['cents'], 'renderedCents': visible['cents'], 'stock': stock})
        except Exception as error:
            record['errors'].append(type(error).__name__ + ': ' + str(error).splitlines()[0])
        finally:
            await page.close()
    return record


async def run(args):
    base = args.origin.rstrip('/')
    target = urlsplit(base)
    if target.hostname not in ('127.0.0.1', 'localhost', '::1'):
        raise ValueError('Run against an isolated local offer fixture.')
    catalog = json.loads(args.catalog.read_text())
    rows = []
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(executable_path=args.executable or os.getenv('CHROMIUM_EXECUTABLE'))
        context = await browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True,
            service_workers='block', extra_http_headers={'DNT': '1', 'Sec-GPC': '1'})
        await context.add_init_script("Object.defineProperty(navigator,'globalPrivacyControl',{get:()=>true});")
        await context.add_cookies([{'name':'pure_age','value':'21-v1','url':base}])

        async def local_reads(route):
            req = route.request
            if req.method not in ('GET', 'HEAD', 'OPTIONS') or urlsplit(req.url).netloc != target.netloc:
                await route.abort()
            else:
                await route.continue_()

        await context.route('**/*', local_reads)
        limit = asyncio.Semaphore(args.workers)
        try:
            rows = await asyncio.gather(*(inspect(context, limit, base, p, v, cur)
                for p in catalog for v in p['variants'] for cur in ('USD', 'CAD')))
        finally:
            await browser.close()
    failed = [r for r in rows if r['errors']]
    summary = {'markets': 2, 'products': len(catalog), 'variants': sum(len(p['variants']) for p in catalog),
               'urls': len(rows), 'passed': len(rows) - len(failed), 'failed': len(failed)}
    args.report.parent.mkdir(parents=True,exist_ok=True)
    args.report.write_text(json.dumps({'summary':summary,'rows':rows},indent=2)+'\n')
    print(json.dumps(summary))
    return bool(failed)


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('origin')
    parser.add_argument('--catalog', type=Path, default=Path(__file__).resolve().parents[1]/'lib/catalog.json')
    parser.add_argument('--executable')
    parser.add_argument('--workers', type=int, choices=range(1, 9), default=4)
    parser.add_argument('--report', type=Path, required=True)
    raise SystemExit(asyncio.run(run(parser.parse_args())))
