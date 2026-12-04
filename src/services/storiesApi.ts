import { apiRequest } from '../lib/apiClient';

export type StoryAuthorCard = {
  user: { id: string; displayName: string; avatarUrl: string | null };
  isSelf: boolean;
  storyCount: number;
  latestPublishedAt: string;
  hasHidden?: boolean;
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
};

export const storiesApi = {
  feed() {
    return apiRequest<{ serverNow: string; authors: StoryAuthorCard[]; nextCursor: string | null }>(
      '/stories/feed?limit=50',
    );
  },
  author(userId: string) {
    return apiRequest<{ serverNow: string; items: StoryItem[] }>(
      `/stories/authors/${encodeURIComponent(userId)}`,
    );
  },
  publish(mediaAssetId: string, clientKey: string) {
    return apiRequest<{ replayed: boolean; story: { id: string; publishedAt: string; expiresAt: string } }>(
      '/stories',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        acceptedStatuses: [200, 201],
        body: JSON.stringify({ mediaAssetId, clientKey }),
      },
    );
  },
  remove(storyId: string) {
    return apiRequest<void>(`/stories/${encodeURIComponent(storyId)}`, {
      method: 'DELETE',
      acceptedStatuses: [204],
    });
  },
};
