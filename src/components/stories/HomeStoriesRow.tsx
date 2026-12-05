import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import UserAvatar from '../ui/UserAvatar';
import { colors, spacing, typography } from '../../theme';
import { t } from '../../i18n/runtime';
import { storiesApi, type StoryAuthorCard } from '../../services/storiesApi';
import type { AuthenticatedStackParamList } from '../../navigation/types';

export default function HomeStoriesRow({ refreshKey }: { refreshKey: number }) {
  const navigation = useNavigation<NativeStackNavigationProp<AuthenticatedStackParamList>>();
  const [authors, setAuthors] = useState<StoryAuthorCard[]>([]);

  const load = useCallback(async () => {
    try {
      const page = await storiesApi.feed();
      setAuthors(page.authors);
    } catch {
      setAuthors([]);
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

  if (authors.length === 0) return null;

  return (
    <View accessibilityRole="list" accessibilityLabel={t('story.row')}>
      <FlatList
        horizontal
        data={authors}
        keyExtractor={(item) => item.user.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={item.isSelf ? t('story.yourStory') : item.user.displayName}
            style={styles.item}
            onPress={() =>
              navigation.navigate('StoryViewer', {
                authorId: item.user.id,
                authorIds: authors.map((author) => author.user.id),
                source: 'home',
              })
            }
          >
            <View style={[styles.ring, item.hasHidden ? styles.hiddenRing : null]}>
              <UserAvatar uri={item.user.avatarUrl} size={56} />
            </View>
            <Text style={styles.name} numberOfLines={1}>
              {item.isSelf ? t('story.yourStory') : item.user.displayName}
            </Text>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: spacing.screen, paddingVertical: spacing.sm, gap: spacing.md },
  item: { width: 72, alignItems: 'center' },
  ring: { borderWidth: 2, borderColor: colors.primary, borderRadius: 32, padding: 2 },
  hiddenRing: { borderColor: colors.textSecondary },
  name: { ...typography.caption, marginTop: spacing.xs, textAlign: 'center' },
});
