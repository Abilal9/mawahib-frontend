import { MAX_POST_IMAGES } from '../constants/posts';

/** How many more attachments can be added without exceeding the post limit. */
export function remainingAttachmentSlots(
  currentCount: number,
  max: number = MAX_POST_IMAGES,
): number {
  return Math.max(0, max - Math.max(0, currentCount));
}

/** Keep only as many incoming items as still fit under the post limit. */
export function takeAttachmentRoom<T>(
  existingCount: number,
  incoming: T[],
  max: number = MAX_POST_IMAGES,
): T[] {
  const room = remainingAttachmentSlots(existingCount, max);
  if (room < 1) return [];
  return incoming.slice(0, room);
}

/** True when the create-post draft has text or any attachment (including in-flight). */
export function isPostDraftDirty(
  caption: string,
  attachmentCount: number,
): boolean {
  return caption.trim().length > 0 || attachmentCount > 0;
}

export type PostDraftAttachmentStatus = 'uploading' | 'ready' | 'failed';

export type PostDraftAttachment = {
  localId: string;
  uri: string;
  status: PostDraftAttachmentStatus;
  mediaAssetId?: string;
};

/** Media ids that are safe to send with createPost, preserving order. */
export function readyMediaAssetIds(
  attachments: PostDraftAttachment[],
): string[] {
  const ids: string[] = [];
  for (const item of attachments) {
    if (item.status === 'ready' && item.mediaAssetId) {
      ids.push(item.mediaAssetId);
    }
  }
  return ids;
}

export function hasUploadingAttachments(
  attachments: PostDraftAttachment[],
): boolean {
  return attachments.some((item) => item.status === 'uploading');
}
