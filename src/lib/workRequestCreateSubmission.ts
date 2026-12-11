import { useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import { ApiError } from './apiClient';
import { t } from '../i18n/runtime';
import type { CreatedWorkRequest } from '../services/workRequestApi';
import { createUuid } from './clientId';
import type { LocalPickedFile } from './uploadMedia';
import { uploadLocalFile } from './uploadMedia';
import { marketplaceApi } from '../services/marketplaceApi';
import type { AttachFilesResult } from './workRequestAttachmentUpload';

export const IDEMPOTENCY_KEY_REUSED = 'IDEMPOTENCY_KEY_REUSED';
export const IDEMPOTENT_REQUEST_UNAVAILABLE = 'IDEMPOTENT_REQUEST_UNAVAILABLE';

/**
 * - `uncertain`: the request may have been created (network drop, timeout, 5xx).
 * - `keyReused`: this key already created a request with different details.
 * - `unavailable`: this key created a request that no longer exists.
 * - `rejected`: the server definitively refused; nothing was created.
 */
export type CreateFailure = 'uncertain' | 'keyReused' | 'unavailable' | 'rejected';

export function classifyCreateFailure(error: unknown): CreateFailure {
  if (!(error instanceof ApiError)) return 'uncertain';
  if (error.code === IDEMPOTENCY_KEY_REUSED) return 'keyReused';
  if (error.code === IDEMPOTENT_REQUEST_UNAVAILABLE) return 'unavailable';
  if (error.status >= 500 || error.status === 408 || error.status === 0) {
    return 'uncertain';
  }
  return 'rejected';
}

export type PendingFile = { id: string; file: LocalPickedFile };

type FileProgress = { mediaAssetId?: string; attached: boolean };

/**
 * Upload + register each pending file once. Progress survives retries of the
 * same submission, so a file already uploaded reuses its media asset and a
 * file already registered is skipped. Never throws.
 */
export async function attachPendingFiles(
  workRequestId: string,
  files: PendingFile[],
  progress: Map<string, FileProgress>,
): Promise<AttachFilesResult> {
  const result: AttachFilesResult = { attached: [], failed: [] };
  for (const { id, file } of files) {
    const state = progress.get(id) ?? { attached: false };
    progress.set(id, state);
    if (state.attached) continue;
    try {
      if (!state.mediaAssetId) {
        const uploaded = await uploadLocalFile({ ...file, purpose: 'work_request' });
        state.mediaAssetId = uploaded.mediaAssetId;
      }
      result.attached.push(
        await marketplaceApi.addWorkRequestAttachment(workRequestId, {
          mediaAssetId: state.mediaAssetId,
          originalFileName: file.fileName,
        }),
      );
      state.attached = true;
    } catch (e) {
      result.failed.push({
        fileName: file.fileName,
        message:
          e instanceof ApiError || e instanceof Error ? e.message : 'Upload failed',
      });
    }
  }
  return result;
}

/**
 * Per-screen submission state for creating a work request. The key lives only
 * in memory: it is reused while the details are unchanged and rotates once the
 * request is confirmed or the details change.
 */
export function useWorkRequestCreateSubmission(
  navigation: NavigationProp<ParamListBase>,
) {
  const inFlight = useRef(false);
  const key = useRef<{ value: string; fingerprint: string } | null>(null);
  const uncertain = useRef(false);
  const files = useRef(new Map<string, FileProgress>());
  // Native-stack swipe-back cannot be stopped by beforeRemove, so it is off
  // while an attempt is unconfirmed; header and programmatic Back still warn.
  const setUncertain = (value: boolean) => {
    if (uncertain.current === value) return;
    uncertain.current = value;
    navigation.setOptions({ gestureEnabled: !value });
  };

  // The key lives only on this screen; leaving drops the safe retry.
  useEffect(
    () =>
      navigation.addListener('beforeRemove', (e) => {
        if (!uncertain.current) return;
        e.preventDefault();
        Alert.alert(t('work.leaveUnconfirmedTitle'), t('work.leaveUnconfirmedBody'), [
          { text: t('work.stay'), style: 'cancel' },
          {
            text: t('work.leave'),
            style: 'destructive',
            onPress: () => {
              setUncertain(false);
              navigation.dispatch(e.data.action);
            },
          },
        ]);
      }),
    [navigation],
  );

  return useRef({
    /** Synchronous guard; false when a submission is already running. */
    begin(): boolean {
      if (inFlight.current) return false;
      inFlight.current = true;
      return true;
    },
    end() {
      inFlight.current = false;
    },
    /** True when an earlier attempt may have sent different details. */
    changedAfterUncertain(fingerprint: string): boolean {
      return (
        uncertain.current &&
        key.current !== null &&
        key.current.fingerprint !== fingerprint
      );
    },
    keyFor(fingerprint: string): string {
      if (!key.current || key.current.fingerprint !== fingerprint) {
        key.current = { value: createUuid(), fingerprint };
        setUncertain(false);
      }
      return key.current.value;
    },
    markUncertain() {
      setUncertain(true);
    },
    rotate() {
      key.current = null;
      setUncertain(false);
    },
    created() {
      setUncertain(false);
    },
    complete() {
      key.current = null;
      setUncertain(false);
      files.current = new Map();
    },
    fileProgress(): Map<string, FileProgress> {
      return files.current;
    },
  }).current;
}

/** Fingerprint of the fields the server hashes for the idempotency key. */
export function createFingerprint(payload: unknown): string {
  return JSON.stringify(payload ?? null);
}

export type WorkRequestCreateSubmission = ReturnType<typeof useWorkRequestCreateSubmission>;

export interface SubmitWorkRequestCreateOptions {
  submission: WorkRequestCreateSubmission;
  fingerprint: string;
  /** Send as a new request even though an earlier attempt is unconfirmed. */
  asNew?: boolean;
  create: (idempotencyKey: string) => Promise<CreatedWorkRequest>;
  files: PendingFile[];
  setSubmitting: (busy: boolean) => void;
  /** `filesProblem` is localized copy when some files were not attached. */
  onCreated: (filesProblem: string | null) => void;
  /** Re-runs the screen's submit with the current form state. */
  resubmit: (asNew: boolean) => void;
}

/**
 * Creates a work request at most once per submission. An unconfirmed outcome
 * keeps the draft and files and retries with the same key, so the server
 * returns the original request instead of creating another.
 */
export function submitWorkRequestCreate(o: SubmitWorkRequestCreateOptions): void {
  const { submission } = o;
  if (!submission.begin()) return;

  if (!o.asNew && submission.changedAfterUncertain(o.fingerprint)) {
    submission.end();
    Alert.alert(t('work.changedAfterUncertainTitle'), t('work.changedAfterUncertainBody'), [
      { text: t('work.keepEditing'), style: 'cancel' },
      { text: t('work.sendAsNew'), onPress: () => o.resubmit(true) },
    ]);
    return;
  }
  if (o.asNew) submission.rotate();
  const idempotencyKey = submission.keyFor(o.fingerprint);
  o.setSubmitting(true);

  void (async () => {
    try {
      let created: CreatedWorkRequest;
      try {
        created = await o.create(idempotencyKey);
      } catch (e) {
        o.setSubmitting(false);
        const failure = classifyCreateFailure(e);
        if (failure === 'uncertain') {
          submission.markUncertain();
          Alert.alert(t('work.sendUncertainTitle'), t('work.sendUncertainBody'), [
            { text: t('work.notNow'), style: 'cancel' },
            { text: t('work.retrySend'), onPress: () => o.resubmit(false) },
          ]);
          return;
        }
        if (failure !== 'rejected') submission.rotate();
        Alert.alert(
          t('work.sendFailed'),
          failure === 'keyReused'
            ? t('work.keyReusedBody')
            : failure === 'unavailable'
              ? t('work.requestUnavailableBody')
              : e instanceof Error
                ? e.message
                : t('work.pleaseTry'),
        );
        return;
      }
      submission.created();
      let filesProblem: string | null = null;
      if (o.files.length > 0) {
        const progress = submission.fileProgress();
        if (created.status === 'pending') {
          const attach = await attachPendingFiles(created.id, o.files, progress);
          if (attach.failed.length > 0) {
            filesProblem = t('work.filesNotAttachedBody', {
              names: attach.failed.map((f) => f.fileName).join(', '),
            });
          }
        } else {
          const skipped = o.files.filter((f) => !progress.get(f.id)?.attached);
          if (skipped.length > 0) {
            filesProblem = t('work.filesNotAddedClosed', {
              names: skipped.map((f) => f.file.fileName).join(', '),
            });
          }
        }
      }
      submission.complete();
      o.setSubmitting(false);
      o.onCreated(filesProblem);
    } finally {
      submission.end();
    }
  })();
}
