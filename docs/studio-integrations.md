# Studio account integrations

Studio uses its own account authorization. Connections in another application
do not transfer credentials or account sessions into PURE.

## Stripe

Studio prefers the official `https://mcp.stripe.com` OAuth connection when it is
selected for Work. Its discovered tools run through the normal connection
bridge and current permissions. The duplicate native fallback card and four
server-key tools are then hidden. If that selected OAuth connection expires or
needs attention, Studio asks for reconnection; it does not silently switch the
task to the legacy server key or a different account. The owner can explicitly
turn off **Enable for Work** to stop selecting that connection.

When no official Stripe OAuth connection is selected, the owner's Work mode
has four native read tools if the existing server `STRIPE_SECRET_KEY` is
configured:

- `stripe_account`: account identity, currency, and payment readiness.
- `stripe_balance`: available and pending balances, with live/test mode.
- `stripe_list`: paged payments, charges, customers, invoices, refunds,
  subscriptions, products, and prices. Customer email matching is exact.
- `stripe_retrieve`: a record by a previously discovered type and ID.

This bridge only sends `GET` requests to `https://api.stripe.com/v1/` and pins
API version `2026-11-18.endive`. It does not change the storefront payment
provider, checkout feature flags, or Stripe account billing. The model cannot
provide an API key, host, HTTP method, connected-account header, or arbitrary
API path. Returned fields exclude client secrets, bank details, and card data.
Each execution checks the active owner before reading provider data.

**Connections → Stripe fallback → Test access** performs a read-only account check.
“Configured” means a supported server key is present; “connected” requires a
successful provider response. The production build also prints a small status
diagnostic without the key, account identifier, balances, or private records.

For broader Stripe tools, use the **Stripe tools** preset and authorize the
official `https://mcp.stripe.com` OAuth connection. Its enabled state and write
permissions use the same controls as other connections. Stripe account rules
and charges for business actions remain in effect. No payment is created,
refunded, or changed by setup or access checks.

For management access, edit the connection and enable **Allow this connection
to change external data**, save, then authorize **Read and write** for the
intended live account on Stripe's consent screen. Changing the local access
mode now clears the previous OAuth grant and requests fresh consent. Checking
the local toggle alone cannot expand a provider's read-only token. A connected
OAuth card also offers **Reauthorize** when the provider grant needs renewal or
different account access. Discover the real `stripe_api_write` schema before a
requested mutation; account roles and Stripe's supported API methods still
determine which operations are available.

Official references:

- [Stripe MCP](https://docs.stripe.com/mcp)
- [Stripe API versioning](https://docs.stripe.com/api/versioning)

## Gmail

Use the **Gmail** preset in Connections. It targets Google's official
`https://gmailmcp.googleapis.com/mcp/v1` endpoint. Studio supports Google's
stateless form-elicitation protocol so the full toolset can expose sending,
replying, forwarding, drafts, labels, filters and mailbox organization according
to the owner's Google grant. Tool discovery alone does not establish that a
particular action has been authorized or completed.

Google requires a registered OAuth app for this connection; it does not support
dynamic registration or client-ID metadata documents.

1. Open Google's [Gmail MCP setup guide](https://developers.google.com/workspace/gmail/api/guides/configure-mcp-server)
   and choose **Set up personal mode** for a single-owner account, or configure
   a Google Cloud project with Gmail API and Gmail MCP API enabled.
2. Create a **Web application** OAuth client. Select **Use this client for an
   AI-powered agent**. Register this exact redirect URI:
   `https://getpurelabs.com/api/customer-config?studio=oauth_callback`.
3. In Studio's Gmail connection form, enter the generated **OAuth client ID**
   and **OAuth client secret**, then save. These are encrypted on the server;
   edit forms never reveal them. Blank edit fields retain saved credentials.
   Enable **Allow this connection to change external data** for management
   access. For an existing `/mcp/v1self` connection, change its endpoint to
   `/mcp/v1`; Studio retains the custom Google client and requires fresh consent
   for the new resource and scopes. Credentials never transfer to another host.
4. Choose **Authorize**, continue to Google's page, and approve the requested
   account access. OAuth uses PKCE, a browser-bound one-use state cookie,
   server-side token exchange, and offline refresh permission.
5. After returning to Studio, choose **Test** and enable the connected account
   for Work.

Read-only Gmail connections request `gmail.readonly`. When the owner enables
changes, Studio requests `gmail.modify`, `gmail.compose`, and
`gmail.settings.basic`. Changing that permission requires a new consent grant.
Google's own account, organization, and form-elicitation policies still apply.
Saving an OAuth app or discovering an anonymous tool catalog never marks the
account connected; account authorization must complete first.

No email is sent by setup, saving, authorization, or a connection test. Work
uses only tools exposed by Google and allowed by the connection's permissions.

### Provider approval forms

When Google returns an `input_required` result, Studio pauses that exact Work
step and displays the provider's requested form in the conversation. The owner
can approve, decline or cancel. Required fields must be answered explicitly;
the model cannot manufacture an approval response. Studio preserves the form
across refreshes and pauses the background worker while a response is pending.

The continuation is tied to the original run, tool, arguments, connection and
OAuth grant. Opaque provider state and approval answers are encrypted in the
private checkpoint rather than being supplied to the model. Resume sends the
same tool request with the owner's validated response. Expired, changed or
uncertain operations require review instead of automatically repeating a write.
Google's own user-review and administrator policies remain in effect.

The older `/mcp/v1self` endpoint remains compatible, but it omits tools that
normally require approval, including send/reply/forward. Use `/mcp/v1` for the
full supported Gmail toolset. Neither endpoint grants unrelated Google Workspace
administrator privileges or capabilities absent from Google's API.

Official reference for provider approvals and endpoint capabilities:
[Google MCP approvals and endpoints](https://developers.google.com/workspace/guides/mcp-elicitation).
