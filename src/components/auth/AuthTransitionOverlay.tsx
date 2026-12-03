import React from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import Button from '../ui/Button';
import { colors, spacing, typography } from '../../theme';
import { t } from '../../i18n/runtime';

/**
 * Blocks the product tree during fail-closed media-cache cleanup.
 * Does not unmount NavigationContainer.
 */
export default function AuthTransitionOverlay({
  visible,
  retrying,
  failed,
  onRetry,
}: {
  visible: boolean;
  retrying?: boolean;
  failed?: boolean;
  onRetry?: () => void;
}) {
  if (!visible) return null;

  return (
    <View style={styles.overlay} pointerEvents="auto">
      {failed ? (
        <>
          <Text style={styles.title}>{t('ui.clearImages')}</Text>
          <Text style={styles.body}>{t('ui.clearImagesBody')}</Text>
          <Button
            title={t('ui.tryAgain')}
            onPress={() => onRetry?.()}
            loading={retrying}
            disabled={retrying}
          />
        </>
      ) : (
        <ActivityIndicator
          size="large"
          color={colors.primary}
          accessibilityRole="progressbar"
          accessibilityLabel={t('ui.loading')}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(247, 249, 251, 0.96)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.md,
    zIndex: 50,
  },
  title: {
    ...typography.h3,
    color: colors.text,
    textAlign: 'center',
  },
  body: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
