import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./ts-selftest-loader.mjs', import.meta.url), {
  parentURL: import.meta.url,
});

const {
  STORY_ASPECT,
  clampStoryOffset,
  coverBaseScale,
  displaySize,
  fitStoryFrame,
  storyCropRectFromFraming,
} = await import('../src/lib/storyCrop.ts');
const {
  STORY_PLAY_MS,
  indexAfterStoryRemoval,
  isStoryNavigationTap,
  nextAuthorAfter,
  previousAuthorBefore,
  shouldPauseStoryPlayback,
  shouldRecordStoryView,
  storyTapDirection,
} = await import('../src/lib/storyPlayback.ts');

assert.equal(STORY_ASPECT, 9 / 16);
assert.equal(STORY_PLAY_MS, 5000);

assert.deepEqual(fitStoryFrame(360, 800), { width: 360, height: 640 });
assert.deepEqual(fitStoryFrame(900, 640), { width: 360, height: 640 });

const natural = { width: 3000, height: 2000 };
const frameW = 360;
const frameH = 640;
const base = coverBaseScale(natural, frameW, frameH);
assert.ok(Math.abs(base - frameH / natural.height) < 1e-9);

const centered = clampStoryOffset(
  { x: -5000, y: -5000 },
  natural.width * base,
  natural.height * base,
  frameW,
  frameH,
);
assert.equal(centered.y, frameH - natural.height * base);
assert.equal(centered.x, Math.min(0, frameW - natural.width * base));

const zoomed = displaySize(natural, frameW, frameH, 2);
assert.ok(zoomed.width > frameW);
assert.ok(zoomed.height >= frameH);

const crop = storyCropRectFromFraming({
  natural,
  frameW,
  frameH,
  zoom: 1,
  offset: { x: centered.x, y: centered.y },
});
assert.ok(crop.width > 0);
assert.ok(crop.height > 0);
assert.ok(crop.originX >= 0);
assert.ok(crop.originY >= 0);
assert.ok(crop.originX + crop.width <= natural.width + 1);
assert.ok(crop.originY + crop.height <= natural.height + 1);
const cropAspect = crop.width / crop.height;
assert.ok(Math.abs(cropAspect - STORY_ASPECT) < 0.03);

const portrait = { width: 1080, height: 1920 };
const portraitCrop = storyCropRectFromFraming({
  natural: portrait,
  frameW,
  frameH,
  zoom: 1,
  offset: { x: 0, y: 0 },
});
assert.equal(portraitCrop.originX, 0);
assert.equal(portraitCrop.originY, 0);
assert.equal(portraitCrop.width, 1080);
assert.equal(portraitCrop.height, 1920);

assert.equal(storyTapDirection('right'), 1);
assert.equal(storyTapDirection('left'), -1);
assert.equal(isStoryNavigationTap(100), true);
assert.equal(isStoryNavigationTap(400), false);

assert.equal(
  shouldPauseStoryPlayback({
    appActive: true,
    imageReady: true,
    holding: false,
    modalOpen: false,
  }),
  false,
);
assert.equal(
  shouldPauseStoryPlayback({
    appActive: false,
    imageReady: true,
    holding: false,
    modalOpen: false,
  }),
  true,
);
assert.equal(
  shouldPauseStoryPlayback({
    appActive: true,
    imageReady: false,
    holding: false,
    modalOpen: false,
  }),
  true,
);
assert.equal(
  shouldPauseStoryPlayback({
    appActive: true,
    imageReady: true,
    holding: true,
    modalOpen: false,
  }),
  true,
);
assert.equal(
  shouldPauseStoryPlayback({
    appActive: true,
    imageReady: true,
    holding: false,
    modalOpen: true,
  }),
  true,
);

assert.equal(
  nextAuthorAfter({
    source: 'profile',
    authorId: 'a',
    authorIds: ['a', 'b'],
  }),
  null,
);
assert.equal(
  nextAuthorAfter({
    source: 'home',
    authorId: 'a',
    authorIds: ['a', 'b', 'c'],
  }),
  'b',
);
assert.equal(
  nextAuthorAfter({
    source: 'home',
    authorId: 'c',
    authorIds: ['a', 'b', 'c'],
  }),
  null,
);
assert.equal(
  previousAuthorBefore({
    source: 'home',
    authorId: 'b',
    authorIds: ['a', 'b', 'c'],
  }),
  'a',
);
assert.equal(
  previousAuthorBefore({
    source: 'profile',
    authorId: 'b',
    authorIds: ['a', 'b'],
  }),
  null,
);

assert.equal(indexAfterStoryRemoval(2, 2), 'advance-author'); // removed last of 3
assert.equal(indexAfterStoryRemoval(0, 0), 'advance-author');
assert.equal(indexAfterStoryRemoval(1, 2), 1); // removed middle; keep slot
assert.equal(indexAfterStoryRemoval(0, 2), 0); // removed first; following fills slot
assert.equal(indexAfterStoryRemoval(-1, 2), 'noop'); // already removed

console.log('story-flow-selftest ok');

const recordBase = {
  storyId: 's1',
  phase: 'ready',
  imageReady: true,
  hasMedia: true,
  focused: true,
  appActive: true,
  canDelete: false,
  viewedByMe: false,
  seenUnavailable: false,
};
assert.equal(shouldRecordStoryView(recordBase), true);
assert.equal(shouldRecordStoryView({ ...recordBase, phase: 'loading' }), false);
assert.equal(shouldRecordStoryView({ ...recordBase, imageReady: false }), false);
assert.equal(shouldRecordStoryView({ ...recordBase, hasMedia: false }), false);
assert.equal(shouldRecordStoryView({ ...recordBase, focused: false }), false);
assert.equal(shouldRecordStoryView({ ...recordBase, appActive: false }), false);
assert.equal(shouldRecordStoryView({ ...recordBase, canDelete: true }), false);
assert.equal(shouldRecordStoryView({ ...recordBase, viewedByMe: true }), false);
assert.equal(shouldRecordStoryView({ ...recordBase, seenUnavailable: true }), false);

console.log('story-flow-selftest: ok');
