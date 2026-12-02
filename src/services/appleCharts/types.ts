import { PodcastChannel } from '../../types/podcast';

export interface AppleGenreOption {
  id: string;
  label: string;
}

export interface ChartCacheEntry {
  channels: PodcastChannel[];
  updatedAt: number;
}

export interface TopChartsSnapshot {
  channels: PodcastChannel[];
  updatedAt: number;
  isFresh: boolean;
}

export interface AppleRssResult {
  id: string;
  name: string;
  artistName: string;
  artworkUrl100?: string;
  genres?: Array<{ genreId?: string; name?: string }>;
}

export interface AppleRssResponse {
  feed?: {
    results?: AppleRssResult[];
  };
}

export interface LegacyAppleRssEntry {
  id?: {
    attributes?: {
      'im:id'?: string;
    };
  };
  category?: {
    attributes?: {
      label?: string;
      term?: string;
    };
  };
}

export interface LegacyAppleRssResponse {
  feed?: {
    entry?: LegacyAppleRssEntry[] | LegacyAppleRssEntry;
  };
}

export interface ItunesLookupResult {
  collectionId?: number;
  trackId?: number;
  collectionName?: string;
  trackName?: string;
  artistName?: string;
  feedUrl?: string;
  artworkUrl600?: string;
  artworkUrl100?: string;
  primaryGenreName?: string;
  genres?: string[];
}

export interface ItunesSearchResponse {
  results?: ItunesLookupResult[];
}
