#!/usr/bin/env python3
"""Read public references inventoried by crawl-seo.py and check their HTTP status.

Run: python scripts/check-crawl-references.py crawl.json --report references.json
Reports access restrictions separately from confirmed missing URLs. Rechecks 404/410
with a small GET because some publishers reject HEAD. Does not send site credentials.
"""
import argparse
import collections
import concurrent.futures
import ipaddress
import json
import threading
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path


def public_https(url):
    target = urllib.parse.urlsplit(url)
    if target.scheme not in ('https', 'http') or target.username or target.password or target.port not in (None, 80, 443):
        return False
    host = (target.hostname or '').lower()
    if '.' not in host or host.endswith(('.local', '.internal', '.localhost')):
        return False
    try:
        return ipaddress.ip_address(host).is_global
    except ValueError:
        return True


class PublicRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not public_https(newurl):
            return None
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def verify(url):
    if not public_https(url):
        return {'status': 0, 'state': 'excluded'}
    with limits[urllib.parse.urlsplit(url).hostname]:
        for method in ('HEAD', 'GET'):
            request = urllib.request.Request(url, method=method, headers={'User-Agent': 'PURE-Reference-Check/1.0', 'Accept': '*/*'})
            if method == 'GET':
                request.add_header('Range', 'bytes=0-511')
            try:
                try:
                    response = urllib.request.build_opener(PublicRedirects).open(request, timeout=15)
                except urllib.error.HTTPError as exc:
                    response = exc
                with response:
                    status = response.status
                    final = response.geturl()
                    mime = response.headers.get_content_type()
                    if method == 'GET':
                        response.read(512)
            except (OSError, ValueError, EOFError):
                status, final, mime = 0, url, ''
            if 200 <= status < 300:
                return {'status': status, 'state': 'available', 'final': final, 'contentType': mime}
        return {'status': status, 'state': 'missing' if status in (404, 410) else 'unverified', 'final': final, 'contentType': mime}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('crawl', type=Path)
    parser.add_argument('--report', required=True, type=Path)
    parser.add_argument('--workers', type=int, choices=range(1, 25), default=10)
    args = parser.parse_args()
    report = json.loads(args.crawl.read_text())
    urls = sorted(set(report['externalReferences']) | set(report.get('externalAssets', [])))
    limits = {urllib.parse.urlsplit(url).hostname: threading.Semaphore(2) for url in urls}
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        checked = dict(zip(urls, pool.map(verify, urls)))
    summary = collections.Counter(record['state'] for record in checked.values())
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps({'summary': summary, 'urls': checked}, indent=2, sort_keys=True) + '\n')
    print(json.dumps(summary))
