import { apiRequest } from '../lib/apiClient';

export interface BlockedAccount {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  deleted: boolean;
  blockedAt: string;
}

export interface BlockedAccountPage {
  items: BlockedAccount[];
  nextCursor: string | null;
  hasMore: boolean;
}

export const blocksApi = {
  list(cursor?: string | null): Promise<BlockedAccountPage> {
    const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
    return apiRequest<BlockedAccountPage>(`/users/me/blocks${qs}`);
  },
  block(userId: string): Promise<{ blocked: true }> {
    return apiRequest(`/users/${userId}/block`, { method: 'POST' });
  },
  unblock(userId: string): Promise<{ blocked: false }> {
    return apiRequest(`/users/${userId}/block`, { method: 'DELETE' });
  },
};
