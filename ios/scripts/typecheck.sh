#!/bin/sh
# Type-checks the app's Swift on a Mac that has only Apple's Command Line
# Tools (no Xcode). It checks against the Mac Catalyst copy of UIKit, SwiftUI
# and WebKit that ships with the tools. This catches spelling and type
# mistakes. It is NOT a build: it makes no app, compiles no asset catalog and
# does not read the Xcode project. Xcode's own build is the real test.
#
#   sh ios/scripts/typecheck.sh
set -e
cd "$(dirname "$0")/.."
SDK="$(xcrun --show-sdk-path)"
swiftc -typecheck -swift-version 5 \
  -target arm64-apple-ios16.0-macabi \
  -sdk "$SDK" \
  -Fsystem "$SDK/System/iOSSupport/System/Library/Frameworks" \
  -I "$SDK/System/iOSSupport/usr/lib/swift" \
  -D DEBUG \
  Cuna/*.swift
echo "Type-check passed (Mac Catalyst SDK, Swift 5 mode)."
