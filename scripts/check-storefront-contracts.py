#!/usr/bin/env python3
"""Check the public storefront and compare isolated US/CA cart estimates.

Pass --compare baseline.json when testing a candidate from the same fixtures.
The only POST path is the loopback cart estimator. No provider is contacted.
"""
import argparse
import json
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[1]
RETIRED = {
    '/collections/finished-cosmetics', '/collections/body-care', '/collections/face-care',
    '/collections/hair-care', '/assortment/copper-peptide-shampoo', '/cosmetic-peptides',
}
ROUTES = [
    '/', '/shop', '/product/cagrilintide', '/product/ara-290', '/product/bpc-tb-500',
    '/product/bac-3', '/volume-pricing', '/bulk-orders?product=bpc-157&size=10mg',
    '/cart', '/checkout', '/my-account', '/coas', '/shipping-policy', '/research-documentation',
    '/research-documentation/what-are-peptides', '/api/customer-config?reviews=products&ids=cagrilintide,bpc-157',
    '/api/customer-config?reviews=product&id=cagrilintide', '/feeds/catalog.json', *sorted(RETIRED),
    '/api/customer-config', '/api/customer-config?reviews=summary', '/api/customer-config?checkout=public',
]


class Markup(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links, self.product_ids = set(), set()
        self.shop_cards = 0
        self.reviews = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'a':
            self.links.add(a.get('href', ''))
        if 'data-shop-card' in a:
            self.shop_cards += 1
        if 'data-detail-product' in a:
            self.product_ids.add(a['data-detail-product'])
        if 'data-product-reviews' in a:
            self.reviews = True


class LocalRedirects(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, newurl):
        if request.get_method() != 'GET' or urlparse(newurl).netloc != urlparse(request.full_url).netloc:
            raise ValueError('Unexpected redirect outside the isolated read-only routes')
        return super().redirect_request(request, fp, code, message, headers, newurl)


def check_route(base, route, zones, feed):
    try:
        with build_opener(LocalRedirects()).open(base + route, timeout=30) as response:
            status = response.status
            text = response.read().decode()
            destination = urlparse(response.url)
    except HTTPError as exc:
        return {'status': exc.code, 'pass': route in RETIRED and exc.code in (404, 410)}
    try:
        assert status == 200 and route not in RETIRED, 'Unexpected response status'
        if route.startswith('/api'):
            obj = json.loads(text)
            if route.endswith('checkout=public'):
                assert obj['shipping_zones'] == zones and isinstance(obj['methods'], list)
                enabled = {x['id'] for x in obj['delivery_options'] if x['enabled']}
                assert 'economy' in enabled and enabled <= {'economy', 'standard', 'express', 'next_day', 'priority', 'protection'}
            elif 'reviews=products' in route:
                for product in ('cagrilintide', 'bpc-157'):
                    assert isinstance(obj[product]['count'], int) and len(obj[product]['distribution']) == 5
            elif 'reviews=product' in route:
                assert isinstance(obj['reviews'], list) and 'count' in obj
            elif 'reviews=summary' in route:
                assert 'rating' in obj and isinstance(obj['count'], int) and obj['count'] >= 0
            else:
                assert obj['anonKey'] and obj['supabaseUrl']
        elif route == '/feeds/catalog.json':
            assert json.loads(text) == feed
        else:
            parser = Markup()
            parser.feed(text)
            assert 'pure-site-header' in text or route in ('/cart', '/checkout', '/my-account')
            assert not parser.links.intersection(RETIRED)
            if route == '/':
                assert 'KIZN072426' in text and 'process-picture--match' in text
            if route == '/shop':
                assert parser.shop_cards == 45
            if route.startswith('/product/'):
                assert route.rsplit('/', 1)[1] in parser.product_ids and parser.reviews
            if route.startswith('/bulk-orders?'):
                assert destination.path == '/volume-pricing'
                assert 'product=bpc-157' in destination.query and 'size=10mg' in destination.query
        return {'status': status, 'pass': True}
    except (AssertionError, KeyError, ValueError) as exc:
        return {'status': status, 'pass': False, 'error': str(exc) or 'Unexpected response shape'}


def estimate(base, country, carrier, items, bulk=False):
    body = json.dumps({'country': country, 'bulk_order': bulk, 'items': items,
                       'delivery': {'shipping': carrier, 'extras': []}}).encode()
    req = Request(base + '/api/customer-config?checkout=cart', data=body,
                  headers={'Origin': base, 'Content-Type': 'application/json'})
    try:
        with build_opener(LocalRedirects()).open(req, timeout=30) as response:
            result = json.load(response)
            return {'status': response.status, **{k: result[k] for k in
                    ('estimate', 'currency', 'subtotal_cents', 'discount_cents', 'shipping_cents', 'total_cents')}}
    except HTTPError as exc:
        return {'status': exc.code}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('origin')
    ap.add_argument('--output', type=Path, required=True)
    ap.add_argument('--compare', type=Path)
    ap.add_argument('--build-root', type=Path, default=ROOT, help='The fully built checkout under test')
    args = ap.parse_args()
    base = args.origin.rstrip('/')
    address = urlparse(base)
    if address.scheme != 'http' or address.hostname != '127.0.0.1' or not address.port or address.path:
        ap.error('This suite accepts an isolated server at http://127.0.0.1:PORT only')
    zones = json.loads((args.build_root / 'config/shipping-zones.json').read_text())
    feed = json.loads((args.build_root / 'public-build/feeds/catalog.json').read_text())
    with ThreadPoolExecutor(max_workers=3) as pool:
        routes = dict(zip(ROUTES, pool.map(lambda route: check_route(base, route, zones, feed), ROUTES)))
    quotes = {}
    for country in ('US', 'CA'):
        for carrier in ('economy', 'standard', 'express', 'next_day'):
            quotes[country + '-' + carrier] = estimate(base, country, carrier, [{'id': 'bac-3', 'size': '3 mL', 'qty': 1}])
        for quantity in (10, 49, 50):
            items = [{'id': 'bpc-157', 'size': '5mg', 'qty': quantity - 1}, {'id': 'bpc-157', 'size': '10mg', 'qty': 1}]
            quotes[f'{country}-bulk-{quantity}'] = estimate(base, country, 'standard', items, True)
    quotes['retired'] = estimate(base, 'CA', 'economy', [{'id': 'copper-peptide-shampoo', 'size': '1', 'qty': 1}])
    failures = [key for key, info in routes.items() if not info['pass']]
    for key, value in quotes.items():
        if key == 'retired':
            if value['status'] not in (400, 409):
                failures.append(key)
        elif value['status'] != 200 or value['estimate'] is not True or not isinstance(value['total_cents'], int):
            failures.append(key)
    if args.compare:
        before = json.loads(args.compare.read_text())
        failures.extend('quote parity ' + key for key, value in quotes.items() if before['quotes'].get(key) != value)
    args.output.write_text(json.dumps({'routes': routes, 'quotes': quotes, 'failures': failures}, indent=2))
    print(json.dumps({'route_checks': len(routes), 'quote_checks': len(quotes), 'failures': failures}))
    return bool(failures)


if __name__ == '__main__':
    raise SystemExit(main())
