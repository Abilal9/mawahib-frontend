import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  I18nManager,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import ScreenContainer from '../../components/ui/ScreenContainer';
import ConfirmActionModal from '../../components/ui/ConfirmActionModal';
import ContentReportSheet from '../../components/report/ContentReportSheet';
import { colors, spacing, typography } from '../../theme';
import { ScreenProps } from '../../navigation/types';
import { t } from '../../i18n/runtime';
import { ApiError, storyMediaSource } from '../../lib/apiClient';
import { storiesApi, type StoryItem } from '../../services/storiesApi';

export default function StoryViewerScreen({ route, navigation }: ScreenProps<'StoryViewer'>) {
  const { authorId } = route.params;
  const [items, setItems] = useState<StoryItem[]>([]);
  const [index, setIndex] = useState(0);
  const [source, setSource] = useState<{ uri: string; headers: { Authorization: string } } | null>(null);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'unavailable' | 'error'>('loading');
  const [confirm, setConfirm] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const skew = React.useRef(0);

  const current = items[index];

  const loadList = async () => {
    setItems([]);
    setIndex(0);
    setSource(null);
    setPhase('loading');
    try {
      const page = await storiesApi.author(authorId);
      skew.current = Date.parse(page.serverNow) - Date.now();
      if (page.items.length === 0) {
        setItems([]);
        setPhase('unavailable');
        return;
      }
      setItems(page.items);
      setIndex(0);
      setPhase('ready');
    } catch {
      setPhase('error');
    }
  };

  useEffect(() => {
    void loadList();
  }, [authorId]);

  useEffect(() => {
    if (!current) return;
    setSource(null);
    setPhase('loading');
    let cancelled = false;
    const load = async (refresh: boolean) => {
      try {
        const next = await storyMediaSource(current.id, refresh);
        if (!cancelled) {
          setSource(next);
          setPhase('ready');
        }
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 401 && !refresh) {
          await load(true);
          return;
        }
        setPhase('unavailable');
      }
    };
    void load(false);
    return () => {
      cancelled = true;
    };
  }, [current?.id]);

  useEffect(() => {
    if (!current) return;
    const remaining = Date.parse(current.expiresAt) - (Date.now() + skew.current);
    const timer = setTimeout(() => {
      setItems((prev) => prev.filter((item) => item.id !== current.id));
    }, Math.max(0, remaining));
    return () => clearTimeout(timer);
  }, [current?.id, current?.expiresAt]);

  useEffect(() => {
    if (phase === 'ready' && items.length === 0) setPhase('unavailable');
    if (index >= items.length && items.length > 0) setIndex(items.length - 1);
  }, [items.length, index, phase]);

  const step = (direction: -1 | 1) => {
    const delta = I18nManager.isRTL ? -direction : direction;
    const next = index + delta;
    if (next < 0 || next >= items.length) {
      navigation.goBack();
      return;
    }
    setSource(null);
    setIndex(next);
  };

  const remove = async () => {
    if (!current || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await storiesApi.remove(current.id);
      setConfirm(false);
      setItems((prev) => prev.filter((item) => item.id !== current.id));
    } catch {
      setDeleteError(t('story.deleteFailed'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <ScreenContainer padded={false} backgroundColor="#000">
      <StatusBar style="light" />
      <View style={styles.top}>
        <TouchableClose onPress={() => navigation.goBack()} />
        {current?.staffHidden ? <Text style={styles.hidden}>{t('story.hidden')}</Text> : null}
        <View style={styles.actions}>
          {current?.canDelete ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t('story.delete')} onPress={() => { setDeleteError(null); setConfirm(true); }}>
              <Ionicons name="trash-outline" size={24} color={colors.white} />
            </Pressable>
          ) : null}
          {current?.canReport ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t('story.report')} onPress={() => setReportOpen(true)}>
              <Ionicons name="flag-outline" size={24} color={colors.white} />
            </Pressable>
          ) : null}
        </View>
      </View>
      <View style={styles.stage}>
        {phase === 'loading' || (phase === 'ready' && !source) ? (
          <ActivityIndicator color={colors.white} accessibilityLabel={t('story.loading')} />
        ) : null}
        {phase === 'ready' && source ? (
          <Image
            source={source}
            style={styles.image}
            contentFit="contain"
            cachePolicy="none"
            accessibilityIgnoresInvertColors
            onError={() => setPhase('unavailable')}
          />
        ) : null}
        {phase === 'unavailable' || phase === 'error' ? (
          <Text style={styles.message}>{phase === 'error' ? t('story.loadFailed') : t('story.unavailable')}</Text>
        ) : null}
        {deleteError ? <Text style={styles.message}>{deleteError}</Text> : null}
        <Pressable
          style={styles.left}
          accessibilityRole="button"
          accessibilityLabel={t('story.previous')}
          onPress={() => step(-1)}
        />
        <Pressable
          style={styles.right}
          accessibilityRole="button"
          accessibilityLabel={t('story.next')}
          onPress={() => step(1)}
        />
      </View>
      <ConfirmActionModal
        visible={confirm}
        title={t('story.deleteTitle')}
        message=""
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        danger
        busy={deleting}
        onCancel={() => { if (!deleting) setConfirm(false); }}
        onConfirm={() => void remove()}
      />
      <ContentReportSheet
        visible={reportOpen}
        title={t('story.report')}
        targetType="story"
        targetId={current?.id ?? null}
        onClose={() => setReportOpen(false)}
      />
    </ScreenContainer>
  );
}

function TouchableClose({ onPress }: { onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('compose.close')} onPress={onPress}>
      <Ionicons name="close" size={28} color={colors.white} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: spacing.lg },
  actions: { flexDirection: 'row', gap: spacing.md },
  hidden: { ...typography.caption, color: colors.white },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  message: { ...typography.body, color: colors.white, textAlign: 'center', padding: spacing.lg },
  left: { position: 'absolute', left: 0, top: 0, bottom: 0, width: '35%' },
  right: { position: 'absolute', right: 0, top: 0, bottom: 0, width: '35%' },
});
