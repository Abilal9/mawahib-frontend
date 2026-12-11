import type { Session } from '@supabase/supabase-js';
import { accessTokenSubject } from './identityFences';
import { getSessionGeneration } from './authSignOutSlot';
import { loadRecoveryState } from './recoveryState';
import { supabase } from './supabase';

export interface CommittedLinkSession {
  accessToken: string;
  userId: string;
  generation: number;
}

/** True while nothing has superseded the session the link committed. */
export function linkSessionHolds(
  link: CommittedLinkSession,
  hydratedUserId?: string | null,
): boolean {
  return (
    getSessionGeneration() === link.generation &&
    accessTokenSubject(link.accessToken) === link.userId &&
    !loadRecoveryState() &&
    (hydratedUserId === undefined || hydratedUserId === link.userId)
  );
}

/**
 * Returns the live session when the session a confirmation link committed is
 * still the current one, else null. Any sign-out, account switch, recovery, or
 * newer sign-in since the commit makes the link's follow-up stale.
 * `hydratedUserId` is the account the backend returned for this session.
 * Throws when the session cannot be read while the link still owns it, so the
 * caller reports the failure instead of stopping silently.
 */
export async function currentLinkSession(
  link: CommittedLinkSession,
  hydratedUserId?: string | null,
): Promise<Session | null> {
  if (!linkSessionHolds(link, hydratedUserId)) return null;
  let live: Session | null;
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    live = data.session;
  } catch (e) {
    if (!linkSessionHolds(link, hydratedUserId)) return null;
    throw e;
  }
  if (!live || live.user?.id !== link.userId) return null;
  return linkSessionHolds(link, hydratedUserId) ? live : null;
}
