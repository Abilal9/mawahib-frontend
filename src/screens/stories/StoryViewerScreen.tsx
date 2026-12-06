import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenContainer from '../../components/ui/ScreenContainer';
import ConfirmActionModal from '../../components/ui/ConfirmActionModal';
import ContentReportSheet from '../../components/report/ContentReportSheet';
import UserAvatar from '../../components/ui/UserAvatar';
import StoryViewersSheet from '../../components/stories/StoryViewersSheet';
import { colors, spacing, typography } from '../../theme';
import { ScreenProps } from '../../navigation/types';
import { t } from '../../i18n/runtime';
import { ApiError, storyMediaSource } from '../../lib/apiClient';
import { storiesApi, type StoryItem } from '../../services/storiesApi';
import { storyViewRecorder } from '../../lib/storyViewRecorder';
import {
  STORY_PLAY_MS,
  STORY_UNAVAILABLE_ADVANCE_MS,
  indexAfterStoryRemoval,
  isStoryNavigationTap,
  nextAuthorAfter,
  previousAuthorBefore,
  shouldPauseStoryPlayback,
  storyTapDirection,
} from '../../lib/storyPlayback';

type EntryIndex = 'first' | 'last';

export default function StoryViewerScreen({ route, navigation }: ScreenProps<'StoryViewer'>) {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const sourceMode = route.params.source ?? (route.params.authorIds?.length ? 'home' : 'profile');
  const authorIds = route.params.authorIds ?? [route.params.authorId];

  const [authorId, setAuthorId] = useState(route.params.authorId);
  const [entryIndex, setEntryIndex] = useState<EntryIndex>('first');
  const [items, setItems] = useState<StoryItem[]>([]);
  const [index, setIndex] = useState(0);
  const [media, setMedia] = useState<{ uri: string; headers: { Authorization: string } } | null>(null);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'unavailable' | 'error'>('loading');
  const [imageReady, setImageReady] = useState(false);
  const [holding, setHolding] = useState(false);
  const [pausedExplicit, setPausedExplicit] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [actionStoryId, setActionStoryId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [progress, setProgress] = useState(0);
  const [authorCard, setAuthorCard] = useState<{
    displayName: string;
    avatarUrl: string | null;
  } | null>(null);
  const [viewersOpen, setViewersOpen] = useState(false);

  const skew = useRef(0);
  const pressStartedAt = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef = useRef<number | null>(null);
  const playStartedAt = useRef<number | null>(null);
  const elapsedBeforePause = useRef(0);
  const generation = useRef(0);
  const mediaGen = useRef(0);
  const seenUnavailable = useRef<Set<string>>(new Set());
  const itemsRef = useRef<StoryItem[]>([]);
  const indexRef = useRef(0);
  const authorIdRef = useRef(authorId);

  const current = items[index] ?? null;
  const modalOpen = confirm || reportOpen || deleting || viewersOpen;
  const actionStoryStillPresent = Boolean(
    actionStoryId && items.some((item) => item.id === actionStoryId),
  );

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  useEffect(() => {
    indexRef.current = index;
  }, [index]);
  useEffect(() => {
    authorIdRef.current = authorId;
  }, [authorId]);

  const clearPlayTimers = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      setAppActive(next === 'active');
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    setAuthorId(route.params.authorId);
    setEntryIndex('first');
  }, [route.params.authorId]);

  const closeViewer = useCallback(() => {
    clearPlayTimers();
    setViewersOpen(false);
    navigation.goBack();
  }, [clearPlayTimers, navigation]);

  const goToAuthor = useCallback((nextId: string | null, entry: EntryIndex = 'first') => {
    if (!nextId) {
      closeViewer();
      return;
    }
    setEntryIndex(entry);
    setAuthorId(nextId);
  }, [closeViewer]);

  const advanceAfterRemoval = useCallback((removedId: string) => {
    const prev = itemsRef.current;
    const removedAt = prev.findIndex((item) => item.id === removedId);
    if (removedAt < 0) return;

    const remaining = prev.filter((item) => item.id !== removedId);
    const next = indexAfterStoryRemoval(removedAt, remaining.length);
    if (next === 'noop') return;

    clearPlayTimers();
    elapsedBeforePause.current = 0;
    playStartedAt.current = null;
    setImageReady(false);
    setProgress(0);
    itemsRef.current = remaining;
    setItems(remaining);

    if (next === 'advance-author') {
      goToAuthor(
        nextAuthorAfter({
          source: sourceMode,
          authorId: authorIdRef.current,
          authorIds,
        }),
        'first',
      );
      return;
    }

    indexRef.current = next;
    setIndex(next);
    setPhase('ready');
  }, [authorIds, clearPlayTimers, goToAuthor, sourceMode]);

  const loadList = useCallback(async (id: string, entry: EntryIndex) => {
    clearPlayTimers();
    const gen = ++generation.current;
    setItems([]);
    itemsRef.current = [];
    setIndex(0);
    indexRef.current = 0;
    setMedia(null);
    setImageReady(false);
    setProgress(0);
    setPhase('loading');
    setDeleteError(null);
    setConfirm(false);
    setReportOpen(false);
    setViewersOpen(false);
    setActionStoryId(null);
    setAuthorCard(null);
    try {
      const page = await storiesApi.author(id);
      if (generation.current !== gen) return;
      skew.current = Date.parse(page.serverNow) - Date.now();
      if (page.author) {
        setAuthorCard({
          displayName: page.author.displayName,
          avatarUrl: page.author.avatarUrl,
        });
      }
      const live = page.items.filter((item) => {
        const remaining = Date.parse(item.expiresAt) - (Date.now() + skew.current);
        return remaining > 0 && !seenUnavailable.current.has(item.id);
      });
      if (live.length === 0) {
        setItems([]);
        itemsRef.current = [];
        setPhase('unavailable');
        return;
      }
      const start = entry === 'last' ? live.length - 1 : 0;
      itemsRef.current = live;
      indexRef.current = start;
      setItems(live);
      setIndex(start);
      setPhase('ready');
    } catch {
      if (generation.current !== gen) return;
      setPhase('error');
    }
  }, [clearPlayTimers]);

  useEffect(() => {
    void loadList(authorId, entryIndex);
  }, [authorId, entryIndex, loadList]);

  useEffect(() => {
    if (!current) return;
    const storyId = current.id;
    const gen = ++mediaGen.current;
    setMedia(null);
    setImageReady(false);
    setProgress(0);
    setPhase('loading');
    elapsedBeforePause.current = 0;
    playStartedAt.current = null;
    clearPlayTimers();

    let cancelled = false;
    const load = async (refresh: boolean) => {
      try {
        const next = await storyMediaSource(storyId, refresh);
        if (cancelled || mediaGen.current !== gen) return;
        setMedia(next);
        setPhase('ready');
      } catch (error) {
        if (cancelled || mediaGen.current !== gen) return;
        if (error instanceof ApiError && error.status === 401 && !refresh) {
          await load(true);
          return;
        }
        seenUnavailable.current.add(storyId);
        setPhase('unavailable');
      }
    };
    void load(false);
    return () => {
      cancelled = true;
      clearPlayTimers();
    };
  }, [current?.id, clearPlayTimers]);

  useEffect(() => {
    if (!current) return;
    const storyId = current.id;
    const remaining = Date.parse(current.expiresAt) - (Date.now() + skew.current);
    const timer = setTimeout(() => {
      seenUnavailable.current.add(storyId);
      if (actionStoryId === storyId && (confirm || reportOpen)) {
        setConfirm(false);
        setReportOpen(false);
        setActionStoryId(null);
      }
      advanceAfterRemoval(storyId);
    }, Math.max(0, remaining));
    return () => clearTimeout(timer);
  }, [current?.id, current?.expiresAt, actionStoryId, confirm, reportOpen, advanceAfterRemoval]);

  useEffect(() => {
    if (actionStoryId && !actionStoryStillPresent) {
      setConfirm(false);
      setReportOpen(false);
      setActionStoryId(null);
    }
  }, [actionStoryId, actionStoryStillPresent]);

  const step = useCallback((direction: -1 | 1) => {
    clearPlayTimers();
    elapsedBeforePause.current = 0;
    playStartedAt.current = null;
    setProgress(direction > 0 ? 1 : 0);
    setImageReady(false);

    const list = itemsRef.current;
    const at = indexRef.current;

    if (direction > 0) {
      if (at + 1 < list.length) {
        const next = at + 1;
        indexRef.current = next;
        setIndex(next);
        return;
      }
      goToAuthor(
        nextAuthorAfter({
          source: sourceMode,
          authorId: authorIdRef.current,
          authorIds,
        }),
        'first',
      );
      return;
    }

    if (at > 0) {
      const next = at - 1;
      indexRef.current = next;
      setIndex(next);
      return;
    }
    const prevAuthor = previousAuthorBefore({
      source: sourceMode,
      authorId: authorIdRef.current,
      authorIds,
    });
    if (prevAuthor) {
      goToAuthor(prevAuthor, 'last');
      return;
    }
    closeViewer();
  }, [authorIds, clearPlayTimers, closeViewer, goToAuthor, sourceMode]);

  useEffect(() => {
    if (phase !== 'unavailable' && phase !== 'error') return;
    const failedId = current?.id ?? null;
    const timer = setTimeout(() => {
      if (failedId) {
        seenUnavailable.current.add(failedId);
        advanceAfterRemoval(failedId);
        return;
      }
      goToAuthor(
        nextAuthorAfter({
          source: sourceMode,
          authorId: authorIdRef.current,
          authorIds,
        }),
        'first',
      );
    }, STORY_UNAVAILABLE_ADVANCE_MS);
    return () => clearTimeout(timer);
  }, [phase, current?.id, advanceAfterRemoval, authorIds, goToAuthor, sourceMode]);

  const paused = shouldPauseStoryPlayback({
    appActive,
    imageReady: phase === 'ready' && imageReady && Boolean(media),
    holding: holding || pausedExplicit,
    modalOpen,
  });

  useEffect(() => {
    if (!current) return;
    storyViewRecorder.observe({
      storyId: current.id,
      phase,
      imageReady,
      hasMedia: Boolean(media),
      focused,
      appActive,
      canDelete: Boolean(current.canDelete),
      viewedByMe: current.viewedByMe === true,
      seenUnavailable: seenUnavailable.current.has(current.id),
    });
  }, [
    current?.id,
    current?.canDelete,
    current?.viewedByMe,
    phase,
    imageReady,
    media,
    focused,
    appActive,
  ]);

  useEffect(() => {
    clearPlayTimers();
    if (paused || phase !== 'ready' || !imageReady || !media || !current) {
      if (playStartedAt.current != null) {
        elapsedBeforePause.current += Date.now() - playStartedAt.current;
        playStartedAt.current = null;
      }
      return;
    }

    const gen = mediaGen.current;
    const storyId = current.id;
    playStartedAt.current = Date.now();
    const remaining = Math.max(0, STORY_PLAY_MS - elapsedBeforePause.current);

    const tick = () => {
      if (mediaGen.current !== gen) return;
      const started = playStartedAt.current;
      if (started == null) return;
      const elapsed = elapsedBeforePause.current + (Date.now() - started);
      setProgress(Math.min(1, elapsed / STORY_PLAY_MS));
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    timerRef.current = setTimeout(() => {
      if (mediaGen.current !== gen || itemsRef.current[indexRef.current]?.id !== storyId) return;
      setProgress(1);
      step(1);
    }, remaining);

    return () => {
      clearPlayTimers();
    };
  }, [paused, phase, imageReady, media, current?.id, step, clearPlayTimers]);

  const openDelete = () => {
    if (!current) return;
    setDeleteError(null);
    setActionStoryId(current.id);
    setConfirm(true);
  };

  const openReport = () => {
    if (!current) return;
    setActionStoryId(current.id);
    setReportOpen(true);
  };

  const remove = async () => {
    if (!actionStoryId || deleting) return;
    const targetId = actionStoryId;
    setDeleting(true);
    setDeleteError(null);
    try {
      await storiesApi.remove(targetId);
      setConfirm(false);
      setActionStoryId(null);
      seenUnavailable.current.add(targetId);
      advanceAfterRemoval(targetId);
    } catch {
      setDeleteError(t('story.deleteFailed'));
    } finally {
      setDeleting(false);
    }
  };

  const onZonePressIn = () => {
    pressStartedAt.current = Date.now();
    setHolding(true);
  };

  const onZonePressOut = (side: 'left' | 'right') => {
    const held = Date.now() - pressStartedAt.current;
    setHolding(false);
    if (isStoryNavigationTap(held)) {
      step(storyTapDirection(side));
    }
  };

  return (
    <ScreenContainer padded={false} safeTop={false} backgroundColor="#000">
      <StatusBar style="light" />
      <View style={[styles.progressRow, { paddingTop: insets.top + spacing.xs }]}>
        {items.map((item, itemIndex) => (
          <View key={item.id} style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                {
                  width:
                    itemIndex < index
                      ? '100%'
                      : itemIndex === index
                        ? `${Math.round(progress * 100)}%`
                        : '0%',
                },
              ]}
            />
          </View>
        ))}
      </View>

      <View style={styles.top}>
        <View style={styles.topStart}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('compose.close')}
            onPress={closeViewer}
            hitSlop={12}
            style={styles.iconHit}
          >
            <Ionicons name="close" size={28} color={colors.white} />
          </Pressable>
          {authorCard ? (
            <View
              style={styles.authorHeader}
              accessibilityRole="header"
              accessibilityLabel={t('story.authorHeader', { name: authorCard.displayName })}
            >
              <UserAvatar uri={authorCard.avatarUrl} size={32} />
              <Text style={styles.authorName} numberOfLines={1}>
                {authorCard.displayName}
              </Text>
            </View>
          ) : null}
        </View>
        {current?.staffHidden ? (
          <Text style={styles.hidden}>{t('story.hidden')}</Text>
        ) : (
          <View style={styles.iconHit} />
        )}
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={pausedExplicit ? t('story.resume') : t('story.pause')}
            onPress={() => setPausedExplicit((value) => !value)}
            style={styles.iconHit}
          >
            <Ionicons
              name={pausedExplicit ? 'play' : 'pause'}
              size={22}
              color={colors.white}
            />
          </Pressable>
          {current?.canDelete ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('story.delete')}
              onPress={openDelete}
              style={styles.iconHit}
            >
              <Ionicons name="trash-outline" size={24} color={colors.white} />
            </Pressable>
          ) : null}
          {current?.canReport ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('story.report')}
              onPress={openReport}
              style={styles.iconHit}
            >
              <Ionicons name="flag-outline" size={24} color={colors.white} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={styles.stage}>
        {phase === 'loading' || (phase === 'ready' && !media) ? (
          <ActivityIndicator color={colors.white} accessibilityLabel={t('story.loading')} />
        ) : null}
        {phase === 'ready' && media && current ? (
          <Image
            key={current.id}
            source={media}
            style={styles.image}
            contentFit="contain"
            cachePolicy="none"
            accessibilityIgnoresInvertColors
            onLoad={() => {
              if (itemsRef.current[indexRef.current]?.id === current.id) {
                setImageReady(true);
              }
            }}
            onError={() => {
              if (itemsRef.current[indexRef.current]?.id !== current.id) return;
              seenUnavailable.current.add(current.id);
              setPhase('unavailable');
            }}
          />
        ) : null}
        {phase === 'unavailable' || phase === 'error' ? (
          <View style={styles.messageWrap}>
            <Text style={styles.message}>
              {phase === 'error' ? t('story.loadFailed') : t('story.unavailable')}
            </Text>
            {phase === 'error' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('story.retry')}
                onPress={() => void loadList(authorId, entryIndex)}
                style={styles.retryBtn}
              >
                <Text style={styles.retryLabel}>{t('story.retry')}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {deleteError ? <Text style={styles.message}>{deleteError}</Text> : null}

        <View pointerEvents="box-none" style={styles.tapOverlay}>
          <Pressable
            style={styles.tapZone}
            accessibilityRole="button"
            accessibilityLabel={t('story.previous')}
            onPressIn={onZonePressIn}
            onPressOut={() => onZonePressOut('left')}
          />
          <View style={styles.tapGap} pointerEvents="none" />
          <Pressable
            style={styles.tapZone}
            accessibilityRole="button"
            accessibilityLabel={t('story.next')}
            onPressIn={onZonePressIn}
            onPressOut={() => onZonePressOut('right')}
          />
        </View>
      </View>

      {current?.canDelete && typeof current.viewCount === 'number' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('story.viewCountButton', { count: current.viewCount })}
          style={[styles.viewCountBtn, { bottom: Math.max(insets.bottom, spacing.lg) }]}
          onPress={() => setViewersOpen(true)}
        >
          <Ionicons name="eye-outline" size={18} color={colors.white} />
          <Text style={styles.viewCountLabel}>{current.viewCount}</Text>
        </Pressable>
      ) : null}

      <StoryViewersSheet
        visible={viewersOpen && Boolean(current?.canDelete)}
        storyId={current?.canDelete ? current.id : null}
        onClose={() => setViewersOpen(false)}
      />

      <ConfirmActionModal
        visible={confirm && actionStoryStillPresent}
        title={t('story.deleteTitle')}
        message=""
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        danger
        busy={deleting}
        onCancel={() => {
          if (!deleting) {
            setConfirm(false);
            setActionStoryId(null);
          }
        }}
        onConfirm={() => void remove()}
      />
      <ContentReportSheet
        visible={reportOpen && actionStoryStillPresent}
        title={t('story.report')}
        targetType="story"
        targetId={actionStoryId}
        onClose={() => {
          setReportOpen(false);
          setActionStoryId(null);
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  progressRow: {
    direction: 'ltr',
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xs,
  },
  progressTrack: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.28)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.white,
  },
  top: {
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  topStart: {
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
    gap: spacing.xs,
  },
  authorHeader: {
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    minWidth: 0,
    gap: spacing.xs,
    paddingRight: spacing.sm,
  },
  authorName: {
    ...typography.label,
    color: colors.white,
    flexShrink: 1,
  },
  viewCountBtn: {
    position: 'absolute',
    left: spacing.md,
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.45)',
    zIndex: 3,
  },
  viewCountLabel: {
    ...typography.label,
    color: colors.white,
    fontWeight: '700',
  },
  actions: {
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  iconHit: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hidden: { ...typography.caption, color: colors.white },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  messageWrap: { alignItems: 'center', gap: spacing.md, padding: spacing.lg },
  message: {
    ...typography.body,
    color: colors.white,
    textAlign: 'center',
  },
  retryBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryLabel: { ...typography.bodySmall, color: colors.white, fontWeight: '600' },
  tapOverlay: {
    ...StyleSheet.absoluteFill,
    direction: 'ltr',
    flexDirection: 'row',
  },
  tapZone: {
    flex: 35,
  },
  tapGap: {
    flex: 30,
  },
});
