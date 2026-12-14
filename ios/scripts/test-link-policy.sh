#!/bin/sh
# Runs the link-rule checks on a Mac. Needs only Apple's Command Line Tools
# (no Xcode). Run from anywhere:  sh ios/scripts/test-link-policy.sh
set -e
cd "$(dirname "$0")/.."
OUT="$(mktemp -d)/link-policy-tests"
swiftc -parse-as-library Cuna/LinkPolicy.swift Tests/LinkPolicyTests.swift -o "$OUT"
"$OUT"
