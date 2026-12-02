import { PodcastChannel, PodcastEpisode, YearCount } from '../../types/podcast';

export type { YearCount } from '../../types/podcast';

export interface FeedItemRange {
  start: number;
  end: number;
  year: string;
}

export interface FeedIndexEntry {
  xml: string;
  channelTitle: string;
  defaultArtwork: string;
  ranges: FeedItemRange[];
  years: YearCount[];
  fetchedAt: number;
}

export interface DiskXmlResult {
  xml: string;
  fetchedAt: number;
  isFresh: boolean;
}

export interface EpisodePageResult {
  episodes: PodcastEpisode[];
  totalCount: number;
  hasMore: boolean;
  years: YearCount[];
}

export interface CachedChannelSnapshot extends EpisodePageResult {
  isFresh: boolean;
}

export interface PrewarmChannelTarget {
  feedUrl: string;
  id?: string;
  title?: string;
  artworkUrl?: string;
}

export interface InboxEpisodeItem {
  episode: PodcastEpisode;
  channel: PodcastChannel;
  publishedMs: number;
  isOldestNextUp: boolean;
}

export interface SubscriptionInboxResult {
  items: InboxEpisodeItem[];
  unreadCountByChannelId: Map<string, number>;
}
