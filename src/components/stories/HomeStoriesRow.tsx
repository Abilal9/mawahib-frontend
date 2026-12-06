import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import UserAvatar from '../ui/UserAvatar';
import { colors, spacing, typography } from '../../theme';
import { t } from '../../i18n/runtime';
import { storiesApi, type StoryAuthorCard } from '../../services/storiesApi';
import { storyViewRecorder } from '../../lib/storyViewRecorder';
import type { AuthenticatedStackParamList } from '../../navigation/types';

/**
 * Home story row is always physical left → right:
 * Your story, unseen connections, then fully viewed connections.
 * The list forces LTR layout so Arabic UI does not reverse that order;
 * Arabic names still render correctly inside each label.
 */
export default function HomeStoriesRow({ refreshKey }: { refreshKey: number }) {
  const navigation = useNavigation<NativeStackNavigationProp<AuthenticatedStackParamList>>();
  const [authors, setAuthors] = useState<StoryAuthorCard[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [nextExpiryAt, setNextExpiryAt] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const skew = useRef(0);
  const interacting = useRef(false);
  const pendingAuthors = useRef<StoryAuthorCard[] | null>(null);
  const pendingCursor = useRef<string | null | undefined>(undefined);
  const listRef = useRef<FlatList<StoryAuthorCard>>(null);
  const authorsRef = useRef<StoryAuthorCard[]>([]);

  useEffect(() => {
    authorsRef.current = authors;
  }, [authors]);

  const applyPage = useCallback(
    (next: StoryAuthorCard[], cursor: string | null, mode: 'replace' | 'append') => {
      const resolved =
        mode === 'append'
          ? (() => {
              const seen = new Set(authorsRef.current.map((item) => item.user.id));
              return [
                ...authorsRef.current,
                ...next.filter((item) => !seen.has(item.user.id)),
              ];
            })()
          : next;
      if (interacting.current) {
        pendingAuthors.current = resolved;
        pendingCursor.current = cursor;
        return;
      }
      pendingAuthors.current = null;
      pendingCursor.current = undefined;
      setAuthors(resolved);
      setNextCursor(cursor);
    },
    [],
  );

  const flushPending = useCallback(() => {
    interacting.current = false;
    if (pendingAuthors.current) {
      setAuthors(pendingAuthors.current);
      pendingAuthors.current = null;
    }
    if (pendingCursor.current !== undefined) {
      setNextCursor(pendingCursor.current);
      pendingCursor.current = undefined;
    }
  }, []);

  const load = useCallback(async () => {
    try {
      await storyViewRecorder.settle();
      const page = await storiesApi.feed();
      skew.current = Date.parse(page.serverNow) - Date.now();
      applyPage(page.authors, page.nextCursor, 'replace');
      setNextExpiryAt(page.nextExpiryAt ?? null);
    } catch {
      if (!interacting.current) {
        setAuthors([]);
        setNextCursor(null);
      } else {
        pendingAuthors.current = [];
        pendingCursor.current = null;
      }
      setNextExpiryAt(null);
    }
  }, [applyPage]);

  const loadMore = useCallback(async () => {
    // Still fetch while the user is scrolling; applyPage defers list updates
    // until momentum ends so cards do not jump mid-gesture.
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await storiesApi.feed(nextCursor);
      applyPage(page.authors, page.nextCursor, 'append');
      if (page.nextExpiryAt) {
        setNextExpiryAt((prev) => {
          if (!prev) return page.nextExpiryAt;
          return Date.parse(page.nextExpiryAt!) < Date.parse(prev)
            ? page.nextExpiryAt
            : prev;
        });
      }
    } catch {
      // Keep the already-loaded page; the next scroll can retry.
    } finally {
      setLoadingMore(false);
    }
  }, [applyPage, loadingMore, nextCursor]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useEffect(() => {
    if (!nextExpiryAt) return;
    const remaining = Date.parse(nextExpiryAt) - (Date.now() + skew.current);
    const timer = setTimeout(() => {
      void load();
    }, Math.max(5000, remaining));
    return () => clearTimeout(timer);
  }, [nextExpiryAt, load]);

  if (authors.length === 0) return null;

  return (
    <View accessibilityRole="list" accessibilityLabel={t('story.row')} style={styles.row}>
      <FlatList
        ref={listRef}
        horizontal
        inverted={false}
        style={styles.listDirection}
        data={authors}
        keyExtractor={(item) => item.user.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.list}
        initialScrollIndex={0}
        onScrollToIndexFailed={() => {
          listRef.current?.scrollToOffset({ offset: 0, animated: false });
        }}
        onScrollBeginDrag={() => {
          interacting.current = true;
        }}
        onScrollEndDrag={(event) => {
          // Slow drags may not emit momentum events; only flush when velocity is gone.
          if (Math.abs(event.nativeEvent.velocity?.x ?? 0) < 0.02) {
            flushPending();
          }
        }}
        onMomentumScrollEnd={flushPending}
        onEndReached={() => {
          void loadMore();
        }}
        onEndReachedThreshold={0.4}
        renderItem={({ item }) => {
          const unviewed = item.isSelf ? true : item.hasUnviewed !== false;
          const ringStyle = unviewed ? styles.unviewedRing : styles.viewedRing;
          const label = item.isSelf ? t('story.yourStory') : item.user.displayName;
          const a11y = item.isSelf
            ? item.hasHidden
              ? t('story.yourStoryHidden')
              : t('story.yourStory')
            : unviewed
              ? t('story.unviewedAuthor', { name: item.user.displayName })
              : t('story.viewedAuthor', { name: item.user.displayName });
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={a11y}
              style={styles.item}
              onPress={() =>
                navigation.navigate('StoryViewer', {
                  authorId: item.user.id,
                  authorIds: authors.map((author) => author.user.id),
                  source: 'home',
                })
              }
            >
              <View style={[styles.ring, ringStyle]}>
                <UserAvatar uri={item.user.avatarUrl} size={56} />
              </View>
              <Text style={styles.name} numberOfLines={1}>
                {label}
              </Text>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    direction: 'ltr',
  },
  listDirection: {
    direction: 'ltr',
  },
  list: {
    direction: 'ltr',
    flexDirection: 'row',
    paddingHorizontal: spacing.screen,
    paddingVertical: spacing.sm,
    gap: spacing.md,
  },
  item: { width: 72, alignItems: 'center' },
  ring: { borderWidth: 2, borderRadius: 32, padding: 2 },
  unviewedRing: { borderColor: colors.primary },
  viewedRing: { borderColor: colors.textSecondary },
  name: { ...typography.caption, marginTop: spacing.xs, textAlign: 'center' },
});
