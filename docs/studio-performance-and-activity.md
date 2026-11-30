# Studio performance and activity

This change focuses on the execution engine, live feedback, and the installed iPhone shell. It keeps the existing model preferences, budgets, business instructions, and integration permissions.

## Execution and recovery

Device results remain durable before acknowledgement. A successful result receipt also registers a Vercel `waitUntil` continuation. The continuation re-reads the matching job and pending run, then claims the ordinary atomic worker lease. Duplicate receipts, competing workers, and cancellation therefore use the existing execution fences. The minute scheduler remains a recovery path when immediate continuation cannot start.

The continuation starts only after request-lifetime retention is registered. It does not hold the device's HTTP acknowledgement open for the next model turn. Its execution slice is 190 seconds, within the existing 300-second function limit. Those values are execution windows, not limits on the overall task.

Context preparation, model selection, and model/tool execution publish progress. Quiet operations publish an update about every 15 seconds; an active stream sends keepalive comments every 10 seconds. A disconnected browser recovers from saved events without submitting the task again. Ordinary temporary setup failures can return to the durable queue, while partial answers and uncertain external effects retain their existing reconciliation behavior.

Provider-scoped requests fetch only the selected provider's model catalogue. A catalogue can be reused for 60 seconds within the current execution slice. Each recorded model result includes setup, catalogue, first-token, and total model timing where available.

## Activity interface

The conversation shows the current phase and the latest three factual updates. Tool summaries come from actual tool events and recognized result contracts. Supabase, Vercel, GitHub, Gmail, Stripe, and other supported services use the existing local service icons. Thinking retains its shimmer and reduced-motion alternative.

Progress does not expose private model reasoning. It describes observable work: preparing context, reading records, waiting for a tool, receiving a result, or writing the response. Repeated quiet-operation updates replace their prior entry. Completed tool receipts remain expandable.

An offline computer is identified in the active status. Normal device waits resume automatically and do not display Continue. The device's old waiting update is removed when its matching receipt arrives. Genuine provider or approval decisions keep their existing explicit controls.

The normal composer accepts steering during a run. Stop is available during preflight and execution, and the interface keeps partial output. Streaming text no longer forces an activity/composer rebuild for every token; expanded details and input focus remain stable.

## iPhone and authentication

The web screens coalesce simultaneous authentication refreshes and fence stale responses across account changes. Home keeps its last successful overview during temporary connection errors, reuses a fresh overview for 15 seconds, and always fetches on explicit Refresh. Read deadlines release stalled loading controls and permit a retry; they do not limit Studio task duration.

Native version **1.0.1 (build 2)** paints a dark canvas before remote styles arrive, retains dark native and overscroll backgrounds, and avoids duplicate initial navigation and authentication work. Tabs retain their web views. Foreground lifecycle events share one session check and backgrounding suppresses late activation.

Hosted JavaScript and CSS arrive with the website deployment. Swift changes require an Xcode rebuild and installation over the existing app using the same team and bundle identifier. See [the iPhone installation and update instructions](../ios/README.md).

## Regression coverage and release checks

The tests exercise the real stored run/step/receipt lifecycle in a disposable PostgreSQL-compatible database, with synthetic model and device edges. They cover receipt-to-model continuation without a frontend or cron tick, duplicate acknowledgements, cancellation before a background claim, retention failure, serialized progress writes, noncooperative operations, provider scope, stale streams, normal-composer steering, and offline-device presentation.

Authentication/mobile tests execute the shipping client code and the JavaScript embedded in the Swift document-start script. The mobile rendering runner also executes that actual injection script, including a saved light-theme preference, and fails on page errors, horizontal overflow, or a light native canvas.

Release verification runs the full production build, repository Node tests, account/storefront DOM checks, GitHub database workflows, unsigned iPhone/Simulator compilation, and the native Simulator launch check. Live production model/worker checks are separate from those isolated regressions. Physical iPhone signing, login, and device availability must be observed on the actual device; a successful source ZIP or Simulator build does not prove the installed phone version.
