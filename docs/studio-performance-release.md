# Studio performance release — 2026-11-30

This release reduces application overhead around the selected model. It does not change the model preference, budget, instruction persona, tool capabilities, or external provider behavior. Network latency, provider queues, model generation, database transport and external tool execution still contribute to total elapsed time.

## Runtime changes

- First streamed text paints immediately. Subsequent fragments share the next animation frame; completion flushes the final text immediately. A 16 ms fallback serves environments without animation frames. State receives every fragment immediately, and selection/account/Stop fences discard stale visual work.
- The stream keeps one next read pending before parsing and rendering the previous chunk. Cleanup consumes that read and aborts only its captured controller, so an obsolete stream cannot abort a newer run.
- The composer measures its geometry when text or layout changes, rather than on every quiet progress event. Actual window resizing still forces a measurement.
- Saved-run polling skips identical UI notifications. Older foreground responses cannot overwrite newer streamed events or turn a completed task back into a running task.
- SSE, polling and a Stop response can deliver the same terminal receipt. Its conversation/artifact reconciliation now runs once per attachment to that run. Selecting a thread loads its files once.
- Tool receipts are parsed once per unchanged receipt object. Progress lookup uses indexed step IDs instead of repeatedly scanning the whole step list. Existing progress summaries, provider icons and exceptional-action controls remain available.
- Independent context and tool-definition reads run concurrently. File and connection context reads overlap only after validating project access. Unscoped runs avoid an unused all-projects read. Simultaneous free-analysis delegates share one invocation-scoped free catalogue request; later invocations read the catalogue again.
- Adjacent progress announcements share a durable checkpoint. The events retain their order, the first text remains durable before emission, and each effect retains its lease, cancellation, permission, receipt and spending checks. Tool effects are still sequenced.
- Studio's six existing core style files and eight ordered deferred modules are assembled into two content-hashed files at build time. The deployed page goes from 18 script/stylesheet requests to six, retaining the published brand stylesheet, font preload, metadata and exact cascade/script order. Only content-hashed assets receive immutable browser caching; the HTML revalidates. No new runtime dependency was added.
- Native iOS 1.0.3 (build 4) creates a WebView when its workspace is first opened. Opened workspaces retain their history, forms and drafts. Duplicate activation callbacks and readiness scans are coalesced; real foregrounding still revalidates authentication.
- Home reuses currency/time formatters and retains unchanged rows/totals after each required live read. Account changes clear the prior render state.

## Controlled measurements

Baseline: `31acb83b4ee897c0bfd0ca9f509e9d87ec22e098`. These are operation counts and controlled fixture timings, not physical-phone or production end-to-end speed claims.

| Scenario | Baseline | Updated |
| --- | ---: | ---: |
| Burst of 201 streamed fragments: full Markdown paints | 201 | 2 |
| Twenty unchanged progress events: extra composer measurements | 20 | 0 |
| File-list reloads for one Stop or thread selection | 2 | 1 |
| Ten unchanged saved-run polls: redundant UI notifications | 10 | 0 |
| Twenty repeated summary/detail presentations: JSON parses | 40 | 1 |
| Two-model / one-tool fixture: SQL RPCs | 28 | 25 |
| Same fixture: durable checkpoint writes | 15 | 12 |
| Same fixture: median time to first model dispatch | 324 ms | 238 ms |
| Same fixture: median total execution | 697 ms | 594 ms |
| Context fixture: reads / median duration | 5 / 91 ms | 4 / 61 ms |
| Three simultaneous analysis delegates: catalogue requests | 3 | 1 |
| Home startup + three explicit refreshes: live overview reads | 4 | 4 |
| Same Home fixture: number / time formatter constructions | 17 / 4 | 3 / 1 |
| First native content notification: computed-style reads | 29 | 5 |
| Four later resize/auth cycles: extra style reads / bridge reports | 116 / 4 | 0 / 0 |

The backend benchmark uses disposable PostgreSQL (PGlite), 15 ms simulated transport per RPC, two synthetic 10 ms model turns, and one synthetic tool. Before and after produce the same 11 ordered public events. Its three samples and conditions are retained in [studio-performance-evidence.json](studio-performance-evidence.json). Reproduce with:

```bash
node scripts/benchmark-studio-overhead.cjs 31acb83b4ee897c0bfd0ca9f509e9d87ec22e098
node scripts/benchmark-studio-overhead.cjs
```

The first assembled bundle measured 39,058 bytes gzip for the core styles, compared with 42,287 bytes across the six separate styles. The scripts measured 65,844 bytes gzip, compared with 69,734 bytes separately. The build emits exact current byte counts, hashes, source order and original tags in `public-build/studio-assets-manifest.json`.

## Verification and delivery

Regression tests cover immediate first/final text, pending frame cleanup, duplicate terminal receipts, stale polling, repeated progress, fresh Work preferences, tool permissions, authentication/account changes, durable SQL replay, cancellation and budgets. The asset-build tests execute an authenticated synthetic chat through the actual assembled JavaScript and verify published branding and content-hash changes.

The browser workflow serves the actual production build with isolated synthetic API responses in Chromium and WebKit. The native workflow compiles Debug Simulator and Release iPhone targets, then launches a fresh anonymous Simulator. Its gate requires a visible usable login page, HTTP 200, a live attached WebView, a fresh launch token and exactly one allocated WebView. Neither fixture claims authenticated physical-iPhone acceptance.

### Completed acceptance evidence

| Gate | Evidence | Result |
| --- | --- | --- |
| Repository build, Node suite and database workflows | [Runtime revision 30c644b](https://github.com/dimasergei/PURE/actions/runs/46469739846) | 1,923 tests passed, zero failed, one existing Polygon EVM skip; five separate database workflows passed. |
| Chromium and Linux WebKit, negotiated HTTPS/HTTP2 | [Production-transport verification](https://github.com/dimasergei/PURE/actions/runs/46471636956) | Both mobile dark and desktop light passed first text before completion, visible progress and Supabase icon, complete burst text, same-run composer steering, Stop with retained partial output, layout and request/error gates. Every request negotiated HTTP/2 with ALPN h2. |
| macOS WebKit, HTTP/1.1 | [Mac browser job](https://github.com/dimasergei/PURE/actions/runs/46469739859/job/142028052319) | The same strict mobile and desktop scenarios passed with zero console errors or unexpected request failures. |
| Native app and commerce-screen review | [iOS release gate](https://github.com/dimasergei/PURE/actions/runs/46465215165) | Simulator Debug and iPhone Release builds passed; 17 native gate tests passed; Chromium and WebKit each reviewed 13 scenarios and 58 detailed captures with zero issues. Actual anonymous Simulator launch allocated exactly one WebView and rendered usable login controls. |

The HTTPS verification commit changes only the test transport and workflow. Its product JavaScript and styles match the runtime revision above. The native app source is unchanged from the iOS gate's `737c00d` revision.

The earlier Linux WebKit HTTP/1.1 run remains recorded as a failure. Its server wrote a complete 219-byte event, but the browser delivered 124 bytes and left the next read pending. Both the updated client and the original `31acb83` client reproduced it. Another initial-frame failure delivered only 123 bytes; including HTTP chunk prefixes, both boundaries equal 128 bytes. That is evidence of a delivery problem below the Studio parser, not proof of a particular internal WebKit defect. Bounded read-ahead did not resolve that test failure. macOS WebKit passed the identical HTTP/1.1 scenario, and Linux WebKit passed over HTTPS/HTTP2. Production independently negotiated HTTP/2. The required Linux checks therefore use the production transport, while the default HTTP/1.1 runner remains available to reproduce the issue. No payload padding, artificial keepalives, increased timing thresholds or relaxed UI assertions were used to obtain the passes.

Hosted changes arrive when the updated deployment is loaded. The native allocation/lifecycle changes require installing iOS 1.0.3 (build 4) over the existing phone app once from the updated Xcode project. Subsequent normal use remains independent of the computer.
