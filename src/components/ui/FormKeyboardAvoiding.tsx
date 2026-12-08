import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

type Props = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /**
   * Extra iOS offset when content sits under a measured chrome height that is
   * inside this avoiding view. Prefer keeping headers as siblings outside so
   * this stays 0.
   */
  keyboardVerticalOffset?: number;
};

/**
 * Shared form keyboard shell. iOS uses padding; Android relies on the Expo
 * default `softwareKeyboardLayoutMode: "resize"` and leaves behavior unset so
 * layouts are not padded twice.
 */
export default function FormKeyboardAvoiding({
  children,
  style,
  keyboardVerticalOffset = 0,
}: Props) {
  return (
    <KeyboardAvoidingView
      style={[styles.flex, style]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={keyboardVerticalOffset}
    >
      {children}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
});
