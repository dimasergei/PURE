import Foundation
import SwiftUI
import WebKit
import SafariServices
import UniformTypeIdentifiers

struct SharedDownload: Identifiable { let id = UUID(); let url: URL }
struct ExternalLink: Identifiable { let id = UUID(); let url: URL }

@MainActor private final class JavaScriptReply<Value> {
    private var completion: ((Value) -> Void)?
    init(_ completion: @escaping (Value) -> Void) { self.completion = completion }
    func finish(_ value: Value) { let callback = completion; completion = nil; callback?(value) }
}

@MainActor private final class BusinessReportRenderer: UIPrintPageRenderer {
    override var paperRect: CGRect { CGRect(x: 0, y: 0, width: 612, height: 792) }
    override var printableRect: CGRect { paperRect.insetBy(dx: 36, dy: 36) }
}

@MainActor final class StudioWebSession: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKDownloadDelegate {
    static let origin = URL(string: "https://getpurelabs.com")!
    private static let pool = WKProcessPool()
    @Published var loading = true
    @Published var errorMessage: String?
    @Published var download: SharedDownload?
    @Published var externalLink: ExternalLink?
    @Published var canGoBack = false
    var onNavigation: ((URL) -> Bool)?
    var onIdentity: ((Bool, String, String, [String]) -> Void)?
    private(set) var webView: WKWebView!
    private let initialURL: URL
    private var loaded = false
    private var requestedURL: URL?
    private var isForeground = false
    private var contentDeadline: DispatchWorkItem?
    private var navigationStartedAt = Date()
    private var navigationStage = "idle"
    private var navigationGeneration = 0
    private var responseStatus: Int?
    #if DEBUG
    private var smokeProbe: DispatchWorkItem?
    private var smokeSamples = 0
    private var smokeEvents: [[String: Any]] = []
    private var smokePage: [String: Any] = [:]
    #endif
    private var downloadPaths: [ObjectIdentifier: URL] = [:]
    private weak var dialogController: UIAlertController?
    private var cancelDialog: (() -> Void)?

    init(path: String) {
        initialURL = URL(string: path, relativeTo: Self.origin)!.absoluteURL
        super.init()
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.processPool = Self.pool
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.applicationNameForUserAgent = "PURE-iOS/1.0.2"
        let script = """
        (() => {
          if (location.origin !== 'https://getpurelabs.com' || window.top !== window) return;
          let foreground = true, refreshing = null, paintQueued = false;
          const bounds = element => {
            const box = element?.getBoundingClientRect();
            return {x:Math.round(box?.x||0),y:Math.round(box?.y||0),width:Math.round(box?.width||0),height:Math.round(box?.height||0)};
          };
          const visible = element => {
            if (!element || element.hidden) return false;
            for (let node = element; node; node = node.parentElement) {
              const style = getComputedStyle(node);
              if (node.hidden || style.display === 'none' || ['hidden','collapse'].includes(style.visibility) || style.opacity === '0') return false;
            }
            const box = bounds(element);
            return box.width > 0 && box.height > 0 && box.x < innerWidth && box.y < innerHeight && box.x + box.width > 0 && box.y + box.height > 0;
          };
          const pageState = () => {
            const login = document.getElementById('pm-login'), form = document.getElementById('pm-login-form');
            const username = form?.querySelector('[data-admin-username]'), password = form?.querySelector('[data-admin-password]'), submit = form?.querySelector('[type="submit"]');
            const loginVisible = visible(login) && visible(username) && visible(password) && visible(submit);
            return {path:location.pathname,readyState:document.readyState,viewport:{width:innerWidth,height:innerHeight},
              contentVisible:Array.from(document.querySelectorAll('h1,h2,form,button,input,[role="main"]')).some(visible),
              loginVisible,loginReady:loginVisible && Boolean(window.PureAdminAuth) && window.PureAdminAuth.authenticated === false && !username.disabled && !password.disabled && !submit.disabled,
              loginBounds:bounds(login),usernameBounds:bounds(username),passwordBounds:bounds(password),submitBounds:bounds(submit)};
          };
          const reportContent = () => {
            const state = pageState();
            if (state.contentVisible) window.webkit.messageHandlers.pureApp.postMessage({type:'content-ready',path:state.path});
          };
          const afterPaint = () => {
            if (paintQueued) return;
            paintQueued = true;
            const frame = callback => window.requestAnimationFrame ? window.requestAnimationFrame(callback) : setTimeout(callback, 0);
            frame(() => frame(() => { paintQueued = false; reportContent(); }));
          };
          window.PureNativeLifecycle = Object.freeze({
            pageState,
            foreground() {
              foreground = true;
              if (refreshing) return;
              let timer;
              const check = Promise.resolve().then(() => window.PureAdminAuth?.refresh());
              const timeout = new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error('Session refresh timed out.')), 15000); });
              refreshing = Promise.race([check, timeout]).then(() => {
                if (foreground) window.dispatchEvent(new CustomEvent('pure-studio-foreground', {detail:{authChecked:true}}));
              }).catch(() => {
                if (foreground) window.dispatchEvent(new CustomEvent('pure-studio-foreground', {detail:{authChecked:true,authRefreshFailed:true}}));
              }).finally(() => { clearTimeout(timer); refreshing = null; });
            },
            background() {
              foreground = false;
              window.dispatchEvent(new Event('pure-studio-background'));
              window.speechSynthesis?.cancel();
            }
          });
          window.addEventListener('pure-admin-auth-change', event => {
            const data = event.detail || {};
            window.webkit.messageHandlers.pureApp.postMessage({type:'identity',authenticated:data.authenticated===true,username:data.username||'',role:data.role||'',workspaces:Array.isArray(data.workspaces)?data.workspaces:[]});
            afterPaint();
          });
          if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', afterPaint, {once:true});
          else afterPaint();
          window.addEventListener('load', afterPaint, {once:true});
          window.addEventListener('resize', afterPaint);
          window.visualViewport?.addEventListener('resize', afterPaint);
          const prepare = () => {
            if (!document.documentElement) return false;
            document.documentElement.dataset.pureNative = 'ios';
            const parent = document.head || document.documentElement;
            // Paint the native dark canvas before any remote stylesheet arrives.
            if (!document.getElementById('pure-native-canvas')) {
              const canvas = document.createElement('style'); canvas.id = 'pure-native-canvas';
              canvas.textContent = 'html[data-pure-native="ios"],html[data-pure-native="ios"] body{background:#080808!important;color:#f7f7f7!important;color-scheme:dark!important}';
              parent.appendChild(canvas);
            }
            if (!document.getElementById('pure-native-style')) {
              const style = document.createElement('link'); style.id = 'pure-native-style'; style.rel = 'stylesheet'; style.href = '/admin-mobile-app.css';
              parent.appendChild(style);
            }
            return true;
          };
          if (!prepare()) {
            const observer = new MutationObserver(() => { if (prepare()) observer.disconnect(); });
            observer.observe(document, {childList:true});
          }
        })();
        """
        configuration.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        configuration.userContentController.add(self, name: "pureApp")
        webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self; webView.uiDelegate = self
        webView.isOpaque = false; webView.backgroundColor = UIColor(white: 0.035, alpha: 1)
        webView.overrideUserInterfaceStyle = .dark
        webView.underPageBackgroundColor = UIColor(white: 0.035, alpha: 1)
        webView.scrollView.backgroundColor = webView.backgroundColor
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.allowsBackForwardNavigationGestures = true
    }

    func open(_ url: URL) {
        guard Self.trusted(url) else { return }
        if webView.url != url && requestedURL != url { load(url) }
        else { foreground() }
    }
    private func load(_ url: URL) {
        requestedURL = url; beginContentLoad()
        webView.load(URLRequest(url: url))
    }
    private func beginContentLoad() {
        navigationGeneration += 1; navigationStartedAt = Date(); navigationStage = "starting"; responseStatus = nil
        #if DEBUG
        smokePage = [:]
        #endif
        loaded = false; loading = true; errorMessage = nil
        armContentDeadline(); recordSmoke("start"); scheduleSmokeProbe()
    }
    private func armContentDeadline() {
        contentDeadline?.cancel()
        let generation = navigationGeneration
        let deadline = DispatchWorkItem { [weak self] in
            guard let self, self.navigationGeneration == generation, self.loading else { return }
            self.loading = false; self.navigationStage = "timed_out"
            self.errorMessage = "Your workspace is taking longer to load. Check your connection and try again."
            self.recordSmoke("content-timeout")
        }
        contentDeadline = deadline
        DispatchQueue.main.asyncAfter(deadline: .now() + 30, execute: deadline)
    }
    private func inspectContent() {
        guard ["committed", "finished", "timed_out"].contains(navigationStage) else { return }
        let generation = navigationGeneration
        webView.evaluateJavaScript("window.PureNativeLifecycle?.pageState()") { [weak self] result, error in
            guard let self, generation == self.navigationGeneration else { return }
            let state = result as? [String: Any]
            if state?["contentVisible"] as? Bool == true, state?["path"] as? String == self.requestedURL?.path,
               state?["path"] as? String == self.webView.url?.path {
                self.contentDeadline?.cancel(); self.contentDeadline = nil; self.loading = false; self.errorMessage = nil
            }
            self.recordSmoke("content-inspection", page: state, errorCode: (error as NSError?)?.code)
        }
    }
    private func recordSmoke(_ event: String, page: [String: Any]? = nil, errorCode: Int? = nil) {
        #if DEBUG
        guard initialURL.path == "/admin-mobile-home.html", ProcessInfo.processInfo.environment["PURE_NATIVE_SMOKE"] == "1" else { return }
        // Only fixed booleans, geometry and lifecycle metadata leave the app.
        // Never persist page text, form values, account identity or URL queries.
        if let page {
            for key in ["contentVisible", "loginVisible", "loginReady"] { if let value = page[key] as? Bool { smokePage[key] = value } }
            if let value = page["readyState"] as? String, ["loading", "interactive", "complete"].contains(value) { smokePage["readyState"] = value }
            for key in ["viewport", "loginBounds", "usernameBounds", "passwordBounds", "submitBounds"] {
                if let rectangle = page[key] as? [String: Any] {
                    var safe: [String: Double] = [:]
                    for coordinate in ["x", "y", "width", "height"] {
                        if let value = rectangle[coordinate] as? NSNumber, value.doubleValue.isFinite { safe[coordinate] = max(-50000, min(50000, value.doubleValue)) }
                    }
                    smokePage[key] = safe
                }
            }
        }
        let visible = !webView.isHidden && webView.alpha > 0 && webView.bounds.width > 1 && webView.bounds.height > 1 &&
            (webView.window.map { webView.convert(webView.bounds, to: $0).intersects($0.bounds) } ?? false)
        let elapsed = Date().timeIntervalSince(navigationStartedAt)
        smokeEvents.append(["event": event, "stage": navigationStage, "elapsed": elapsed])
        smokeEvents = Array(smokeEvents.suffix(30))
        var payload: [String: Any] = ["stage": navigationStage, "elapsed": elapsed, "navigation": navigationGeneration,
            "loading": loading, "hasError": errorMessage != nil, "atHome": webView.url?.path == "/admin-mobile-home.html",
            "windowAttached": webView.window != nil, "nativeVisible": visible,
            "nativeBounds": ["width": Double(webView.bounds.width), "height": Double(webView.bounds.height)],
            "page": smokePage, "events": smokeEvents]
        if let launchID = ProcessInfo.processInfo.environment["PURE_NATIVE_SMOKE_LAUNCH_ID"], launchID.count == 32,
           launchID.allSatisfy({ "0123456789abcdef".contains($0) }) { payload["launchId"] = launchID }
        if let responseStatus { payload["httpStatus"] = responseStatus }
        if let errorCode { payload["errorCode"] = errorCode }
        if let directory = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first,
           let data = try? JSONSerialization.data(withJSONObject: payload, options: [.sortedKeys]) {
            try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            try? data.write(to: directory.appendingPathComponent("pure-native-smoke.json"), options: .atomic)
        }
        #endif
    }
    private func scheduleSmokeProbe() {
        #if DEBUG
        guard initialURL.path == "/admin-mobile-home.html", ProcessInfo.processInfo.environment["PURE_NATIVE_SMOKE"] == "1", smokeProbe == nil, smokeSamples < 90 else { return }
        let probe = DispatchWorkItem { [weak self] in
            guard let self else { return }
            self.smokeProbe = nil; self.smokeSamples += 1
            let generation = self.navigationGeneration
            self.recordSmoke("probe")
            // Observation only: Debug must not repair a loader that Release
            // would leave pending. Production readiness uses page events.
            self.webView.evaluateJavaScript("window.PureNativeLifecycle?.pageState()") { [weak self] result, error in
                guard let self, generation == self.navigationGeneration else { return }
                self.recordSmoke("probe-content", page: result as? [String: Any], errorCode: (error as NSError?)?.code)
            }
            self.scheduleSmokeProbe()
        }
        smokeProbe = probe
        DispatchQueue.main.asyncAfter(deadline: .now() + 1, execute: probe)
        #endif
    }
    static func trusted(_ url: URL) -> Bool { url.scheme == "https" && url.host == "getpurelabs.com" && (url.port == nil || url.port == 443) && url.user == nil && url.password == nil }
    func retry() { load(requestedURL ?? webView.url ?? initialURL) }
    func back() { if webView.canGoBack { webView.goBack() } }
    func foreground() {
        isForeground = true
        // scenePhase and tab activation can arrive before WKWebView.url exists.
        if requestedURL == nil { load(webView.url ?? initialURL); return }
        if loading { armContentDeadline() }
        inspectContent()
        guard loaded else { return }
        webView.setAllMediaPlaybackSuspended(false, completionHandler: nil)
        webView.evaluateJavaScript("window.PureNativeLifecycle?.foreground()", completionHandler: nil)
    }
    func refreshIdentity() { guard loaded else { return }; webView.evaluateJavaScript("window.PureAdminAuth?.refresh().catch(() => {})", completionHandler: nil) }
    func background() {
        isForeground = false
        contentDeadline?.cancel(); contentDeadline = nil
        dismissDialog()
        if loaded { webView.evaluateJavaScript("window.PureNativeLifecycle?.background()", completionHandler: nil) }
        webView.setAllMediaPlaybackSuspended(true, completionHandler: nil)
        webView.setMicrophoneCaptureState(.none, completionHandler: nil)
        webView.setCameraCaptureState(.none, completionHandler: nil)
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.protocol == "https", message.frameInfo.securityOrigin.host == "getpurelabs.com", [0, 443].contains(message.frameInfo.securityOrigin.port), let body = message.body as? [String: Any] else { return }
        if body["type"] as? String == "identity" {
            onIdentity?(body["authenticated"] as? Bool == true, body["username"] as? String ?? "", body["role"] as? String ?? "", body["workspaces"] as? [String] ?? [])
        } else if body["type"] as? String == "content-ready", body["path"] as? String == requestedURL?.path {
            // Inspect the current document; an old document's delayed message
            // must never clear a newer navigation's loading state.
            inspectContent()
        } else if body["type"] as? String == "report", let html = body["html"] as? String, !html.isEmpty {
            shareReport(html)
        }
    }
    private func shareReport(_ html: String) {
        do {
            let renderer = BusinessReportRenderer()
            renderer.addPrintFormatter(UIMarkupTextPrintFormatter(markupText: html), startingAtPageAt: 0)
            let count = renderer.numberOfPages
            guard count > 0 else { throw NSError(domain: "PURE.Report", code: 1) }
            renderer.prepare(forDrawingPages: NSRange(location: 0, length: count))
            let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            let url = directory.appendingPathComponent("PURE-fulfillment-report.pdf")
            try UIGraphicsPDFRenderer(bounds: renderer.paperRect).writePDF(to: url) { context in
                for page in 0..<count { context.beginPage(); renderer.drawPage(at: page, in: context.pdfContextBounds) }
            }
            download = SharedDownload(url: url)
            webView.evaluateJavaScript("window.dispatchEvent(new CustomEvent('pure-native-report', {detail:{ok:true}}))", completionHandler: nil)
        } catch {
            webView.evaluateJavaScript("window.dispatchEvent(new CustomEvent('pure-native-report', {detail:{ok:false}}))", completionHandler: nil)
        }
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { decisionHandler(.cancel); return }
        if navigationAction.shouldPerformDownload { decisionHandler(.download); return }
        if url.scheme == "blob" && Self.trusted(webView.url ?? initialURL) { decisionHandler(.allow); return }
        if Self.trusted(url) {
            if navigationAction.targetFrame?.isMainFrame != false && onNavigation?(url) == true { decisionHandler(.cancel); return }
            if navigationAction.targetFrame?.isMainFrame != false { requestedURL = url }
            decisionHandler(.allow); return
        }
        if navigationAction.targetFrame?.isMainFrame != false, ["https", "http"].contains(url.scheme ?? ""), Self.trusted(webView.url ?? initialURL) { externalLink = ExternalLink(url: url) }
        decisionHandler(.cancel)
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if navigationResponse.isForMainFrame { responseStatus = (navigationResponse.response as? HTTPURLResponse)?.statusCode; recordSmoke("response") }
        if !navigationResponse.canShowMIMEType || (navigationResponse.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition")?.lowercased().contains("attachment") == true { decisionHandler(.download) }
        else { decisionHandler(.allow) }
    }
    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) { dismissDialog(); beginContentLoad() }
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { navigationStage = "committed"; inspectContent(); recordSmoke("commit") }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loaded = true; requestedURL = webView.url; canGoBack = webView.canGoBack; navigationStage = "finished"
        inspectContent(); recordSmoke("finish")
        // The page already performs its own first authentication and data load.
        // Re-running foreground here used to duplicate both requests on launch.
        webView.setAllMediaPlaybackSuspended(!isForeground, completionHandler: nil)
        if !isForeground { webView.evaluateJavaScript("window.PureNativeLifecycle?.background()", completionHandler: nil) }
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { failed(error) }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failed(error) }
    private func failed(_ error: Error) {
        if (error as NSError).code == NSURLErrorCancelled { return }
        contentDeadline?.cancel(); contentDeadline = nil; loading = false; navigationStage = "failed"
        errorMessage = "PURE could not connect. Check your internet connection, then try again."
        recordSmoke("navigation-failed", errorCode: (error as NSError).code)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        let restoreURL = webView.url ?? requestedURL ?? initialURL
        loaded = false; requestedURL = nil
        if isForeground { load(restoreURL) }
    }
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let url = navigationAction.request.url else { return nil }
        if Self.trusted(url) { if onNavigation?(url) != true { webView.load(navigationAction.request) } }
        else if ["https", "http"].contains(url.scheme ?? "") { externalLink = ExternalLink(url: url) }
        return nil
    }
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(origin.protocol == "https" && origin.host == "getpurelabs.com" && frame.isMainFrame ? .prompt : .deny)
    }
    private func presentDialog(_ alert: UIAlertController, frame: WKFrameInfo, cancel: @escaping () -> Void) -> Bool {
        guard frame.isMainFrame, frame.securityOrigin.protocol == "https", frame.securityOrigin.host == "getpurelabs.com",
              UIApplication.shared.applicationState == .active, cancelDialog == nil,
              var presenter = webView.window?.rootViewController else { return false }
        while let presented = presenter.presentedViewController { presenter = presented }
        guard !presenter.isBeingDismissed, !(presenter is UIAlertController) else { return false }
        cancelDialog = cancel; dialogController = alert
        presenter.present(alert, animated: true)
        return true
    }
    private func finishDialog() { cancelDialog = nil; dialogController = nil }
    private func dismissDialog() {
        let cancel = cancelDialog; cancelDialog = nil
        dialogController?.dismiss(animated: false); dialogController = nil
        cancel?()
    }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let reply = JavaScriptReply<Void> { _ in completionHandler() }
        let alert = UIAlertController(title: "PURE", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { [weak self] _ in self?.finishDialog(); reply.finish(()) })
        if !presentDialog(alert, frame: frame, cancel: { reply.finish(()) }) { reply.finish(()) }
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let reply = JavaScriptReply(completionHandler)
        let alert = UIAlertController(title: "PURE", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { [weak self] _ in self?.finishDialog(); reply.finish(false) })
        alert.addAction(UIAlertAction(title: "Confirm", style: .default) { [weak self] _ in self?.finishDialog(); reply.finish(true) })
        if !presentDialog(alert, frame: frame, cancel: { reply.finish(false) }) { reply.finish(false) }
    }
    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let reply = JavaScriptReply(completionHandler)
        let alert = UIAlertController(title: "PURE", message: prompt, preferredStyle: .alert)
        alert.addTextField { $0.text = defaultText; $0.autocapitalizationType = .none }
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { [weak self] _ in self?.finishDialog(); reply.finish(nil) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { [weak self, weak alert] _ in self?.finishDialog(); reply.finish(alert?.textFields?.first?.text ?? "") })
        if !presentDialog(alert, frame: frame, cancel: { reply.finish(nil) }) { reply.finish(nil) }
    }
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        do {
            let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            let safeName = URL(fileURLWithPath: suggestedFilename).lastPathComponent
            let target = directory.appendingPathComponent(safeName.isEmpty ? "PURE-document" : safeName)
            downloadPaths[ObjectIdentifier(download)] = target; completionHandler(target)
        } catch { completionHandler(nil); errorMessage = "The file could not be saved. Please try again." }
    }
    func downloadDidFinish(_ download: WKDownload) { if let url = downloadPaths.removeValue(forKey: ObjectIdentifier(download)) { self.download = SharedDownload(url: url) } }
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) { downloadPaths.removeValue(forKey: ObjectIdentifier(download)); errorMessage = "The download did not finish. Please try again." }
}

struct StudioWebView: UIViewRepresentable {
    let session: StudioWebSession
    func makeUIView(context: Context) -> WKWebView { session.webView }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

struct StudioPage: View {
    @ObservedObject var session: StudioWebSession
    var body: some View {
        VStack(spacing: 0) {
            if session.canGoBack {
                HStack { Button { session.back() } label: { Label("Back", systemImage: "chevron.left") }; Spacer() }.font(.system(size: 15)).padding(.horizontal, 16).padding(.vertical, 8)
            }
            ZStack(alignment: .top) {
                StudioWebView(session: session).frame(maxWidth: .infinity, maxHeight: .infinity)
                if session.loading {
                    HStack(spacing: 10) { ProgressView().tint(.white); Text("Loading workspace…").font(.system(size: 14)) }
                        .foregroundStyle(.white).padding(12).background(.ultraThinMaterial, in: Capsule()).padding(.top, 8)
                        .accessibilityElement(children: .combine)
                }
                if let error = session.errorMessage {
                    VStack(spacing: 18) {
                        Image(systemName: "wifi.exclamationmark").font(.system(size: 30))
                        Text(error).font(.system(size: 16)).multilineTextAlignment(.center)
                        Button("Try again") { session.retry() }.buttonStyle(.borderedProminent).tint(.white).foregroundStyle(.black)
                    }.padding(28).frame(maxWidth: .infinity, maxHeight: .infinity).background(Color(white: 0.035))
                }
            }.frame(maxWidth: .infinity, maxHeight: .infinity)
        }.frame(maxWidth: .infinity, maxHeight: .infinity).background(Color(white: 0.035)).tint(.white)
        .onAppear { session.foreground() }
        .sheet(item: $session.download) { item in ShareFile(url: item.url) }
        .sheet(item: $session.externalLink, onDismiss: { session.foreground() }) { item in LinkedPage(url: item.url) }
    }
}

struct ShareFile: UIViewControllerRepresentable {
    let url: URL
    func makeUIViewController(context: Context) -> UIActivityViewController { UIActivityViewController(activityItems: [url], applicationActivities: nil) }
    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}
struct LinkedPage: UIViewControllerRepresentable {
    let url: URL
    func makeUIViewController(context: Context) -> SFSafariViewController { let controller = SFSafariViewController(url: url); controller.preferredControlTintColor = .white; controller.preferredBarTintColor = .black; return controller }
    func updateUIViewController(_ controller: SFSafariViewController, context: Context) {}
}
