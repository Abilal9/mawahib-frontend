import React, { useCallback, useRef, useState } from 'react';
import { backIcon } from '../../i18n/direction';
import { ActivityIndicator, Alert, Linking, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import FormKeyboardAvoiding from '../../components/ui/FormKeyboardAvoiding';
import ScreenContainer from '../../components/ui/ScreenContainer';
import Button from '../../components/ui/Button';
import { colors, spacing, typography } from '../../theme';
import { t } from '../../i18n/runtime';
import { ApiError } from '../../lib/apiClient';
import { createClientId } from '../../lib/clientId';
import { markDeletionProcessing } from '../../lib/deletionProcessing';
import {
  classifyDeletionConfirmError,
} from '../../lib/deletionConfirmFeedback';
import { copySupportEmail, openSupportEmail, SUPPORT_EMAIL } from '../../lib/supportEmail';
import { useAuth } from '../../context/AuthContext';
import {
  cancelDeletionRequest,
  confirmDeletion,
  createDeletionRequest,
  loadDeletionRequest,
  type DeletionBlocker,
  type DeletionRequestView,
} from '../../services/deletionApi';

const CONFIRMATION = 'Delete this account';

type DeleteAccountNavigation = NativeStackNavigationProp<{
  Settings: undefined;
  AccountSuspended: undefined;
  DeleteAccount: undefined;
}>;

function resolutionHint(blocker: DeletionBlocker): string {
  if (blocker.code === 'payment_unresolved') return t('delete.paymentBlock');
  if (blocker.engagementStatus === 'pending_payment') return t('delete.pendingPaymentBlock');
  if (blocker.code === 'financial_follow_up_outstanding') return t('delete.followUpBlock');
  return t('delete.genericBlock');
}

async function copySupportAddress() {
  const result = await copySupportEmail({
    setString: (value) => Clipboard.setStringAsync(value),
  });
  if (result === 'copied') {
    Alert.alert(t('delete.copied'), t('delete.copiedBody', { email: SUPPORT_EMAIL }));
    return;
  }
  Alert.alert(
    t('delete.copyFailed'),
    t('delete.copyFailedBody', { email: SUPPORT_EMAIL }),
  );
}

async function contactSupport() {
  const result = await openSupportEmail({
    openURL: (url) => Linking.openURL(url),
  });
  if (result === 'opened') return;
  Alert.alert(
    t('delete.mailUnavailable'),
    t('delete.mailBody', { email: SUPPORT_EMAIL }),
    [
      { text: t('delete.close'), style: 'cancel' },
      {
        text: t('delete.copyAddress'),
        onPress: () => {
          void copySupportAddress();
        },
      },
    ],
  );
}

export default function DeleteAccountScreen() {
  const { signOut } = useAuth();
  const navigation = useNavigation<DeleteAccountNavigation>();
  const [view, setView] = useState<DeletionRequestView | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirmResult, setConfirmResult] = useState<ReturnType<typeof classifyDeletionConfirmError> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState('');
  const key = useRef(createClientId());
  const confirmKey = useRef(createClientId());
  const closureReady = view?.closureEnabled === true;
  const canConfirm = closureReady && view?.selfOrigin === true && view.eligibility.status === 'eligible';

  const load = useCallback(async () => {
    setError(null);
    try {
      setView(await loadDeletionRequest());
    } catch (err) {
      setView(null);
      setError(err instanceof ApiError ? err.message : t('delete.statusUnavailable'));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    setLoading(true);
    void load();
  }, [load]));

  const requestDeletion = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      setView(await createDeletionRequest(key.current));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('delete.requestFailed'));
    } finally {
      setBusy(false);
    }
  };

  const cancelRequest = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      setView(await cancelDeletionRequest());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('delete.cancelFailed'));
    } finally {
      setBusy(false);
    }
  };

  const confirmPermanent = async () => {
    if (busy || confirming || confirmation !== CONFIRMATION) return;
    setBusy(true);
    setConfirming(true);
    setConfirmResult(null);
    setError(null);
    try {
      await confirmDeletion(confirmKey.current, confirmation);
      markDeletionProcessing();
      try {
        await signOut('logout');
      } catch {
        // The processing screen already replaces this page.
      }
    } catch (err) {
      const classified = classifyDeletionConfirmError(err);
      if (classified.kind === 'already-closed') {
        markDeletionProcessing();
        try {
          await signOut('logout');
        } catch {
          // The processing screen already replaces this page.
        }
        return;
      }
      setConfirmResult(classified);
      setConfirming(false);
      setBusy(false);
    }
  };

  const goBack = () => {
    if (confirming) return;
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }
    const names = navigation.getState()?.routeNames ?? [];
    if (names.includes('AccountSuspended')) {
      navigation.navigate('AccountSuspended');
      return;
    }
    if (names.includes('Settings')) {
      navigation.navigate('Settings');
    }
  };

  return (
    <ScreenContainer padded={false}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <TouchableOpacity
          onPress={goBack}
          disabled={confirming}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel={t('delete.back')}
          accessibilityState={{ disabled: confirming }}
        >
          <Ionicons name={backIcon()} size={24} color={confirming ? colors.textSecondary : colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('delete.title')}</Text>
        <View style={styles.backButton} />
      </View>
      <FormKeyboardAvoiding>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
      >
        <Text style={styles.body}>
          {closureReady ? t('delete.permanentIntro') : t('delete.requestIntro')}
        </Text>
        <Text style={styles.body}>
          {t('delete.pending')}
        </Text>
        {loading ? <ActivityIndicator color={colors.primary} /> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {view?.eligibility.status === 'unavailable' ? (
          <Text style={styles.body}>{t('delete.statusUnavailable')}</Text>
        ) : null}
        {view?.selfOrigin ? <Text style={styles.status}>{t('delete.requested')}</Text> : null}
        {view?.staffOrigin ? (
          <Text style={styles.body}>
            {t('delete.staffAlso')}
          </Text>
        ) : null}
        {view?.eligibility.status === 'blocked' ? view.eligibility.blockers.map((blocker) => (
          <View key={`${blocker.engagementId}:${blocker.code}:${blocker.paymentId ?? ''}`} style={styles.blocker}>
            <Text style={styles.blockerTitle}>{blocker.engagementTitle}</Text>
            <Text style={styles.body}>{blocker.explanation}</Text>
            <Text style={styles.body}>{resolutionHint(blocker)}</Text>
          </View>
        )) : null}
        <Text
          style={styles.link}
          accessibilityRole="link"
          accessibilityLabel={t('delete.contact', { email: SUPPORT_EMAIL })}
          onPress={() => {
            void contactSupport();
          }}
        >
          {t('delete.contact', { email: SUPPORT_EMAIL })}
        </Text>
        <Text style={styles.note}>{t('delete.emailNote')}</Text>
        {!view?.selfOrigin ? (
          <Button title={t('delete.request')} onPress={() => { void requestDeletion(); }} disabled={busy || loading || confirming || confirmResult?.kind === 'uncertain'} />
        ) : (
          <Button title={t('delete.cancelRequest')} variant="secondary" onPress={() => { void cancelRequest(); }} disabled={busy || loading || confirming || confirmResult?.kind === 'uncertain'} />
        )}
        {confirming ? (
          <View accessibilityRole="progressbar" accessibilityLabel={t('delete.waitTitle')} style={styles.blocker}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.status} accessibilityLiveRegion="polite">{t('delete.waitTitle')}</Text>
            <Text style={styles.body}>{t('delete.waitBody')}</Text>
          </View>
        ) : null}
        {canConfirm && !confirming ? (
          <View style={styles.blocker}>
            <Text style={styles.body}>{t('delete.typePhraseBefore')}</Text>
            <View style={styles.phraseBox}>
              <Text
                style={styles.requiredPhrase}
                accessibilityLabel={CONFIRMATION}
                selectable
              >
                {CONFIRMATION}
              </Text>
            </View>
            <Text style={styles.body}>{t('delete.typePhraseAfter')}</Text>
            <TextInput
              accessibilityLabel={t('delete.typeLabel')}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!confirming}
              value={confirmation}
              onChangeText={setConfirmation}
              style={styles.input}
            />
            <Button
              title={t('delete.permanent')}
              onPress={() => { void confirmPermanent(); }}
              disabled={busy || confirming || confirmation !== CONFIRMATION}
            />
          </View>
        ) : null}
        {confirmResult?.kind === 'uncertain' ? (
          <View style={styles.blocker}>
            <Text style={styles.status}>{t('delete.uncertainTitle')}</Text>
            <Text style={styles.body}>{t('delete.uncertainBody')}</Text>
            <Button
              title={t('delete.checkAgain')}
              onPress={() => { void confirmPermanent(); }}
              disabled={busy || confirming || confirmation !== CONFIRMATION}
            />
          </View>
        ) : null}
        {confirmResult?.kind === 'failed' ? (
          <View style={styles.blocker}>
            <Text style={styles.error}>{confirmResult.message}</Text>
            <Button
              title={confirmResult.recovery === 'retry-same-key' ? t('delete.tryAgain') : t('delete.refreshStatus')}
              variant="secondary"
              onPress={() => {
                if (confirmResult.recovery === 'retry-same-key') {
                  void confirmPermanent();
                  return;
                }
                setConfirmResult(null);
                setLoading(true);
                void load();
              }}
              disabled={busy || confirming}
            />
          </View>
        ) : null}
        {error && !confirmResult ? <Button title={t('delete.tryAgain')} variant="secondary" onPress={() => { setLoading(true); void load(); }} disabled={busy || confirming} /> : null}
      </ScrollView>
      </FormKeyboardAvoiding>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.screen,
    paddingVertical: spacing.md,
  },
  backButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { ...typography.h3, color: colors.text },
  content: { paddingHorizontal: spacing.screen, paddingBottom: spacing.xxxl, gap: spacing.md },
  status: { ...typography.h3, color: colors.text },
  body: { ...typography.body, color: colors.textSecondary },
  blocker: { gap: spacing.xs },
  blockerTitle: { ...typography.body, color: colors.text, fontWeight: '600' },
  error: { ...typography.body, color: colors.error },
  link: { ...typography.body, color: colors.primary },
  phraseBox: { alignSelf: 'stretch', direction: 'ltr' },
  requiredPhrase: {
    ...typography.body,
    color: colors.text,
    fontWeight: '700',
    writingDirection: 'ltr',
    textAlign: 'left',
  },
  input: {
    borderWidth: 1,
    borderColor: colors.textSecondary,
    borderRadius: 8,
    ...typography.body,
    padding: spacing.sm,
    color: colors.text,
    writingDirection: 'ltr',
    textAlign: 'left',
  },
  note: { ...typography.caption, color: colors.textSecondary },
});
