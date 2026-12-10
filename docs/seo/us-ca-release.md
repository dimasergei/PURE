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

The 46 new canonicals are the US buying guide and 45 Canadian product pages. The four earlier English/French locale relationships remain reciprocal. The buying group now includes US English, Canadian English and Canadian French. The Canadian product counterparts add 45 US/Canadian pairs. Shared pages and locale variants are listed in the [route map](market-locales.md). Each of the four proposed Google device/market lists has 29 distinct phrases. The mapping file assigns a destination, family and observed or unknown position to all 116 rows. [Keyword mapping](position-tracking/owners.csv) · [Search review plan](search-review.md)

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
