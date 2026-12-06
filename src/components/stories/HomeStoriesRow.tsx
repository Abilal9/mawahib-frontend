import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  I18nManager,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import UserAvatar from '../ui/UserAvatar';
import { colors, spacing, typography } from '../../theme';
import { t } from '../../i18n/runtime';
import { storiesApi, type StoryAuthorCard } from '../../services/storiesApi';
import { storyViewRecorder } from '../../lib/storyViewRecorder';
import type { AuthenticatedStackParamList } from '../../navigation/types';

export default function HomeStoriesRow({ refreshKey }: { refreshKey: number }) {
  const navigation = useNavigation<NativeStackNavigationProp<AuthenticatedStackParamList>>();
  const [authors, setAuthors] = useState<StoryAuthorCard[]>([]);
  const [nextExpiryAt, setNextExpiryAt] = useState<string | null>(null);
  const skew = useRef(0);
  const interacting = useRef(false);

  const load = useCallback(async () => {
    try {
      await storyViewRecorder.settle();
      const page = await storiesApi.feed();
      skew.current = Date.parse(page.serverNow) - Date.now();
      // Still refresh data while interacting; FlatList keeps its offset unless
      // the data identity forces a full remount (stable author ids).
      setAuthors(page.authors);
      setNextExpiryAt(page.nextExpiryAt);
    } catch {
      if (!interacting.current) setAuthors([]);
      setNextExpiryAt(null);
    }
  }, []);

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

  // Server order: self, unviewed, then fully viewed (oldest completion first).
  // inverted in LTR places index 0 at the physical right so viewed groups sit
  // at the far left without RTL auto-reversal undoing the layout.
  const invertForPhysicalRight = !I18nManager.isRTL;

  return (
    <View accessibilityRole="list" accessibilityLabel={t('story.row')}>
      <FlatList
        horizontal
        inverted={invertForPhysicalRight}
        data={authors}
        keyExtractor={(item) => item.user.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.list}
        onScrollBeginDrag={() => {
          interacting.current = true;
        }}
        onScrollEndDrag={() => {
          interacting.current = false;
        }}
        onMomentumScrollEnd={() => {
          interacting.current = false;
        }}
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
  list: { paddingHorizontal: spacing.screen, paddingVertical: spacing.sm, gap: spacing.md },
  item: { width: 72, alignItems: 'center' },
  ring: { borderWidth: 2, borderRadius: 32, padding: 2 },
  unviewedRing: { borderColor: colors.primary },
  viewedRing: { borderColor: colors.textSecondary },
  name: { ...typography.caption, marginTop: spacing.xs, textAlign: 'center' },
});
