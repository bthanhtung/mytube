export interface HnThread {
  id: string;
  title: string;
  points: number;
  numComments: number;
  year: number;
  author: string;
}

export interface HnCommentExcerpt {
  id: string;
  storyId: string;
  storyTitle: string;
  author: string;
  year: number;
  excerpt: string;
}

export interface HnVideoSummary {
  id: string;
  title: string;
  channel: string;
  channelUrl: string;
  thumbnailUrl: string;
  durationSeconds: number;
  uploadYear: number;
  category: string;
  tags: string[];
  summary: string;
  hnStoryCount: number;
  hnCommentMentions: number;
  hnTotalRecommendations: number;
  hnTotalPoints: number;
  hnTotalDiscussionComments: number;
  yearsRecommended: number[];
  yearSpan: number;
  userAdded?: boolean;
  perennialScore?: number;
}

export interface HnVideoDetail extends HnVideoSummary {
  topThreads: HnThread[];
  notableComments: HnCommentExcerpt[];
}

export interface VideoDetailResponse {
  video: HnVideoDetail;
  related: HnVideoSummary[];
}

export interface VideosListResponse {
  total: number;
  videos: HnVideoSummary[];
}

export interface ChannelInfo {
  name: string;
  videoCount: number;
  totalRecommendations: number;
}

export interface CategoryCount {
  name: string;
  count: number;
}

export interface SystemStats {
  totalVideos: number;
  totalRecommendations: number;
  earliestYear: number;
  latestYear: number;
  categories: CategoryCount[];
  topChannels: ChannelInfo[];
  rssMb: number;
  cpuTimeMs: number;
  uptimeSecs: number;
  runtimeMode: string;
  gateMinYears: number;
  gateMinRecommendations: number;
}

export interface HnGateResult {
  qualified: boolean;
  reason: string;
  videoId: string;
  title?: string;
  channel?: string;
  channelUrl?: string;
  hnStoryCount: number;
  hnCommentMentions: number;
  hnTotalRecommendations: number;
  hnTotalPoints: number;
  hnTotalDiscussionComments: number;
  yearsRecommended: number[];
  yearSpan: number;
  topThreads: HnThread[];
  notableComments: HnCommentExcerpt[];
  addedVideo?: HnVideoDetail;
  alreadyInCatalog: boolean;
}

export type SortOption =
  | 'perennial'
  | 'mentions'
  | 'span'
  | 'points'
  | 'shortest'
  | 'longest'
  | 'oldest';

export type NavSection =
  | 'home'
  | 'subscriptions'
  | 'hall-of-fame'
  | 'multi-year'
  | 'history'
  | 'watch-later'
  | 'liked';

export interface SubscribedChannel {
  channelId: string;
  name: string;
  url: string;
  avatarUrl?: string;
  addedAt: number;
}

export interface ChannelSearchResult {
  channelId: string;
  name: string;
  handle: string;
  subscribers: string;
  avatarUrl: string;
  url: string;
}

export interface SubscriptionVideo {
  id: string;
  title: string;
  channelId: string;
  channel: string;
  channelUrl: string;
  thumbnailUrl: string;
  publishedAt: string;
  views: number;
  description: string;
  isShort: boolean;
}

export interface SubscriptionsFeedResponse {
  channels: SubscribedChannel[];
  videos: SubscriptionVideo[];
  total: number;
}
