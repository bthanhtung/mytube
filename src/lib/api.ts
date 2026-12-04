import type {
  ChannelSearchResult,
  HnGateResult,
  HnVideoDetail,
  SortOption,
  SubscribedChannel,
  SubscriptionsFeedResponse,
  SystemStats,
  VideoDetailResponse,
  VideosListResponse,
} from '../types';

export interface VideoFilterParams {
  q?: string;
  category?: string;
  channel?: string;
  era?: string;
  duration?: string;
  sort?: SortOption;
  section?: string;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      typeof data?.error === 'string'
        ? data.error
        : `Request failed with status ${res.status}`;
    throw new Error(msg);
  }
  return data as T;
}

export async function fetchVideos(
  params: VideoFilterParams,
  signal?: AbortSignal
): Promise<VideosListResponse> {
  const qs = new URLSearchParams();
  if (params.q?.trim()) qs.set('q', params.q.trim());
  if (params.category && params.category !== 'All') qs.set('category', params.category);
  if (params.channel) qs.set('channel', params.channel);
  if (params.era && params.era !== 'all') qs.set('era', params.era);
  if (params.duration && params.duration !== 'all') qs.set('duration', params.duration);
  if (params.sort) qs.set('sort', params.sort);
  if (params.section) qs.set('section', params.section);

  const queryStr = qs.toString();
  return fetchJson<VideosListResponse>(`/api/videos${queryStr ? `?${queryStr}` : ''}`, {
    signal,
  });
}

export async function fetchVideoDetail(
  videoId: string,
  signal?: AbortSignal
): Promise<VideoDetailResponse> {
  return fetchJson<VideoDetailResponse>(`/api/videos/${encodeURIComponent(videoId)}`, {
    signal,
  });
}

export async function refreshVideoHnStats(videoId: string): Promise<HnVideoDetail> {
  return fetchJson<HnVideoDetail>(`/api/videos/${encodeURIComponent(videoId)}/refresh`, {
    method: 'POST',
  });
}

export async function verifyVideoOnHnGate(
  input: string,
  addIfQualified = false,
  category?: string
): Promise<HnGateResult> {
  return fetchJson<HnGateResult>('/api/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ input, addIfQualified, category }),
  });
}

export async function fetchSystemStats(signal?: AbortSignal): Promise<SystemStats> {
  return fetchJson<SystemStats>('/api/stats', { signal });
}

export async function fetchGoogleAuthStatus(
  signal?: AbortSignal
): Promise<{ configured: boolean; redirectUri: string; scope: string }> {
  return fetchJson<{ configured: boolean; redirectUri: string; scope: string }>(
    '/api/auth/google/status',
    { signal }
  );
}

export async function fetchSubscriptions(
  signal?: AbortSignal
): Promise<{ channels: SubscribedChannel[]; total: number }> {
  return fetchJson<{ channels: SubscribedChannel[]; total: number }>('/api/subscriptions', {
    signal,
  });
}

export async function searchYouTubeChannels(
  q: string,
  signal?: AbortSignal
): Promise<{ channels: ChannelSearchResult[] }> {
  return fetchJson<{ channels: ChannelSearchResult[] }>(
    `/api/channels/search?q=${encodeURIComponent(q.trim())}`,
    { signal }
  );
}

export async function addSubscription(
  input: string | { channelId: string; name: string; avatarUrl?: string }
): Promise<{ channel: SubscribedChannel; added: boolean; videoCount: number }> {
  const body = typeof input === 'string' ? { input } : input;
  return fetchJson<{ channel: SubscribedChannel; added: boolean; videoCount: number }>(
    '/api/subscriptions',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }
  );
}

export async function importSubscriptionsCsv(
  data: string
): Promise<{ added: number; failed?: number; total: number; channels: SubscribedChannel[] }> {
  return fetchJson<{
    added: number;
    failed?: number;
    total: number;
    channels: SubscribedChannel[];
  }>('/api/subscriptions/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data }),
  });
}

export async function removeSubscription(channelId: string): Promise<{ removed: boolean }> {
  return fetchJson<{ removed: boolean }>(`/api/subscriptions/${encodeURIComponent(channelId)}`, {
    method: 'DELETE',
  });
}

export async function fetchSubscriptionsFeed(
  params: { channelId?: string; q?: string; hideShorts?: boolean; refresh?: boolean },
  signal?: AbortSignal
): Promise<SubscriptionsFeedResponse> {
  const qs = new URLSearchParams();
  if (params.channelId) qs.set('channelId', params.channelId);
  if (params.q?.trim()) qs.set('q', params.q.trim());
  if (params.hideShorts) qs.set('hideShorts', 'true');
  if (params.refresh) qs.set('refresh', 'true');
  const queryStr = qs.toString();
  return fetchJson<SubscriptionsFeedResponse>(
    `/api/subscriptions/feed${queryStr ? `?${queryStr}` : ''}`,
    { signal }
  );
}
