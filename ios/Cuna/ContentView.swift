import SwiftUI

struct ContentView: View {
    @ObservedObject var web: WebController

    var body: some View {
        ZStack {
            // The sand colour sits behind everything, so the status bar area
            // and any gap while a page loads match the site.
            Color("Sand").ignoresSafeArea()

            // The web view runs under the status bar and the home indicator.
            // The site pads itself with env(safe-area-inset-*).
            WebView(controller: web)
                .ignoresSafeArea()
                .opacity(web.hasLoadedOnce ? 1 : 0)

            if web.showsShareButton {
                ShareButton { web.shareCurrentPage() }
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .trailing)
                    .padding(.trailing, 12)
                    .transition(.opacity)
            }

            if let problem = web.problem {
                OfflineView(problem: problem, isRetrying: web.isRetrying) { web.retry() }
                    .transition(.opacity)
            } else if !web.hasLoadedOnce {
                StartingView()
            }
        }
        .animation(.easeInOut(duration: 0.2), value: web.problem)
        .animation(.easeInOut(duration: 0.2), value: web.showsShareButton)
    }
}

/// Shown from the moment the launch screen goes until the first page is in.
/// It looks the same as the launch screen, so there is no flash.
private struct StartingView: View {
    var body: some View {
        ZStack {
            Color("Sand").ignoresSafeArea()
            Image("LaunchLogo")
                .accessibilityLabel("Cuna")
            ProgressView()
                .tint(Color("AccentColor"))
                .offset(y: 72)
        }
    }
}

/// The native Share button. It opens the iPhone's own share sheet with the
/// address of the page on screen.
private struct ShareButton: View {
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: "square.and.arrow.up")
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(Color("AccentColor"))
                .frame(width: 44, height: 44)
                .background(.regularMaterial, in: Circle())
                .overlay(Circle().strokeBorder(Color("SandDark"), lineWidth: 1))
                .shadow(color: .black.opacity(0.12), radius: 6, y: 2)
        }
        .accessibilityLabel("Share this page")
        .hoverEffect(.lift)
    }
}
