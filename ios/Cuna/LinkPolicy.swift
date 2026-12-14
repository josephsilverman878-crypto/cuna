import Foundation

/// What the app does with a link. This file uses Foundation only, so the
/// rules can be tested on a Mac without Xcode (ios/Tests/LinkPolicyTests.swift).
enum LinkDecision: Equatable {
    /// Let the web view load it where it was asked to.
    case allow
    /// A Cuna page that asked for a new tab or window. Show it in a sheet
    /// over the page, so the page underneath (and any half-filled form on
    /// it) stays exactly as it was.
    case openInSheet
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
                return opensNewWindow ? .openInSheet : .allow
            }
            if let host = url.host?.lowercased(), systemHosts.contains(host) { return .openWithSystem }
            return .openInSafariView
        case "about":
            // about:blank and about:srcdoc inside frames. A new blank window is ignored.
            return opensNewWindow ? .cancel : .allow
        case "blob":
            // A file the page made itself. Fine inside a frame. As the whole
            // page or a new window it would replace or cover the site with a
            // raw file, so it is dropped. A blob the page wants saved (a link
            // with the download attribute) never gets here: the web view
            // turns it into a download first (see isDownloadable).
            return (!isMainFrame && !opensNewWindow) ? .allow : .cancel
        case "data":
            // Fine inside a frame, never as the whole page.
            return (!isMainFrame && !opensNewWindow) ? .allow : .cancel
        default:
            return .cancel
        }
    }

    /// May the app save this address as a file when the page asks for a
    /// download? Only Cuna's own files and files the page made itself.
    /// Anything else follows the ordinary link rules (another site opens in
    /// the Safari sheet, which has its own downloads).
    static func isDownloadable(_ url: URL, internalHosts: Set<String>) -> Bool {
        guard let scheme = url.scheme?.lowercased() else { return false }
        if scheme == "blob" || scheme == "data" { return true }
        return scheme == "https" && isInternal(url, internalHosts: internalHosts)
    }

    /// A safe file name for a download: no folders, no leading dot, never empty.
    static func safeFilename(_ suggested: String) -> String {
        let last = suggested.replacingOccurrences(of: "\\", with: "/")
            .split(separator: "/").last.map(String.init) ?? ""
        var name = last.trimmingCharacters(in: .whitespacesAndNewlines)
        while name.hasPrefix(".") { name.removeFirst() }
        name = String(name.filter { $0 != ":" && !$0.isNewline }.prefix(120))
        return name.isEmpty ? "download" : name
    }

    /// Pull to refresh reloads the whole page, which would wipe a long form.
    /// It is off on the pages listed in `blockedPrefixes`.
    static func allowsPullToRefresh(for url: URL?, blockedPrefixes: [String]) -> Bool {
        guard let path = url?.path else { return true }
        return !blockedPrefixes.contains { path == $0 || path.hasPrefix($0.hasSuffix("/") ? $0 : $0 + "/") }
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
