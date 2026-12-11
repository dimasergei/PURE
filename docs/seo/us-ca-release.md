# US and Canadian storefront verification

This change set starts at `67fca673`. That commit adds verification documentation to the December 10 production source `d513deb2`. The branch uses the existing static build, browser scripts and Vercel route precedence. Review the [complete change set](https://github.com/dimasergei/PURE/compare/67fca673...change/us-ca-storefront) and the [verification commands](verify-market-release.md).

## What changes for a visitor

The existing English catalog and product URLs show US dollars initially. Changing the display currency preserves the selected strength, quantity and cart. Each of the 45 eligible products has a directly loadable Canadian page at `/ca/product/<id>`. Strength queries open the matching offer in that currency and canonicalize to the base page within that market. The original product IDs and report relationships still identify the same materials. The new US buying guide explains dispatch from Waterloo, address-specific eligibility, handling, transit, possible cross-border charges and returns. Canadian shipping and the French buying and carrier guides retain their own pages. [Market and locale map](market-locales.md)

Checkout determines settlement independently of the storefront selector. In the tested matrix a trusted US country hint selects USD. Canadian, unknown and malformed hints retain the existing CAD settlement behavior. A shipping address changes available delivery services. It does not override a signed payable currency. The quote and invoice identify the payable currency before commitment. The carrier threshold uses discounted merchandise value and a CA$149.00 policy, equivalent to US$104.65 at the signed reference rate of 1.4238. The generic checkout configuration also contains a 25,000-cent default used by the legacy order-threshold helper. The regional quote computes its own threshold from the signed rate. [Pricing policy](../../lib/cad-shipping.js) · [Pricing fixtures](../../tests/storefront-release/market-offers.py)

Six home bookmarks link visitors to meaningful sections. The main Volume Pricing link opens the builder directly. The historic pickup bookmark leads to carrier shipping information. Search handles compound punctuation and vial strengths, preserves filter and selection state on return, and retains direct product links when the catalog request fails. The product report action opens the relevant submitted sample record. The documented BPC-157 result applies to the 5 mg sample from lot KIZN072426.

Three priority guides now lead through distinct analytical examples with issuer or primary-source citations, exercises and limitations. The neutral average molecular weight calculator documents its terminal correction and provides a local CSV export. The existing dilution page supports both a single calculation and a serial dilution table. Both tools keep entered values in the browser. [Validation sheet](../../downloads/research/calculator-validation.csv) · [Scientific authority review](scientific-authority-shortlist.md)

## Source and inventory comparison

| Measure | Reference | Candidate |
| --- | ---: | ---: |
| Managed manifest routes | 313 | 359 |
| Indexable canonical URLs | 290 | 336 |
| Products / strengths | 45 / 84 | 45 / 84 |
| Supplier reports / linked product-report records | 87 / 87 | 87 / 87 |
| Research feed entries | 160 | 160 |
| Original page-to-citation relationships retained | 367 | 367 |
| Published regional, size-specific offers checked | — | 168 |

The 46 new canonicals are the US buying guide and 45 Canadian product pages. The four earlier English/French locale relationships remain reciprocal. The buying group now includes US English, Canadian English and Canadian French. The Canadian product counterparts add 45 US/Canadian pairs. Shared pages and locale variants are listed in the [route map](market-locales.md). Each of the four proposed Google device/market lists has 32 distinct phrases. The mapping file assigns a destination, family and observed or unknown position to all 128 rows. [Keyword mapping](position-tracking/owners.csv) · [Search review plan](search-review.md)

## Crawl and price verification

| Isolated HTTP and source checks | Reference | Candidate |
| --- | ---: | ---: |
| Self-canonical HTTP 200s | 290 / 290 | 336 / 336 |
| First-party HTTP URLs checked | 1,345 | 1,475 |
| Internal link pairs | 16,608 | 20,216 |
| Fragment targets / assets | 1,076 / 516 | 1,186 / 517 |
| Localized URLs with reciprocal HTML and sitemap alternates | 8 | 99 |
| Maximum click depth from home | 4 | 3 |
| HTTP crawl errors | 0 | 0 |
| US English / Canadian English / Canadian French | 0 / 280 / 4, plus 6 generic English | 246 / 86 / 4 |
| Titles mentioning Canada, Canadian or CAD | 75 | 63 |
| Shop source HTML bytes / visible main-content words | 114,184 / 1,200 | 115,206 / 1,199 |

The crawler checked all 219 literal redirect rules in both releases. All 336 candidate canonicals have structured data and revalidating HTML. On the dispatch guide, the WebPage identifies its breadcrumb and links reciprocally to the Article. The size-specific CJC-1295 DAC URL remains outside the sitemap and returns noindex with the appropriate regional base canonical. The tracking and account pages remain private; the former finished-cosmetics collection returns 404.

The COA-reading, purity-and-identity, and traceability guides are respectively one, two and one clicks from home. Their distinct main-content inbound source counts grew from 71, 22 and 18 to 116, 27 and 22. All three are linked from the COA library, testing-process page, a relevant product and the public resource index. The source and rendered versions use the new examples. The sitemap review dates for edited guides match visible and structured dates.

The 3,261 public CSS and JavaScript references resolve to 59 unique delivered files. Each referenced fingerprint matched its bytes. Identity, gzip and Brotli negotiation returned the same decoded asset for all six local probes. Median cold CSS and JavaScript per indexable page increased from 315,266 to 319,076 uncompressed bytes and from 63,974 to 64,697 Brotli bytes; the median request count stayed at seven. The separate browser profiles measure complete page loads, including images. Shared search and mobile controls account for additional delivered code. The resource index and report library retain their original external destinations.

All 358 external destinations remained in the inventory. A fresh read-only pass reached 330 and left 28 unverified. A focused retry of the 29 historically unverified targets reached two; 24 returned HTTP 403, one returned 503 and two gave no usable response. None returned 404 or 410. Keep unresolved records for manual inspection.

The 27 storefront/API checks, 14 US/Canadian retail and volume estimates and the retired-item rejection produced the same results on both offline builds. The 54-scenario settlement comparison matched byte for byte. Baseline and candidate covered trusted and missing geo, display preferences, different shipping addresses, payment method choices and post-discount thresholds. The production baseline also received 27 read-only GET checks. All quote and checkout interactions used isolated fixtures.

The independent browser offer verifier opened 168 size-specific URLs. All 84 variants matched initial and hydrated selection, displayed currency and price, declared availability, canonical and JSON-LD in both markets. A second suite requested the signed estimate for every variant and market from the real cart handler on loopback. All 168 matched. For example, BPC-157 10 mg rendered and quoted US$34.36 and CA$48.92. Forty mobile regional navigation and reload checks also passed across Chromium and WebKit.

## Cold Android shop interactions

The paired lab test alternated the order of the baseline and final build, with ten fresh browser contexts per build for each action. It used the documented 3× CPU slowdown and a 4 Mbps down / 1.5 Mbps up connection with 100 ms latency.

| Shop interaction | Median, before → after | p75, before → after | Worst, before → after | Trials above 200 ms, before → after |
| --- | ---: | ---: | ---: | ---: |
| Early product search and category filter | 180 → 136 ms | 288 → 176 ms | 448 → 312 ms | 5/10 → 2/10 |
| Menu activation | 244 → 216 ms | 264 → 296 ms | 272 → 304 ms | 8/10 → 5/10 |

The search/filter p75 fell by 112 ms. The menu p75 rose by 32 ms, even as its median fell. These observations describe isolated browser interactions. Production field INP, LCP and CLS require eligible device-level traffic after release. The seven-route profile covers Android Chromium, desktop Chromium and iPhone WebKit. [Screenshots and route results](mobile-journeys/README.md) · [Complete lab distributions](mobile-journeys/route-lab.csv)

## Owner review and rollback

After an independently approved production release, inspect the sitemap against all 336 canonicals within the available crawl quota. Compare the declared and Google-selected canonical and last crawl for the three priority guides, a collection, each market version of a product and the three buying guides. Collect complete 28-day market/device windows and available field vitals. Item-level Merchant diagnostics require an authorized private item-by-market export. The two flagged referring pages require manual contextual review. [30/60/90-day owner checklist](search-review.md) · [Consent and aggregate funnel](aggregate-measurement.md)

For source review, the entire feature branch can be set aside while main continues to serve the earlier release. If the change is merged later, revert its merge commit on a new branch, rebuild with the locked dependencies and compare the 290 reference canonicals, carrier estimates, signed totals, private routes and report links. Run the complete checkout and database suites before promoting a rollback. The feature introduces no database migration or gateway configuration change.

## Mobile market pages

Screenshots were captured from the compiled storefront in Chromium at 390 CSS pixels. The Canadian product capture shows the selected size, CAD offer and direct counterpart link.

| Market | Page capture |
| --- | --- |
| United States · English | [US buying guide](market-screenshots/chromium-us-buying-guide-390.png) |
| Canada · English | [BPC-157 regional offer](market-screenshots/chromium-cad-bpc-product-390.png) · [Canadian buying guide](market-screenshots/chromium-ca-buying-guide-390.png) |
| Canada · French | [Guide d’achat canadien](market-screenshots/chromium-fr-canada-buying-guide-390.png) |

## Per-page and per-offer evidence

The [canonical-page table](us-ca-evidence/canonical-pages.csv) includes source titles and headings, HTTP status, locale, homepage click depth and the mobile browser comparison for every canonical. The [signed-offer table](us-ca-evidence/regional-offers.csv) shows initial, hydrated and signed unit prices in minor currency units for all 168 size URLs. The stock field describes the published catalog record. Eligibility for a particular shipment is determined separately at checkout.

## Reproducible build

Two independently installed, pristine checkouts at `7fcb84b` completed the full build and postbuild on Node 22.24.0. Both produced the same 1,510 public files by relative filename and byte content. The routing configuration, release manifest, server-side catalog shell and published site facts also matched. The SHA-256 of the sorted filename-to-content-hash map for all 1,514 files was `bee169a5ad5b2015e14c794c3144e2941f26b8b85a87208e4f141377c9286035`. The structural verifier reported 980 referenced assets, 51,919 internal links and zero errors. The regenerated files are tracked in `cc3b067`. A third clean build from that commit reproduced all 1,514 filenames and bytes and left the four tracked artifacts unchanged.

Running `npm run build:design` again on an already assembled directory also passed structural verification. This extra pass changes serialization in 13 files. The ten native HTML documents retained identical body content and the same script and stylesheet order. All 160 RSS records retained their order and values. Two manifest entries and disjoint exact rewrites moved position. Redirect destinations and the precedence of overlapping rules stayed the same. Use a clean full build for byte-for-byte release comparisons.

The cart recommendation currency label was the last storefront code change. Its new fingerprint affected six public page dependencies and six nonindexable paths. The supplier report library and all 168 regional product documents remained byte-identical to the version used for the full 336-page browser crawl. [Mobile before-and-after screenshots](mobile-journeys/README.md)

## Functional test coverage

The independent Node 22 `npm test` run passed all 2,808 tests with zero failures, cancellations, skips or TODOs. The account, navigation, published-product, conversion and six startup DOM checks also passed.

The full GitHub build on `cc3b067`, including its checked-in generated artifacts, ran 2,808 Node tests with zero failures, cancellations, skips or TODOs. All three Studio browser jobs passed on that source, including Linux Chromium, Linux WebKit and macOS WebKit. The checkout parity workflow also passed its 12 source contracts and 16 isolated Chromium cases. [Build and test](https://github.com/dimasergei/PURE/actions/runs/48634432777) · [Three Studio jobs](https://github.com/dimasergei/PURE/actions/runs/48634438334) · [Checkout parity](https://github.com/dimasergei/PURE/actions/runs/48634443812)

The final storefront browser suite passed 188/188 checks, 94 in Chromium and 94 in WebKit. Each engine covered 15 routes at six widths and checked four retired collection responses. A final targeted rerun verified the changed cart dependency on all six affected public pages in each engine. The 12 additional device-specific cart flows, including 24 shop and product setup checks, also passed on the final build.

The 96-case commerce matrix covered two engines at six widths. It exercised sample evidence, product selection and cart merging, regional visibility, guest estimates, recovery after a failed estimate, subscription and membership paths. All 96 passed. Both engines followed every one of the 45 shop product links with catalog data deliberately blocked. The 336-page mobile Chromium crawl passed, as did all 21 routes in the expanded mobile WebKit sample. The local PostgreSQL 16/17 and catalog-export fixtures passed the database steps from build-test, manual invoice, operations, native gateway, invoice notification and payment-option CI.
