// Copyright 2018-present 650 Industries. All rights reserved.
//
// Mawahib local patch: keep Expo's JS-driven status-bar root controller, but
// resolve RCTStatusBarAppearance from the local shim compiled into
// ExpoModulesCore (scripts/native-patches/RCTStatusBarAppearance.*) instead of
// the React Native 0.88.1 prebuilt React.framework, which does not export it.
// Applied by scripts/apply-ios-native-patches.sh before pod install / device builds.

/**
 Root view controller that applies the status bar state set from JavaScript.
 */
open class ExpoRootViewController: UIViewController {
#if os(iOS)
  open override var preferredStatusBarStyle: UIStatusBarStyle {
    return RCTStatusBarAppearance.style
  }

  open override var prefersStatusBarHidden: Bool {
    return RCTStatusBarAppearance.hidden
  }

  open override var preferredStatusBarUpdateAnimation: UIStatusBarAnimation {
    return RCTStatusBarAppearance.updateAnimation
  }
#endif
}
