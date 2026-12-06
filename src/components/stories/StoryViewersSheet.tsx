import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import UserAvatar from '../ui/UserAvatar';
import { colors, spacing, typography } from '../../theme';
import { t } from '../../i18n/runtime';
import { storiesApi, type StoryViewerUser } from '../../services/storiesApi';

type Props = {
  visible: boolean;
  storyId: string | null;
  onClose: () => void;
};

export default function StoryViewersSheet({ visible, storyId, onClose }: Props) {
  const [items, setItems] = useState<StoryViewerUser[]>([]);
  const [viewCount, setViewCount] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (id: string) => {
    setLoading(true);
    setError(null);
    try {
      const page = await storiesApi.viewers(id);
      setItems(page.items.map((row) => row.user));
      setViewCount(page.viewCount);
      setNextCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch {
      setItems([]);
      setViewCount(0);
      setNextCursor(null);
      setHasMore(false);
      setError(t('story.viewersFailed'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!visible || !storyId) return;
    void load(storyId);
  }, [visible, storyId, load]);

  useEffect(() => {
    if (visible) return;
    setItems([]);
    setError(null);
    setNextCursor(null);
    setHasMore(false);
  }, [visible]);

  const loadMore = async () => {
    if (!storyId || !hasMore || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await storiesApi.viewers(storyId, nextCursor);
      setItems((prev) => {
        const seen = new Set(prev.map((user) => user.id));
        return [
          ...prev,
          ...page.items.map((row) => row.user).filter((user) => !seen.has(user.id)),
        ];
      });
      setViewCount(page.viewCount);
      setNextCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch {
      setError(t('story.viewersFailed'));
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(event) => event.stopPropagation()}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>{t('story.viewers')}</Text>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('compose.close')}
            >
              <Ionicons name="close" size={22} color={colors.text} />
            </TouchableOpacity>
          </View>

          {loading ? (
            <View style={styles.center}>
              <ActivityIndicator color={colors.primary} accessibilityLabel={t('story.loading')} />
            </View>
          ) : error ? (
            <View style={styles.center}>
              <Text style={styles.errorText}>{error}</Text>
              {storyId ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={t('story.retry')}
                  onPress={() => void load(storyId)}
                >
                  <Text style={styles.retry}>{t('story.retry')}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : items.length === 0 ? (
            <View style={styles.center}>
              <Text style={styles.empty}>{t('story.viewersEmpty')}</Text>
              <Text style={styles.count}>{t('story.viewCount', { count: viewCount })}</Text>
            </View>
          ) : (
            <FlatList
              data={items}
              keyExtractor={(item) => item.id}
              style={styles.list}
              onEndReached={() => void loadMore()}
              onEndReachedThreshold={0.4}
              ListHeaderComponent={
                <Text style={styles.count}>{t('story.viewCount', { count: viewCount })}</Text>
              }
              ListFooterComponent={
                loadingMore ? (
                  <ActivityIndicator
                    style={{ marginVertical: spacing.md }}
                    color={colors.primary}
                  />
                ) : undefined
              }
              renderItem={({ item }) => (
                <View style={styles.row} accessibilityRole="text">
                  <UserAvatar uri={item.avatarUrl} size={44} style={styles.avatar} />
                  <Text style={styles.name} numberOfLines={1}>
                    {item.deleted ? t('profile.deletedUser') : item.displayName}
                  </Text>
                </View>
              )}
            />
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '75%',
    paddingBottom: spacing.xxl,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  title: { ...typography.h3, color: colors.text },
  list: { paddingHorizontal: spacing.screen },
  count: {
    ...typography.caption,
    color: colors.textSecondary,
    paddingVertical: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  name: { ...typography.label, color: colors.text, flex: 1 },
  center: {
    minHeight: 160,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    padding: spacing.lg,
  },
  empty: { ...typography.body, color: colors.textSecondary, textAlign: 'center' },
  errorText: { ...typography.body, color: colors.error, textAlign: 'center' },
  retry: { ...typography.label, color: colors.primary },
});
