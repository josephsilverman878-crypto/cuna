import Foundation

/// Everything a person might want to change lives here.
enum AppConfig {
    /// The page the app opens on.
    static let productionStartURL = URL(string: "https://hellocuna.com/")!

    /// Hosts that are "Cuna". Links to these stay inside the app.
    /// Everything else opens outside the app.
    static let productionHosts: Set<String> = ["hellocuna.com", "www.hellocuna.com"]

    /// Where a link to another website opens. true: in the Safari sheet that
    /// slides up over the app (Done brings the person straight back). false:
    /// in the Safari app itself. Change to false only if App Review asks for
    /// it (see "Age rating" in docs/app-store.md).
    static let opensOtherSitesInSafariSheet = true

    /// Added to the end of the web view's user agent, so the site can tell it
    /// is running inside the app (for example to hide the "Install Cuna"
    /// banner). The site should test for "CunaApp/" and not for the number.
    static var userAgentSuffix: String {
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String
        return "CunaApp/\(version ?? "1.0")"
    }

    /// Pages that get the native Share button. A page can also hide or show
    /// the button itself through the bridge (see ios/README.md).
    static let sharePathPrefixes = ["/listing/", "/building/", "/agent/", "/neighborhoods/"]

    /// Pages with a long form. Pull to refresh is off on these, because a
    /// reload would wipe what the person has typed and the photos they chose.
    /// A page can also switch it off or on itself through the bridge.
    static let noPullToRefreshPrefixes = [
        "/register", "/post-listing", "/edit-listing", "/bulk", "/application", "/reset-password",
    ]

    /// The name the page uses to talk to the app:
    /// window.webkit.messageHandlers.cuna.postMessage({ type: "share" })
    static let bridgeName = "cuna"

    /// In a Debug build only, the scheme can set the environment variable
    /// CUNA_START_URL (for example a Vercel preview address) to test a
    /// branch. Release builds always open hellocuna.com.
    static var startURL: URL {
        #if DEBUG
        if let raw = ProcessInfo.processInfo.environment["CUNA_START_URL"],
           let url = URL(string: raw), url.scheme == "https", url.host != nil {
            return url
        }
        #endif
        return productionStartURL
    }

    static var internalHosts: Set<String> {
        var hosts = productionHosts
        if let host = startURL.host?.lowercased() { hosts.insert(host) }
        return hosts
    }
}
