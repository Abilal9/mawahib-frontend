#!/usr/bin/env bash
# Rebuild the CocoaPods ExpoModulesMacros plugin for the active Xcode/Swift toolchain.
#
# Pair with:
#   - package.json expo.autolinking.ios.buildFromSource=["expo-modules-core","ExpoCameraBarcodeScanning"]
#   - scripts/apply-ios-native-patches.sh (RCTStatusBarAppearance shim + ExpoRootViewController)
#
# An older locked ExpoModulesCore prebuild (e.g. 58.0.27) with newer macros fails
# ExpoSQLite / ExpoCrypto compiles (_assertTypesConformance /
# RecordDictionaryConversionException). The matching 58.2.1 Core prebuild needs
# RCTStatusBarAppearance from React, which the 0.88.1 React prebuild lacks — so
# Core is built from source with the local shim instead.
# ExpoCameraBarcodeScanning must also build from source: its prebuild dyld-links
# ExpoModulesCore.framework / ExpoCamera.framework, which disappear when Core is
# compiled statically from source.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PKG="$ROOT/node_modules/expo-modules-macros"
DEST="$PKG/apple/ExpoModulesMacros"

if [[ ! -d "$PKG" ]]; then
  echo "expo-modules-macros not installed at $PKG" >&2
  exit 1
fi

echo "Building ExpoModulesMacrosTool for current Swift toolchain..."
(
  cd "$PKG"
  swift build -c release --product ExpoModulesMacrosTool
  BIN_DIR="$(swift build -c release --show-bin-path)"
  NEW_BIN="$BIN_DIR/ExpoModulesMacrosTool"
  if [[ ! -x "$NEW_BIN" ]]; then
    echo "Built ExpoModulesMacrosTool not found at $NEW_BIN" >&2
    exit 1
  fi
  cp "$NEW_BIN" "$DEST"
)

chmod +x "$DEST"
echo "Installed rebuilt plugin -> $DEST"
file "$DEST"

SMOKE="$ROOT/node_modules/expo-sqlite/ios/SQLiteModule.swift"
if [[ -f "$SMOKE" ]]; then
  echo "Smoke-expanding $SMOKE ..."
  "$DEST" expand --diagnostics-only "$SMOKE"
fi
