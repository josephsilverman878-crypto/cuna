# Cuna for iPhone and iPad

This folder holds the Cuna app for the App Store. It is a small native app
(Swift) that shows https://hellocuna.com inside Apple's own web view and adds
the parts a website cannot do by itself: a launch screen, an offline screen,
pull to refresh, swipe back and forward, the iPhone share sheet, links from
Mail and Messages that open straight in the app, saved-password autofill, and
keyboard shortcuts on iPad.

Nothing in this folder is part of the website build. Changing the website
never needs a new app version: the app always shows the live site.

**State today: written by hand and NOT yet compiled.** The Mac it was written
on has Apple's Command Line Tools but not Xcode, so `xcodebuild` could not
run. The Swift was type-checked (see "Checks you can run without Xcode"), which
catches spelling and type mistakes, but only a real Xcode build proves the
project. Expect to fix small things the first time it is opened.

The App Store steps (Apple account, listing text, screenshots, review notes)
are in [`docs/app-store.md`](../docs/app-store.md).

## What you need

- A Mac with **Xcode 26 or later** from the Mac App Store. The project opens
  in Xcode 15 and later, but Apple only accepts uploads built with Xcode 26 or
  later.
- To run on your own iPhone or to upload: an Apple Developer Program
  membership (see `docs/app-store.md`). The Simulator needs no account.

## Open it

1. In Finder go to `Desktop/CUNA/ios`.
2. Double-click `Cuna.xcodeproj`. Xcode opens.

## Run it in the Simulator (no Apple account needed)

1. At the top of the Xcode window, click the device name next to "Cuna" and
   pick an iPhone, for example "iPhone 17 Pro".
2. Press the Play button (or Command-R).
3. The Simulator opens and Cuna loads. The first build takes a minute.

From Terminal, the same build without opening Xcode:

```sh
cd ~/Desktop/CUNA
xcodebuild -project ios/Cuna.xcodeproj -scheme Cuna -sdk iphonesimulator -configuration Debug CODE_SIGNING_ALLOWED=NO build
```

The last line should read `** BUILD SUCCEEDED **`.

## Set your team (once, after you join the Apple Developer Program)

1. In Xcode's left panel click the blue **Cuna** icon at the very top.
2. In the middle, under TARGETS, click **Cuna**.
3. Click the **Signing & Capabilities** tab.
4. Tick **Automatically manage signing**.
5. In **Team**, pick your team (add your Apple Account with "Add an
   Account..." if the list is empty).
6. **Bundle Identifier** is `com.hellocuna.app`. Keep it, or change it here if
   you registered a different one. If you change it, change it in
   `public/.well-known/apple-app-site-association` too.
7. Under the signing box you should see **Associated Domains** with
   `applinks:hellocuna.com`, `applinks:www.hellocuna.com` and
   `webcredentials:hellocuna.com`. Leave them.

## Run it on your iPhone

1. Plug the iPhone into the Mac and tap **Trust** on the phone.
2. On the phone: Settings, Privacy & Security, Developer Mode, switch it on,
   restart when asked.
3. In Xcode pick your iPhone in the device list at the top and press Play.
4. The first time, the phone may say the developer is not trusted: Settings,
   General, VPN & Device Management, tap your name, tap Trust.

## Links that open the app (universal links) and saved passwords

Two things must both be true before a hellocuna.com link tapped in Mail or
Messages opens the app, and before the iPhone offers a saved hellocuna.com
password on the sign-in page:

1. The app carries the Associated Domains entitlement
   (`Cuna/Cuna.entitlements`, already there).
2. The website serves `https://hellocuna.com/.well-known/apple-app-site-association`
   naming your app. That file is in the repo at
   `public/.well-known/apple-app-site-association`, with **`TEAMID` as a
   placeholder in two places. It does nothing until both are replaced with
   your real Team ID** (ten letters and digits, shown at
   developer.apple.com, Account, Membership details) and the site is deployed.

After deploying, check it (should print JSON, status 200, no redirect):

```sh
curl -si https://hellocuna.com/.well-known/apple-app-site-association | head -20
```

Apple's servers fetch that file, not the phone, and can take a day to notice a
change. Paths under `/api/` are left out on purpose, so the signed links in
emails (unsubscribe, "Is this still available?" Yes and No) keep opening in
the browser. If `www.hellocuna.com` only redirects to `hellocuna.com`, links
that use `www` open in Safari; that is fine.

Until this is done everything else works. A confirmation email link opens in
Safari, the person confirms there, then signs in inside the app.

## What the app does, and where

| What | Where |
|---|---|
| Start address, Cuna's hosts, share pages, user agent | `Cuna/AppConfig.swift` |
| The web view, links, alerts, camera, bridge | `Cuna/WebView.swift` |
| The rules for where a link opens (no UIKit, tested) | `Cuna/LinkPolicy.swift` |
| Layout, the Share button, the starting screen | `Cuna/ContentView.swift` |
| Offline and "did not load" screens | `Cuna/OfflineView.swift` |
| App entry, links from outside, keyboard shortcuts | `Cuna/CunaApp.swift` |
| Camera and photo wording, launch screen, orientations | `Cuna/Info.plist` |
| Universal links and password autofill | `Cuna/Cuna.entitlements` |
| Apple's privacy manifest | `Cuna/PrivacyInfo.xcprivacy` |
| Icon, launch wordmark, colours | `Cuna/Assets.xcassets` |

Behaviour in plain words:

- **Sign-in stays.** The web view uses the iPhone's standard permanent store
  for website data, so the session (kept in the browser's local storage by
  the site) is still there the next time the app opens.
- **Links.** hellocuna.com pages stay in the app. A Cuna link that asks for
  a new tab (Terms and Privacy on the sign-up pages) opens in a sheet with a
  Done button, so the form underneath keeps what was typed. Other websites
  open in a Safari sheet over the app. Email, phone, text message, Maps and
  App Store links go to the right app.
- **Files.** A file the site offers to save (the CSV template on the bulk
  upload page) is saved and then the iPhone share sheet opens, with Save to
  Files, Mail and AirDrop.
- **Photos.** The site's ordinary "choose photos" buttons open the iPhone's
  own picker (Photo Library, Take Photo, Choose Files). The camera wording is
  in `Info.plist`. The app never asks for the microphone: every upload button
  on the site takes pictures or PDFs, not video. If a video upload is ever
  added to the site, add `NSMicrophoneUsageDescription` to `Info.plist`
  first, or the app will close when someone records.
- **Edges of the screen.** The page runs under the status bar and the home
  indicator. The colour behind it is the site's sand, and the status bar text
  is dark. The site must pad itself: see "What the website should do".
- **Pull to refresh**, **swipe from the edge to go back or forward**. Pull to
  refresh is off on the long forms (sign up, post or edit a listing, bulk
  upload, application, reset password), because a reload would wipe them.
  The list is `noPullToRefreshPrefixes` in `Cuna/AppConfig.swift`.
- **First screen.** The page shows as soon as it starts to arrive. The app
  does not wait for every font, map and photo.
- **Offline.** If a page cannot load, a native screen says so with a Try again
  button, and tries again by itself when the connection returns.
- **Share.** On listing, building, agent and neighborhood pages a round Share
  button sits at the right edge. It opens the iPhone share sheet with the
  page's address (without anything after `?`, so nothing private is passed
  on).
- **iPad and keyboards.** All orientations on iPad, Split View and Slide Over
  work. With a keyboard: Command-[ back, Command-] forward, Command-R reload,
  Shift-Command-H home, Shift-Command-S share. Hold Command to see the list.
- **Light mode only**, to match the site.

## What the website should do (small, optional, not in this branch)

The app identifies itself three ways, so the site can adjust:

- The user agent ends with `CunaApp/1.0` (the number follows the app
  version; test for `CunaApp/`, not the number).
- `window.CunaApp` is `{ platform: 'ios', version: '1.0' }`.
- `<html>` has the class `cuna-app`.

Suggested uses:

1. Hide the "Install Cuna" banner (the web app branch already checks for
   `CunaApp`).
2. Keep Google and Apple sign-in buttons hidden in the app (see
   `docs/app-store.md`, "Sign in with Apple").
3. `viewport-fit=cover` in the viewport tag plus
   `padding-top: env(safe-area-inset-top)` on sticky top bars. Without
   `viewport-fit=cover` the page is simply kept clear of the notch, which also
   looks fine.
4. Optional bridge, only if the site wants its own Share button to open the
   native sheet, wants to hide the native button on a page, or wants pull to
   refresh off while a form is open (for example the Request a tour sheet):

```js
const app = window.webkit?.messageHandlers?.cuna
app?.postMessage({ type: 'share', url: location.href })   // open the share sheet
app?.postMessage({ type: 'shareButton', visible: false }) // hide the native button on this page
app?.postMessage({ type: 'pullToRefresh', enabled: false }) // no pull to refresh (send true to bring it back)
```

Service workers do not run inside the app's web view. The native offline
screen covers that.

## Testing a preview deploy

Debug builds only: in Xcode choose Product, Scheme, Edit Scheme, Run,
Arguments, and under Environment Variables tick `CUNA_START_URL` and set it to
the preview address (https only). Release builds ignore it and always open
hellocuna.com.

## Checks you can run without Xcode

```sh
sh ios/scripts/test-link-policy.sh   # the link rules: prints "53 of 53 checks passed"
sh ios/scripts/typecheck.sh          # type-checks all Swift against the Mac's copy of UIKit
```

The type-check is not a build. It does not read the Xcode project, compile
the asset catalog, or produce an app.

## Icon and launch wordmark

`Cuna/Assets.xcassets/AppIcon.appiconset/icon-1024.png` is the single 1024
pixel icon Xcode needs (it makes every other size). It is the word "cuna" in
sand on terracotta, the same as the web app's icons. To redraw it and the
launch wordmark:

```sh
swift ios/scripts/make-icons.swift
swift ios/scripts/make-icons.swift /path/to/CormorantGaramond-SemiBold.ttf
```

Without a font file it uses Cormorant Garamond if the Mac has it, otherwise
Georgia. The committed images were drawn with Georgia, like the web icons.

## Version numbers

In Xcode: target Cuna, General tab. **Version** (1.0) is what people see.
**Build** (1) must go up by one for every upload to Apple, even for the same
version.

## First things to check on a real build

1. Sign in, close the app from the app switcher, open it again: still signed in.
2. Post a listing photo with Take Photo and with Photo Library.
3. Tap a link to another website (opens the Safari sheet), an email address
   and a phone number.
4. Airplane mode on, pull to refresh: offline screen. Airplane mode off: it
   reloads by itself.
5. Swipe from the left edge to go back.
6. On a listing, tap the round Share button.
7. Rotate an iPad and try Split View.
8. On the sign-up page, type a name, tap Terms, tap Done: the name is still
   there.
9. Signed in as an agent, open Bulk upload and tap the template download:
   the share sheet opens with `cuna-listings-template.csv`.
10. On Post a listing, pull down: the page does not reload.
11. On an iPad, check the pages look the same as in Safari on that iPad.
12. Leave the app unopened for 8 days (TestFlight build) and confirm you are
   still signed in.
