# Public website health

The daily **Public website health** GitHub Actions workflow checks the deployed site at 5:23 a.m. America/Toronto, and it can also be run manually. It uses Python's standard library and the existing GitHub Actions runner; it installs no monitoring service, adds no secret and changes no customer or website state.

The check reads the production sitemap and robots file, then verifies each listed page's HTTP response, self-canonical, title, description, H1, indexing directives and JSON-LD syntax. It checks first-party linked public destinations, images, scripts and styles, the known public trailing-slash alternatives, and the HTTP status of an unknown path. Private/account/payment/API paths, external sites, form submissions, browser cookies and authentication are excluded. Dynamic fragments are not treated as missing merely because JavaScript creates their targets later.

The workflow fails on concrete response or metadata errors and retains the timestamped JSON findings for 14 days. Duplicate titles and descriptions are reported as warnings to review, not automatic proof of an indexing failure. A transient network/5xx/429 error receives one retry. The audit is capped at 500 sitemap pages and 500 additional public resources, four concurrent requests and a two-megabyte page body. It stops starting new network requests after eight minutes so the findings can be written before the ten-minute job timeout, including during an outage.

This is an HTTP/source health check. It is not a continuous uptime service, real-user Core Web Vitals report, rendered-browser audit, Google indexing confirmation or ranking monitor. Existing build/startup tests cover script execution separately. GitHub schedules can be delayed, and the workflow must be present and enabled on the default branch. GitHub's normal workflow-notification preferences govern alerts; no separate email or messaging integration is added.

Run locally:

```sh
python -m unittest discover -s tests -p 'test_public_site_health.py' -v
python scripts/check-public-site.py --output build/public-site-health.json
```

References:

- https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule
- https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls
- https://developers.google.com/crawling/docs/troubleshooting/http-status-codes
- https://vercel.com/docs/routing/redirects
