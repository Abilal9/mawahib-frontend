import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { CameraView, useCameraPermissions, type CameraType } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenContainer from '../../components/ui/ScreenContainer';
import ConfirmActionModal from '../../components/ui/ConfirmActionModal';
import StoryCropEditor, {
  cropRectForFraming,
} from '../../components/stories/StoryCropEditor';
import { colors, spacing, typography } from '../../theme';
import { ScreenProps } from '../../navigation/types';
import { t } from '../../i18n/runtime';
import { createClientId } from '../../lib/clientId';
import {
  prepareStoryUpload,
  requireLocalFileByteSize,
  uploadLocalFile,
  type LocalPickedFile,
} from '../../lib/uploadMedia';
import { storiesApi } from '../../services/storiesApi';
import type { StoryCropOffset } from '../../lib/storyCrop';

type Draft = LocalPickedFile & {
  framing: {
    natural: { width: number; height: number };
    zoom: number;
    offset: StoryCropOffset;
    frameW: number;
    frameH: number;
  } | null;
};

export default function PhotoCaptureScreen({ navigation }: ScreenProps<'PhotoCapture'>) {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const clientKey = useRef(createClientId());
  const publishingLock = useRef(false);
  const allowLeave = useRef(false);
  const askedCamera = useRef(false);
  const leavingAfterPublish = useRef(false);

  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [phase, setPhase] = useState<'camera' | 'edit'>('camera');
  const [facing, setFacing] = useState<CameraType>('back');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);

  const cameraActive = phase === 'camera' && focused && appActive;
  const hasDraft = phase === 'edit' && Boolean(draft);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      setAppActive(next === 'active');
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    // Keep gestures disabled while publishing and during the dismiss that follows
    // a successful publish so iOS does not leave a modal touch shield behind.
    navigation.setOptions({ gestureEnabled: !busy && !leavingAfterPublish.current });
  }, [navigation, busy]);

  useEffect(() => {
    if (phase !== 'camera') return;
    if (permission?.granted) return;
    if (askedCamera.current) return;
    if (permission == null) return;
    askedCamera.current = true;
    void requestPermission();
  }, [phase, permission, requestPermission]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (event) => {
      if (allowLeave.current) return;
      if (publishingLock.current || busy || leavingAfterPublish.current) {
        event.preventDefault();
        return;
      }
      if (!hasDraft) return;
      event.preventDefault();
      setDiscardOpen(true);
    });
    return unsubscribe;
  }, [navigation, hasDraft, busy]);

  const exit = useCallback(() => {
    allowLeave.current = true;
    setDiscardOpen(false);
    navigation.goBack();
  }, [navigation]);

  const openDraft = (local: LocalPickedFile) => {
    setError(null);
    setDraft({ ...local, framing: null });
    setPhase('edit');
  };

  const onFramingChange = useCallback(
    (framing: NonNullable<Draft['framing']>) => {
      setDraft((prev) => (prev ? { ...prev, framing } : prev));
    },
    [],
  );

  const takePhoto = async () => {
    if (!cameraRef.current || capturing || busy || !permission?.granted) return;
    setCapturing(true);
    setError(null);
    try {
      // CameraView.mirror drives front-camera orientation for preview and capture
      // so the editor matches what will be published.
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.85,
        exif: false,
        shutterSound: false,
      });
      if (!photo?.uri) return;
      const byteSize = await requireLocalFileByteSize(photo.uri).catch(() => 1);
      openDraft({
        uri: photo.uri,
        mimeType: 'image/jpeg',
        byteSize,
        fileName: 'story-capture.jpg',
        width: photo.width,
        height: photo.height,
      });
    } catch {
      setError(t('story.captureFailed'));
    } finally {
      setCapturing(false);
    }
  };

  const pickGallery = async () => {
    if (busy || capturing) return;
    setError(null);
    const library = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!library.granted) {
      setError(t('story.permission'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
      allowsMultipleSelection: false,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    openDraft({
      uri: asset.uri,
      mimeType: asset.mimeType ?? 'image/jpeg',
      byteSize: asset.fileSize ?? 1,
      fileName: asset.fileName ?? 'story.jpg',
      width: asset.width,
      height: asset.height,
    });
  };

  const publish = async () => {
    if (!draft?.framing || publishingLock.current || busy) return;
    publishingLock.current = true;
    setBusy(true);
    setError(null);
    setDiscardOpen(false);
    try {
      const rect = cropRectForFraming(draft.framing);
      const cropped = await ImageManipulator.manipulateAsync(
        draft.uri,
        [{ crop: rect }],
        { compress: 0.92, format: ImageManipulator.SaveFormat.JPEG },
      );
      const byteSize = await requireLocalFileByteSize(cropped.uri);
      const prepared = await prepareStoryUpload({
        uri: cropped.uri,
        mimeType: 'image/jpeg',
        byteSize,
        fileName: 'story.jpg',
        width: cropped.width,
        height: cropped.height,
      });
      const uploaded = await uploadLocalFile({ ...prepared, purpose: 'story' });
      await storiesApi.publish(uploaded.mediaAssetId, clientKey.current);
      // Stay busy through dismiss: clearing busy mid-transition re-enables the
      // modal gesture and can leave an app-wide invisible touch blocker.
      leavingAfterPublish.current = true;
      allowLeave.current = true;
      setDiscardOpen(false);
      navigation.goBack();
    } catch (caught) {
      const code = caught instanceof Error ? caught.message : '';
      setError(code === 'STORY_TOO_LARGE' ? t('story.tooLarge') : t('story.publishFailed'));
      publishingLock.current = false;
      leavingAfterPublish.current = false;
      setBusy(false);
    }
  };

  const requestClose = () => {
    if (busy || publishingLock.current || leavingAfterPublish.current) return;
    if (hasDraft) {
      setDiscardOpen(true);
      return;
    }
    exit();
  };

  const cameraDenied = permission && !permission.granted;

  return (
    <ScreenContainer padded={false} safeTop={false} backgroundColor="#000">
      <StatusBar style="light" />
      {phase === 'camera' ? (
        <View style={styles.fill}>
          {permission?.granted && cameraActive ? (
            <CameraView
              ref={cameraRef}
              style={StyleSheet.absoluteFill}
              facing={facing}
              mode="picture"
              mirror={facing === 'front'}
              active={cameraActive}
            />
          ) : (
            <View style={[styles.fill, styles.denied]}>
              <Text style={styles.deniedText}>
                {cameraDenied ? t('story.cameraUnavailable') : t('story.cameraStarting')}
              </Text>
              {cameraDenied ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={t('story.retry')}
                  onPress={() => {
                    askedCamera.current = false;
                    void requestPermission();
                  }}
                  style={styles.retryCamera}
                >
                  <Text style={styles.retryCameraLabel}>{t('story.retry')}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}

          <View
            pointerEvents="box-none"
            style={[styles.topOverlay, { paddingTop: insets.top + spacing.sm }]}
          >
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={t('compose.close')}
              onPress={requestClose}
              disabled={busy}
              hitSlop={12}
              style={styles.iconHit}
            >
              <Ionicons name="close" size={28} color={colors.white} />
            </TouchableOpacity>
          </View>

          <View
            pointerEvents="box-none"
            style={[styles.bottomOverlay, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}
          >
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <View style={styles.bottomRow}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={t('story.flipCamera')}
                style={styles.iconHit}
                onPress={() => setFacing((prev) => (prev === 'back' ? 'front' : 'back'))}
                disabled={busy || capturing || !permission?.granted}
              >
                <Ionicons name="camera-reverse-outline" size={28} color={colors.white} />
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={t('story.shutter')}
                style={[styles.shutter, (capturing || !permission?.granted) && styles.shutterDisabled]}
                onPress={() => void takePhoto()}
                disabled={capturing || busy || !permission?.granted}
              >
                <View style={styles.shutterInner} />
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={t('story.library')}
                style={styles.iconHit}
                onPress={() => void pickGallery()}
                disabled={busy || capturing}
              >
                <Ionicons name="images-outline" size={26} color={colors.white} />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      ) : draft ? (
        <View style={styles.fill}>
          <View style={[styles.topOverlay, { paddingTop: insets.top + spacing.sm }]}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={t('compose.close')}
              onPress={requestClose}
              disabled={busy}
              hitSlop={12}
              style={styles.iconHit}
            >
              <Ionicons name="close" size={28} color={colors.white} />
            </TouchableOpacity>
          </View>
          <StoryCropEditor
            uri={draft.uri}
            width={draft.width}
            height={draft.height}
            onFramingChange={onFramingChange}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={[styles.editBottom, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}>
            {busy ? (
              <ActivityIndicator color={colors.white} accessibilityLabel={t('story.publishing')} />
            ) : (
              <View style={styles.editBottomSpacer} />
            )}
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={t('story.postStory')}
              style={[styles.postBtn, (busy || !draft.framing) && styles.postDisabled]}
              onPress={() => void publish()}
              disabled={busy || !draft.framing}
            >
              <Text style={styles.postLabel}>
                {busy ? t('story.publishing') : t('story.postStory')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      <ConfirmActionModal
        visible={discardOpen && !busy && !leavingAfterPublish.current}
        title={t('story.discardTitle')}
        message=""
        confirmLabel={t('story.discard')}
        cancelLabel={t('story.keepEditing')}
        danger
        onCancel={() => setDiscardOpen(false)}
        onConfirm={() => {
          setDiscardOpen(false);
          setDraft(null);
          exit();
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    backgroundColor: '#000',
  },
  topOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.screen,
    zIndex: 2,
  },
  bottomOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 2,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
  },
  bottomRow: {
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconHit: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  denied: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  deniedText: {
    ...typography.bodySmall,
    color: colors.white,
    textAlign: 'center',
  },
  retryCamera: {
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryCameraLabel: {
    ...typography.bodySmall,
    color: colors.white,
    fontWeight: '600',
  },
  shutter: {
    width: 74,
    height: 74,
    borderRadius: 37,
    borderWidth: 4,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterDisabled: { opacity: 0.4 },
  shutterInner: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.white,
  },
  editBottom: {
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  editBottomSpacer: { flex: 1 },
  postBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  postDisabled: { opacity: 0.5 },
  postLabel: {
    ...typography.bodySmall,
    color: colors.white,
    fontWeight: '700',
  },
  error: {
    ...typography.bodySmall,
    color: colors.error,
    textAlign: 'center',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
});
