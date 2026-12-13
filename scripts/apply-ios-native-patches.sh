#!/usr/bin/env bash
# Apply small tracked iOS native patches under node_modules before pod install /
# device Release builds. See scripts/native-patches/ and rebuild-expo-modules-macros.sh.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PATCH_DIR="$ROOT/scripts/native-patches"
CORE_DIR="$ROOT/node_modules/expo-modules-core"
CORE_REACT_DELEGATES="$CORE_DIR/ios/ReactDelegates"
EXPECTED_CORE_VERSION="58.2.1"

if [[ ! -d "$CORE_DIR" ]]; then
  echo "expo-modules-core not installed at $CORE_DIR" >&2
  exit 1
fi

CORE_VERSION="$(node -p "require('$CORE_DIR/package.json').version")"
if [[ "$CORE_VERSION" != "$EXPECTED_CORE_VERSION" ]]; then
  echo "Refusing ExpoRootViewController patch: expo-modules-core is $CORE_VERSION, expected $EXPECTED_CORE_VERSION" >&2
  exit 1
fi

if [[ ! -d "$CORE_REACT_DELEGATES" ]]; then
  echo "Missing ExpoModulesCore ReactDelegates dir: $CORE_REACT_DELEGATES" >&2
  exit 1
fi

for name in ExpoRootViewController.swift RCTStatusBarAppearance.h RCTStatusBarAppearance.mm; do
  src="$PATCH_DIR/$name"
  dest="$CORE_REACT_DELEGATES/$name"
  if [[ ! -f "$src" ]]; then
    echo "Missing patch source: $src" >&2
    exit 1
  fi
  cp "$src" "$dest"
  echo "Applied $name -> $dest"
done
