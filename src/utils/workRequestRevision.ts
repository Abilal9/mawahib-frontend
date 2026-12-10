/**
 * Work request actions carry the revision of the terms the user was shown.
 * The server refuses a stale one; the app never swaps in a newer revision.
 */

export const WORK_REQUEST_CHANGED = 'WORK_REQUEST_CHANGED';
export const LISTING_CHANGED = 'LISTING_CHANGED';
export const APP_UPDATE_REQUIRED = 'APP_UPDATE_REQUIRED';

export type WorkRequestActionNotice = 'changed' | 'update_required' | null;

export function workRequestActionNotice(error: unknown): WorkRequestActionNotice {
  if (!error || typeof error !== 'object') return null;
  const { code, status } = error as { code?: unknown; status?: unknown };
  if (code === WORK_REQUEST_CHANGED || code === LISTING_CHANGED) return 'changed';
  if (code === APP_UPDATE_REQUIRED || status === 426) return 'update_required';
  return null;
}

/** True when the terms on screen are no longer the ones an action was queued against. */
export function displayedRevisionIsStale(
  displayed: number | undefined,
  current: number | undefined,
): boolean {
  return displayed !== undefined && current !== undefined && displayed !== current;
}

export function withDisplayedRevision<T extends object>(
  expectedRevision: number,
  body?: T,
): T & { expectedRevision: number } {
  return { ...(body ?? ({} as T)), expectedRevision };
}

/** Drops a second submission while one is still in flight. */
export function createSubmissionGate() {
  let inFlight = false;
  return {
    get active() {
      return inFlight;
    },
    async run<T>(task: () => Promise<T>): Promise<{ ran: false } | { ran: true; value: T }> {
      if (inFlight) return { ran: false };
      inFlight = true;
      try {
        return { ran: true, value: await task() };
      } finally {
        inFlight = false;
      }
    },
  };
}
