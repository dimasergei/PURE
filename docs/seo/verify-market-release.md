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

## Build, orders and mobile interactions

On Node 22, run the following gates in each clean checkout. The lockfile includes the disposable Polygon EVM used by the payment tests.

```sh
npm ci --no-audit --no-fund
npm run build
npm test
npm run test:account-dom
node --test tests/pure-program-startup-dom.cjs
npm run build:design
```

Use the candidate fixture script to serve either completed checkout. With the baseline at port 43910 and candidate at 43911, these commands exercise the same isolated implementations with synthetic payment methods. They send quote requests only to loopback.

```sh
python scripts/check-storefront-contracts.py http://127.0.0.1:43910 --build-root "$BASELINE" --output "$OUT/reference-quotes.json"
python scripts/check-storefront-contracts.py "$PREVIEW" --build-root "$CANDIDATE" --compare "$OUT/reference-quotes.json" --output "$OUT/candidate-quotes.json"
python tests/storefront-release/market-offers.py "$PREVIEW" --report "$OUT/signed-offers.json"
python tests/storefront-release/verify.py "$PREVIEW" --report "$OUT/responsive.json"
python tests/storefront-release/commerce-matrix.py "$PREVIEW" "$OUT/commerce.json"
python tests/storefront-release/mobile-journeys.py "$PREVIEW" --output "$OUT/journeys"
python tests/performance/compare-shop-vitals.py http://127.0.0.1:43910 "$PREVIEW" --output "$OUT/paired"
```

The regional offer run opens each size URL before requesting its signed cart estimate. The responsive runs use Chromium and WebKit at 320, 375, 390, 430, 768 and 1440 CSS pixels. Set `CHROMIUM_EXECUTABLE` to the full browser path when using system Chromium. Use a quiet machine for the paired cold interaction measurements. The PostgreSQL 16 and 17 setup, SQL fixtures, concurrent reservation checks and Python exporter steps are specified in the repository workflows.

For a reproducibility check, compile the same source in two independently installed worktrees. Compare every relative filename and its bytes in both `public-build` trees, then compare `vercel.json` and `redesign/release-manifest.json`. Run the release crawler against the files from the verified build.

## Compare settlement and shipping thresholds

From the candidate checkout, use the same runner against the two installed checkouts. It calls each checkout's real handler, signed exchange-rate resolver and shipping policy in memory. Each run generates temporary keys and supplies synthetic buyers, catalog data and payment methods.

```sh
node tests/storefront-release/settlement-matrix.cjs "$BASELINE" > "$OUT/baseline-settlement.json"
node tests/storefront-release/settlement-matrix.cjs "$CANDIDATE" > "$OUT/candidate-settlement.json"
cmp "$OUT/baseline-settlement.json" "$OUT/candidate-settlement.json"
```

The report records six country hints, the available methods and 54 combinations of hint, shipping destination and requested method. It also checks one cent below, at and above the signed USD and CAD free-shipping thresholds after discounts and the legacy USD helper threshold. On the December 10 reference and candidate, the two reports matched byte for byte. Each contained 42 successful quotes and 12 rejected Interac requests for non-Canadian destinations.
