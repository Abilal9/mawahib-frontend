import React, { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import * as ImagePicker from 'expo-image-picker';
import ScreenContainer from '../../components/ui/ScreenContainer';
import { colors, spacing, typography } from '../../theme';
import { ScreenProps } from '../../navigation/types';
import { t } from '../../i18n/runtime';
import { createClientId } from '../../lib/clientId';
import { prepareStoryUpload, uploadLocalFile, type LocalPickedFile } from '../../lib/uploadMedia';
import { storiesApi } from '../../services/storiesApi';
import { useMyProfile } from '../../context/ProfileContext';

export default function PhotoCaptureScreen({ navigation }: ScreenProps<'PhotoCapture'>) {
  const { user: me } = useMyProfile();
  const clientKey = useRef(createClientId());
  const pending = useRef<LocalPickedFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const publish = async (local: LocalPickedFile) => {
    if (!me || busy) return;
    pending.current = local;
    setBusy(true);
    setError(null);
    try {
      const prepared = await prepareStoryUpload(local);
      const uploaded = await uploadLocalFile({ ...prepared, purpose: 'story' });
      await storiesApi.publish(uploaded.mediaAssetId, clientKey.current);
      navigation.replace('StoryViewer', { authorId: me.id });
    } catch (caught) {
      const code = caught instanceof Error ? caught.message : '';
      setError(code === 'STORY_TOO_LARGE' ? t('story.tooLarge') : t('story.publishFailed'));
    } finally {
      setBusy(false);
    }
  };

  const take = async (source: 'camera' | 'library') => {
    if (busy) return;
    setError(null);
    const permission = source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError(t('story.permission'));
      return;
    }
    const result = source === 'camera'
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.85 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85, allowsMultipleSelection: false });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    await publish({
      uri: asset.uri,
      mimeType: asset.mimeType ?? 'image/jpeg',
      byteSize: asset.fileSize ?? 1,
      fileName: asset.fileName ?? 'story.jpg',
      width: asset.width,
      height: asset.height,
    });
  };

  return (
    <ScreenContainer padded={false} backgroundColor="#000">
      <StatusBar style="light" />
      <View style={styles.header}>
        <TouchableOpacity accessibilityLabel={t('compose.close')} onPress={() => navigation.goBack()}>
          <Ionicons name="close" size={28} color={colors.white} />
        </TouchableOpacity>
      </View>
      <View style={styles.body}>
        {busy ? <ActivityIndicator color={colors.white} accessibilityLabel={t('story.publishing')} /> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {error && pending.current ? (
          <TouchableOpacity accessibilityRole="button" onPress={() => pending.current && void publish(pending.current)}>
            <Text style={styles.action}>{t('story.retry')}</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('story.camera')} style={styles.choice} onPress={() => void take('camera')} disabled={busy}>
          <Ionicons name="camera-outline" size={28} color={colors.white} />
          <Text style={styles.action}>{t('story.camera')}</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('story.library')} style={styles.choice} onPress={() => void take('library')} disabled={busy}>
          <Ionicons name="images-outline" size={28} color={colors.white} />
          <Text style={styles.action}>{t('story.library')}</Text>
        </TouchableOpacity>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: { padding: spacing.lg },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg },
  choice: { alignItems: 'center', gap: spacing.sm, minWidth: 160, minHeight: 44, justifyContent: 'center' },
  action: { ...typography.body, color: colors.white },
  error: { ...typography.bodySmall, color: colors.error, textAlign: 'center', paddingHorizontal: spacing.lg },
});
