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
    private let refreshControl = UIRefreshControl()
    /// Set by the page through the bridge. nil means "use the app's own rule".
    private var pagePullToRefreshChoice: Bool?
    /// The sheet that shows a Cuna page which asked for a new tab.
    private weak var pageSheet: PageSheetController?
    /// Files being saved, and where each one is going.
    private var downloads: [ObjectIdentifier: (download: WKDownload, file: URL?)] = [:]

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
        // On an iPhone "Mobile/15E148" is what WKWebView puts here by
        // default; keeping it means the user agent is the normal one plus our
        // suffix. An iPad asks for the desktop site with a Mac user agent
        // that has no "Mobile" part, so there only the suffix is added.
        configuration.applicationNameForUserAgent = UIDevice.current.userInterfaceIdiom == .pad
            ? AppConfig.userAgentSuffix
            : "Mobile/15E148 \(AppConfig.userAgentSuffix)"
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

        // Pull to refresh. Switched off on long forms (updatePullToRefresh).
        refreshControl.tintColor = UIColor(named: "AccentColor")
        refreshControl.addTarget(self, action: #selector(pulledToRefresh), for: .valueChanged)
        webView.scrollView.refreshControl = refreshControl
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
        if url?.path != currentURL?.path {
            pageShareButtonChoice = nil
            pagePullToRefreshChoice = nil
        }
        currentURL = url
        updatePullToRefresh()
    }

    /// Pull to refresh reloads the whole page. On a long form that would
    /// wipe what the person typed, so it is off there, and a page can switch
    /// it off itself (for example while a sheet with a form is open).
    private func updatePullToRefresh() {
        let allowed = pagePullToRefreshChoice
            ?? LinkPolicy.allowsPullToRefresh(for: currentURL, blockedPrefixes: AppConfig.noPullToRefreshPrefixes)
        let isOn = webView.scrollView.refreshControl != nil
        guard allowed != isOn else { return }
        if !allowed { refreshControl.endRefreshing() }
        webView.scrollView.refreshControl = allowed ? refreshControl : nil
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
            self?.refreshControl.endRefreshing()
        }
    }

    private func loadEnded() {
        isRetrying = false
        refreshControl.endRefreshing()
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
        presentShareSheet(with: url, whenDone: nil)
    }

    /// The iPhone's own share sheet, for a page address or a saved file.
    private func presentShareSheet(with item: URL, whenDone: (() -> Void)?) {
        let sheet = UIActivityViewController(activityItems: [item], applicationActivities: nil)
        sheet.completionWithItemsHandler = { _, _, _, _ in whenDone?() }
        present(sheet, orElse: { whenDone?() }) { sheet, presenter in
            // An iPad shows the sheet as a popover and needs to know where from.
            guard let popover = sheet.popoverPresentationController, let view = presenter.view else { return }
            popover.sourceView = view
            popover.sourceRect = CGRect(x: view.bounds.maxX - 34, y: view.bounds.midY, width: 1, height: 1)
            popover.permittedArrowDirections = [.right, .up, .down]
        }
    }

    /// Puts a sheet or an alert on screen. UIKit refuses to present while
    /// another sheet is still sliding in or out, so in that case this waits
    /// for the slide to end. `orElse` runs if it could not be shown at all,
    /// so a caller that owes WebKit an answer can still give one.
    private func present<Controller: UIViewController>(
        _ controller: Controller, orElse fallback: @escaping () -> Void,
        prepare: ((Controller, UIViewController) -> Void)? = nil
    ) {
        guard let presenter else { fallback(); return }
        if canPresent(from: presenter) {
            prepare?(controller, presenter)
            presenter.present(controller, animated: true)
            return
        }
        // Something is sliding in or out. Wait for it, then try once more.
        let coordinator = presenter.transitionCoordinator ?? presenter.presentedViewController?.transitionCoordinator
        let waiting = coordinator?.animate(alongsideTransition: nil) { [weak self] _ in
            Task { @MainActor [weak self] in
                guard let self, let presenter = self.presenter, self.canPresent(from: presenter) else {
                    fallback()
                    return
                }
                prepare?(controller, presenter)
                presenter.present(controller, animated: true)
            }
        } ?? false
        if !waiting { fallback() }
    }

    /// True when UIKit will accept a new sheet or alert on this screen.
    private func canPresent(from presenter: UIViewController) -> Bool {
        presenter.viewIfLoaded?.window != nil
            && presenter.presentedViewController == nil
            && presenter.transitionCoordinator == nil
            && !presenter.isBeingPresented
            && !presenter.isBeingDismissed
    }

    private func tell(_ message: String) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default))
        present(alert, orElse: {})
    }

    /// A Cuna page that asked for a new tab (Terms and Privacy on the sign-up
    /// pages). It opens in a sheet with a Done button. The page underneath
    /// is not touched, so a half-filled form is still there afterwards.
    private func openInSheet(_ url: URL, from source: WKWebView) {
        // Already in the sheet: stay in it.
        if source !== webView {
            source.load(URLRequest(url: url))
            return
        }
        if let open = pageSheet, open.presentingViewController != nil, !open.isBeingDismissed {
            open.webView.load(URLRequest(url: url))
            return
        }
        // The same configuration: same sign-in, same user agent.
        let sheet = PageSheetController(configuration: webView.configuration)
        sheet.webView.navigationDelegate = self
        sheet.webView.uiDelegate = self
        sheet.webView.allowsBackForwardNavigationGestures = true
        let frame = UINavigationController(rootViewController: sheet)
        frame.view.tintColor = UIColor(named: "AccentColor")
        pageSheet = sheet
        sheet.webView.load(URLRequest(url: url))
        present(frame, orElse: {})
    }

    private func route(_ url: URL, as decision: LinkDecision, from source: WKWebView) {
        switch decision {
        case .allow:
            break
        case .openInSheet:
            openInSheet(url, from: source)
        case .openInSafariView:
            guard AppConfig.opensOtherSitesInSafariSheet else {
                UIApplication.shared.open(url)
                return
            }
            let safari = SFSafariViewController(url: url)
            safari.preferredControlTintColor = UIColor(named: "AccentColor")
            safari.dismissButtonStyle = .close
            present(safari, orElse: { UIApplication.shared.open(url) })
        case .openWithSystem:
            UIApplication.shared.open(url)
        case .cancel:
            break
        }
    }
}

/// Runs a WebKit answer exactly once. WebKit closes the app if an answer it
/// is owed is never given, and also if it is given twice.
private final class Once<Value> {
    private var answer: ((Value) -> Void)?

    init(_ answer: @escaping (Value) -> Void) { self.answer = answer }

    func callAsFunction(_ value: Value) {
        let answer = self.answer
        self.answer = nil
        answer?(value)
    }
}

/// A second web view in a sheet, with a Done button. Used for a Cuna page
/// that asked for a new tab.
final class PageSheetController: UIViewController {
    let webView: WKWebView
    private var titleObservation: NSKeyValueObservation?

    init(configuration: WKWebViewConfiguration) {
        webView = WKWebView(frame: .zero, configuration: configuration)
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("not used") }

    override func viewDidLoad() {
        super.viewDidLoad()
        let sand = UIColor(named: "Sand") ?? UIColor(red: 0.961, green: 0.941, blue: 0.910, alpha: 1)
        view.backgroundColor = sand
        webView.isOpaque = false
        webView.backgroundColor = sand
        webView.scrollView.backgroundColor = sand
        webView.frame = view.bounds
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(webView)
        navigationItem.title = "Cuna"
        navigationItem.rightBarButtonItem = UIBarButtonItem(
            barButtonSystemItem: .done, target: self, action: #selector(close))
        titleObservation = webView.observe(\.title, options: [.new]) { [weak self] view, _ in
            let title = view.title
            Task { @MainActor [weak self] in
                self?.navigationItem.title = (title?.isEmpty == false) ? title : "Cuna"
            }
        }
    }

    @objc func close() {
        presentingViewController?.dismiss(animated: true)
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
        // A link with the download attribute, such as the CSV template on
        // the bulk upload page. Save it as a file instead of opening it.
        if navigationAction.shouldPerformDownload,
           LinkPolicy.isDownloadable(url, internalHosts: internalHosts) {
            decisionHandler(.download)
            return
        }
        let isSheet = webView !== self.webView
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
            if !isSheet, isMainFrame, LinkPolicy.isInternal(url, internalHosts: internalHosts) { wantedURL = url }
            decisionHandler(.allow)
        } else {
            decisionHandler(.cancel)
            route(url, as: decision, from: webView)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        // Something the web view cannot show (a zip, a calendar file), or a
        // file the server says to save. Save it and offer the share sheet.
        if navigationResponse.isForMainFrame {
            let disposition = (navigationResponse.response as? HTTPURLResponse)?
                .value(forHTTPHeaderField: "Content-Disposition")?.lowercased() ?? ""
            if !navigationResponse.canShowMIMEType || disposition.hasPrefix("attachment") {
                decisionHandler(.download)
                return
            }
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        began(download)
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        began(download)
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        guard webView === self.webView else { return }
        // The page has started to arrive. Show it now instead of waiting for
        // every font, map and photo (didFinish), which can take a long time
        // on a slow connection.
        hasLoadedOnce = true
        problem = nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard webView === self.webView else { return }
        hasLoadedOnce = true
        problem = nil
        loadEnded()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
                 withError error: Error) {
        if webView === self.webView { loadFailed(error) } else { sheetLoadFailed(error) }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if webView === self.webView { loadFailed(error) } else { sheetLoadFailed(error) }
    }

    /// iOS closed the page's process to free memory. Bring the page back.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if webView === self.webView { reload() } else { webView.reload() }
    }

    /// The page in the sheet did not load: close the sheet and say so.
    private func sheetLoadFailed(_ error: Error) {
        let nsError = error as NSError
        if nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCancelled { return }
        if nsError.domain == "WebKitErrorDomain" { return }
        guard let sheet = pageSheet, let host = sheet.presentingViewController else { return }
        host.dismiss(animated: true) { [weak self] in
            self?.tell("That page did not load. Check your connection and try again.")
        }
    }
}

// MARK: - Saving files

extension WebController: WKDownloadDelegate {
    private func began(_ download: WKDownload) {
        downloads[ObjectIdentifier(download)] = (download, nil)
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        // A new folder each time, so the file keeps its own name and never
        // collides with an earlier one (WebKit will not overwrite a file).
        let folder = FileManager.default.temporaryDirectory
            .appendingPathComponent("Downloads", isDirectory: true)
            .appendingPathComponent(UUID().uuidString, isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        } catch {
            downloads[ObjectIdentifier(download)] = nil
            completionHandler(nil)
            tell("Cuna could not save that file. Please try again.")
            return
        }
        let file = folder.appendingPathComponent(LinkPolicy.safeFilename(suggestedFilename))
        downloads[ObjectIdentifier(download)] = (download, file)
        completionHandler(file)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = downloads.removeValue(forKey: ObjectIdentifier(download))?.file else { return }
        // The share sheet has Save to Files, Mail, AirDrop and the rest.
        presentShareSheet(with: file) {
            try? FileManager.default.removeItem(at: file.deletingLastPathComponent())
        }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if let file = downloads.removeValue(forKey: ObjectIdentifier(download))?.file {
            try? FileManager.default.removeItem(at: file.deletingLastPathComponent())
        }
        if (error as NSError).code == NSURLErrorCancelled { return }
        tell("Cuna could not save that file. Please try again.")
    }
}

// MARK: - New windows, alerts, camera

extension WebController: WKUIDelegate {
    /// target="_blank" and window.open(). WebKit is never handed a new web
    /// view; the link is routed like any other (a Cuna page goes to the
    /// sheet, another site to the Safari sheet).
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction,
                 windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url, !url.absoluteString.isEmpty {
            let decision = LinkPolicy.decide(url: url, isMainFrame: true, opensNewWindow: true,
                                             internalHosts: internalHosts)
            route(url, as: decision, from: webView)
        }
        return nil
    }

    /// The page in the sheet called window.close().
    func webViewDidClose(_ webView: WKWebView) {
        guard webView !== self.webView, webView === pageSheet?.webView else { return }
        pageSheet?.close()
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let done = Once<Void> { completionHandler() }
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in done(()) })
        present(alert, orElse: { done(()) })
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let done = Once<Bool>(completionHandler)
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in done(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in done(true) })
        present(alert, orElse: { done(false) })
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String,
                 defaultText: String?, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (String?) -> Void) {
        let done = Once<String?>(completionHandler)
        let alert = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        alert.addTextField { $0.text = defaultText }
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in done(nil) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { [weak alert] _ in
            done(alert?.textFields?.first?.text ?? "")
        })
        present(alert, orElse: { done(nil) })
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
    ///   { type: "pullToRefresh", enabled: false }                     switch pull to refresh off or on, on this page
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
            // Only the main page may change the app's own controls, not the sheet.
            if message.webView === webView, let visible = body["visible"] as? Bool {
                pageShareButtonChoice = visible
            }
        case "pullToRefresh":
            if message.webView === webView, let enabled = body["enabled"] as? Bool {
                pagePullToRefreshChoice = enabled
                updatePullToRefresh()
            }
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
