import SwiftUI

@main
struct CunaApp: App {
    @StateObject private var web = WebController()

    var body: some Scene {
        WindowGroup {
            ContentView(web: web)
                .preferredColorScheme(.light)
                // A hellocuna.com link tapped in Mail, Messages or Safari
                // (universal links, see Cuna.entitlements).
                .onOpenURL { url in web.open(url) }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    if let url = activity.webpageURL { web.open(url) }
                }
        }
        // Shortcuts for an iPad or iPhone with a keyboard attached.
        // Hold Command on the keyboard to see the list.
        .commands {
            CommandGroup(replacing: .newItem) {}
            CommandMenu("Go") {
                Button("Back") { web.goBack() }
                    .keyboardShortcut("[", modifiers: .command)
                Button("Forward") { web.goForward() }
                    .keyboardShortcut("]", modifiers: .command)
                Button("Reload") { web.reload() }
                    .keyboardShortcut("r", modifiers: .command)
                Button("Home") { web.goHome() }
                    .keyboardShortcut("h", modifiers: [.command, .shift])
                Divider()
                Button("Share This Page") { web.shareCurrentPage() }
                    .keyboardShortcut("s", modifiers: [.command, .shift])
            }
        }
    }
}
