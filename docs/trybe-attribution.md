# Trybe custom storefront attribution

This integration is disabled by default. It does not change the native PURE partner rates, buyer discount, attribution rules, or payouts. The approved separate Trybe program is 20% per attributed sale, monthly payouts, and no upfront fee. Those commercial settings are enforced in Trybe, not calculated by this integration. Confirm the order-value basis and recurring eligibility described below before activation.

## Documented provider contract

Source: [Trybe Pixel & Orders API](https://jointrybe.com/help/brand-guides/trybe-pixel-and-orders-api), authenticated help reviewed December 1, 2026.

The public pixel configuration is in `config/trybe.json`. It uses the custom storefront integration, `autoTracking: 'false'`, and the configured `track.getpurelabs.com` domain. The required DNS target is `proxy.jointrybe.com`; this code does not create or verify DNS records.

The server posts documented order fields to `https://jointrybe.com/attribution/v1/orders`. HTTP 200 means queued and HTTP 409 means that the stable order ID was already processed. Neither means that a creator has earned a commission or that Trybe has completed its attribution calculation. HTTP 429 honors `Retry-After`; 408, server errors and uncertain transport retry the same order ID. Other HTTP errors stop for review.

No undocumented refund, status lookup, or test-order API is used.

## Runtime and build configuration

| Variable | Scope | Behavior |
| --- | --- | --- |
| `TRYBE_PIXEL_ENABLED=true` | Production build | Adds the async public pixel loader to approved public pages. Requires a rebuild to enable or remove. |
| `TRYBE_ORDERS_ENABLED=true` | Production server | Captures the validated visitor cookie during order placement and enables the worker dispatcher. |
| `TRYBE_API_KEY` | Production server secret | Required to dispatch orders. Never added to source, browser files, database snapshots or logs. |

Explicit Vercel preview/development environments are blocked even if flags are present. The browser additionally requires the exact canonical `https://getpurelabs.com` origin. Local tests can inject flags and mocked transports without making live requests.

The SDK loads only on the home, shop, cart, bulk order, subscribe-and-save, testing, about, partner program and product pages. Account, admin, payment and other private pages receive no loader. Global Privacy Control and Do Not Track suppress the loader and visitor capture. If the SDK is slow or unavailable, shopping remains functional; the in-memory event buffer and startup retries are bounded.

## Event and payment flow

Product views use the actual selected catalog variant and the catalog's USD price. Successful cart additions emit the canonical added quantity and price. Restoring a cart, a rejected addition, opening checkout or returning from payment does not create a purchase event.

The server reads the store-scoped `ugc_vid_<store ID>` cookie, falling back to the documented `ugc_vid` cookie only when the scoped cookie is absent. It validates the identifier and stores it under `request_data.attribution.trybe_vid` only when an otherwise-valid goods checkout, monthly enrollment/change, or manual invoice request is saved. Client-supplied attribution fields are ignored. Quote calculation, financial replay digests and native referral data are unchanged. The `CARDTEST` path is excluded.

The existing monthly invoice generator preserves the saved plan request, so subsequent paid cycles inherit its VID. Editing a plan captures the current eligible VID for future cycles; an absent cookie or privacy opt-out removes it from the new plan snapshot. Existing invoices keep their original metadata. This records attributed order events; Trybe's program and attribution window determine whether any later cycle qualifies for commission. Confirm the recurring scope before activation.

The database queues a single immutable outbox record when an eligible goods invoice first transitions to `paid` with a payment timestamp and positive total. That existing transition is controlled by the verified payment or authorized payment-recording flow. No network operation runs in the database trigger or checkout handler. Historical paid orders are not backfilled.

The existing signed commerce worker claims up to four orders per invocation, independently of email and supplier fulfillment. Rows use a 90-second lease and a unique claim token. Each API request has a five-second timeout. A completion can only finalize its own current lease. A lost acknowledgment or worker interruption therefore retries the same immutable order ID, allowing the documented duplicate response to prevent a second conversion.

The existing scheduler gains one due-work condition. Its schedule, signing secret, nonce validation, destination, email/supplier/crypto conditions and timeout are retained.

The browser does not call `trybe.checkout()`: the server Orders API is the sole purchase source. This prevents an unverified browser action or a second transport from creating an extra purchase.

## Data and financial meaning

The API sends only `apiKey`, `orderId`, `value`, `currency`, `vid`, `orderTime`, and the documented item fields. Customer email, name, shipping address, payment credentials and unrelated request fields are omitted.

The current mapping uses the stored paid invoice total, in its actual USD or CAD currency, divided by 100. The payment timestamp becomes `orderTime`. Each item's price is its stored discounted merchandise line total divided by quantity and 100; no current catalog repricing or new exchange-rate lookup occurs.

**Activation decision:** the stored total includes delivery and any optional membership add-on, less redeemed points or credit. Merchandise lines contain merchandise only. Confirm with Trybe whether its commission basis should use this paid total or an eligible merchandise amount. A flat campaign rate, the attribution window, recurring treatment, buyer offer and possible overlap with the existing native program also require an explicit commercial decision. Do not infer the existing 40%/10% program from a native Trybe flat-rate campaign.

Invalid or unsupported stored values stop in `needs_review` without affecting the customer's paid order. The outbox is service-only, protected by row-level security, and contains a small whitelist of order and line fields.

## Refunds, paused delivery and review

On refund or void, an order that has never been attempted becomes `skipped`. Any attempted order becomes `needs_review` with `refund_reversal_not_supported`, including one whose earlier request timed out: the remote service may already have accepted it. An in-flight claim is invalidated. These cases need reconciliation in Trybe because no reversal endpoint is documented.

`needs_review` and `skipped` are terminal for the automatic worker. Correct credentials, payload issues or provider settings before a database owner deliberately releases a reviewed row. Do not automatically reset review rows, change their stable order IDs, or delete successful rows to force another commission. The row's stored diagnostic code and invoice ID support reconciliation without copying customer contact data.

Disabling `TRYBE_ORDERS_ENABLED` pauses dispatch and new visitor capture. Already queued records remain durable; they can still cause the existing scheduler to wake the worker until resolved or resumed. Removing the pixel requires rebuilding with its flag disabled. Neither switch reverses events already accepted by Trybe.

For operational visibility, an authorized database operator can inspect aggregate state without retrieving customer records:

```sql
select state, last_error, count(*) as orders,
       min(created_at) as oldest, max(updated_at) as latest
from public.commerce_trybe_orders
group by state, last_error
order by state, last_error;
```

## Release and verification

The additive migration was applied to the verified PURE production project as `20261202042823_trybe_attribution_outbox`. Post-application checks confirmed an empty outbox with RLS, the expected paid-status trigger, service-only RPC/table access, and the unchanged existing one-minute scheduler. Its previous dispatcher matched the migration base before replacement. No customer records or payment secrets were changed.

Production application deployment and tracking activation remain separate release steps. Deploy the reviewed code, set the server-only key, verify the custom domain and the official pixel configuration, and then enable the agreed program. The preview keeps both integrations disabled. No key value is supplied in this branch.

Local verification uses only mock SDK/API calls, a local PGlite database and temporary HTML output:

```sh
node --test tests/trybe-attribution.test.cjs tests/trybe-storefront.test.cjs tests/trybe-attribution-sql.test.cjs tests/trybe-order-paths.test.cjs tests/guest-checkout.test.cjs tests/invoice-notifications.test.cjs tests/direct-checkout.test.cjs
```

Coverage includes paid-only eligibility, malformed optional JSON, actual checkout capture, privacy signals, canonical cart events, private-page exclusion, duplicate responses, durable retries, API errors, refunds, lease races, role denial and independent existing worker queues. Local tests cannot certify live DNS, provider ingestion, the exact visitor-cookie behavior in a real referral journey or the eventual creator commission. Verify those with the first legitimate attributed order after activation; do not fabricate a live sale.
