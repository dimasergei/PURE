# PURE storefront release verification

The mobile-first storefront went live on December 10, 2026 at 16:54 UTC. The custom domain points to production deployment `dpl_82UN6bwkKv4RZnxqD9gxZE7L4C5Q`. The tested commit and the merge on main have the same Git tree, `40418ed09089d41064d13b7bfd303dc5379baf81`. The previous production deployment was `dpl_FnswwKBdh6KeE95FhwTqTva1cbw9` at `7a249bee`. [Live site](https://getpurelabs.com) · [Vercel deployment](https://vercel.com/dimasergeis-projects/pure/82UN6bwkKv4RZnxqD9gxZE7L4C5Q) · [PR #172](https://github.com/dimasergei/PURE/pull/172) · [Tested commit](https://github.com/dimasergei/PURE/commit/2705362c8cc4b8c571fccfe0182e1a56bc311d85) · [Main merge](https://github.com/dimasergei/PURE/commit/f1a271045ffa50f0b3e6d08b0fcd32dbc0344def)

## Live storefront

The catalog publishes 45 active products and laboratory supplies, 84 sellable variants and 87 supplier reports. The release preserves 162 research documentation routes and five research tools. Product cards and detail pages use strength-specific PURE artwork, quantities, currency-aware prices and genuine product-specific review counts. Published product reviews require a delivered, paid purchase and moderation. Existing order reviews and review credits keep their separate history.

The Volume Pricing builder is available at `/volume-pricing`. Legacy `/bulk-orders` links carry forward the selected product and strength. Quantities of 10–49 receive 50% off the bulk list. At 50 units the reduction is 60%. Different strengths of the same compound count toward the same tier. Shipping-only checkout, account eligibility, subscriptions, gift cards, partner and payment functionality were retained.

Availability on the storefront refers to the December 9 owner confirmation for the listed variants. The homepage 99.23% result is attributed to BPC-157 5 mg supplier sample KIZN072426 and links to its source report.

## Verification

| Surface | Result |
| --- | --- |
| Production build, postbuild and standalone design verification | 312 pages, 550 local assets and 42,619 internal links checked |
| Node and checkout | 2,745 Node tests passed, zero failed. The optional EVM group ran separately and passed all 15 checks. All four account and checkout DOM scripts passed. |
| PostgreSQL | Inventory, accounting, security and supplier fixtures passed on PostgreSQL 16 and 17. Both release migrations passed a combined dry run on PostgreSQL 17.12. |
| Hosted preview | 188 of 188 checks passed in Chromium and WebKit at 320, 375, 390, 430, 768 and 1440 pixels. All four server-calculated cart estimates returned positive CAD totals. |
| Volume Pricing | Twelve mixed-strength browser scenarios covered both browsers and all six widths. Redirects, the 49-to-50 transition, cart handoff, back navigation and refresh passed. |
| Production configuration before traffic switched | 25 read-only checks passed, including all 14 carrier and volume estimates compared to the previous deployment. |
| Live domain | 27 of 27 HTTP checks passed. All 14 carrier and volume estimates matched the pre-release production totals to the cent. A retired cosmetic line was rejected. All 63 forms of retired URLs returned HTTP 404. |
| Live catalog and research library | All 45 product pages, 162 research documentation routes and five research tools returned HTTP 200 and matched the verified build’s page title, canonical URL and product identity where applicable. |
| Live Chromium and WebKit | 68 of 68 checks passed on the public custom domain at 390 and 1440 pixels. The runner used fresh visitor sessions and blocked four external POST requests. |
| Main and PR CI | All seven required workflows passed on both revisions, including Linux Chromium, Linux WebKit and macOS 15 WebKit. |

[Main build and tests](https://github.com/dimasergei/PURE/actions/runs/48597236450) · [Main browser checks](https://github.com/dimasergei/PURE/actions/runs/48597236478) · [Hosted browser results](qa-browser-matrix.json) · [Hosted cart estimates](qa-cart-estimates.json) · [Live route and price results](live-http-and-prices.json) · [Live catalog and library](live-catalog-and-library.json) · [Live browser results](live-browser-matrix.json) · [Live screenshots](screenshots)

The QA database has a smaller carrier configuration than production and no active payment methods for the tested visit. Its disabled services correctly rejected seven estimates. Production included economy, standard, express and next-day carrier services. The release verified production payment and shipping settings against the pre-release public configuration. No real order, charge or shipping label was created.

Vercel reported no error or fatal runtime log entries for the production deployment during the live checks.

Production recorded `verified_product_reviews` at version `20261210164710` and `retire_finished_cosmetics` at version `20261210165141`. The resulting schema was checked against the QA grants, constraints, indexes and retirement trigger. Existing invoice and review history were preserved. The protected QA link was revoked, the four database bindings returned to their original branch, the two temporary checkout settings were removed, the database was paused and the temporary CLI session was signed out.

## Retired cosmetics

The following finished products were removed from new purchases. Each corresponding assortment page returns 404. Historical records remain available.

| SKU | Product | Retired route |
| --- | --- | --- |
| PU-C01 | GHK Copper Peptide Scalp Serum | `/assortment/copper-peptide-scalp-serum` |
| PU-C02 | GHK Copper Peptide Shampoo | `/assortment/copper-peptide-shampoo` |
| PU-C03 | GHK Copper Peptide Face Serum | `/assortment/copper-peptide-face-serum` |
| PU-C04 | GHK Copper Peptide Night Moisturizer | `/assortment/peptide-night-moisturizer` |
| PU-C05 | Peptide Recovery Body Lotion | `/assortment/peptide-body-lotion` |
| PU-C06 | GHK Copper Peptide Body Cream | `/assortment/copper-peptide-body-cream` |
| PU-C07 | GHK Copper Peptide Conditioner | `/assortment/peptide-conditioner` |
| PU-C08 | GHK Copper Peptide Body Balm | `/assortment/copper-peptide-balm` |
| PU-C09 | Vanguard Face Duo | `/assortment/face-care-pair` |
| PU-C10 | NAD+ Brightening Face Serum | `/assortment/nad-face-serum` |
| PU-C11 | Crown Hair Kit | `/assortment/hair-care-set` |
| PU-C12 | Vanguard Body Set | `/assortment/body-care-set` |

The eight retired collection routes are `/collections/finished-cosmetics`, `/collections/face-care`, `/collections/body-care`, `/collections/hair-care`, `/collections/skincare-assortment`, `/collections/cosmetic-appearance`, `/collections/scalp-care` and `/collections/skin-care-formats`. The legacy `/cosmetic-peptides` route also returns 404. Verification covered the clean, trailing-slash and HTML forms of every retired route.

## Supplemental checks

The repository also contains an opt-in checkout visual specification for a future design. Five contract assertions and 13 browser cases failed against the existing checkout reference as they did on the baseline. Its workflow did not trigger on the release. The current account and checkout suites and production pricing checks passed. [Checkout visual specification](../../checkout-visual-parity-v2.md)

An additional Intel macOS 15 run tested Studio’s phone workflow on two hosted runners. The first hit its screenshot timeout while waiting for fonts. The second timed out locating the new-session control. Both completed the production build and streaming controls checks. Fresh builds of the original and released revisions produced identical Studio HTML and all 16 loaded assets, including the JavaScript, CSS and font used by the timed-out steps. The required macOS 15 WebKit workflow passed on both the PR and the main merge. [First Intel run](https://github.com/dimasergei/PURE/actions/runs/48593037103/job/149317954152) · [Intel retry](https://github.com/dimasergei/PURE/actions/runs/48593037103/job/149328888919)

The same supplemental test was then run from the pre-release commit on another Intel runner. It also failed in the Studio phone browser scenario, timing out on the Cloud browser image. The original revision, both candidate attempts and the required macOS ARM results distinguish a pre-existing Intel test failure from the storefront release. The exact timeout cause remains unconfirmed. [Baseline Intel run](https://github.com/dimasergei/PURE/actions/runs/48598386199/job/149337360841)
