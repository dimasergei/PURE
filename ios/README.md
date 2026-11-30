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

The `Build PURE iOS` workflow compiles an unsigned Simulator app. A successful compile is not an installed or signed iPhone release. Direct-device signing, actual login, order/product updates, a Studio task that continues while the phone is locked, attachment handling and voice input must be verified on the owner's iPhone before calling the app accepted for operations.

## Rebuild

Use the shared `PureStudio` scheme. There are no external native package dependencies or project-generator prerequisites. Minimum deployment target: iOS 17. Building requires an Xcode release with an iOS 17 or later SDK. Use a current Xcode compatible with your phone's iOS version.

Official references: [Xcode device installation](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices), [Shopify mobile app](https://help.shopify.com/en/manual/shopify-admin/shopify-app), [Sidekick in the Shopify app](https://help.shopify.com/en/manual/ai-powered-tools/sidekick/set-up).
