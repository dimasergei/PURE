# Verify the US and Canadian storefront release

Use separate clean worktrees for the reference commit `67fca673` and the candidate. Use the pinned Node runtime and package lock. Run `npm ci` and `npm run build`, including postbuild, on each checkout. Serve each completed output locally with its own Vercel routing configuration, including query-dependent rewrites, headers and robots directives. Browser tests require Python 3.10+, lxml, Playwright and its Chromium and WebKit prerequisites. Asset profiling uses the repository's Node dependencies.

## Reproduce the release crawl

In the candidate checkout, set `BASELINE` and `CANDIDATE` to the compiled checkout directories, `PREVIEW` to the candidate loopback origin and `OUT` to a private report directory. Start the offline fixture in a separate terminal. It serves the compiled checkout’s public routing rules and uses empty synthetic reviews, isolated payment-method rows, the real cart estimate implementation and a new signing key per launch. Unknown API calls fail locally. The display-rate feed deliberately exercises the unavailable-rate fallback.

```sh
node tests/storefront-release/serve.cjs "$CANDIDATE" 43911
```

Set `PREVIEW=http://127.0.0.1:43911` in the verification terminal. Keep any operational snapshots and full browser recordings outside version control.

```sh
mkdir -p "$OUT"
python scripts/verify-release-inventory.py "$BASELINE" --snapshot "$OUT/baseline-inventory.json"
python scripts/verify-release-inventory.py "$CANDIDATE" --baseline "$OUT/baseline-inventory.json" --snapshot "$OUT/candidate-inventory.json"
python scripts/crawl-seo.py "$PREVIEW" --routing "$CANDIDATE/vercel.json" --strict --report "$OUT/http.json"
python scripts/crawl-rendered-storefront.py "$PREVIEW" --locale en-US --delay-data-ms 200 --report "$OUT/chromium.json"
python scripts/check-market-offers.py "$PREVIEW" --catalog "$CANDIDATE/lib/catalog.json" --report "$OUT/offers.json"
python scripts/check-catalog-fallback.py "$PREVIEW" --engine chromium --report "$OUT/fallback-chromium.json"
python scripts/check-catalog-fallback.py "$PREVIEW" --engine webkit --report "$OUT/fallback-webkit.json"
node scripts/profile-public-assets.cjs "$BASELINE" "$CANDIDATE" > "$OUT/assets.json"
node scripts/check-asset-negotiation.cjs "$PREVIEW" > "$OUT/compression.json"
python scripts/check-crawl-references.py "$OUT/http.json" --report "$OUT/references.json"
```

Supply `--executable` when running a system browser. Repeat the rendered crawl with `--engine webkit --locale en-CA` and the routes listed in the release record. Browser crawls compare loaded HTML with the hydrated document at 390 × 844, exercise the controls discovered on each template, opt out of analytics and prohibit order submissions. The interrupted-data test uses real keyboard navigation from the compiled shop's 45 product links and checks their destination responses.

The inventory compares product IDs, sizes, SKUs, amounts, linked report records, issuer targets, feed GUIDs, original route canonicals and per-page citations. The regional offer test opens the 84 size-specific URLs in USD and CAD and checks the selected option, visible amount, currency, stock text, canonical and Product/Offer markup before and after hydration. Independent checkout comparisons exercise the authenticated price-signing path with isolated fixtures.

The full HTTP report records robots and sitemap status, eligible pages, redirects, internal links, fragments, references, social images, relative click depth, duplicate content and HTTP headers. The asset profiler validates each referenced fingerprint against SHA-256 and calculates cold decoded, gzip and Brotli sizes. On a loopback server, encoding and cache checks validate the local routing fixture. Verify the actual CDN after a separately authorized deployment.
