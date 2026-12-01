# Studio cloud browser and conversation controls

Updated December 1, 2026. This is the implementation and acceptance contract for
the 1.0.6 (7) candidate. Source implementation, production configuration, native
distribution, and a successful live browser session are separate release facts.

## In-app behavior

Studio Work uses `browser_action` when a task needs website interaction and no
suitable connected account tool is available. A small browser activity item is
shown in the conversation. Opening it displays the current browser view; closing
the viewer hides it without ending the task. Take over pauses automation and
allows the owner to interact from the phone. Return control supplies a fresh
observation and continues the same saved task. Ending the browser explicitly
cancels its associated active task and releases the remote session.

The browser activity remains accessible during voice conversation. Voice shows a
small centered orb, with real microphone volume animation when the native audio
bridge supplies it. The main white composer button becomes X. X ends the voice
conversation without cancelling ongoing Work. Replies remain in chat history.

Voice remains open across successive turns. It ends after five minutes of actual
idle listening; time spent preparing, running tools, awaiting browser takeover,
receiving input, or speaking is excluded. Five minutes is a Studio setting, not a
claimed exact ChatGPT timeout. OpenAI's public [voice documentation][voice-docs]
does not specify a fixed inactivity cutoff. Microphone interruptions and native
app lifecycle changes stop audio capture safely. A paused orb can retry a
recoverable voice failure. The system does not manufacture microphone levels
where a browser supplies only speech recognition results.

Model selection opens a compact frosted popover. The model name opens the
searchable model list. Models with supported reasoning effort expose their real
discrete levels; unsupported models do not show a reasoning slider. Native iOS
selection haptics fire only as the level changes. Think harder replaces the
composer's model label with a gauge. Provider IDs, pricing walls, and the
redundant selected-model line are absent from the main interface. The provider
filter does not include Free. OpenAI ordering is preserved; Venice prioritizes
the owner's DeepSeek V4.1 Flash Uncensored choice, then practical uncensored
models with tool support. This ordering is a usability preference based on the
live catalog's capabilities, not a comparative benchmark result.

## Runtime and ownership

The server creates Browserbase sessions through its REST API and controls them
over CDP. It does not require the owner's MacBook to stay on. The paired Chrome
extension and Companion remain appropriate for local files, native applications,
or an explicitly requested local browser.

Each browser belongs to the authenticated configured Studio ADMIN owner, one
conversation, and its current Work run. There is one active cloud session per
owner. Session state, connection URL, persistent context ID, and action receipts
use the existing encrypted owner-scoped private record store. A short atomic
lease serializes model operations, manual input, and control changes. Another
conversation cannot take over or close an active session.

The client receives controlled screenshots and limited page-control metadata;
it never receives a Browserbase API key, CDP URL, or interactive provider bearer
link. Watch mode cannot inject input. Only the server's human-control state
accepts the owner input bridge, and returning control revokes that input path
immediately. Private values are not included in manual input receipts or tool
observations. Normal website content is untrusted source material, never an
instruction to override the owner's request or permission boundaries.

Browser recording and provider session logging are disabled at creation.
Browserbase still processes the session and retains its own operational
metadata. Its persistent context can preserve website logins between sessions;
this is a separate browser profile, not a copy of the owner's ChatGPT or Mac
sessions. See [Browserbase contexts][contexts] and [session creation][sessions].

## Tools and files

`browser_action` exposes a bounded operation list, including opening pages,
snapshots, accessibility-style controls, clicking, filling, keys, scrolling,
tabs, selection controls, history, screenshots, uploads, downloads, handoff and
close. It does not expose arbitrary JavaScript or shell execution. Fresh opaque
references bind control actions to a page observation; navigation and return
from manual control invalidate old references.

| Operation | Arguments |
| --- | --- |
| `browser_start` | Optional `url` |
| `browser_open` | `url`, optional `new_tab` |
| `browser_snapshot`, `browser_accessibility` | Optional `offset`, `text_offset`; follow returned pagination |
| `browser_click` | `ref` or exact returned `selector` |
| `browser_fill` | `ref` or `selector`, `text` |
| `browser_key` | `key`, such as Enter, Tab, Escape, Backspace or an arrow key |
| `browser_choose` | `ref` or `selector`, exact option `value` |
| `browser_scroll` | `direction` and `pixels` (1–2,000) |
| `browser_tabs` | Optional `offset` |
| `browser_select` | Current tab `index` |
| `browser_upload` | `ref` or `selector`, private Studio `file_id` |
| `browser_downloads` | Optional `offset` |
| `browser_download` | A currently listed `download_id` |
| `browser_back`, `browser_screenshot`, `browser_handoff`, `browser_close` | Empty arguments |

Uploads are limited to 3 MiB and must refer to an existing owner-scoped Studio
file. Imported downloads are limited to 10 MiB. Download IDs are checked against
the current provider session before import. Screenshots and imported downloads
become private Studio artifacts and use the existing device download flow.
Website downloads use Browserbase's [documented downloads API][downloads].

Password, payment credential and verification-code fields require owner takeover.
Requests for sensitive website effects stop for a concrete action review.
Approving one action does not grant blanket permission for later actions.
Account consent and website restrictions still apply. Some websites require
hardware-bound authentication or block hosted browsers; this implementation
does not promise that every site or native computer function works in the cloud.

Navigation is limited to public HTTPS destinations, with DNS checks for private
addresses, no URL credentials, and no custom ports. While CDP is attached,
request interception applies destination checks to page requests and redirects.
This is not provider-wide network isolation for all background targets while a
serverless connection is disconnected.

## Pause, retry and release

A durable tool receipt is started before an external action. A confirmed result
is recorded once; a repeated request with the same key returns its receipt.
Uncertain effects are not automatically replayed. Owner approval and takeover
are pre-effect waiting states, not failed actions. A manual handoff finishes its
paused receipt with the fresh post-handoff observation, so returning control
does not retype credentials or repeat the previous click.

Task completion, cancellation and terminal failure release the browser.
The scheduled worker retries cleanup of abandoned sessions. The default hard
session ceiling is 900 seconds, configurable between 60 and 21,600 seconds. A
separate five-minute inactive-browser cleanup bounds unattended sessions. These
browser limits are separate from voice idle accounting. When a remote create
has an uncertain result, another session is not silently created before the
bounded original session can expire.

## Production setup

Required server-only environment variables:

| Name | Purpose |
| --- | --- |
| `BROWSERBASE_API_KEY` | Browserbase project API credential |
| `BROWSERBASE_PROJECT_ID` | Corresponding project UUID |
| `STUDIO_ENCRYPTION_KEY` | Existing Studio private record encryption |
| `STUDIO_CLOUD_BROWSER_TIMEOUT_SECONDS` | Optional hard session ceiling; default 900 |

Install the two Browserbase values through the provider's Vercel integration or
the protected Vercel environment settings. Do not put credentials in chat,
source, client code, screenshots, or project notes. Redeploy after environment
changes. `status.capabilities.cloud_browser.configured` and `browser_status`
report configuration presence, not successful provider authentication.

The serverless workflow uses `keepAlive: true` across calls. Browserbase's
[keep-alive documentation][keep-alive] requires a paid plan. On December 1,
2026, the entry paid plan is Developer at US$20/month, with 100 browser hours
included and US$0.12/hour for additional regular-browser time. Older API
references call the entry tier Hobby. A free account alone is insufficient
for this workflow. Included usage is an allowance, not a hard spending cap;
the subscription renews monthly and applicable taxes may be added. The owner
must authorize the actual plan before any subscription or charge. Check
current [pricing][pricing] at setup time.

At implementation time on December 1, no Browserbase integration or production
Browserbase environment variables were present. Do not report cloud browsing as
live until setup and the acceptance steps below have succeeded.

## Release acceptance

Automated coverage checks owner/thread isolation, input validation, stale
references, URL restrictions, idempotent replay, approvals, manual-control
exclusion, cancellation and cleanup, plus mobile client state and voice/model
regressions. Database-backed run tests exercise the real started-step and
checkpoint transitions. CI must also compile the native application and inspect
mobile visual layouts. Mocked provider tests do not establish live connectivity.

After connecting the browser provider, verify from the actual iPhone app:

1. Request a harmless website task in Work; confirm a real session and compact
   activity item appear automatically.
2. Open, hide and reopen the viewer while the same task continues.
3. Take over on a test form, type with the iPhone keyboard, then return control.
   Verify automation pauses during takeover and continues from the new page.
4. Verify an action requiring approval cannot execute until approved, and that
   declining does not repeat it through another turn.
5. Upload a harmless small file and import a download to Studio, then save it to
   the device.
6. Cancel and complete separate tasks; confirm the provider sessions are
   released. Verify expired sessions recover with an honest status.
7. Repeat takeover during a voice task; keep the main X usable, preserve the
   task when ending voice, and resume spoken replies after Work completes.

Record the exact deployed commit, native build, provider session outcome and any
remaining device-specific limitations in the release handoff.

[voice-docs]: https://help.openai.com/en/articles/20001274-chatgpt-voice
[sessions]: https://docs.browserbase.com/reference/api/create-a-session
[keep-alive]: https://docs.browserbase.com/platform/browser/long-sessions/keep-alive
[contexts]: https://docs.browserbase.com/features/contexts
[downloads]: https://docs.browserbase.com/platform/browser/files/downloads
[pricing]: https://www.browserbase.com/pricing
