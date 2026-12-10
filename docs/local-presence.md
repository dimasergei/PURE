# PURE local presence

`/local` is a public, crawlable pickup/delivery inquiry page linked from the storefront footer and included in the sitemap. Local requests use the existing origin-checked, rate-limited contact endpoint and appear in the admin request inbox. Customers receive the saved request reference. The page does not create an order or collect payment; staff confirms eligibility, availability, local arrangements and the total first.

## Confirmed public contact

- PURE — https://getpurelabs.com
- 647-792-9074
- support@getpurelabs.com
- PURE arranges pickup in Waterloo and offers free local delivery in Waterloo, Kitchener and Cambridge. Staff confirm the collection location, timing, availability and total directly.
- Pickup and local delivery hours are 9 a.m. to 7 p.m. Eastern every day.
- PURE is a service-area business. Only publish a public location after the owner confirms customer-facing premises.

The owner confirmed service-area operations on December 9, 2026. The hours above refer specifically to pickup and delivery.

## Configuration and Google registration

`config/local-presence.json` defines the customer-facing hours, pickup instructions and delivery area. The production configuration produces Service structured data with an Organization provider and the three service cities. A future confirmed public storefront can use the address configuration to publish LocalBusiness data. Google links must be real listing or review destinations. The configured review link is available on the local page and on eligible delivered orders.

The public Google profile can be found by its branded listing. The owner is working with Google on live-video verification for management access. Keep verification details private.

The shipping checkout currently has only carrier shipping. A future paid local checkout needs coordinated server/database quote validation, postal eligibility, local stock, reviewed taxes and pickup/local delivery fulfillment transitions. This page deliberately uses the existing durable inquiry workflow.

Google Search Console ownership was verified on 2026-12-02 for the current `https://getpurelabs.com/` URL-prefix property under the owner's signed-in account. `config/site.ts` contains Google's public HTML verification token, and the SEO build preserves it on the homepage without duplicate tags. Google accepted `https://getpurelabs.com/sitemap.xml` with status **Success** and 71 discovered pages. The `/local` URL inspection returned **Indexing requested** and confirmed placement in the priority crawl queue; this does not mean it is already indexed. Website ownership verification is separate from Google Business Profile's physical-location video verification.

Production release `233e31ea74aa71223b51ed0158709a5e3da677e2` reached READY and was aliased to `getpurelabs.com` on 2026-12-02. Live checks confirmed the local page, public contact details, hours/service-area schema, homepage verification tag, sitemap entry, inquiry asset and delivery-choice interaction. The public page is https://getpurelabs.com/local. A real production inquiry was not submitted because it would notify staff; durable submission/error handling was tested with mocks.

## Honest reviews and sharing

Share/Copy always uses https://getpurelabs.com/local and excludes customer details and query strings. When the real Google review URL is configured, every visitor gets the same optional honest-review invitation. It has no star gate or reward. Keep it entirely separate from the existing native review-credit program. Do not send review campaigns without explicit authorization and applicable consent.

Staff invitation after a completed order: “Thank you for choosing PURE. If you'd like, share an honest review of your experience on Google.” Customers write in their own words.

Google excludes pharmaceuticals and unapproved supplements from Business Profile Products. Do not bulk-upload the peptide catalog. Health Canada's requirements depend on the actual product/use; a research-use label does not authorize consumer health-product sales.

## Verification

Run `node --test tests/local-presence.test.cjs tests/local-inquiry.test.cjs tests/local-engagement.test.cjs tests/site-inquiry.test.cjs` and the normal production build. Use mocked inquiry submissions: the live handler notifies the business after saving a request.

## Public-page measurement and availability wording

The local page distinguishes listed catalogue sizes from confirmed local stock. It states that an inquiry does not reserve stock or collect payment, and separates preparation time, a confirmed local delivery window and carrier transit after dispatch. The confirmed service-area configuration remains the source for cities, hours and private collection arrangements.

The page includes the shared public analytics loader once. The final metadata publishing pass must regenerate its public-route allowlist after `/local` and all documentation pages have been published. The loader also guards against repeated initialization.

After the inquiry endpoint confirms that the request was saved, `local-inquiry.js` emits `pure:local-inquiry-success` with only the service choice (`pickup`, `delivery` or `question`). If the visitor has opted into the existing GA4 setting, the analytics loader records `generate_lead` with that service and a fixed `local_inquiry` source. Names, email addresses, postal codes, messages and request references are never passed to analytics. Failed or unconfirmed responses do not emit the success event. Existing browser privacy settings and consent withdrawal still suppress measurement.

Documentation navigation uses an opt-in `select_content` event with only the destination's known public pathname. Query strings, fragments, external destinations and private account or payment paths are excluded. Vercel analytics remains limited to public page views.

## Sources

- https://support.google.com/business/answer/3038177
- https://support.google.com/business/answer/3474122
- https://support.google.com/business/answer/16816815
- https://www.canada.ca/en/health-canada/services/drugs-health-products/peptides/regulations-enforcement.html
