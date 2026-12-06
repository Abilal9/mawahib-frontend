import { apiRequest } from '../lib/apiClient';

export type StoryAuthorCard = {
  user: { id: string; displayName: string; avatarUrl: string | null };
  isSelf: boolean;
  storyCount: number;
  latestPublishedAt: string;
  hasHidden?: boolean;
  /** Omitted for the signed-in user's own card. */
  hasUnviewed?: boolean;
};

export type StoryItem = {
  id: string;
  publishedAt: string;
  expiresAt: string;
  width: number | null;
  height: number | null;
  staffHidden?: boolean;
  canDelete: boolean;
  canReport: boolean;
  viewedByMe?: boolean;
  viewCount?: number;
};

export type StoryViewerUser = {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  deleted: boolean;
  profileNavigable: boolean;
};

export const storiesApi = {
  feed(cursor?: string | null) {
    const query = cursor
      ? `?limit=50&cursor=${encodeURIComponent(cursor)}`
      : '?limit=50';
    return apiRequest<{
      serverNow: string;
      nextExpiryAt: string | null;
      authors: StoryAuthorCard[];
      nextCursor: string | null;
    }>(`/stories/feed${query}`);
  },

  author(userId: string) {
    return apiRequest<{
      serverNow: string;
      author: { id: string; displayName: string; avatarUrl: string | null } | null;
      items: StoryItem[];
    }>(`/stories/authors/${encodeURIComponent(userId)}`);
  },

  publish(mediaAssetId: string, clientKey: string) {
    return apiRequest<{
      replayed: boolean;
      story: { id: string; publishedAt: string; expiresAt: string };
    }>('/stories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      acceptedStatuses: [200, 201],
      body: JSON.stringify({ mediaAssetId, clientKey }),
    });
  },

  remove(storyId: string) {
    return apiRequest<void>(`/stories/${encodeURIComponent(storyId)}`, {
      method: 'DELETE',
      acceptedStatuses: [204],
    });
  },

  recordView(storyId: string, options?: { refreshSession?: boolean }) {
    return apiRequest<void>(`/stories/${encodeURIComponent(storyId)}/views`, {
      method: 'POST',
      acceptedStatuses: [204],
      refreshSession: options?.refreshSession,
    });
  },

  viewers(storyId: string, cursor?: string | null) {
    const query = cursor
      ? `?cursor=${encodeURIComponent(cursor)}&limit=30`
      : '?limit=30';
    return apiRequest<{
      viewCount: number;
      items: Array<{ user: StoryViewerUser }>;
      nextCursor: string | null;
      hasMore: boolean;
    }>(`/stories/${encodeURIComponent(storyId)}/viewers${query}`);
  },
};
