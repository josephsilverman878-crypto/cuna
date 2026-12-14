import SwiftUI

/// Why the page is not on screen.
enum LoadProblem: Equatable {
    /// The phone has no connection.
    case offline
    /// The phone is online but Cuna did not answer.
    case unreachable

    var title: String {
        switch self {
        case .offline: return "You're offline"
        case .unreachable: return "Cuna didn't load"
        }
    }

    var message: String {
        switch self {
        case .offline:
            return "Cuna needs the internet to show homes. Check your Wi-Fi or mobile data, then try again."
        case .unreachable:
            return "Something got in the way. Please try again in a moment."
        }
    }

    var symbol: String {
        switch self {
        case .offline: return "wifi.slash"
        case .unreachable: return "exclamationmark.icloud"
        }
    }
}

struct OfflineView: View {
    let problem: LoadProblem
    let isRetrying: Bool
    let retry: () -> Void

    var body: some View {
        ZStack {
            Color("Sand").ignoresSafeArea()
            VStack(spacing: 16) {
                Image(systemName: problem.symbol)
                    .font(.system(size: 44, weight: .regular))
                    .foregroundStyle(Color("AccentColor"))
                    .accessibilityHidden(true)
                Text(problem.title)
                    .font(.system(.title2, design: .serif).weight(.semibold))
                    .foregroundStyle(Color("Charcoal"))
                Text(problem.message)
                    .font(.body)
                    .foregroundStyle(Color("Charcoal").opacity(0.75))
                    .multilineTextAlignment(.center)
                Button(action: retry) {
                    HStack(spacing: 8) {
                        if isRetrying { ProgressView().tint(.white) }
                        Text(isRetrying ? "Trying" : "Try again")
                            .font(.body.weight(.semibold))
                    }
                    .frame(minWidth: 180, minHeight: 48)
                }
                .buttonStyle(.borderedProminent)
                .buttonBorderShape(.capsule)
                .tint(Color("AccentColor"))
                .disabled(isRetrying)
                .keyboardShortcut(.defaultAction)
                .padding(.top, 8)
            }
            .padding(32)
            .frame(maxWidth: 420)
        }
    }
}
