# Search measurement and owner actions

The US-first change set adds an [aggregate measurement specification](aggregate-measurement.md) and [market and device inspection checklist](search-review.md). Historical figures and operating assumptions below describe the previously deployed release.

## Audited baseline

The supplied December 10, 2026 Semrush snapshot for project **32327256** predates the storefront rebuild. Site Health was **97/100 across 100 crawled pages**. The rebuilt public site had 289 indexable sitemap entries at the start of this release. Different crawl scopes and different checking software prevent a like-for-like Site Health comparison.

| Source and period | Observed values | Interpretation |
| --- | --- | --- |
| Semrush US organic report, user-supplied snapshot | 11 ranking entries, none in the first 20, estimated traffic 0 | Modeled traffic estimate. Preserve the export date, database and device when comparing later. |
| Semrush Canada and mobile, user-supplied snapshot | No rows returned | Missing observations. Record each country and device independently. |
| Semrush link profile, user-supplied snapshot | Authority Score 0, 243 backlinks, 182 referring domains and 49 followed links | Track relevant editorial domains and citations individually. A new link can appear before an authority score moves. |
| Search Console query table, November 11–December 8 | 48 visible queries, 87 impressions, one click. Derived visible-query CTR **1.15%** | Historical observation from the connected Google reporting session on December 9. It covers all available countries and devices in that table. Anonymized queries and aggregation can change property totals. Average position and market-level splits were not recorded. |
| GA4, December 9 | The owner verified a public-page Realtime row for `/about` and the link to the URL-prefix Search Console property | Instrumentation evidence. Actual organic sessions, current conversions and revenue require authorized reports. |

During final verification on December 10, Supermetrics authenticated Search Console, GA4 and Semrush. Account discovery returned PURE’s exact URL-prefix property, `https://getpurelabs.com/`, and its GA4 property named PURE. Performance, sitemap, organic session and Semrush domain queries returned `TRIAL_EXPIRED` before any rows. The reporting team’s trial ended December 7. The Semrush Analytics connection exposes domain reports and does not list project 32327256 or its Position Tracking settings. The official dashboard browser session could not start. Native exports from Search Console, GA4 and Semrush, or an existing licensed connection, can complete these measurements without a new subscription.

The live homepage exposes its verification meta tag, the robots file advertises the sitemap and all 290 sitemap entries returned HTTP 200. Google’s current submitted status, last read, number of indexed pages and field performance require account evidence. [Historical Google measurement record](../search-measurement.md) · [Earlier property record](../local-presence.md) · [Live sitemap](https://getpurelabs.com/sitemap.xml)

## Privacy and conversion definitions

The release verified the public page loader on the home, shop and documentation page. The account, tracking and checkout documents exclude it. Vercel Web Analytics accepts public page views with the query string and fragment removed. The optional GA4 loader requires the versioned choice in the privacy settings, honors Global Privacy Control and Do Not Track, and uses a separate data layer. Referrers are limited to recognized service domains. Documentation link selections contain an allowlisted public path. The retired local-inquiry conversion handler was removed.

For organic engagement, report consented GA4 sessions whose session channel is Organic Search, landing page, device and country. Count `select_content` with `content_type=documentation_navigation` as a **secondary engagement measure**. The public GA4 stream excludes checkout, payment and order data. It cannot supply a native purchase conversion rate. The separate Merchant Center integration handles eligible purchase confirmations. If authorized, compare aggregate confirmed paid orders with the merchant report for operations. Attribution to organic search requires its own applicable consent and evidence. Never infer sales from a documentation click or create test purchases to produce metrics. [Privacy settings](https://getpurelabs.com/privacy-policy)

## Account-side setup

1. In Search Console select the existing `https://getpurelabs.com/` property. Inspect **Sitemaps** for the exact `https://getpurelabs.com/sitemap.xml` entry, last successful read and discovered count. Submit that URL only if absent or stale. Export the Pages indexing report for this sitemap. Separate intended redirects, private/noindex pages and strength parameters from unexpected exclusions. Inspect a product, a guide, Canada/US shipping information and the calculator, recording Google's selected canonical and last crawl. Do not request indexing of personal pages.
2. Export a complete 28-day and preceding 28-day Web Search report for each combination of Canada or United States and mobile or desktop. Use the same final available date. Keep query, landing page, impressions, clicks, CTR and average position, along with a separate totals export without query dimensions. Preserve nulls, country, device and date. Recalculate combined CTR as clicks divided by impressions. Do not average row percentages or unweighted positions. If available, export at least six months to contextualize seasonality.
3. In GA4 confirm the PURE Website web stream and Search Console link under Admin. Export Organic Search sessions, engaged sessions and the approved secondary event by landing page, date, device and country. Check the reporting identity, consent thresholds and date window before comparisons. Keep personally identifying values and receipt data out of all exports.
4. In Semrush project 32327256 preserve the old Poland/Polish/desktop one-keyword history as a dated export. Configure **Google · English · national** for Canada mobile, Canada desktop, United States mobile and United States desktop. Use the same seven phrases in each target from the attached keyword list and the mapped landing pages. Keep branded queries separate when added later. Add the five benchmark domains for comparison. Use only existing plan capacity. If four simultaneous targets are unavailable, record that limit and use free Search Console country/device exports for the missing views. Keep dates from any rotated targets separate. [Keyword list](position-tracking-keywords.txt) · [Competitors](competitors.md)
5. Run a fresh Semrush Site Audit with the canonical sitemap as a crawl source and a page cap covering the published indexable count, subject to existing quota. Record the crawler, user-agent, date, scope and exclusions. Compare like-for-like route lists and store the original 100-page snapshot separately. Export field Web Vitals from Search Console or CrUX for the production origin and, where sufficient data exists, the high-traffic URL groups.

## 30-, 60- and 90-day review

| Checkpoint | Measurable target and action |
| --- | --- |
| January 9, 2027 · 30 days | Capture four complete market/device baselines, or name each missing source. Check submission and a representative URL from each of the seven intent groups. Target zero broken internal links, accidental noindex pages and canonical conflicts. Record observed rankings, including outside-top-100 or unavailable. |
| February 8 · 60 days | Compare two complete 28-day periods by market and device. Review all seven intents for impressions and competing PURE landing pages. For intents with at least 100 impressions and no clicks, sample titles and snippets before making a change. Review all unexpected exclusions and log their disposition. |
| March 10 · 90 days | Evaluate whether at least one mapped nonbranded phrase in each country reached the top 20 from the reported US baseline of zero and an unmeasured Canadian baseline. Report actual positions even when the target is missed. Compare clicks, impressions, weighted CTR, engagement and independently earned relevant referring domains. Where field data exists, assess the mobile p75 targets of LCP ≤2.5 s, INP ≤200 ms and CLS ≤0.1. Retain lab metrics when field samples are insufficient. |

These checkpoints are review targets. Record rankings, traffic, field performance and conversions only after measurement.
