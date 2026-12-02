# PURE local presence

`/local` is a public, crawlable pickup/delivery inquiry page linked from the storefront footer and included in the sitemap. Local requests use the existing origin-checked, rate-limited contact endpoint and appear in the admin request inbox. Customers receive the saved request reference. The page does not create an order or collect payment; staff confirms eligibility, availability, local arrangements and the total first.

## Confirmed public contact

- PURE — https://getpurelabs.com
- 647-792-9074
- support@getpurelabs.com
- Public business address: 145 Columbia St. W, Waterloo, ON N2L 0K7, Canada.
- Customer hours: Monday–Friday, 9 a.m.–9 p.m.; Saturday–Sunday, 11 a.m.–6 p.m., Eastern time.
- Walk-ins and appointments are welcome during pickup hours. Customers should contact PURE to confirm item availability before visiting.
- Free local delivery serves Waterloo, Kitchener and Cambridge. Timing and availability are confirmed before payment.

These public business details were explicitly confirmed by the owner on 2026-12-02. No private unit number is published.

## Configuration and Google registration

`config/local-presence.json` contains the owner-confirmed public address, customer-facing hours, pickup instructions, free-delivery area, structured opening hours and service areas. Never use a customer's shipping address or private unit as public business premises. Complete premises generate LocalBusiness structured data; Google links appear only when real validated URLs are supplied. No ratings or review counts are invented. The Google Maps and review URLs remain unset until the real listing links are available.

On 2026-12-02 the owner explicitly authorized acceptance of the Google Business Profile Terms. The PURE profile was then created under the Chemical wholesaler category with the confirmed address, phone and website above; Waterloo, Kitchener and Cambridge delivery areas; Monday–Friday 09:00–21:00 and Saturday–Sunday 11:00–18:00 hours. Google currently says “Your business is not visible to customers” and requires business-video verification; video is the only verification option offered. Creation is complete, but verification and public visibility are pending. Complete the business video with real business evidence and save the actual Maps and review links when available. No real Maps or review URL is available yet, so both configuration values remain null.

The shipping checkout currently has only carrier shipping. A future paid local checkout needs coordinated server/database quote validation, postal eligibility, local stock, reviewed taxes and pickup/local delivery fulfillment transitions. This page deliberately uses the existing durable inquiry workflow.

Google Search Console ownership was verified on 2026-12-02 for the current `https://getpurelabs.com/` URL-prefix property under the owner's signed-in account. `config/site.ts` contains Google's public HTML verification token, and the SEO build preserves it on the homepage without duplicate tags. Google accepted `https://getpurelabs.com/sitemap.xml` with status **Success** and 71 discovered pages. The `/local` URL inspection returned **Indexing requested** and confirmed placement in the priority crawl queue; this does not mean it is already indexed. Website ownership verification is separate from Google Business Profile's physical-location video verification.

Production release `233e31ea74aa71223b51ed0158709a5e3da677e2` reached READY and was aliased to `getpurelabs.com` on 2026-12-02. Live checks confirmed the local page, public contact details, hours/service-area schema, homepage verification tag, sitemap entry, inquiry asset and delivery-choice interaction. The public page is https://getpurelabs.com/local. A real production inquiry was not submitted because it would notify staff; durable submission/error handling was tested with mocks.

## Honest reviews and sharing

Share/Copy always uses https://getpurelabs.com/local and excludes customer details and query strings. When the real Google review URL is configured, every visitor gets the same optional honest-review invitation. It has no star gate or reward. Keep it entirely separate from the existing native review-credit program. Do not send review campaigns without explicit authorization and applicable consent.

Staff invitation after a completed order: “Thank you for choosing PURE. If you'd like, share an honest review of your experience on Google.” Customers write in their own words.

Google excludes pharmaceuticals and unapproved supplements from Business Profile Products. Do not bulk-upload the peptide catalog. Health Canada's requirements depend on the actual product/use; a research-use label does not authorize consumer health-product sales.

## Verification

Run `node --test tests/local-presence.test.cjs tests/local-inquiry.test.cjs tests/local-engagement.test.cjs tests/site-inquiry.test.cjs` and the normal production build. Use mocked inquiry submissions: the live handler notifies the business after saving a request.

## Sources

- https://support.google.com/business/answer/3038177
- https://support.google.com/business/answer/3474122
- https://support.google.com/business/answer/16816815
- https://www.canada.ca/en/health-canada/services/drugs-health-products/peptides/regulations-enforcement.html
