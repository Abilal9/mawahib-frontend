import { ApiError } from './apiClient';
import { storiesApi } from '../services/storiesApi';
import {
  STORY_VIEW_SETTLE_MS,
  shouldRecordStoryView,
  type StoryViewRecordInput,
} from './storyPlayback';

type Pending = {
  timer: ReturnType<typeof setTimeout> | null;
  storyId: string | null;
};

/**
 * Fire-and-forget recorder. Playback never awaits it. Only 2xx marks a view
 * as acknowledged; an unsaved view must not be treated as durable.
 */
class StoryViewRecorder {
  private readonly acknowledged = new Set<string>();
  private readonly inFlight = new Set<string>();
  private readonly attempts = new Map<string, number>();
  private pending: Pending = { timer: null, storyId: null };
  private lastObserve: StoryViewRecordInput | null = null;

  observe(input: StoryViewRecordInput) {
    this.lastObserve = input;
    if (!shouldRecordStoryView(input) || this.acknowledged.has(input.storyId)) {
      this.clearPending();
      return;
    }
    if (this.pending.storyId === input.storyId && this.pending.timer) return;
    this.clearPending();
    this.pending = {
      storyId: input.storyId,
      timer: setTimeout(() => {
        const current = this.lastObserve;
        if (
          !current ||
          current.storyId !== input.storyId ||
          !shouldRecordStoryView(current)
        ) {
          return;
        }
        void this.send(input.storyId);
      }, STORY_VIEW_SETTLE_MS),
    };
  }

  /** Await brief in-flight sends before a Home feed refresh. */
  settle(ms = 1500): Promise<void> {
    return new Promise((resolve) => {
      const started = Date.now();
      const tick = () => {
        if (this.inFlight.size === 0 || Date.now() - started >= ms) {
          resolve();
          return;
        }
        setTimeout(tick, 50);
      };
      tick();
    });
  }

  private clearPending() {
    if (this.pending.timer) clearTimeout(this.pending.timer);
    this.pending = { timer: null, storyId: null };
  }

  private async send(storyId: string, refreshSession = false): Promise<void> {
    if (this.acknowledged.has(storyId) || this.inFlight.has(storyId)) return;
    this.inFlight.add(storyId);
    try {
      await storiesApi.recordView(storyId, { refreshSession });
      this.acknowledged.add(storyId);
      this.attempts.delete(storyId);
    } catch (error) {
      this.inFlight.delete(storyId);
      if (error instanceof ApiError) {
        if (error.status === 404 || error.status === 403) {
          this.attempts.delete(storyId);
          return;
        }
        if (error.status === 401 && !refreshSession) {
          await this.send(storyId, true);
          return;
        }
        if (error.status >= 500 || error.status === 429) {
          await this.scheduleRetry(storyId);
          return;
        }
        return;
      }
      await this.scheduleRetry(storyId);
      return;
    }
    this.inFlight.delete(storyId);
  }

  private async scheduleRetry(storyId: string) {
    const next = (this.attempts.get(storyId) ?? 0) + 1;
    this.attempts.set(storyId, next);
    if (next >= 3) return;
    const wait = next === 1 ? 1000 : 3000;
    await new Promise((resolve) => setTimeout(resolve, wait));
    await this.send(storyId);
  }
}

export const storyViewRecorder = new StoryViewRecorder();
