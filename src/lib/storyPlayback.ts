export const STORY_PLAY_MS = 5000;
export const STORY_UNAVAILABLE_ADVANCE_MS = 900;
/** Continuous on-screen time required before a view may be recorded. */
export const STORY_VIEW_SETTLE_MS = 500;

export type StoryViewRecordInput = {
  storyId: string;
  phase: 'loading' | 'ready' | 'unavailable' | 'error';
  imageReady: boolean;
  hasMedia: boolean;
  focused: boolean;
  appActive: boolean;
  canDelete: boolean;
  viewedByMe: boolean;
  seenUnavailable: boolean;
};

export function shouldRecordStoryView(input: StoryViewRecordInput): boolean {
  return (
    input.phase === 'ready' &&
    input.imageReady &&
    input.hasMedia &&
    input.focused &&
    input.appActive &&
    !input.canDelete &&
    !input.viewedByMe &&
    !input.seenUnavailable
  );
}

export type StoryPlaybackSource = 'home' | 'profile';

/** Right side advances; left side goes back. Never flip for RTL. */
export function storyTapDirection(side: 'left' | 'right'): -1 | 1 {
  return side === 'right' ? 1 : -1;
}

export function shouldPauseStoryPlayback(input: {
  appActive: boolean;
  imageReady: boolean;
  holding: boolean;
  modalOpen: boolean;
}): boolean {
  return (
    !input.appActive ||
    !input.imageReady ||
    input.holding ||
    input.modalOpen
  );
}

/**
 * Resolve the next author after finishing the current author's stories.
 * Profile opens stay on one author and close; Home continues the feed order.
 */
export function nextAuthorAfter(input: {
  source: StoryPlaybackSource;
  authorId: string;
  authorIds: string[];
}): string | null {
  if (input.source !== 'home' || input.authorIds.length === 0) return null;
  const index = input.authorIds.indexOf(input.authorId);
  if (index < 0) return null;
  return input.authorIds[index + 1] ?? null;
}

export function previousAuthorBefore(input: {
  source: StoryPlaybackSource;
  authorId: string;
  authorIds: string[];
}): string | null {
  if (input.source !== 'home' || input.authorIds.length === 0) return null;
  const index = input.authorIds.indexOf(input.authorId);
  if (index <= 0) return null;
  return input.authorIds[index - 1] ?? null;
}

/** Short tap navigates; longer press is hold-to-pause only. */
export function isStoryNavigationTap(heldMs: number, thresholdMs = 220): boolean {
  return heldMs < thresholdMs;
}

/**
 * After removing a story, keep the same slot when a following item exists.
 * Removing the final story must continue forward (next author / close), never replay.
 * A missing id (already removed) is an idempotent no-op.
 */
export function indexAfterStoryRemoval(
  removedAt: number,
  remainingCount: number,
): 'advance-author' | 'noop' | number {
  if (removedAt < 0) return 'noop';
  if (remainingCount === 0 || removedAt >= remainingCount) {
    return 'advance-author';
  }
  return removedAt;
}
