import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Image } from 'expo-image';
import { toImageSource } from '../../utils/image';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import FormKeyboardAvoiding from '../../components/ui/FormKeyboardAvoiding';
import ScreenContainer from '../../components/ui/ScreenContainer';
import Button from '../../components/ui/Button';
import ConfirmActionModal from '../../components/ui/ConfirmActionModal';
import { colors, spacing, radius, typography } from '../../theme';
import { ScreenProps } from '../../navigation/types';
import { usePosts } from '../../context/PostsContext';
import { useMyProfile } from '../../context/ProfileContext';
import { pickLocalImages, uploadLocalFile } from '../../lib/uploadMedia';
import { createClientId } from '../../lib/clientId';
import {
  hasUploadingAttachments,
  isPostDraftDirty,
  readyMediaAssetIds,
  remainingAttachmentSlots,
  takeAttachmentRoom,
  type PostDraftAttachment,
} from '../../lib/postCreateAttachments';
import { MAX_POST_IMAGES } from '../../constants/posts';
import { t } from '../../i18n/runtime';

export default function PostCreateScreen({ navigation }: ScreenProps<'PostCreate'>) {
  const { createPost } = usePosts();
  const { addPostId } = useMyProfile();
  const [caption, setCaption] = useState('');
  const [media, setMedia] = useState<PostDraftAttachment[]>([]);
  const [picking, setPicking] = useState(false);
  const [posting, setPosting] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const postingRef = useRef(false);
  const pickingRef = useRef(false);
  const mediaRef = useRef(media);
  const uploadEpoch = useRef(0);
  const allowLeave = useRef(false);
  const leavingAfterPublish = useRef(false);

  useEffect(() => {
    mediaRef.current = media;
  }, [media]);

  const uploading = hasUploadingAttachments(media);
  const readyIds = readyMediaAssetIds(media);
  const hasFailed = media.some((item) => item.status === 'failed');
  const dirty = isPostDraftDirty(caption, media.length);
  const canPost =
    (caption.trim().length > 0 || readyIds.length > 0) &&
    !uploading &&
    !hasFailed &&
    !posting &&
    !picking;

  useEffect(() => {
    // Native-stack swipe-back ignores beforeRemove; disable the gesture while dirty.
    navigation.setOptions({
      gestureEnabled: !dirty && !posting && !leavingAfterPublish.current,
    });
  }, [navigation, dirty, posting]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (event) => {
      if (allowLeave.current || leavingAfterPublish.current) return;
      if (postingRef.current) {
        event.preventDefault();
        return;
      }
      if (!isPostDraftDirty(caption, mediaRef.current.length)) return;
      event.preventDefault();
      setDiscardOpen(true);
    });
    return unsubscribe;
  }, [navigation, caption]);

  const requestClose = useCallback(() => {
    if (postingRef.current || leavingAfterPublish.current) return;
    if (!isPostDraftDirty(caption, mediaRef.current.length)) {
      allowLeave.current = true;
      navigation.goBack();
      return;
    }
    setDiscardOpen(true);
  }, [caption, navigation]);

  const discardDraft = useCallback(() => {
    uploadEpoch.current += 1;
    setMedia([]);
    mediaRef.current = [];
    setCaption('');
    setDiscardOpen(false);
    allowLeave.current = true;
    navigation.goBack();
  }, [navigation]);

  const showAttachmentLimit = () => {
    Alert.alert(
      t('compose.imageLimit'),
      t('compose.imageLimitBody', { count: MAX_POST_IMAGES }),
    );
  };

  const handleAddMedia = async () => {
    if (pickingRef.current || postingRef.current) return;
    const room = remainingAttachmentSlots(mediaRef.current.length);
    if (room < 1) {
      showAttachmentLimit();
      return;
    }
    pickingRef.current = true;
    setPicking(true);
    const epoch = uploadEpoch.current;
    try {
      const files = await pickLocalImages(room);
      if (epoch !== uploadEpoch.current) return;
      if (files.length === 0) return;

      const batch: PostDraftAttachment[] = files.map((file) => ({
        localId: createClientId(),
        uri: file.uri,
        status: 'uploading',
      }));
      const started = takeAttachmentRoom(mediaRef.current.length, batch);
      const next = [...mediaRef.current, ...started];
      mediaRef.current = next;
      setMedia(next);
      if (started.length < batch.length) {
        showAttachmentLimit();
      }
      if (started.length === 0) return;

      for (let i = 0; i < started.length; i += 1) {
        const slot = started[i];
        const file = files[i];
        if (!slot || !file) continue;
        if (epoch !== uploadEpoch.current) return;
        if (!mediaRef.current.some((item) => item.localId === slot.localId)) {
          continue;
        }
        try {
          const uploaded = await uploadLocalFile({ ...file, purpose: 'post' });
          if (epoch !== uploadEpoch.current) return;
          setMedia((prev) => {
            if (!prev.some((item) => item.localId === slot.localId)) return prev;
            const updated = prev.map((item) =>
              item.localId === slot.localId
                ? {
                    localId: item.localId,
                    uri: uploaded.uri,
                    status: 'ready' as const,
                    mediaAssetId: uploaded.mediaAssetId,
                  }
                : item,
            );
            mediaRef.current = updated;
            return updated;
          });
        } catch (e) {
          if (epoch !== uploadEpoch.current) return;
          setMedia((prev) => {
            if (!prev.some((item) => item.localId === slot.localId)) return prev;
            const updated = prev.map((item) =>
              item.localId === slot.localId
                ? { ...item, status: 'failed' as const }
                : item,
            );
            mediaRef.current = updated;
            return updated;
          });
          Alert.alert(
            t('compose.uploadFailed'),
            e instanceof Error ? e.message : t('compose.couldNotUpload'),
          );
        }
      }
    } catch (e) {
      if (epoch !== uploadEpoch.current) return;
      Alert.alert(
        t('compose.uploadFailed'),
        e instanceof Error ? e.message : t('compose.couldNotUpload'),
      );
    } finally {
      pickingRef.current = false;
      setPicking(false);
    }
  };

  const removeAttachment = (localId: string) => {
    setMedia((prev) => {
      const next = prev.filter((item) => item.localId !== localId);
      mediaRef.current = next;
      return next;
    });
  };

  const handlePost = async () => {
    if (!canPost || postingRef.current) return;
    const mediaAssetIds = readyMediaAssetIds(mediaRef.current);
    if (caption.trim().length === 0 && mediaAssetIds.length === 0) return;
    postingRef.current = true;
    setPosting(true);
    setDiscardOpen(false);
    try {
      const post = await createPost({
        text: caption.trim() || undefined,
        mediaAssetIds,
      });
      addPostId(post.id);
      leavingAfterPublish.current = true;
      allowLeave.current = true;
      navigation.goBack();
    } catch (e) {
      Alert.alert(
        t('compose.couldNotCreate'),
        e instanceof Error && e.message ? e.message : t('compose.pleaseTryAgain'),
      );
    } finally {
      postingRef.current = false;
      setPosting(false);
    }
  };

  return (
    <ScreenContainer padded={false}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t('compose.close')}
          onPress={requestClose}
          hitSlop={12}
          disabled={posting}
        >
          <Ionicons name="close" size={28} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('compose.newPost')}</Text>
        <Button
          title={posting ? '…' : t('compose.postAction')}
          size="sm"
          onPress={() => void handlePost()}
          disabled={!canPost}
        />
      </View>

      <FormKeyboardAvoiding>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
        >
          <TextInput
            style={styles.caption}
            placeholder={t('compose.captionPlaceholder')}
            placeholderTextColor={colors.textSecondary}
            value={caption}
            onChangeText={setCaption}
            multiline
            maxLength={2200}
            editable={!posting}
          />

          <View style={styles.mediaSection}>
            <View style={styles.counterChip} pointerEvents="none">
              <Text style={styles.counterText}>
                {media.length}/{MAX_POST_IMAGES}
              </Text>
            </View>
            <View style={styles.mediaGrid}>
              {media.map((item) => (
                <View key={item.localId} style={styles.mediaSlot}>
                  <Image
                    source={toImageSource(item.uri)}
                    style={styles.mediaImage}
                    contentFit="cover"
                  />
                  {item.status === 'uploading' ? (
                    <View style={styles.mediaBusy}>
                      <ActivityIndicator color={colors.white} />
                    </View>
                  ) : null}
                  {item.status === 'failed' ? (
                    <View style={styles.mediaFailed}>
                      <Ionicons name="alert-circle" size={22} color={colors.white} />
                    </View>
                  ) : null}
                  <TouchableOpacity
                    accessibilityLabel={t('compose.removePhoto')}
                    style={styles.removeMedia}
                    onPress={() => removeAttachment(item.localId)}
                    disabled={posting}
                  >
                    <Ionicons name="close-circle" size={22} color={colors.white} />
                  </TouchableOpacity>
                </View>
              ))}
              {media.length < MAX_POST_IMAGES ? (
                <TouchableOpacity
                  accessibilityLabel={t('compose.addPhoto')}
                  style={styles.addMedia}
                  onPress={() => void handleAddMedia()}
                  activeOpacity={0.8}
                  disabled={picking || posting}
                >
                  {picking ? (
                    <ActivityIndicator color={colors.primary} />
                  ) : (
                    <Ionicons name="add" size={32} color={colors.primary} />
                  )}
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </ScrollView>
      </FormKeyboardAvoiding>

      <ConfirmActionModal
        visible={discardOpen && !posting && !leavingAfterPublish.current && dirty}
        title={t('compose.discardTitle')}
        message=""
        confirmLabel={t('compose.discard')}
        cancelLabel={t('compose.cancel')}
        danger
        onCancel={() => setDiscardOpen(false)}
        onConfirm={discardDraft}
      />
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
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  headerTitle: { ...typography.h3, color: colors.text },
  content: { padding: spacing.screen, gap: spacing.lg },
  caption: {
    ...typography.body,
    color: colors.text,
    minHeight: 120,
    textAlignVertical: 'top',
  },
  mediaSection: {
    position: 'relative',
    minHeight: 100,
  },
  counterChip: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 2,
    backgroundColor: 'rgba(14, 36, 58, 0.72)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  counterText: {
    ...typography.caption,
    color: colors.white,
    fontWeight: '600',
  },
  mediaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingTop: 28,
  },
  mediaSlot: {
    width: 100,
    height: 100,
    borderRadius: radius.card,
    overflow: 'hidden',
  },
  mediaImage: { width: '100%', height: '100%' },
  mediaBusy: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(14, 36, 58, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaFailed: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(180, 35, 24, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeMedia: { position: 'absolute', top: 4, right: 4, zIndex: 2 },
  addMedia: {
    width: 100,
    height: 100,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.primary,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
