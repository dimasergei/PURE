**PURE Studio Operator — Release 1 review package**

Release is not live. Authenticated Venice balance/model verification, the database migration, webhook provisioning, and deployment remain release gates. The existing server-side inference key is sufficient; an admin key is not required. No production environment variable, database record, webhook registration, or deployment changed during implementation. Local provider spend: **$0**. No paid model call was made.

Baseline: commit `9bf355849b9298080928692ff5a829f974a00b21`. The approved local batch has an 80 authored-file cap and no live writes. This document belongs to that batch. Final source hashes and the latest core test results are recorded separately by the release owner.

Inference-only correction: the owner confirmed that the existing key has inference scope and no admin key is available. This supersedes the original two-required-key setup. The correction starts from review commit `4845f49d67d43703fa5002dbc135f9b09401196f`, has a 16 authored-file cap, and makes no production writes. Its write identities and prior/new hashes are recorded in `docs/pure-studio-operator-write-manifest.json`.

**Task 0 — verified baseline**

The baseline was static JavaScript plus Vercel serverless handlers, not a Next.js application. The existing model tool loop was already wired: `lib/studio-agent.js` supplied definitions to `lib/studio-provider.js`, which populated `payload.tools`. The finding was not “the model has no tools.” Existing integrations still depended on their configured connections and permissions.

`/api/run` did not exist at baseline. Its request body was **absent**; there is no baseline `/api/run` body to quote. The existing legacy send function built this body, reported verbatim before implementation:

```javascript
const requestId = crypto.randomUUID(), body = { request_id: requestId, thread_id: state.thread.id, thread_version: state.thread.version, mode, message: { text: message, attachment_ids: attachments.map(file => file.id) }, routing: { ...state.routing }, enabled_connection_ids: mode === 'work' ? workContext.enabled_connection_ids : [] };
const project = mode === 'work' ? workContext.project : workspace?.project(); if (project) { body.project_id = project.id; body.project_version = project.version; }
```

Baseline scans of client JavaScript, `public-build`, and four live JavaScript assets returned **0 Venice key pattern matches**. The corrected implementation additionally passed a production build using three distinct synthetic key values for `VENICE_INFERENCE_KEY`, `VENICE_API_KEY`, and `VENICE_ADMIN_KEY`. A scan of all 404 files under `public/` and `.next/static/` returned **0 matches** for any value. Synthetic values were not live credentials.

**Current request contract**

The registered job controls tier, model, tools, snapshots, and write cap. The browser cannot supply `model`, `tier`, `routing`, or an arbitrary tool list. Unsupported fields are rejected.

The exact scheduled-job request body is:

```json
{"job_id":"stock-cover"}
```

The Work client sends:

```javascript
return mutate('/api/run', { job_id: selectedJob }, null);
```

The Chat client uses the registered `chat` job. Its body is:

```javascript
{ job_id: 'chat', message: input.message, thread_id: input.thread_id, request_id: input.request_id,
  ...(Array.isArray(input.attachment_ids) && input.attachment_ids.length ? { attachment_ids: [...input.attachment_ids] } : {}) }
```

Chat requires a nonempty message of at most 12,000 characters and a UUID `request_id`. An optional thread and every selected attachment must belong to the authenticated owner. Explicit attachment IDs can reuse that owner's saved documents across conversations; unselected project files are never loaded. At most 20 saved documents are accepted. Only completed text extraction enters the prompt; image, audio, and video attachments are rejected in this release. Scheduled jobs accept `job_id` only. Requests require JSON and an ADMIN session; the existing authentication code enforces the session and request checks.

`POST /api/run` returns a saved run, normally HTTP 202, then continues through Vercel `waitUntil`. Poll `GET /api/run?id=<run UUID>`. A request UUID reuses the saved Chat run instead of creating another run. The worker has a 250-second deadline within the route's 300-second allowance.

| Route | Request | Result |
| --- | --- | --- |
| `POST /api/run` | Registered job body above | Saved run and background execution |
| `GET /api/run` | Optional `id` or `thread_id` | Bounded run, job, approval, and queue state |
| `POST /api/run?cancel=1` | `{ "id": "<run UUID>" }` | Saved cancellation request |
| `GET /api/queue` | Optional `id` | Queue and approval state |
| `POST /api/queue` | `{ "action": "resume" }` | Owner resume after a fresh balance check |
| `POST /api/approve` | `{ "id": "<approval UUID>" }` | Atomic native change, audit, rollback token |
| `POST /api/reject` | `{ "id": "<approval UUID>", "note": "<reason>" }` | Rejected approval |
| `POST /api/rollback` | `{ "token": "<returned rollback token>" }` | Atomic native reversal and audit |
| `GET /api/cron/<job>` | Bearer `CRON_SECRET` | Registered scheduled run, only after activation |
| `POST /api/hook` | Original signed provider bytes | Verified, deduplicated webhook receipt |

Values in angle brackets are placeholders, not existing records. Keep session tokens and webhook signing secrets out of commands, logs, screenshots, and artifacts.

**Implementation map**

| Task | Files | Implemented behavior |
| --- | --- | --- |
| 1 — Keys | `lib/guard.ts`, `lib/call.ts`, `lib/studio-provider.js`, `lib/admin-studio.js` | Server-only inference key for models, catalog, and rate-limit balance checks; canonical `VENICE_INFERENCE_KEY` takes precedence over the existing `VENICE_API_KEY` alias; no admin credential required or used |
| 2 — Tiers | `lib/tiers.ts`, `instrumentation.ts` | Requested five-tier registry, exact live-catalog matching, drift warnings, boot validation; build skips network validation |
| 3 — Jobs | `lib/jobs.ts` | All 12 requested jobs plus Chat; judgment jobs start at T2; mechanical jobs start at T0; tools, snapshot names, cron, and cap belong to each job |
| 4 — Resolver | `lib/resolve.ts`, `lib/operator-runner.ts` | Job-based routing, `max` effort only on T2/T3/T4, at most one escalation with `escalated_from` |
| 5 — Adapter | `lib/call.ts`, `lib/persona.ts` | Venice chat endpoint, versioned persona verbatim, separate snapshot system block, tools array, requested temperatures, T0/T1 prefill, token-based cost accounting |
| 6 — Guards | `lib/guard.ts`, `lib/operator-runner.ts` | 8-hop cap, $0.35 run cap, $2.00 USD floor, one default write, empty auto-allow list, durable queue halt and visible reason |
| 7 — Lint | `lib/lint.ts`, `lib/operator-runner.ts` | Requested banned patterns and word/format checks; corrective retry at the original tier first; a passing correction then receives at most one escalation; two consecutive failures stop as `lint_dead` before further inference |
| 8 — Schema | `supabase/migrations/20261130220438_pure_studio_operator_release_one.sql`, `lib/operator-store.ts` | Required tables and stock-cover view in private `pure_operator`; RLS; RPC-only application access; durable leases, reservations, receipts, and approval evidence |
| 9 — Routes | `pages/api/*.ts`, `pages/api/cron/[job].ts`, `lib/operator-api.ts`, `lib/operator-hook.ts`, `lib/operator-approve.ts`, `lib/legacy-api.cjs` | ADMIN, cron, and signed webhook boundaries; bounded request bodies; approval/rollback executors excluded from the worker |
| 10 — UI | `admin-studio-operator.js`, `admin-studio.js`, `admin-studio.html`, `admin-studio.css`, `scripts/build-studio-assets.cjs` | Chat, Work, Queue order; pending badge; before/after/effect cards; approve/reject/rollback actions; tier and cost on run rows; browser model selector removed from routing |

`lib/operator-context.ts` loads bounded conversation history and extracted document text. `lib/operator-tools.ts` exposes job-scoped reads and proposals. `next.config.mjs`, `config/site-routing.json`, `scripts/prepare-next-public.cjs`, `tsconfig.json`, and package scripts integrate the existing storefront into Next without replacing its UI.

The Next adapter preserves 28 existing rewrites, 23 redirects, the existing cache headers, and the static storefront build. Legacy JSON requests and signed raw webhook bytes retain their handler contracts. Old Studio execution actions return `410 OPERATOR_ROUTE_REQUIRED`, including chat, run start/continue/approve/steer, worker, schedule tick/save, and device execution/resume paths. Existing owner-operated admin functions remain available.

**Environment and provider gates**

The production environment inspection found `VENICE_API_KEY` as a sensitive production variable; `VENICE_ADMIN_KEY` and `VENICE_INFERENCE_KEY` were absent. The owner confirmed that the existing key is inference-only. Release 1 reuses that server-side variable. No key value was read, copied, rotated, or installed during this work. Creating an admin key or renaming the existing variable is not a release requirement.

| Variable | Required scope and use |
| --- | --- |
| `VENICE_INFERENCE_KEY` or existing `VENICE_API_KEY` | One inference credential, server-only. Used for every model call, model-catalog read, and `GET /api/v1/api_keys/rate_limits` balance/access check. The canonical name takes precedence when present; an explicitly empty canonical value is invalid and cannot fall back to the alias. |
| `VENICE_ADMIN_KEY` | Not required or used by Release 1. The guard rejects configuring the same value under both admin and inference names. Key rotation is not implemented or enabled. |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Existing server database connection; operator access goes through `public.pure_operator_rpc`. Existing preview isolation rules in `lib/inventory-db.js` still apply. |
| Existing ADMIN authentication variables | Preserve the existing owner/session configuration. `ADMIN_AUTH_SIGNING_SECRET` also signs owner-bound rollback tokens and must have at least 32 characters. |
| `CRON_SECRET` | At least 32 characters. Bearer authentication for Vercel cron routes. |
| `OPERATOR_CRON_ENABLED` | Leave absent or different from literal `true` until a separately approved activation. |
| `OPERATOR_STRIPE_WEBHOOK_SECRET` | Separate signing secret for the new operator receipt endpoint. The legacy commerce endpoint keeps its existing `STRIPE_WEBHOOK_SECRET`. Neither is a Stripe API key. |
| `SHIPPO_WEBHOOK_SECRET` | Provisioned Shippo HMAC signing secret for this endpoint; not a Shippo API token. |
| Existing connected-service credentials | Keep current server-side storage and connection permissions for Stripe, Resend, Shippo, and saved MCP connections. A configured application is not proof of a connected, permitted model tool. |

Keep the inference credential encrypted in Vercel and server-only. Do not use `NEXT_PUBLIC_` names, `next.config` client `env` exports, browser storage, or client fetch authorization headers. Build canaries demonstrate bundle separation; the owner-confirmed scope and observed variable metadata are not a successful authenticated API check.

Venice documents that `GET /api/v1/api_keys/rate_limits` supports inference keys and includes per-key limits and account-tier admission in `data.accessPermitted`. Both the operator preflight and legacy diagnostics use the configured inference credential for this endpoint. The operator requires a finite numeric `data.balances.USD` and a boolean access flag. Null, missing, string, and malformed values stop verification after one identical retry. DIEM and bundled credits do not substitute for the required **$2.00 USD** floor. Below-floor balances halt the queue; denied access with a funded USD balance also halts it with `INFERENCE_ACCESS_DENIED`, without claiming that USD is low. The endpoint does not provide consumption currency, so that field remains null.

Model slugs are candidates until an authenticated catalog read confirms the exact ID, tool support, required reasoning effort, online state, and usable token pricing. No authenticated Venice catalog or balance call was made during local verification.

| Tier | Requested slug | Documented candidate alias checked only against live catalog |
| --- | --- | --- |
| T0 | `glm-5.3-flash-uncensored` | `glm-5-3-flash-uncensored` |
| T1 | `deepseek-v4.1-flash-uncensored` | `deepseek-v4-1-flash-uncensored` |
| T2 | `gpt-6.2-sol-pro` | `openai-gpt-62-sol-pro` |
| T3 | `astra-pro` | `openai-gpt-62-astra-pro` |
| T4 | `abliterated-large-v2` | `abliteration-abliterated-model-large-v2` |

The implementation never sends a candidate absent from the returned catalog. T2/T3/T4 require advertised `max` reasoning support. Unsupported tiers fail closed; missing or drifted tiers log warnings. A successful static build is not provider readiness.

**Write boundary and crash behavior**

Release 1 performs reads and stages proposals. `AUTO_ALLOW` is empty. The 50-clean-approved-run constant does not automatically unlock anything; any future auto-allow change requires its own reviewed release.

The only executable approvals in this release are native `inventory_adjust`, `inventory_update`, and `inventory_archive`. They require an existing inventory record, a successful read in the same run, its observed version, a nonempty expected effect, rollback data, and a unique idempotency key. The business update, approval decision, and audit insertion commit in one PostgreSQL transaction. Native rollback is also transactional and rejects an intervening conflicting change. Unknown initial stock quantity cannot be proposed as an adjustment because a known rollback value is required.

External connection proposals can retain their read evidence and proposed payload, but execution is blocked with `WRITE_ADAPTER_UNVERIFIED`. Remote “idempotent” metadata does not make a remote mutation and local audit one atomic commit. GitHub, Vercel, Stripe, Resend, Gmail, and Shippo writes remain blocked until a reviewed adapter proves its receipt, idempotency, and rollback contract. No model-generated message is sent, shipment moved, payment refunded, or deployment published by these proposals.

Cancellation and worker lease expiry leave durable state. A model call whose billing acknowledgement is lost retains its reserved ceiling with `cost_basis='reservation'`; that amount is an accounting bound, not an invented confirmed charge. The worker cannot invoke the approval or rollback executor. The run-kill acceptance gate applies to native transactional business changes; it is not a claim of a distributed transaction across external services.

**Snapshots and unknowns**

Stock cover uses `on_hand / nullif(avg_daily_units_14d, 0)`. Verified stock-to-variant links live in `pure_operator.stock_variant_links`. The migration does not invent those links. Unlinked stock has null demand; zero verified demand yields null cover. Mapping and stock counts need owner-reviewed source evidence before their first operational use.

Snapshot coverage uses the earliest paid-order date as a documented proxy and flags null or fewer than 14 days. This proxy does not prove source completeness. Paid physical units include complimentary units for demand. Verified order COGS, processor fees, and carrier costs are not fully joined, so revenue is not presented as margin. Unsupported support sources, price sources, consent, suppression, and previous-outreach fields remain null or explicitly unverified. Jobs must obtain permitted connected reads or report the missing number. No invented SKU, customer, price, lead time, or margin fills a gap.

**Webhook gate**

`pages/api/hook.ts` disables body parsing. The verifier accepts at most 1 MiB of original bytes. Stripe verification uses its SDK with the endpoint secret and a 300-second tolerance. Shippo verification requires the provisioned HMAC header `shippo-auth-signature` containing `t=<timestamp>,v1=<hex digest>`; it verifies HMAC-SHA256 over `<timestamp>.<raw body>` with a 300-second timestamp window. Ambiguous, unsigned, expired, and malformed events are rejected.

Before redirecting Shippo events, arrange HMAC provisioning with Shippo, obtain the endpoint secret, and confirm that the actual provider delivery matches this contract. A configured Shippo API token or an existing unsigned webhook does not satisfy this gate. Register or redirect no live webhook until the provider setup and owner approval are complete. The route records deduplicated verified receipts; a receipt alone is not a confirmed delivery, refund, or fulfillment transition.

Keep the existing Stripe commerce endpoint and its event processing in place. The new route records receipts and does not replace the legacy order/payment handler. Its verifier requires a separate `OPERATOR_STRIPE_WEBHOOK_SECRET`; it cannot fall back to the legacy commerce signing secret. Provision that separate endpoint before adding operator deliveries. Do not overwrite `STRIPE_WEBHOOK_SECRET` or redirect commerce events to this receipt-only route.

**Approved release sequence**

1. Review the final source manifest, current core/schema test results, this document, and the native write boundary. Confirm the exact deployment and database targets. Preserve a database backup and the prior deployment identifier.
2. Confirm the target already contains the existing inventory, order, ADMIN, and legacy Studio migrations referenced by the new migration. Apply `supabase/migrations/20261130220438_pure_studio_operator_release_one.sql` once through the approved migration workflow. It creates the private schema and its RPC; it does not seed live stock links or authorize automatic writes.
3. Verify RLS on all new tables and denied direct table access for application roles. Verify service-role RPC access and owner scoping using the release tests against a controlled preview database before production use.
4. Reuse the existing encrypted server-only `VENICE_API_KEY` inference credential. No admin credential, key rotation, or environment-variable rename is required. Preserve existing authentication and database configuration. Keep `OPERATOR_CRON_ENABLED` absent. Read the authenticated rate-limits balance/access response and catalog; record returned model IDs, capability/pricing validation, USD balance, access status, and check time without recording secrets.
5. Configure and verify the webhook endpoint secrets and provider signatures only after their separate provisioning checks. Existing webhook endpoints remain in place until the new destination is verified and approved.
6. Confirm Vercel framework is Next.js and build command is `npm run build`. Clear any dashboard output-directory override left at `public-build`; use Next's output handling. `vercel.json` deliberately retains `git.deploymentEnabled=false`. Deploy only the reviewed revision after owner approval.
7. Test the deployed storefront and ADMIN authentication. Confirm Chat, Work, Queue, tier chips, costs, pending counts, rejection, cancellation, and native approval/rollback using explicitly authorized test records. Confirm old execution paths return 410 and unsigned webhooks are rejected. Check that all synthetic canaries and actual secret values are absent from served browser assets without printing any secret.
8. Keep scheduled execution off through the manual pilot. Eleven UTC cron definitions are present in `vercel.json`; the handler returns `CRON_DISABLED` unless the activation flag is literal `true`. Enabling those jobs is a later approved change with its own spend check. No cron activated during implementation.

**Rollback order**

Disable cron activation first and stop accepting new operator runs/approval actions. Cancel active runs and verify their saved terminal or recovered state before changing the application release.

If native business changes need reversal, use their verified rollback tokens while the operator release and RPC remain available. Read current state first; an intervening change blocks reversal instead of overwriting newer work. Record the rollback receipt before reverting the application.

Then revert the application deployment to the recorded previous version, while retaining database evidence and checking the prior version's scheduling behavior.

`supabase/rollback/20261130220438_pure_studio_operator_release_one.rollback.sql` is for a separately approved **unused installation** rollback. It refuses to drop the schema when runs, audit history, webhook receipts, or stock links exist. Once history exists, retain it, revert the application, and prepare a separate reviewed migration to disable RPC execution. Do not erase audit history or apply the schema-drop script to force a rollback. Do not revoke or rotate shared credentials as an incidental rollback step.

**Local evidence**

| Check | Observed result |
| --- | --- |
| Existing storefront build chain | Passed all build gates with `SHIPPO_VERIFY_ON_BUILD=0`; no live Shippo probe |
| Next production build | Passed using pinned Next 16.4.6 / React 19.3.1 / TypeScript 7.0.2; no remaining compile warning |
| API output | 8 API routes emitted, plus the static default 404 |
| Browser secret canaries | 404 files scanned; 0 matches for all three distinct synthetic Venice keys |
| Focused bridge/config/bundle tests | 16/16 passed |
| Consolidated operator gate | 82/82 passed after the inference-only correction: runtime, API, SQL permissions, real-runner PostgreSQL integration, native approval/rollback, cancellation, bridge, and Queue/Chat/Work DOM behavior |
| Inference-only correction gate | 86/86 passed across the six changed test files; covers canonical and legacy inference keys, no admin fallback, key precedence, invalid configuration, balance boundaries, access denial, and unknown balances; overlaps the consolidated gate |
| Existing UI regression suites | 124/124 passed, including 19 operator/bundle checks and 105 existing Studio checks; overlaps the consolidated gate and must not be summed as unique tests |
| Initial-release legacy provider/key-boundary suites | 174/174 passed before this correction across nine affected fixture suites; current changed-fixture results appear in the 86-test correction gate |
| Existing document extraction test | PDF, DOCX, XLSX, PPTX extraction passed after the PDF worker path compatibility fix |
| Development startup | Ready in the local runtime; missing-key warning did not block storefront startup |
| Local HTTP probes | Cross-command loopback probes could not connect; stopped after one retry. No HTTP end-to-end pass is claimed. |
| Trace contents | Run route: 18,345,975 bytes; legacy route: 19,935,609 bytes after the correction. Required catalog and PDF support assets present. These are build sizes, not latency measurements. |
| Source formatting | Reviewed integration and key-cleanup diffs passed `git diff --check` |
| Live actions and external spend | 0 deployments, production env changes, database mutations, provider sends, or paid model calls; $0 provider spend |

Focused commands used local fixtures. The consolidated operator command now uses Node's loader instead of the `tsx` CLI, avoiding that CLI's IPC socket requirement in this workspace:

```sh
npm run test:operator
```

The underlying command is:

```sh
node --import tsx --test tests/operator-*.test.cjs tests/operator-*.test.ts tests/studio-operator-client.test.cjs
```

The consolidated gate passed 82 tests. Its real-runner integration uses the actual store, runner, tools and native executor against disposable PostgreSQL, with Venice HTTP fixtures and only the existing `VENICE_API_KEY` inference alias. The legacy Studio database integration uses only `VENICE_INFERENCE_KEY`. Neither integration needs an admin key. The gates verify that $0 and $1.99 stop execution, exactly $2 permits queue resume with access granted, a funded but denied key stops, and unknown USD fails after one retry. They also verify final approval/rejection closes the originating run and a higher provider cost receipt counts against the cap. Counts across suites overlap and are not a unique total. No production inference, production approval, or live webhook success is claimed by fixture tests.

| Acceptance item | Local evidence | Production state |
| --- | --- | --- |
| Bundle contains no Venice key | All three synthetic keys absent from 404 browser-served files; inference alias is server-only | Existing sensitive production key retained; post-deploy scan pending |
| Job controls model routing | API rejects model/tier/routing overrides; Work posts only `job_id` | Awaiting approved deployment |
| Write evidence is mandatory | Database constraints reject missing effect, rollback, or idempotency fields; same-run read required | Migration pending |
| Kill leaves no partial business write | Real PostgreSQL transaction cancellation and worker cancellation tests pass | Native adapters only; external writes blocked |
| Every run has cost | Database `cost_usd` is non-null from creation; verified token costs and unconfirmed reservations persist | Authenticated inference-key preflight pending |
| Every run row has tier chip | Work/Chat DOM checks use saved tier and cost | Deployed visual check pending |

The existing Studio interface and storefront remain in their established HTML/CSS/JavaScript. Tabs and requested operator fields changed; no replacement design was introduced. Existing `/404.html` remains available, but unknown paths now use Next's default 404. New operator replies cannot use the legacy thread-branch RPC; their branch action is disabled with a copy-to-new-chat explanation. Copy, Retry and saved history remain available. Treat these visible compatibility limits as part of release review.

Provider contract references: [Venice models](https://docs.venice.ai/api-reference/endpoint/models/list), [chat completions](https://docs.venice.ai/api-reference/endpoint/chat/completions), [rate limits and balances](https://docs.venice.ai/api-reference/endpoint/api_keys/rate_limits), [official Venice billing guidance on inference-key preflight](https://github.com/veniceai/skills/blob/main/skills/venice-billing/SKILL.md#abort-before-calling-inference-if-the-account-is-empty), and [Shippo webhook security](https://docs.goshippo.com/tracking/webhook-security). Candidate IDs and capabilities still require the authenticated boot check; public documentation is not a substitute for the account's live catalog.
