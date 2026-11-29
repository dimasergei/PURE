# PURE Studio

For the expanded agent workspace, current tool capabilities, computer setup,
cost controls, and background execution, see [Studio workbench](studio-workbench.md).

Studio is the private AI workspace at `/admin-studio.html`. It uses the same
cookie session, workspace navigation, account menu, and mobile drawer as the
other administration pages. Only the configured owner's effective ADMIN session
can use its API. TEAM accounts, delegated TEAM views, and legacy-password-header
requests cannot read conversations, list models, or generate responses.

## OpenRouter connection

Set `OPENROUTER_API_KEY` as a production Secret environment variable on the Vercel
`pure` project, then deploy the configured commit. Do not add this value to source
files, browser storage, HTML, or a public environment variable. Studio sends
requests to OpenRouter from its server endpoint.

Without a key, Studio displays a setup state. Conversation preparation and saved
work context remain available; generation requires a configured connection.
The model catalog is retrieved from OpenRouter rather than maintained as a fixed
list. The authenticated catalog reflects the key's available chat models and
OpenRouter account restrictions. A configured key also needs sufficient credit
or an eligible free-model allowance.

Chat supports conversation and uploads. Work can use native business tools,
private files, connected MCP tools, and a paired computer. Native tools read
orders, inventory, inquiries, and marketing data, update inventory, and save
internal notes or customer-visible inquiry replies. Additional actions depend on the permissions
granted to an actual connection or computer. Existing payment processing remains
outside the native Studio tools.

## Conversations and work context

Each conversation saves its title, focus, selected model, work context, messages,
and response usage. Focus options are General, Suppliers, Logistics, Fulfilment,
and Strategy. Saved context is included when requesting the next response.
Switching models retains the conversation so the owner can compare approaches
without re-entering the brief.

Threads use optimistic versions to prevent one tab from silently overwriting
another. A turn uses a client-generated request identifier and a database lease:
the same submitted turn cannot create a second provider request. Interrupted or
failed generations remain explicit in the saved history, and Stop aborts the
upstream request when supported. Partial responses are retained where possible.

Stored history is bounded and is not silently shortened. When a conversation
reaches its limit, start a new one with a concise brief of the relevant work.
OpenRouter model context limits can be lower than the workspace's storage limit.

## Server and storage

`api/customer-config.js` routes `?studio=` requests to `lib/admin-studio.js`.
The handler authenticates before accessing storage or OpenRouter and requires
same-origin CSRF verification for writes. Provider requests use a fixed API host;
clients cannot submit an API key, owner identity, system role, or arbitrary
provider endpoint.

Studio data resides in private `pure_admin` tables with row-level security.
Its service-role-only RPCs check the current account's active ADMIN role and
scope each operation to that owner. Per-object grants follow
`private-function-security-convention.md`.

The shared Vercel function allows up to 300 seconds. Studio stops generation
before that deadline to preserve time for final persistence and cleanup.

## Verification

Run the Studio storage, server, and client tests together with the shared auth
and navigation suites, then build the site. Verify the published assets, the
owner's Studio access, TEAM and delegated-view denial, saved-thread persistence,
and live generation after connecting the key. Tests use disposable databases and
stubbed provider responses; they must never generate paid calls implicitly.

## Provider references

- [OpenRouter model catalog](https://openrouter.ai/docs/api_reference/models)
- [Chat completions](https://openrouter.ai/docs/api/api-reference/chat/send-chat-completion-request)
- [Streaming responses](https://openrouter.ai/docs/api_reference/streaming)
- [Vercel function duration](https://vercel.com/docs/functions/configuring-functions/duration)
