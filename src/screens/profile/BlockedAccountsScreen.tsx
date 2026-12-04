import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import ScreenContainer from '../../components/ui/ScreenContainer';
import UserAvatar from '../../components/ui/UserAvatar';
import { backIcon } from '../../i18n/direction';
import { t } from '../../i18n/runtime';
import { ScreenProps } from '../../navigation/types';
import { blocksApi, BlockedAccount } from '../../services/blocksApi';
import { colors, radius, spacing, typography } from '../../theme';

export default function BlockedAccountsScreen({
  navigation,
}: ScreenProps<'BlockedAccounts'>) {
  const [items, setItems] = useState<BlockedAccount[]>([]);
  const cursorRef = useRef<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async (mode: 'first' | 'more') => {
    setLoading(true);
    setError(null);
    try {
      const page = await blocksApi.list(mode === 'more' ? cursorRef.current : null);
      setItems((current) => (mode === 'more' ? [...current, ...page.items] : page.items));
      cursorRef.current = page.nextCursor;
      setHasMore(page.hasMore);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('profile.tryAgain'));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load('first');
    }, [load]),
  );

  const unblock = (account: BlockedAccount) => {
    Alert.alert(t('profile.unblockTitle'), t('profile.unblockBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('profile.unblock'),
        onPress: () => {
          setBusyId(account.userId);
          void blocksApi
            .unblock(account.userId)
            .then(() => {
              setItems((current) => current.filter((item) => item.userId !== account.userId));
            })
            .catch((e) => {
              Alert.alert(
                t('profile.couldNotBlock'),
                e instanceof Error ? e.message : t('profile.tryAgain'),
              );
            })
            .finally(() => setBusyId(null));
        },
      },
    ]);
  };

  return (
    <ScreenContainer padded={false}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name={backIcon()} size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('profile.blockedAccounts')}</Text>
        <View style={styles.backButton} />
      </View>
      <FlatList
        data={items}
        keyExtractor={(item) => item.userId}
        contentContainerStyle={styles.list}
        onEndReached={() => {
          if (hasMore && !loading) void load('more');
        }}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={colors.primary} style={styles.pad} />
          ) : error ? (
            <View style={styles.pad}>
              <Text style={styles.error}>{error}</Text>
              <TouchableOpacity onPress={() => void load('first')}>
                <Text style={styles.retry}>{t('profile.tryAgain')}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <Text style={styles.empty}>{t('profile.blockedEmpty')}</Text>
          )
        }
        renderItem={({ item }) => {
          const name = item.deleted ? t('profile.deletedUser') : item.displayName;
          return (
            <View style={styles.row}>
              <UserAvatar uri={item.deleted ? null : item.avatarUrl} size={44} />
              <Text style={styles.name} numberOfLines={1}>
                {name}
              </Text>
              <TouchableOpacity
                onPress={() => unblock(item)}
                disabled={busyId === item.userId}
                style={styles.unblock}
              >
                <Text style={styles.unblockText}>{t('profile.unblock')}</Text>
              </TouchableOpacity>
            </View>
          );
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  backButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { ...typography.h3, flex: 1, textAlign: 'center', color: colors.text },
  list: { padding: spacing.screen, flexGrow: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  name: { ...typography.body, color: colors.text, flex: 1 },
  unblock: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  unblockText: { ...typography.caption, color: colors.text },
  pad: { padding: spacing.lg },
  empty: { ...typography.body, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.xl },
  error: { ...typography.body, color: colors.error, textAlign: 'center' },
  retry: { ...typography.body, color: colors.primary, textAlign: 'center', marginTop: spacing.sm },
});
