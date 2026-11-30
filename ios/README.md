# PURE for iPhone

An installed private iPhone app with native Home, Orders, Products and Menu navigation, PURE branding, and a retained Studio assistant panel. Existing business screens and authorization use the live PURE backend. There is no public sign-up or embedded credential. It is not a Safari shortcut.

## Install on your iPhone

1. Open `PureStudio.xcodeproj` in Xcode on your Mac.
2. In **Xcode → Settings → Accounts**, sign in with your existing Apple Developer account. Select the **PureStudio** target, open **Signing & Capabilities**, leave automatic signing enabled, and select your team. The suggested bundle ID is `com.getpurelabs.Pure`; change it only if your account already uses it for another app.
3. Connect your iPhone, trust the Mac if prompted, select the iPhone as the run destination and press **Run**. Enable Developer Mode on the phone if Xcode requests it. Sign in to PURE with your existing admin username and password.

TestFlight is not required for direct Xcode installation. No signing key, Apple password, provider key or admin password belongs in this repository.

## What is included

- Native navigation with persistent signed-in web sessions shared across operational screens.
- Live Home order counts, paid order value separated by currency, date ranges and recent orders.
- Existing Orders, Inventory and Marketing workflows and team permissions.
- Studio available as a compact or expanded assistant panel; closing the panel preserves its conversation. Work execution belongs to the backend and paired Mac, not the phone process.
- Native file sharing for downloads, normal iOS attachment pickers, error recovery and foreground event refresh.

The native app hosts existing authenticated PURE screen implementations. It follows Shopify's navigation pattern; it does not implement every Shopify service or use Shopify's proprietary code. Studio's existing voice support remains dependent on WebKit capabilities; iPhone keyboard dictation is available. No new push notification or native speech service is claimed in this release.

## Verification and release status

The `Build PURE iOS` workflow compiles unsigned Simulator and iPhone release builds and installs/launches the Simulator app. Its screen review uses synthetic records. The native check uses no credentials and requires an attached, visible WebView with a rendered, usable anonymous login form, a fresh launch token, HTTP 200, and exactly one allocated WebView; an alive process alone cannot pass. It retains later screenshots and fixed readiness/geometry diagnostics for stalled loads. Those diagnostics exist only in Debug builds when the launch explicitly sets `PURE_NATIVE_SMOKE=1`; they contain no form values, page text, identities or credentials. Direct-device signing, actual login, order/product updates, a Studio task that continues while the phone is locked, attachment handling and voice input must be verified on the owner's iPhone before calling the app accepted for operations.

## Updating an installed app

Version **1.0.3 (build 4)** creates a WebView only when its workspace first opens, even when SwiftUI evaluates the other tab bodies. Opened tabs and Studio retain their existing WebViews, navigation history and drafts. Overlapping tab/view activation callbacks share one real activation; returning from the background or an external page still validates the session. Readiness checks stop after the current document has visibly rendered, and keyboard/layout resizing no longer repeatedly scans an already-ready document.

It retains version 1.0.2's explicit workspace sizing and visible loading indicator until actual page content is ready. A load that has not produced visible content within 30 seconds shows a recoverable **Try again** screen. Readiness callbacks and timers are fenced to their navigation so an old page cannot clear a new page's loading state. The signed-out login hides the tab bar. Debug smoke diagnostics additionally report WebView allocations and bounded readiness-check counts; production checks still validate actual content and do not depend on the diagnostic probe.

It retains version 1.0.1's dark canvas before web styles load, deduplicated startup navigation, and one session check when a workspace returns to the foreground. A failed session refresh releases its waiting state so the next activation can retry. Retained workspaces remain in memory when switching tabs; reactivation refreshes their data instead of reloading the page.

Changes to Studio and the hosted mobile screens are delivered by the website. Native changes in `PureApp.swift` or `StudioWebSession.swift` require building this updated project in Xcode and running it on the same iPhone using the existing team and bundle identifier. Install it over the existing app to preserve its stored website session; deleting the app is unnecessary.

The Home screen keeps the last successful overview visible during refresh and connection errors. Returning within 15 seconds reuses that overview; **Refresh** always requests current data. A request that takes more than 20 seconds ends with a retry message instead of leaving the controls permanently disabled. These overview limits affect a read request only; they do not impose a time limit on Studio work.

The hosted Home screen reuses currency/time formatters and preserves unchanged rows after a successful live read. It still reads current data for every explicit refresh, updates changed values, and clears all rendered account data on logout or account switch. This hosted optimization does not require reinstalling the native app; the native allocation and lifecycle changes above require one Xcode update.

## Rebuild

Use the shared `PureStudio` scheme. There are no external native package dependencies or project-generator prerequisites. Minimum deployment target: iOS 17. Building requires an Xcode release with an iOS 17 or later SDK. Use a current Xcode compatible with your phone's iOS version.

Official references: [Xcode device installation](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices), [Shopify mobile app](https://help.shopify.com/en/manual/shopify-admin/shopify-app), [Sidekick in the Shopify app](https://help.shopify.com/en/manual/ai-powered-tools/sidekick/set-up).
