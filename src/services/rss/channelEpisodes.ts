import {
  DownloadedEpisode,
  getCachedFeedPage,
  getDownloads,
  markFeedDead,
  markFeedHasTranscript,
  normalizeFeedKey,
  saveCachedFeedPage,
  unmarkFeedDead,
} from '../../db/storage';
import { PodcastEpisode } from '../../types/podcast';
import {
  ensureBookShowEpisodesLoaded,
  getBookEpisodesPage,
  isBookShowFeedUrl,
} from '../bookCatalogAdapter';
import { probeAndPersistChannelDai } from '../daiDetection';
import {
  EPISODE_CACHE_TTL_MS,
  isDiskFeedXmlFresh,
} from './rssDiskCache';
import { getFeedIndex } from './rssFeedIndex';
import { parsePodcastRss } from './rssItemParser';
import {
  CachedChannelSnapshot,
  EpisodePageResult,
  PrewarmChannelTarget,
} from './types';

export function getArchivedDownloadsForChannel(
  channelTitle: string
): DownloadedEpisode[] {
  return getDownloads().filter(
    (d) => d.archivedFromFeed && d.channelTitle === channelTitle
  );
}

/**
 * Synchronously return cached first page of channel episodes (1-hour TTL) for 0ms list open.
 */
export function getCachedChannelFirstPageSnapshot(
  feedUrl: string
): CachedChannelSnapshot | null {
  if (isBookShowFeedUrl(feedUrl)) {
    const page = getBookEpisodesPage(feedUrl, {
      page: 0,
      pageSize: 30,
      sort: 'oldest',
    });
    if (page.episodes.length === 0) return null;
    return {
      episodes: page.episodes,
      totalCount: page.totalCount,
      hasMore: page.hasMore,
      years: page.years,
      isFresh: true,
    };
  }
  const stored = getCachedFeedPage(feedUrl);
  if (!stored || stored.episodes.length === 0) return null;
  return {
    episodes: stored.episodes,
    totalCount: stored.totalCount,
    hasMore: stored.totalCount > stored.episodes.length,
    years: stored.years,
    isFresh: Date.now() - stored.updatedAt < EPISODE_CACHE_TTL_MS,
  };
}

/**
 * Fetch and parse a single page of episodes from an RSS feed (supports 1,000+ item feeds,
 * newest/oldest sorting, year jump, and instant title/episode filtering).
 */
export async function fetchPodcastEpisodesPage(
  feedUrl: string,
  channelId: string,
  channelTitle: string,
  fallbackArtwork = '',
  options: {
    page?: number;
    pageSize?: number;
    sort?: 'newest' | 'oldest';
    query?: string;
    year?: string;
    forceRefresh?: boolean;
  } = {}
): Promise<EpisodePageResult> {
  const {
    page = 0,
    pageSize = 30,
    sort = 'oldest',
    query = '',
    year = '',
    forceRefresh = false,
  } = options;

  if (isBookShowFeedUrl(feedUrl)) {
    await ensureBookShowEpisodesLoaded(feedUrl);
    return getBookEpisodesPage(feedUrl, { page, pageSize, sort, query, year });
  }

  const index = await getFeedIndex(
    feedUrl,
    channelTitle,
    fallbackArtwork,
    forceRefresh
  );

  let ordered =
    sort === 'oldest' ? [...index.ranges].reverse() : index.ranges;

  if (year) {
    ordered = ordered.filter((r) => r.year === year);
  }

  const q = query.trim().toLowerCase();
  if (q) {
    ordered = ordered.filter((r) =>
      index.xml.slice(r.start, r.end).toLowerCase().includes(q)
    );
  }

  const totalCount = ordered.length;
  const start = page * pageSize;
  const slice = ordered.slice(start, start + pageSize);
  const hasMore = start + slice.length < totalCount;

  if (slice.length === 0) {
    if (page === 0 && !q && !year && totalCount === 0) {
      markFeedDead(feedUrl, 'empty_episodes');
    }
    return { episodes: [], totalCount, hasMore: false, years: index.years };
  }

  const sliceXml = slice.map((r) => index.xml.slice(r.start, r.end)).join('');
  const safeTitle = index.channelTitle
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const miniXml = `<rss version="2.0"><channel><title>${safeTitle}</title>${sliceXml}</channel></rss>`;
  const episodes = parsePodcastRss(
    miniXml,
    channelId,
    index.channelTitle,
    index.defaultArtwork,
    pageSize
  );

  if (page === 0 && sort === 'oldest' && !q && !year && episodes.length > 0) {
    unmarkFeedDead(feedUrl);
    saveCachedFeedPage(feedUrl, episodes, index.years, totalCount);
  }
  if (episodes.length > 0) {
    void probeAndPersistChannelDai(feedUrl, episodes[0].audioUrl);
  }

  return { episodes, totalCount, hasMore, years: index.years };
}

/**
 * Fetch and parse a podcast RSS feed URL into PodcastEpisode[] with a 5-min in-memory cache.
 */
export async function fetchPodcastEpisodes(
  feedUrl: string,
  channelId: string,
  channelTitle: string,
  fallbackArtwork = ''
): Promise<PodcastEpisode[]> {
  const res = await fetchPodcastEpisodesPage(
    feedUrl,
    channelId,
    channelTitle,
    fallbackArtwork,
    { page: 0, pageSize: 30, sort: 'oldest' }
  );
  return res.episodes;
}

/**
 * Quietly pre-warms feed XML disk cache and SQLite page-0 snapshots in the background
 * for high-priority channels so list openings and year jumps feel instantaneous.
 */
export async function prewarmFeeds(
  channels: PrewarmChannelTarget[],
  concurrency = 3
): Promise<void> {
  const unique: PrewarmChannelTarget[] = [];
  const seen = new Set<string>();
  for (const ch of channels) {
    if (!ch?.feedUrl || isBookShowFeedUrl(ch.feedUrl)) continue;
    const key = normalizeFeedKey(ch.feedUrl);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(ch);
  }
  if (unique.length === 0) return;

  let nextIndex = 0;
  const workerCount = Math.min(Math.max(1, concurrency), unique.length);

  async function worker() {
    while (nextIndex < unique.length) {
      const ch = unique[nextIndex];
      nextIndex += 1;
      const key = normalizeFeedKey(ch.feedUrl);
      try {
        const snapshot = getCachedChannelFirstPageSnapshot(ch.feedUrl);
        if (snapshot?.isFresh && isDiskFeedXmlFresh(key)) {
          continue;
        }

        const res = await fetchPodcastEpisodesPage(
          ch.feedUrl,
          ch.id ?? key,
          ch.title ?? '',
          ch.artworkUrl ?? '',
          { page: 0, pageSize: 30, sort: 'oldest' }
        );
        if (res.episodes.some((ep) => Boolean(ep.transcriptUrl))) {
          markFeedHasTranscript(ch.feedUrl);
        }
      } catch {
        // Non-fatal: skip offline or unreachable feeds cleanly
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));
}
