import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

/** Mirrors src/lib/postCreateAttachments.ts + constants/posts.ts */
const MAX_POST_IMAGES = 4;
function remainingAttachmentSlots(currentCount, max = MAX_POST_IMAGES) {
  return Math.max(0, max - Math.max(0, currentCount));
}
function takeAttachmentRoom(existingCount, incoming, max = MAX_POST_IMAGES) {
  const room = remainingAttachmentSlots(existingCount, max);
  if (room < 1) return [];
  return incoming.slice(0, room);
}
function isPostDraftDirty(caption, attachmentCount) {
  return caption.trim().length > 0 || attachmentCount > 0;
}
function readyMediaAssetIds(attachments) {
  return attachments
    .filter((item) => item.status === 'ready' && item.mediaAssetId)
    .map((item) => item.mediaAssetId);
}
function hasUploadingAttachments(attachments) {
  return attachments.some((item) => item.status === 'uploading');
}

assert.equal(MAX_POST_IMAGES, 4);
assert.equal(remainingAttachmentSlots(0), 4);
assert.equal(remainingAttachmentSlots(2), 2);
assert.equal(remainingAttachmentSlots(4), 0);
assert.deepEqual(takeAttachmentRoom(2, ['a', 'b', 'c']), ['a', 'b']);
assert.deepEqual(takeAttachmentRoom(4, ['a']), []);
assert.equal(isPostDraftDirty('', 0), false);
assert.equal(isPostDraftDirty('hi', 0), true);
assert.equal(isPostDraftDirty('', 1), true);
assert.deepEqual(
  readyMediaAssetIds([
    { status: 'uploading' },
    { status: 'ready', mediaAssetId: 'm2' },
    { status: 'failed' },
    { status: 'ready', mediaAssetId: 'm4' },
  ]),
  ['m2', 'm4'],
);
assert.equal(hasUploadingAttachments([{ status: 'ready', mediaAssetId: 'm1' }]), false);
assert.equal(hasUploadingAttachments([{ status: 'uploading' }]), true);

const helpers = read('src/lib/postCreateAttachments.ts');
assert.match(helpers, /export function remainingAttachmentSlots/);
assert.match(helpers, /export function takeAttachmentRoom/);
assert.match(helpers, /export function isPostDraftDirty/);
assert.match(helpers, /MAX_POST_IMAGES/);

const constants = read('src/constants/posts.ts');
assert.match(constants, /MAX_POST_IMAGES = 4/);

const screen = read('src/screens/create/PostCreateScreen.tsx');
assert.match(screen, /pickLocalImages/);
assert.match(screen, /remainingAttachmentSlots/);
assert.match(screen, /takeAttachmentRoom/);
assert.match(screen, /ConfirmActionModal/);
assert.match(screen, /beforeRemove/);
assert.match(screen, /compose\.discardTitle/);
assert.match(screen, /leavingAfterPublish/);
assert.match(screen, /uploadEpoch/);
assert.match(screen, /pickingRef/);
assert.match(screen, /gestureEnabled: !dirty/);
assert.match(screen, /MAX_POST_IMAGES/);
assert.doesNotMatch(screen, /pickAndUploadImage/);
assert.match(screen, /hasFailed/);

const compose = read('src/i18n/catalogs/compose.ts');
assert.match(
  compose,
  /'compose\.imageLimitBody': 'You can add up to \{count\} attachments per post\.'/,
);
assert.match(
  compose,
  /'compose\.discardTitle': 'Are you sure you want to discard this post\?'/,
);
assert.match(
  compose,
  /'compose\.discardTitle': 'هل أنت متأكد أنك تريد تجاهل هذا المنشور؟'/,
);
assert.match(compose, /'compose\.discard': 'Discard'/);
assert.match(compose, /'compose\.discard': 'تجاهل'/);

const backendConst = read('../mawahib-backend/src/modules/posts/posts.constants.ts');
assert.match(backendConst, /MAX_POST_IMAGES = 4/);
const dto = read('../mawahib-backend/src/modules/posts/dto/posts.dto.ts');
assert.match(dto, /ArrayMaxSize\(MAX_POST_IMAGES\)/);

console.log('post-create-selftest: ok');
