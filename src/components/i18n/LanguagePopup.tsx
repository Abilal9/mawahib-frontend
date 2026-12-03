import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Button from '../ui/Button';
import { colors, radius, spacing, typography } from '../../theme';
import { languages, type LanguageId } from '../../data/mock/languages';
import { arabicChoiceEnabled } from '../../i18n/locale';
import { confirmTap, languageTap, type LanguagePhase } from '../../i18n/languageSwitch';
import { useLocale } from '../../i18n/LocaleProvider';
import { canRestartForDirection, retryRestart } from '../../i18n/restartApp';
import { t } from '../../i18n/runtime';
import type { MessageKey } from '../../i18n/messages';

export default function LanguagePopup({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { applied, commitLanguage } = useLocale();
  const insets = useSafeAreaInsets();
  const [phase, setPhase] = useState<LanguagePhase>('choices');
  const [pendingChoice, setPendingChoice] = useState<LanguageId | null>(null);
  const choices = arabicChoiceEnabled ? languages : languages.filter((language) => language.id === 'en');
  const supported = canRestartForDirection();

  const reset = () => {
    setPhase('choices');
    setPendingChoice(null);
  };

  useEffect(() => {
    if (!visible) reset();
  }, [visible]);

  const dismiss = () => {
    if (phase === 'restarting') return;
    reset();
    onClose();
  };

  const choose = (id: LanguageId) => {
    if (languageTap({ selected: id, applied, phase }) === 'ignore') return;
    setPendingChoice(id);
    setPhase('confirm');
  };

  const confirm = () => {
    const decision = confirmTap({
      action: 'confirm',
      applying: phase === 'restarting',
      supported,
    });
    if (decision === 'ignore' || decision === 'back' || !pendingChoice) return;
    if (decision === 'unsupported') return;
    setPhase('restarting');
    void (async () => {
      try {
        await commitLanguage(pendingChoice);
      } catch {
        setPhase('save-failed');
        return;
      }
      const result = await retryRestart(pendingChoice);
      if (result === 'failed') setPhase('restart-failed');
    })();
  };

  const retry = () => {
    if (!pendingChoice || phase === 'restarting') return;
    setPhase('restarting');
    void (async () => {
      const result = await retryRestart(pendingChoice);
      if (result === 'failed') setPhase('restart-failed');
    })();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={phase === 'choices' ? dismiss : phase === 'restarting' ? () => undefined : () => setPhase('choices')}
      accessibilityViewIsModal
    >
      <Pressable
        style={styles.backdrop}
        onPress={phase === 'choices' ? dismiss : phase === 'restarting' ? undefined : () => setPhase('choices')}
      >
        <Pressable
          style={[styles.card, { marginBottom: insets.bottom }]}
          onPress={(event) => event.stopPropagation()}
          accessibilityRole="radiogroup"
        >
          <Text style={styles.title}>
            {phase === 'confirm' || phase === 'restarting' ? t('language.confirmTitle') : t('language.title')}
          </Text>
          {phase === 'confirm' || phase === 'restarting' ? (
            <ConfirmBody supported={supported} restarting={phase === 'restarting'} onCancel={() => setPhase('choices')} onConfirm={confirm} />
          ) : phase === 'save-failed' || phase === 'restart-failed' ? (
            <FailedBody
              saved={phase === 'restart-failed'}
              onBack={() => setPhase('choices')}
              onRetry={retry}
            />
          ) : (
            choices.map((language) => {
              const selected = applied === language.id;
              return (
                <Pressable
                  key={language.id}
                  style={styles.row}
                  onPress={() => choose(language.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                >
                  <View style={styles.rowText}>
                    <Text style={styles.label}>{t(language.labelKey as MessageKey)}</Text>
                    {selected ? <Text style={styles.current}>{t('language.current')}</Text> : null}
                  </View>
                  <View style={[styles.radio, selected && styles.radioOn]}>
                    {selected ? <View style={styles.dot} /> : null}
                  </View>
                </Pressable>
              );
            })
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function ConfirmBody({
  supported,
  restarting,
  onCancel,
  onConfirm,
}: {
  supported: boolean;
  restarting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <View style={styles.confirm}>
      <Text style={styles.body}>
        {supported ? t('language.confirmBody') : t('language.expoGoBody')}
      </Text>
      {restarting ? <ActivityIndicator color={colors.primary} accessibilityLabel={t('language.restarting')} /> : null}
      <Button title={t('language.cancel')} variant="secondary" onPress={onCancel} disabled={restarting} />
      {supported ? (
        <Button title={t('language.restart')} onPress={onConfirm} disabled={restarting} loading={restarting} />
      ) : null}
    </View>
  );
}

function FailedBody({
  saved,
  onBack,
  onRetry,
}: {
  saved: boolean;
  onBack: () => void;
  onRetry: () => void;
}) {
  return (
    <View style={styles.confirm}>
      <Text style={styles.body}>
        {saved ? t('language.restartFailed') : t('language.saveFailed')}
      </Text>
      <Button title={t('language.cancel')} variant="secondary" onPress={onBack} />
      {saved ? <Button title={t('language.retryRestart')} onPress={onRetry} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    paddingHorizontal: spacing.screen,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.card,
    padding: spacing.lg,
    maxHeight: '80%',
    gap: spacing.sm,
  },
  title: { ...typography.h3, color: colors.text, marginBottom: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 56,
    paddingVertical: spacing.sm,
  },
  rowText: { flex: 1, paddingEnd: spacing.md },
  label: { ...typography.body, color: colors.text, fontWeight: '500' },
  current: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: colors.primary },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.primary },
  confirm: { gap: spacing.md },
  body: { ...typography.body, color: colors.textSecondary },
});
