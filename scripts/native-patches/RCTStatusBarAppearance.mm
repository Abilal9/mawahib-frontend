/*
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * Mawahib local copy + StatusBarManager bridge: the RN 0.88.1 React prebuild
 * omits RCTStatusBarAppearance, so JS StatusBar updates never reach Expo's
 * root view controller. This file provides the class and mirrors
 * RCTStatusBarManager setStyle/setHidden into it.
 */

#import "RCTStatusBarAppearance.h"

#import <objc/runtime.h>

#import <React/RCTAssert.h>
#import <React/RCTUtils.h>

static UIStatusBarStyle sStyle = UIStatusBarStyleDefault;
static BOOL sHidden = NO;
static UIStatusBarAnimation sUpdateAnimation = UIStatusBarAnimationNone;

@implementation RCTStatusBarAppearance

+ (UIStatusBarStyle)style
{
  return sStyle;
}

+ (BOOL)hidden
{
  return sHidden;
}

+ (UIStatusBarAnimation)updateAnimation
{
  return sUpdateAnimation;
}

+ (void)setStyle:(UIStatusBarStyle)style animated:(BOOL)animated
{
  RCTAssertMainQueue();
  sStyle = style;
  [self updateStatusBarAnimated:animated];
}

+ (void)setHidden:(BOOL)hidden withAnimation:(UIStatusBarAnimation)animation
{
  RCTAssertMainQueue();
  sHidden = hidden;
  sUpdateAnimation = animation;
  [self updateStatusBarAnimated:animation != UIStatusBarAnimationNone];
}

+ (void)updateStatusBarAnimated:(BOOL)animated
{
  UIViewController *viewController = RCTPresentedViewController();
  if (animated) {
    [UIView animateWithDuration:UINavigationControllerHideShowBarDuration
                     animations:^{
                       [viewController setNeedsStatusBarAppearanceUpdate];
                     }];
  } else {
    [viewController setNeedsStatusBarAppearanceUpdate];
  }
}

static UIStatusBarStyle MawahibStatusBarStyleFromJSName(NSString *style)
{
  if ([style isEqualToString:@"light-content"]) {
    return UIStatusBarStyleLightContent;
  }
  if ([style isEqualToString:@"dark-content"]) {
    if (@available(iOS 13.0, *)) {
      return UIStatusBarStyleDarkContent;
    }
    return UIStatusBarStyleDefault;
  }
  return UIStatusBarStyleDefault;
}

static UIStatusBarAnimation MawahibStatusBarAnimationFromJSName(NSString *name)
{
  if ([name isEqualToString:@"fade"]) {
    return UIStatusBarAnimationFade;
  }
  if ([name isEqualToString:@"slide"]) {
    return UIStatusBarAnimationSlide;
  }
  return UIStatusBarAnimationNone;
}

static void MawahibBridgeStatusBarManager(void)
{
  Class managerClass = NSClassFromString(@"RCTStatusBarManager");
  if (managerClass == Nil) {
    return;
  }

  SEL styleSel = @selector(setStyle:animated:);
  Method styleMethod = class_getInstanceMethod(managerClass, styleSel);
  if (styleMethod != NULL) {
    IMP original = method_getImplementation(styleMethod);
    method_setImplementation(styleMethod, imp_implementationWithBlock(^(id self, NSString *style, BOOL animated) {
      ((void (*)(id, SEL, NSString *, BOOL))original)(self, styleSel, style, animated);
      dispatch_async(dispatch_get_main_queue(), ^{
        [RCTStatusBarAppearance setStyle:MawahibStatusBarStyleFromJSName(style) animated:animated];
      });
    }));
  }

  SEL hiddenSel = @selector(setHidden:withAnimation:);
  Method hiddenMethod = class_getInstanceMethod(managerClass, hiddenSel);
  if (hiddenMethod != NULL) {
    IMP original = method_getImplementation(hiddenMethod);
    method_setImplementation(
        hiddenMethod, imp_implementationWithBlock(^(id self, BOOL hidden, NSString *withAnimation) {
          ((void (*)(id, SEL, BOOL, NSString *))original)(self, hiddenSel, hidden, withAnimation);
          dispatch_async(dispatch_get_main_queue(), ^{
            [RCTStatusBarAppearance setHidden:hidden
                                withAnimation:MawahibStatusBarAnimationFromJSName(withAnimation)];
          });
        }));
  }
}

+ (void)load
{
  static dispatch_once_t onceToken;
  dispatch_once(&onceToken, ^{
    MawahibBridgeStatusBarManager();
  });
}

@end
