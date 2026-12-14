// Checks the link rules without Xcode. From the ios folder, run:
//
//   sh scripts/test-link-policy.sh
//
// It is not part of the Xcode project and is never shipped.
import Foundation

@main
enum LinkPolicyTests {
    static let hosts: Set<String> = ["hellocuna.com", "www.hellocuna.com"]
    static var failures = 0
    static var checks = 0

    static func expect(_ link: String, main: Bool = true, newWindow: Bool = false,
                       _ wanted: LinkDecision, line: UInt = #line) {
        checks += 1
        guard let url = URL(string: link) else {
            failures += 1
            print("FAIL line \(line): not a URL: \(link)")
            return
        }
        let got = LinkPolicy.decide(url: url, isMainFrame: main, opensNewWindow: newWindow, internalHosts: hosts)
        if got != wanted {
            failures += 1
            print("FAIL line \(line): \(link) gave \(got), wanted \(wanted)")
        }
    }

    static func expectEqual<T: Equatable>(_ got: T, _ wanted: T, line: UInt = #line) {
        checks += 1
        if got != wanted {
            failures += 1
            print("FAIL line \(line): got \(got), wanted \(wanted)")
        }
    }

    static func main() {
        // Cuna's own pages stay in the app.
        expect("https://hellocuna.com/", .allow)
        expect("https://hellocuna.com/listing/abc", .allow)
        expect("https://www.hellocuna.com/feed", .allow)
        expect("https://HELLOCUNA.com/feed", .allow)
        expect("https://hellocuna.com/api/listing-freshness?t=abc", .allow)

        // target="_blank" and window.open to Cuna load in the same web view.
        expect("https://hellocuna.com/privacy", newWindow: true, .loadInPlace)
        expect("https://hellocuna.com/terms", main: false, newWindow: true, .loadInPlace)

        // Other sites open in the in-app Safari sheet.
        expect("https://dos.ny.gov/licensing/eaccessny.html", .openInSafariView)
        expect("https://dos.ny.gov/licensing/eaccessny.html", newWindow: true, .openInSafariView)
        expect("https://example.supabase.co/storage/v1/object/sign/x.pdf?token=1", newWindow: true, .openInSafariView)
        expect("http://example.com/", .openInSafariView)

        // Lookalike hosts are not Cuna.
        expect("https://hellocuna.com.example.org/", .openInSafariView)
        expect("https://nothellocuna.com/", .openInSafariView)
        expect("https://hellocuna.com@example.org/", .openInSafariView)
        expect("https://cuna-xi.vercel.app/", .openInSafariView)

        // Frames (maps, 3D tours, videos) load what they need.
        expect("https://api.mapbox.com/styles/v1/x", main: false, .allow)
        expect("https://www.youtube.com/embed/x", main: false, .allow)
        expect("about:blank", main: false, .allow)
        expect("about:srcdoc", main: false, .allow)
        expect("data:text/html,hi", main: false, .allow)

        // Mail, phone, messages, maps and the App Store go to iOS.
        expect("mailto:hello@hellocuna.com", .openWithSystem)
        expect("MAILTO:hello@hellocuna.com", .openWithSystem)
        expect("tel:+12125550100", .openWithSystem)
        expect("sms:+12125550100", .openWithSystem)
        expect("maps://?q=433+Broadway", .openWithSystem)
        expect("https://maps.apple.com/?q=433+Broadway", .openWithSystem)
        expect("https://maps.apple.com/?q=433+Broadway", newWindow: true, .openWithSystem)
        expect("itms-apps://apps.apple.com/app/id1", .openWithSystem)
        expect("mailto:hello@hellocuna.com", main: false, .openWithSystem)

        // Anything odd is dropped.
        expect("about:blank", newWindow: true, .cancel)
        expect("data:text/html,hi", .cancel)
        expect("javascript:alert(1)", .cancel)
        expect("file:///etc/hosts", .cancel)
        expect("ftp://example.com/x", .cancel)
        expect("someapp://do-something", .cancel)

        // Files the page made itself.
        expect("blob:https://hellocuna.com/0b1c", .allow)
        expect("blob:https://hellocuna.com/0b1c", newWindow: true, .loadInPlace)

        // Sharing: the page address without query or fragment, Cuna pages only.
        func share(_ s: String) -> String? {
            LinkPolicy.shareURL(for: URL(string: s), internalHosts: hosts)?.absoluteString
        }
        expectEqual(share("https://hellocuna.com/listing/abc?from=feed#photos"), "https://hellocuna.com/listing/abc")
        expectEqual(share("http://hellocuna.com/listing/abc"), "https://hellocuna.com/listing/abc")
        expectEqual(share("https://hellocuna.com/reset-password?token=secret"), "https://hellocuna.com/reset-password")
        expectEqual(share("https://example.org/listing/abc"), nil)
        expectEqual(LinkPolicy.shareURL(for: nil, internalHosts: hosts), nil)

        // A plain http link to Cuna is asked for again as https.
        func secure(_ s: String) -> String? {
            LinkPolicy.secureURL(for: URL(string: s)!, internalHosts: hosts)?.absoluteString
        }
        expectEqual(secure("http://hellocuna.com/listing/abc?x=1"), "https://hellocuna.com/listing/abc?x=1")
        expectEqual(secure("https://hellocuna.com/listing/abc"), nil)
        expectEqual(secure("http://example.org/"), nil)

        // Where the native Share button shows.
        let prefixes = ["/listing/", "/building/", "/agent/", "/neighborhoods/"]
        func button(_ s: String) -> Bool {
            LinkPolicy.showsShareButton(for: URL(string: s), prefixes: prefixes, internalHosts: hosts)
        }
        expectEqual(button("https://hellocuna.com/listing/abc"), true)
        expectEqual(button("https://hellocuna.com/neighborhoods/astoria"), true)
        expectEqual(button("https://hellocuna.com/neighborhoods/"), false)
        expectEqual(button("https://hellocuna.com/neighborhoods"), false)
        expectEqual(button("https://hellocuna.com/feed"), false)
        expectEqual(button("https://hellocuna.com/profile"), false)
        expectEqual(button("https://hellocuna.com/inbox/123"), false)
        expectEqual(button("https://example.org/listing/abc"), false)

        print("\(checks - failures) of \(checks) checks passed")
        exit(failures == 0 ? 0 : 1)
    }
}
