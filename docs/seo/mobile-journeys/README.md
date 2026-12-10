# Mobile journeys and browser performance

These checks used the December 10 source baseline `67fca673` and the isolated US/Canada candidate. The storefronts served generated HTML and assets on loopback. The 96-case release and screenshots used the integrated route build `68b0d0d`. The signed add-on check and performance measurements used the final application source `7fcb84b`. The reference server used frozen public-service snapshots. The candidate served synthetic public data and a local signed cart estimator. All screenshots show a signed-out test guest.

## Shopping and document navigation

The baseline had no target element for the six supported homepage bookmarks. Both browser engines now checked direct entry, reload, keyboard activation, focus below the sticky header and history traversal to the full page and back. The primary Volume Pricing link opens its builder. The legacy pickup bookmark opens carrier shipping information. Holding Control while clicking the reports bookmark opened a separate desktop tab.

Searching for `BPC.157 5 mg` formerly returned zero cards. The candidate finds two matching entries and shows BPC-157 in the research-peptide collection. The search, category, sort and chosen strength survive a product visit and Back. An empty result announces the count and offers a reset. The BPC-157 10 mg documentation action reaches its exact supplier record and focuses it. At the same scroll position, the source showed a general report list. The candidate displays the specific record and its issuer link. The record distinguishes the documented sample from any fulfilled order.

| Screenshot | Before | After |
|---|---|---|
| 390 px home | [Baseline](before/chromium-home.png) | [Candidate](after/chromium-home.png) |
| 390 px catalog search with keyboard focus | [Baseline](before/chromium-catalog-focus.png) | [Candidate](after/chromium-catalog-focus.png) |
| 390 px selected product and report action | [Baseline](before/chromium-product-action.png) | [Candidate](after/chromium-product-action.png) |
| 390 px destination of the selected report action | [Baseline](before/chromium-selected-report.png) | [Candidate](after/chromium-selected-report.png) |
| 1440 px home | [Baseline](before/desktop-home.png) | [Candidate](after/desktop-home.png) |

## Responsive commerce and accessibility

All 96 responsive commerce cases passed across eight routes at 320, 375, 390, 430, 768 and 1440 px in Chromium and WebKit. It checked a guest cart, repeated adds, strength and quantity edits, cross-strength 9/10 and 49/50 volume thresholds, unsigned accounts, shipping, checkout estimates and navigation. Interrupting an estimate cleared the previous amount and exposed a retry. Retrying restored a current estimate without placing an order. On the final build, the 12 cart cases were repeated across the two engines and six widths. The signed quote included the complimentary supply on a qualifying order. Real quantity edits lowered the subtotal below that threshold and both optional supplies displayed their correct price and currency.

At 320 px Chromium measured the enabled program, catalog, size, report, cart and builder controls across four routes. All 11 checked controls were at least 44 CSS pixels tall and had text contrast of at least 19.56:1. The 200% desktop zoom check retained a usable search field without horizontal overflow. Both engines verified keyboard focus and reduced-motion navigation.

## Cold mobile shop interactions

Each observation began in a fresh Android Chromium context at 390 × 844 with cache disabled, DPR 2, 4 Mbps down, 1.5 Mbps up, 100 ms latency and 3× CPU slowdown. The paired run alternated baseline and candidate order, and reversed action order between rounds. The menu action matched the prior release lab method. The early catalog action typed `BPC-157` with keyboard events after DOMContentLoaded, verified actual matching product-card visibility, then changed a real category control. Each value is the longest observed Event Timing interaction from that run.

| Interaction | Build | Trials | Median ms | p75 ms | Worst ms | Above 200 ms |
|---|---|---:|---:|---:|---:|---:|
| Shop menu | Baseline | 10 | 244 | 264 | 272 | 8 |
| Shop menu | Candidate | 10 | 216 | 296 | 304 | 5 |
| Early search and filter | Baseline | 10 | 180 | 288 | 448 | 5 |
| Early search and filter | Candidate | 10 | 136 | 176 | 312 | 2 |

The early search and category interaction p75 moved from 288 to 176 ms. The candidate had 2 of 10 observations above 200 ms, compared with 5 of 10 on the baseline. For the menu, p75 moved from 264 to 296 ms.

The follow-up measured the collection heading and the shop menu against the revised branch using ten paired trials per action. [Follow-up timings and seven-route verification](../storefront-web-vitals.md)

The previous production release reported a public Android shop-menu median of 144 ms, p75 of 152 ms and worst of 440 ms across ten trials. Different service and network conditions limit comparisons with these local build pairs. Field results require a sufficient sample of real-user visits.

## Seven-route profile

Each cell compares baseline and candidate. The runner alternated the two builds for every route and round. The first Android batch overlapped release compilation and browser suites. The entire Android batch was repeated after those jobs finished. The table uses that quiet repeat; the audit data retains both batches. Desktop Chromium and WebKit use their original paired trials. LCP and interaction are in milliseconds. CLS uses the maximum within a layout-shift session window. LCP, interaction and CLS use the nearest-rank p75 of three cold contexts, which selects the worst observation at this sample size. Transfer is the median encoded same-origin response body total, in KiB. Desktop Chromium used 1440 × 900, 20/10 Mbps and 25 ms latency; iPhone WebKit used 390 × 844, DPR 2, without throttling. The action opened the mobile menu or the desktop search. WebKit did not expose layout-shift entries.

| Browser and device | Route | LCP ms | Interaction ms | CLS | KiB |
|---|---|---:|---:|---:|---:|
| Android Chromium | `/` | 1620 → 1324 | 280 → 208 | 0.000 → 0.000 | 518.7 → 521.1 |
| Android Chromium | `/shop` | 1092 → 980 | 272 → 232 | 0.000 → 0.000 | 451.7 → 448.4 |
| Android Chromium | `/shop/research-peptides` | 972 → 888 | 272 → 248 | 0.000 → 0.000 | 450.8 → 453.0 |
| Android Chromium | `/product/cagrilintide` | 988 → 948 | 288 → 248 | 0.000 → 0.000 | 428.7 → 431.0 |
| Android Chromium | `/coas` | 1124 → 1400 | 328 → 312 | 0.000 → 0.000 | 411.3 → 413.7 |
| Android Chromium | `/research-tools/peptide-molecular-weight` | 1168 → 1552 | 168 → 144 | 0.000 → 0.000 | 361.9 → 364.3 |
| Android Chromium | `/volume-pricing` | 1212 → 1092 | 432 → 360 | 0.001 → 0.001 | 737.7 → 739.4 |
| Desktop Chromium | `/` | 764 → 560 | 88 → 184 | 0.001 → 0.001 | 492.6 → 495.1 |
| Desktop Chromium | `/shop` | 508 → 520 | 56 → 64 | 0.000 → 0.000 | 459.6 → 461.9 |
| Desktop Chromium | `/shop/research-peptides` | 524 → 3032 | 528 → 96 | 0.000 → 0.001 | 459.0 → 461.2 |
| Desktop Chromium | `/product/cagrilintide` | 404 → 488 | 72 → 80 | 0.000 → 0.000 | 402.5 → 404.8 |
| Desktop Chromium | `/coas` | 672 → 488 | 48 → 56 | 0.000 → 0.000 | 385.1 → 387.5 |
| Desktop Chromium | `/research-tools/peptide-molecular-weight` | 408 → 408 | 80 → 80 | 0.000 → 0.000 | 335.7 → 338.1 |
| Desktop Chromium | `/volume-pricing` | 768 → 708 | 88 → 152 | 0.000 → 0.000 | 862.0 → 863.6 |
| iPhone WebKit | `/` | 1597 → 1070 | 120 → 88 | unavailable | 426.3 → 428.6 |
| iPhone WebKit | `/shop` | 567 → 2067 | 120 → 224 | unavailable | 367.8 → 369.9 |
| iPhone WebKit | `/shop/research-peptides` | 493 → 726 | 104 → 120 | unavailable | 366.8 → 369.0 |
| iPhone WebKit | `/product/cagrilintide` | 736 → 656 | 80 → 136 | unavailable | 375.5 → 377.7 |
| iPhone WebKit | `/coas` | 720 → 1040 | 144 → 144 | unavailable | 363.1 → 365.4 |
| iPhone WebKit | `/research-tools/peptide-molecular-weight` | 286 → 264 | 56 → 56 | unavailable | 312.9 → 315.4 |
| iPhone WebKit | `/volume-pricing` | 222 → 409 | 240 → 112 | unavailable | 513.8 → 515.3 |

The completed table has three valid LCP and interaction observations per route, browser and build. The audit includes 5 earlier unsuccessful attempts. WebKit supplied zero CLS samples.

[Median, p75, worst and sample counts by route, device and metric](route-lab.csv) · [Audit data, invalid trials and individual paired shop samples](measurements.json)

## Reproduce the checks

Use two built loopback storefronts and the Chromium and WebKit runtime paths documented in the browser test setup. Run these commands from the repository root. The two profiler commands alternate the baseline and final compiled applications. If a route trial does not finish, use `--resume` with its original report paths to preserve completed observations and track attempts requiring a retry.

```sh
python tests/storefront-release/commerce-matrix.py "$CANDIDATE" work/commerce.json
python tests/storefront-release/commerce-matrix.py "$FINAL" work/final-cart.json --cart-recheck
python tests/storefront-release/mobile-journeys.py "$BASELINE" --baseline --output work/before
python tests/storefront-release/mobile-journeys.py "$CANDIDATE" --output work/after
python tests/performance/storefront-vitals.py "$BASELINE" --output work/before-seven.json --compare-origin "$CANDIDATE" --compare-output work/after-seven.json
python tests/performance/compare-shop-vitals.py "$BASELINE" "$CANDIDATE" --output work/paired
```
