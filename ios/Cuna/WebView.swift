import Network
import SafariServices
import SwiftUI
import UIKit
import WebKit

/// Puts the one web view on screen. The web view itself is owned by
/// WebController, so SwiftUI never throws it away and rebuilds it.
struct WebView: UIViewRepresentable {
    let controller: WebController

    func makeUIView(context: Context) -> WKWebView { controller.webView }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

/// Owns the web view and answers its questions: where may this link go, what
/// happens when the page cannot load, what a page message means.
@MainActor
final class WebController: NSObject, ObservableObject {
    @Published private(set) var problem: LoadProblem?
    @Published private(set) var isRetrying = false
    @Published private(set) var hasLoadedOnce = false
    @Published private(set) var canGoBack = false
    @Published private(set) var canGoForward = false
    @Published private(set) var currentURL: URL?
    /// Set by the page through the bridge. nil means "use the app's own rule".
    @Published private(set) var pageShareButtonChoice: Bool?

    let webView: WKWebView

    private let internalHosts = AppConfig.internalHosts
    /// The page we last tried to show. "Try again" loads this one.
    private var wantedURL = AppConfig.startURL
    private var observations: [NSKeyValueObservation] = []
    private let pathMonitor = NWPathMonitor()
    private var isOnline = true

    var showsShareButton: Bool {
        guard hasLoadedOnce, problem == nil else { return false }
        if let choice = pageShareButtonChoice { return choice && shareURL != nil }
        return LinkPolicy.showsShareButton(for: currentURL, prefixes: AppConfig.sharePathPrefixes,
                                           internalHosts: internalHosts)
    }

    private var shareURL: URL? {
        LinkPolicy.shareURL(for: currentURL, internalHosts: internalHosts)
    }

    override init() {
        let configuration = WKWebViewConfiguration()
        // The default store is the persistent one: cookies, localStorage and
        // IndexedDB stay on the phone between launches, so sign-in sticks.
        configuration.websiteDataStore = .default()
        // "Mobile/15E148" is what WKWebView puts here by default. Keeping it
        // means the user agent is the normal one plus our suffix.
        configuration.applicationNameForUserAgent = "Mobile/15E148 \(AppConfig.userAgentSuffix)"
        configuration.allowsInlineMediaPlayback = true
        // Lets window.open() that runs after an await (for example opening a
        // signed document link) reach createWebViewWith below, where every
        // new window is routed by LinkPolicy. No pop-up window is ever made.
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = true

        // Tells the page it is inside the app, before any of its own code runs.
        let version = AppConfig.userAgentSuffix.replacingOccurrences(of: "CunaApp/", with: "")
        let hello = """
        (function () {
          try {
            window.CunaApp = Object.freeze({ platform: 'ios', version: '\(version)' });
            if (document.documentElement) { document.documentElement.classList.add('cuna-app'); }
          } catch (e) {}
        })();
        """
        configuration.userContentController.addUserScript(
            WKUserScript(source: hello, injectionTime: .atDocumentStart, forMainFrameOnly: true))

        webView = WKWebView(frame: .zero, configuration: configuration)
        super.init()

        configuration.userContentController.add(WeakMessageHandler(self), name: AppConfig.bridgeName)

        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsLinkPreview = true

        // Sand behind the page, so pulling down or a slow first paint never
        // shows white or black.
        let sand = UIColor(named: "Sand") ?? UIColor(red: 0.961, green: 0.941, blue: 0.910, alpha: 1)
        webView.isOpaque = false
        webView.backgroundColor = sand
        webView.scrollView.backgroundColor = sand
        webView.underPageBackgroundColor = sand

        // Safe areas: contentInsetAdjustmentBehavior is left alone on purpose.
        // WebKit then does the right thing by itself. With viewport-fit=cover
        // the page runs edge to edge and env(safe-area-inset-*) carry the
        // insets; without it the page is kept clear of the notch.
        webView.scrollView.keyboardDismissMode = .interactive

        // Pull to refresh.
        let refresh = UIRefreshControl()
        refresh.tintColor = UIColor(named: "AccentColor")
        refresh.addTarget(self, action: #selector(pulledToRefresh), for: .valueChanged)
        webView.scrollView.refreshControl = refresh
        webView.scrollView.bounces = true

        #if DEBUG
        if #available(iOS 16.4, *) { webView.isInspectable = true }
        #endif

        observations = [
            webView.observe(\.url, options: [.initial, .new]) { [weak self] view, _ in
                let url = view.url
                Task { @MainActor [weak self] in self?.urlChanged(to: url) }
            },
            webView.observe(\.canGoBack, options: [.initial, .new]) { [weak self] view, _ in
                let value = view.canGoBack
                Task { @MainActor [weak self] in self?.canGoBack = value }
            },
            webView.observe(\.canGoForward, options: [.initial, .new]) { [weak self] view, _ in
                let value = view.canGoForward
                Task { @MainActor [weak self] in self?.canGoForward = value }
            },
        ]

        // When the connection comes back while the offline screen is up, try
        // again without being asked.
        pathMonitor.pathUpdateHandler = { [weak self] path in
            let online = path.status == .satisfied
            Task { @MainActor [weak self] in self?.connectionChanged(online: online) }
        }
        pathMonitor.start(queue: DispatchQueue(label: "com.hellocuna.app.network"))

        webView.load(URLRequest(url: wantedURL))
    }

    deinit { pathMonitor.cancel() }

    // MARK: What the rest of the app can ask for

    /// A hellocuna.com link from outside the app (universal link).
    func open(_ url: URL) {
        guard LinkPolicy.isInternal(url, internalHosts: internalHosts) else { return }
        let url = LinkPolicy.secureURL(for: url, internalHosts: internalHosts) ?? url
        wantedURL = url
        webView.load(URLRequest(url: url))
    }

    func goBack() { if webView.canGoBack { webView.goBack() } }

    func goForward() { if webView.canGoForward { webView.goForward() } }

    func goHome() { open(AppConfig.startURL) }

    func reload() {
        if webView.url == nil {
            webView.load(URLRequest(url: wantedURL))
        } else {
            webView.reload()
        }
    }

    /// The "Try again" button.
    func retry() {
        isRetrying = true
        webView.load(URLRequest(url: wantedURL))
    }

    func shareCurrentPage() {
        guard let url = shareURL else { return }
        share(url)
    }

    // MARK: Inside

    private func urlChanged(to url: URL?) {
        if url?.path != currentURL?.path { pageShareButtonChoice = nil }
        currentURL = url
    }

    private func connectionChanged(online: Bool) {
        let cameBack = online && !isOnline
        isOnline = online
        if cameBack, problem != nil, !isRetrying { retry() }
    }

    @objc private func pulledToRefresh() {
        reload()
        // A safety net: never leave the spinner turning.
        DispatchQueue.main.asyncAfter(deadline: .now() + 10) { [weak self] in
            self?.webView.scrollView.refreshControl?.endRefreshing()
        }
    }

    private func loadEnded() {
        isRetrying = false
        webView.scrollView.refreshControl?.endRefreshing()
    }

    private func loadFailed(_ error: Error) {
        let nsError = error as NSError
        // -999: a newer page replaced this one. Not a failure.
        if nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCancelled { return }
        // WebKit's own "frame load interrupted" (we cancelled it to open the
        // link somewhere else) and friends. Not a failure either.
        if nsError.domain == "WebKitErrorDomain" { loadEnded(); return }

        loadEnded()
        if let failed = nsError.userInfo[NSURLErrorFailingURLErrorKey] as? URL,
           LinkPolicy.isInternal(failed, internalHosts: internalHosts) {
            wantedURL = failed
        }
        let offlineCodes = [
            NSURLErrorNotConnectedToInternet, NSURLErrorNetworkConnectionLost,
            NSURLErrorDataNotAllowed, NSURLErrorInternationalRoamingOff,
        ]
        problem = (!isOnline || offlineCodes.contains(nsError.code)) ? .offline : .unreachable
    }

    private var presenter: UIViewController? {
        var top = webView.window?.rootViewController
        while let next = top?.presentedViewController, !next.isBeingDismissed { top = next }
        return top
    }

    private func share(_ url: URL) {
        guard let presenter else { return }
        let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        // An iPad shows the sheet as a popover and needs to know where from.
        if let popover = sheet.popoverPresentationController {
            popover.sourceView = webView
            popover.sourceRect = CGRect(x: webView.bounds.maxX - 34, y: webView.bounds.midY, width: 1, height: 1)
            popover.permittedArrowDirections = [.right, .up, .down]
        }
        presenter.present(sheet, animated: true)
    }

    private func route(_ url: URL, as decision: LinkDecision) {
        switch decision {
        case .allow:
            break
        case .loadInPlace:
            webView.load(URLRequest(url: url))
        case .openInSafariView:
            guard AppConfig.opensOtherSitesInSafariSheet, let presenter else {
                UIApplication.shared.open(url)
                return
            }
            let safari = SFSafariViewController(url: url)
            safari.preferredControlTintColor = UIColor(named: "AccentColor")
            safari.dismissButtonStyle = .close
            presenter.present(safari, animated: true)
        case .openWithSystem:
            UIApplication.shared.open(url)
        case .cancel:
            break
        }
    }
}

// MARK: - Links and loading

extension WebController: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.cancel)
            return
        }
        let opensNewWindow = navigationAction.targetFrame == nil
        let isMainFrame = navigationAction.targetFrame?.isMainFrame ?? true
        // An old http:// link to Cuna: iOS refuses plain http, so ask for the
        // https page instead of showing an error.
        if isMainFrame, let secure = LinkPolicy.secureURL(for: url, internalHosts: internalHosts) {
            decisionHandler(.cancel)
            webView.load(URLRequest(url: secure))
            return
        }
        let decision = LinkPolicy.decide(url: url, isMainFrame: isMainFrame,
                                         opensNewWindow: opensNewWindow, internalHosts: internalHosts)
        if decision == .allow {
            if isMainFrame, LinkPolicy.isInternal(url, internalHosts: internalHosts) { wantedURL = url }
            decisionHandler(.allow)
        } else {
            decisionHandler(.cancel)
            route(url, as: decision)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        // Something the web view cannot show (a zip, a calendar file). Hand
        // it to Safari, which knows how to download.
        if navigationResponse.isForMainFrame, !navigationResponse.canShowMIMEType,
           let url = navigationResponse.response.url, url.scheme == "https" {
            decisionHandler(.cancel)
            UIApplication.shared.open(url)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        problem = nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        hasLoadedOnce = true
        problem = nil
        loadEnded()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
                 withError error: Error) {
        loadFailed(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        loadFailed(error)
    }

    /// iOS closed the page's process to free memory. Bring the page back.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        reload()
    }
}

// MARK: - New windows, alerts, camera

extension WebController: WKUIDelegate {
    /// target="_blank" and window.open(). There is one web view, so nothing
    /// new is created; the link is routed like any other.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction,
                 windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url, !url.absoluteString.isEmpty {
            let decision = LinkPolicy.decide(url: url, isMainFrame: true, opensNewWindow: true,
                                             internalHosts: internalHosts)
            route(url, as: decision)
        }
        return nil
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        guard let presenter else { completionHandler(); return }
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        presenter.present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard let presenter else { completionHandler(false); return }
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        presenter.present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String,
                 defaultText: String?, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (String?) -> Void) {
        guard let presenter else { completionHandler(nil); return }
        let alert = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        alert.addTextField { $0.text = defaultText }
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(nil) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { [weak alert] _ in
            completionHandler(alert?.textFields?.first?.text ?? "")
        })
        presenter.present(alert, animated: true)
    }

    /// Live camera or microphone access asked for by page code
    /// (getUserMedia). Cuna does not use it: photos come from the ordinary
    /// file picker, which needs no answer here. Only Cuna's own pages may
    /// ask for the camera, iOS still asks the person, and the microphone is
    /// always refused (the app declares no microphone use).
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        let isCuna = origin.protocol == "https" && internalHosts.contains(origin.host.lowercased())
        decisionHandler(isCuna && type == .camera ? .prompt : .deny)
    }
}

// MARK: - Messages from the page (optional)

extension WebController: WKScriptMessageHandler {
    /// The page may send:
    ///   { type: "share", url: "https://hellocuna.com/listing/123" }   open the share sheet
    ///   { type: "shareButton", visible: false }                       hide or show the native button on this page
    /// Nothing else is understood, and only Cuna's own pages are listened to.
    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame,
              let pageURL = message.frameInfo.request.url ?? webView.url,
              LinkPolicy.isInternal(pageURL, internalHosts: internalHosts),
              let body = message.body as? [String: Any],
              let type = body["type"] as? String else { return }

        switch type {
        case "share":
            let asked = (body["url"] as? String).flatMap { URL(string: $0) }
            if let url = LinkPolicy.shareURL(for: asked, internalHosts: internalHosts) ?? shareURL {
                share(url)
            }
        case "shareButton":
            if let visible = body["visible"] as? Bool { pageShareButtonChoice = visible }
        default:
            break
        }
    }
}

/// WKUserContentController keeps a strong hold on its handler. This passes
/// messages on without keeping WebController alive.
private final class WeakMessageHandler: NSObject, WKScriptMessageHandler {
    private weak var target: WKScriptMessageHandler?

    init(_ target: WKScriptMessageHandler) { self.target = target }

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        target?.userContentController(userContentController, didReceive: message)
    }
}
