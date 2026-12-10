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
