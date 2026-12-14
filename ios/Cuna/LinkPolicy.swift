import Foundation

/// What the app does with a link. This file uses Foundation only, so the
/// rules can be tested on a Mac without Xcode (ios/Tests/LinkPolicyTests.swift).
enum LinkDecision: Equatable {
    /// Let the web view load it where it was asked to.
    case allow
    /// It asked for a new tab or window. Load it in the one web view instead.
    case loadInPlace
    /// Another website. Show it in the in-app Safari sheet.
    case openInSafariView
    /// Hand it to iOS: Mail, Phone, Messages, Maps, the App Store.
    case openWithSystem
    /// Do nothing.
    case cancel
}

enum LinkPolicy {
    /// Schemes that belong to another app on the phone.
    static let systemSchemes: Set<String> = [
        "mailto", "tel", "sms", "facetime", "facetime-audio", "maps", "itms-apps", "itms-appss",
    ]

    /// Web addresses that iOS opens in an app (Maps, the App Store).
    static let systemHosts: Set<String> = ["maps.apple.com", "apps.apple.com", "itunes.apple.com"]

    static func isInternal(_ url: URL, internalHosts: Set<String>) -> Bool {
        guard let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http",
              let host = url.host?.lowercased() else { return false }
        return internalHosts.contains(host)
    }

    /// The https form of a plain http link to Cuna. nil when the link is
    /// already https, or is not Cuna's.
    static func secureURL(for url: URL, internalHosts: Set<String>) -> URL? {
        guard url.scheme?.lowercased() == "http", isInternal(url, internalHosts: internalHosts),
              var parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return nil }
        parts.scheme = "https"
        parts.port = nil
        return parts.url
    }

    /// - Parameters:
    ///   - isMainFrame: false for an iframe (a map, a 3D tour, a video).
    ///   - opensNewWindow: true for target="_blank" and window.open().
    static func decide(url: URL, isMainFrame: Bool, opensNewWindow: Bool,
                       internalHosts: Set<String>) -> LinkDecision {
        guard let scheme = url.scheme?.lowercased() else { return .cancel }

        if systemSchemes.contains(scheme) { return .openWithSystem }

        switch scheme {
        case "https", "http":
            // An iframe may load what it likes; it cannot leave the page.
            if !isMainFrame && !opensNewWindow { return .allow }
            if isInternal(url, internalHosts: internalHosts) {
                return opensNewWindow ? .loadInPlace : .allow
            }
            if let host = url.host?.lowercased(), systemHosts.contains(host) { return .openWithSystem }
            return .openInSafariView
        case "about":
            // about:blank and about:srcdoc inside frames. A new blank window is ignored.
            return opensNewWindow ? .cancel : .allow
        case "blob":
            // A file the page made itself (same origin by definition).
            return opensNewWindow ? .loadInPlace : .allow
        case "data":
            // Fine inside a frame, never as the whole page.
            return (!isMainFrame && !opensNewWindow) ? .allow : .cancel
        default:
            return .cancel
        }
    }

    /// The address to hand to the share sheet: the page itself, without the
    /// query string or fragment, so nothing private or signed is passed on.
    static func shareURL(for url: URL?, internalHosts: Set<String>) -> URL? {
        guard let url, isInternal(url, internalHosts: internalHosts),
              var parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return nil }
        parts.query = nil
        parts.fragment = nil
        parts.scheme = "https"
        return parts.url
    }

    static func showsShareButton(for url: URL?, prefixes: [String], internalHosts: Set<String>) -> Bool {
        guard let url, isInternal(url, internalHosts: internalHosts) else { return false }
        let path = url.path
        return prefixes.contains { path.hasPrefix($0) && path.count > $0.count }
    }
}
