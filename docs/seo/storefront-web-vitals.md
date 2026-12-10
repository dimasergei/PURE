# Storefront paint and interaction verification

Desktop research collection LCP measured 292 ms p75 in ten paired loads. An independent 20-context Android shop menu check measured 136 ms p75, below the 200 ms target. The pre-fix revision was `acd6bf2`. The measured application source was `3f0936a`. Its generated assets are recorded at `ba933a6`. The previous release observed 3.032 s desktop collection LCP and 296 ms Android menu activation. The 3.032 s LCP did not recur in the paired baseline loads. [Trial data](storefront-web-vitals.json) · [Historical measurements](mobile-journeys/README.md)

## Paired results

| Action | Median before → after, ms | p75 before → after, ms | Worst before → after, ms |
| --- | ---: | ---: | ---: |
| Desktop collection LCP | 278 → 278 | 292 → 292 | 328 → 340 |
| Android shop menu | 216 → 112 | 248 → 136 | 264 → 200 |
| Android early shop search and filter | 116 → 84 | 136 → 104 | 320 → 240 |

The largest element was the server-rendered `h1#page-title`, “Research peptides”, in every paired desktop load. Its painted area was 70,808 px². The matching Geist font preload has `fetchpriority="high"` and precedes blocking stylesheets. The heading reserves its first line with `min-block-size: 1lh`. Hydration reuses the initial product cards, removing 43 redundant card reinsertions on a baseline load. A separate check held all 11 requested application scripts until the heading painted at 276 ms, then released them and verified the heading text after hydration.

Opening the native menu dialog previously forced style and layout work across the catalog. One baseline trace measured 176.8 ms inside `showModal()`, including 127.9 ms updating styles and 29.6 ms in layout. On phones up to 480 CSS pixels wide, the catalog now skips rendering covered card contents while the opaque, full-width native menu is open. Each card retains its intrinsic dimensions, so closing the menu restores the same scroll position. The toggle defers cleanup of expanded desktop submenus to the next frame. On the paired Android clicks, median processing changed from 130.55 to 61.1 ms. Median time from processing end to presentation changed from 62.75 to 36.65 ms.

## Independent shop menu checks

| Quiet Android candidate cohort | Trials | Median, ms | p75, ms | Worst, ms |
| --- | ---: | ---: | ---: | ---: |
| Paired measurements | 10 | 112 | 136 | 200 |
| Seven-route check | 3 | 104 | 104 | 104 |
| Independent repeat | 20 | 120 | 136 | 272 |
| All quiet Android measurements | 33 | 112 | 136 | 272 |

Across the 33 Android candidate runs, 2 interactions took 200 ms or longer. Event Timing measures from input through the next paint and reports quantized durations. For three observations, nearest-rank p75 selects the largest. In the separate ten-pair iPhone WebKit test, median activation changed from 88 to 84 ms, p75 from 112 to 104 ms and worst from 136 to 152 ms.

The intermediate application at `bc72790` measured 168 ms p75 in its paired Android shop check. Its independent 20-trial repeat and its pooled 33 quiet runs both measured 200 ms p75, which prompted another change. The intermediate dataset includes two 63-trial sweeps, one during concurrent browser checks and one in a quiet window. It also includes the original matched baseline, raw target interactions, incomplete attempts and the separate ten-pair WebKit check. [Intermediate measurements](storefront-web-vitals-intermediate.json)

## Seven-route verification

The revised application recorded three valid cold loads for every route and profile, 63 observations in total. Five iPhone WebKit homepage contexts closed before reporting complete observations. All three required homepage runs completed on retry, and the data file retains each incomplete attempt. All 21 route/device groups measured p75 LCP below 2.5 s. Each listed p75 is the slowest of those three loads. Earlier p75 values come from the prior release record and were measured in a separate verification session. WebKit did not expose layout-shift entries. The data file gives each route’s individual observations, median, p75 and worst. [Earlier route table](mobile-journeys/route-lab.csv) · [Revised route data](storefront-web-vitals.json)

| Profile | Route | LCP p75 before → after, ms | Interaction p75 before → after, ms | CLS p75 before → after |
| --- | --- | ---: | ---: | ---: |
| Android Chromium | `/` | 1324 → 1212 | 208 → 168 | 0 → 0.001 |
| Android Chromium | `/coas` | 1400 → 1024 | 312 → 288 | 0 → 0 |
| Android Chromium | `/product/cagrilintide` | 948 → 1072 | 248 → 192 | 0 → 0 |
| Android Chromium | `/research-tools/peptide-molecular-weight` | 1552 → 808 | 144 → 120 | 0 → 0 |
| Android Chromium | `/shop` | 980 → 800 | 232 → 104 | 0 → 0 |
| Android Chromium | `/shop/research-peptides` | 888 → 832 | 248 → 144 | 0 → 0 |
| Android Chromium | `/volume-pricing` | 1092 → 1204 | 360 → 264 | 0.001 → 0.001 |
| Desktop Chromium | `/` | 560 → 412 | 184 → 64 | 0.001 → 0.001 |
| Desktop Chromium | `/coas` | 488 → 332 | 56 → 32 | 0 → 0 |
| Desktop Chromium | `/product/cagrilintide` | 488 → 268 | 80 → 40 | 0 → 0 |
| Desktop Chromium | `/research-tools/peptide-molecular-weight` | 408 → 248 | 80 → 40 | 0 → 0 |
| Desktop Chromium | `/shop` | 520 → 316 | 64 → 32 | 0 → 0 |
| Desktop Chromium | `/shop/research-peptides` | 3032 → 292 | 96 → 48 | 0.001 → 0 |
| Desktop Chromium | `/volume-pricing` | 708 → 500 | 152 → 80 | 0 → 0 |
| iPhone WebKit | `/` | 1070 → 883 | 88 → 72 | unavailable |
| iPhone WebKit | `/coas` | 1040 → 614 | 144 → 104 | unavailable |
| iPhone WebKit | `/product/cagrilintide` | 656 → 428 | 136 → 56 | unavailable |
| iPhone WebKit | `/research-tools/peptide-molecular-weight` | 264 → 473 | 56 → 48 | unavailable |
| iPhone WebKit | `/shop` | 2067 → 728 | 224 → 96 | unavailable |
| iPhone WebKit | `/shop/research-peptides` | 726 → 662 | 120 → 88 | unavailable |
| iPhone WebKit | `/volume-pricing` | 409 → 468 | 112 → 160 | unavailable |

## Functional verification

The local and hosted runs passed all 2,812 Node tests, including the 2,808 existing tests and four new regression tests. Neither run skipped a test. Two independent production builds produced 1,514 byte-identical files, including 1,510 public storefront files. The Studio suites passed on Linux Chromium, Linux WebKit and macOS WebKit. Checkout parity passed. [Build and tests](https://github.com/dimasergei/PURE/actions/runs/48651457620) · [Studio suites](https://github.com/dimasergei/PURE/actions/runs/48650935482) · [Checkout parity](https://github.com/dimasergei/PURE/actions/runs/48651457900)

The final build passed all 188 route cases and 96 responsive commerce cases on the first run across Chromium and WebKit. Both engines passed the keyboard, reduced-motion and deep-scroll menu checks. Both also completed all six homepage bookmarks through reload and browser Back. The original branch and the first candidate both exposed a WebKit scroll restoration race. The final build realigns the focused bookmark if the browser restores it behind the header and yields to user input.

All 336 canonical URLs, 168 signed USD/CAD offers and settlement results matched the baseline. Chromium rendered all 336 canonical pages and WebKit rendered its 21-page sample. The HTTP crawl checked 1,475 URLs without errors. Guest checkout used the existing synthetic card with its goods eligibility set explicitly. All 29 commands in the six isolated database verification groups passed.

## Reproduce

The paired experiment alternated baseline and candidate order on a single host, using ten new browser contexts per build for each action. The unpaired Android repeat and all seven-route checks also ran with fresh contexts while other release browser tests were idle. Android Chromium used Pixel 7 emulation at 390 × 844, DPR 2, cache disabled, 3× CPU slowdown, 4 Mbps down, 1.5 Mbps up and 100 ms latency. Desktop Chromium used 1440 × 900, 20/10 Mbps and 25 ms latency. WebKit used iPhone 13 emulation at 390 × 844 without throttling. Chromium was 156.0.8078.79 and WebKit was 26.5. These are synthetic interaction and paint measurements. Field Core Web Vitals require visitor data.

Serve production builds of both revisions with the repository’s loopback fixture. Set `BASELINE` and `CANDIDATE` to the two origins, `OUT` to a local output directory and `CHROMIUM_EXECUTABLE` and `WEBKIT_EXECUTABLE` to their respective installed browser paths. Retain incomplete attempts with `--resume` when retrying a missing observation.

```sh
python tests/performance/storefront-vitals.py "$BASELINE" --compare-origin "$CANDIDATE" --output "$OUT/collection-before.json" --compare-output "$OUT/collection-after.json" --profiles desktop-chromium --routes /shop/research-peptides --runs 10 --attribution
python tests/performance/storefront-vitals.py "$BASELINE" --compare-origin "$CANDIDATE" --output "$OUT/menu-before.json" --compare-output "$OUT/menu-after.json" --profiles android-chromium --routes /shop --runs 10 --attribution
python tests/performance/storefront-vitals.py "$BASELINE" --compare-origin "$CANDIDATE" --output "$OUT/search-before.json" --compare-output "$OUT/search-after.json" --profiles android-chromium --routes /shop --interaction catalog --runs 10 --attribution
python tests/performance/storefront-vitals.py "$CANDIDATE" --output "$OUT/independent-menu.json" --profiles android-chromium --routes /shop --runs 20 --attribution
python tests/performance/storefront-vitals.py "$BASELINE" --compare-origin "$CANDIDATE" --output "$OUT/iphone-before.json" --compare-output "$OUT/iphone-after.json" --profiles iphone-webkit --routes /shop --runs 10 --attribution
python tests/performance/collection-first-paint.py "$CANDIDATE" --report "$OUT/first-paint.json"
python tests/performance/storefront-vitals.py "$CANDIDATE" --output "$OUT/routes.json"
```
