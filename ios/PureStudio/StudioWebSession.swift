import Foundation
import SwiftUI
import WebKit
import SafariServices
import UniformTypeIdentifiers

struct SharedDownload: Identifiable { let id = UUID(); let url: URL }
struct ExternalLink: Identifiable { let id = UUID(); let url: URL }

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
    private var downloadPaths: [ObjectIdentifier: URL] = [:]

    init(path: String) {
        initialURL = URL(string: path, relativeTo: Self.origin)!.absoluteURL
        super.init()
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.processPool = Self.pool
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.applicationNameForUserAgent = "PURE-iOS/1.0"
        let script = """
        (() => {
          if (location.origin !== 'https://getpurelabs.com' || window.top !== window) return;
          document.documentElement.dataset.pureNative = 'ios';
          const style = document.createElement('link'); style.rel = 'stylesheet'; style.href = '/admin-mobile-app.css';
          (document.head || document.documentElement).appendChild(style);
          window.addEventListener('pure-admin-auth-change', event => {
            const data = event.detail || {};
            window.webkit.messageHandlers.pureApp.postMessage({type:'identity',authenticated:data.authenticated===true,username:data.username||'',role:data.role||'',workspaces:Array.isArray(data.workspaces)?data.workspaces:[]});
          });
        })();
        """
        configuration.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        configuration.userContentController.add(self, name: "pureApp")
        webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self; webView.uiDelegate = self
        webView.isOpaque = false; webView.backgroundColor = UIColor(white: 0.035, alpha: 1)
        webView.scrollView.backgroundColor = webView.backgroundColor
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.allowsBackForwardNavigationGestures = true
    }

    func open(_ url: URL) {
        guard Self.trusted(url) else { return }
        if webView.url != url { webView.load(URLRequest(url: url)) }
        else { foreground() }
    }
    static func trusted(_ url: URL) -> Bool { url.scheme == "https" && url.host == "getpurelabs.com" && (url.port == nil || url.port == 443) && url.user == nil && url.password == nil }
    func retry() { errorMessage = nil; if webView.url == nil { webView.load(URLRequest(url: initialURL)) } else { webView.reload() } }
    func back() { if webView.canGoBack { webView.goBack() } }
    func foreground() {
        if webView.url == nil { webView.load(URLRequest(url: initialURL)); return }
        guard loaded else { return }
        webView.setAllMediaPlaybackSuspended(false, completionHandler: nil)
        refreshIdentity()
        webView.evaluateJavaScript("window.dispatchEvent(new Event('pure-studio-foreground'))", completionHandler: nil)
    }
    func refreshIdentity() { guard loaded else { return }; webView.evaluateJavaScript("window.PureAdminAuth?.refresh().catch(() => {})", completionHandler: nil) }
    func background() {
        webView.evaluateJavaScript("window.dispatchEvent(new Event('pure-studio-background')); window.speechSynthesis?.cancel()", completionHandler: nil)
        webView.setAllMediaPlaybackSuspended(true, completionHandler: nil)
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.protocol == "https", message.frameInfo.securityOrigin.host == "getpurelabs.com", let body = message.body as? [String: Any], body["type"] as? String == "identity" else { return }
        onIdentity?(body["authenticated"] as? Bool == true, body["username"] as? String ?? "", body["role"] as? String ?? "", body["workspaces"] as? [String] ?? [])
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { decisionHandler(.cancel); return }
        if navigationAction.shouldPerformDownload { decisionHandler(.download); return }
        if url.scheme == "blob" && Self.trusted(webView.url ?? initialURL) { decisionHandler(.allow); return }
        if Self.trusted(url) {
            if navigationAction.targetFrame?.isMainFrame != false && onNavigation?(url) == true { decisionHandler(.cancel); return }
            decisionHandler(.allow); return
        }
        if navigationAction.navigationType == .linkActivated, ["https", "http"].contains(url.scheme ?? "") { externalLink = ExternalLink(url: url) }
        decisionHandler(.cancel)
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if !navigationResponse.canShowMIMEType || (navigationResponse.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition")?.lowercased().contains("attachment") == true { decisionHandler(.download) }
        else { decisionHandler(.allow) }
    }
    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) { loading = true; errorMessage = nil }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { loading = false; loaded = true; canGoBack = webView.canGoBack; webView.setAllMediaPlaybackSuspended(false, completionHandler: nil); foreground() }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { failed(error) }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failed(error) }
    private func failed(_ error: Error) { if (error as NSError).code == NSURLErrorCancelled { return }; loading = false; errorMessage = "PURE could not connect. Check your internet connection, then try again." }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { loaded = false; webView.reload() }
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let url = navigationAction.request.url else { return nil }
        if Self.trusted(url) { if onNavigation?(url) != true { webView.load(navigationAction.request) } }
        else if ["https", "http"].contains(url.scheme ?? "") { externalLink = ExternalLink(url: url) }
        return nil
    }
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(origin.protocol == "https" && origin.host == "getpurelabs.com" && frame.isMainFrame ? .prompt : .deny)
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
                StudioWebView(session: session)
                if session.loading { ProgressView().tint(.white).padding(12).background(.ultraThinMaterial, in: Capsule()).padding(.top, 8).accessibilityLabel("Loading workspace") }
                if let error = session.errorMessage {
                    VStack(spacing: 18) {
                        Image(systemName: "wifi.exclamationmark").font(.system(size: 30))
                        Text(error).font(.system(size: 16)).multilineTextAlignment(.center)
                        Button("Try again") { session.retry() }.buttonStyle(.borderedProminent).tint(.white).foregroundStyle(.black)
                    }.padding(28).frame(maxWidth: .infinity, maxHeight: .infinity).background(Color(white: 0.035))
                }
            }
        }.background(Color(white: 0.035)).tint(.white)
        .sheet(item: $session.download) { item in ShareFile(url: item.url) }
        .sheet(item: $session.externalLink) { item in LinkedPage(url: item.url) }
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
