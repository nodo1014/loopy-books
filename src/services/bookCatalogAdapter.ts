import { getBookSubCategoryLabel } from './bookCategories';
import {
  CATALOG_SHOWS_SEED,
  getBundledShowEpisodes,
  type CatalogShowsDocument,
} from '../data/curatedCatalog';
import { ensurePublisherEpisodesShard } from '../data/episodes';
import { matchesStudyRegion, type StudyRegionFilter } from '../constants/languages';
import { filterAudioOnlyCatalog } from './catalogFeedService';
import type { BookEpisode, BookShow, CuratedCatalogFeed, Publisher } from '../types/feed';
import type { PodcastChannel, PodcastEpisode, YearCount } from '../types/podcast';

export const BOOK_SHOW_FEED_PREFIX = 'loopybooks://show/';

export function isBookShowFeedUrl(feedUrl?: string | null): boolean {
  return Boolean(feedUrl && feedUrl.startsWith(BOOK_SHOW_FEED_PREFIX));
}

export function extractBookShowIdFromFeedUrl(feedUrl: string): string {
  return feedUrl.slice(BOOK_SHOW_FEED_PREFIX.length).trim();
}

interface BookCatalogIndex {
  channels: PodcastChannel[];
  channelByFeedUrl: Map<string, PodcastChannel>;
  episodesByShowId: Map<string, PodcastEpisode[]>;
  showById?: Map<string, BookShow>;
  lazyBundled?: boolean;
}

function mapBookEpisodeToPodcastEpisode(ep: BookEpisode, show: BookShow): PodcastEpisode {
  return {
    id: ep.episodeId,
    channelId: ep.showId,
    channelTitle: show.title,
    title: ep.title,
    description: show.description || '',
    audioUrl: ep.audioUri || '',
    artworkUrl: ep.thumbUrl || show.coverImageUrl || '',
    durationSec: ep.durationSeconds || 0,
    publishedAt: ep.publishedAt || show.publishedAt || show.publicationDate || '',
    episodeNumber: ep.uploadOrder || ep.orderIndex,
  };
}

function buildLazyBookCatalogIndex(seed: CatalogShowsDocument): BookCatalogIndex {
  const publishersById = new Map<string, Publisher>();
  for (const pub of seed.publishers) {
    publishersById.set(pub.publisherId, pub);
  }

  const channels: PodcastChannel[] = [];
  const channelByFeedUrl = new Map<string, PodcastChannel>();
  const showById = new Map<string, BookShow>();

  for (const show of seed.shows) {
    if (!show.episodeCount || show.episodeCount <= 0) continue;
    showById.set(show.showId, show);
    const pub = publishersById.get(show.publisherId);
    const feedUrl = `${BOOK_SHOW_FEED_PREFIX}${show.showId}`;
    const lang = show.language || 'en';
    const country =
      show.countryCode || (lang === 'ja' ? 'jp' : lang === 'de' ? 'de' : 'us');

    const ch: PodcastChannel = {
      id: show.showId,
      title: show.title,
      author: show.author || pub?.name || '교재 오디오',
      language: lang,
      country,
      mood: getBookSubCategoryLabel(show.subCategory) || '어학·교재',
      primaryCategory: show.primaryCategory,
      subCategory: show.subCategory,
      level: show.level,
      skills: show.skills,
      publisherName: pub?.name,
      episodeCount: show.episodeCount,
      price: show.price,
      isbn: show.isbn,
      publicationDate: show.publicationDate || show.publishedAt,
      pageCount: show.pageCount,
      bookLevelLabel: show.bookLevelLabel,
      bookIntro: show.bookIntro,
      tableOfContents: show.tableOfContents,
      isBooks: true,
      isCurated: true,
      isArchival: true,
      feedUrl,
      artworkUrl: show.coverImageUrl || '',
    };
    channels.push(ch);
    channelByFeedUrl.set(feedUrl, ch);
  }

  return {
    channels,
    channelByFeedUrl,
    episodesByShowId: new Map<string, PodcastEpisode[]>(),
    showById,
    lazyBundled: true,
  };
}

export function buildBookCatalogIndex(rawCatalog: CuratedCatalogFeed): BookCatalogIndex {
  const audioCatalog = filterAudioOnlyCatalog(rawCatalog);
  const publishersById = new Map<string, Publisher>();
  for (const pub of audioCatalog.publishers) {
    publishersById.set(pub.publisherId, pub);
  }

  const showMap = new Map<string, BookShow>();
  for (const show of audioCatalog.shows) {
    showMap.set(show.showId, show);
  }

  const channels: PodcastChannel[] = [];
  const channelByFeedUrl = new Map<string, PodcastChannel>();
  const episodesByShowId = new Map<string, PodcastEpisode[]>();
  const episodeCountByShowId = new Map<string, number>();

  for (const ep of audioCatalog.episodes) {
    const show = showMap.get(ep.showId);
    if (!show || !ep.audioUri) continue;
    const mapped: PodcastEpisode = {
      id: ep.episodeId,
      channelId: ep.showId,
      channelTitle: show.title,
      title: ep.title,
      description: show.description || '',
      audioUrl: ep.audioUri,
      artworkUrl: ep.thumbUrl || show.coverImageUrl || '',
      durationSec: ep.durationSeconds || 0,
      publishedAt: ep.publishedAt || show.publishedAt || show.publicationDate || '',
      episodeNumber: ep.uploadOrder || ep.orderIndex,
    };
    const list = episodesByShowId.get(ep.showId) ?? [];
    list.push(mapped);
    episodesByShowId.set(ep.showId, list);
    episodeCountByShowId.set(ep.showId, list.length);
  }

  for (const show of audioCatalog.shows) {
    const count = episodeCountByShowId.get(show.showId) ?? 0;
    if (count === 0) continue;
    const pub = publishersById.get(show.publisherId);
    const feedUrl = `${BOOK_SHOW_FEED_PREFIX}${show.showId}`;
    const lang = show.language || 'en';
    const country =
      show.countryCode || (lang === 'ja' ? 'jp' : lang === 'de' ? 'de' : 'us');

    const ch: PodcastChannel = {
      id: show.showId,
      title: show.title,
      author: show.author || pub?.name || '교재 오디오',
      language: lang,
      country,
      mood: getBookSubCategoryLabel(show.subCategory) || '어학·교재',
      primaryCategory: show.primaryCategory,
      subCategory: show.subCategory,
      level: show.level,
      skills: show.skills,
      publisherName: pub?.name,
      episodeCount: count,
      price: show.price,
      isbn: show.isbn,
      publicationDate: show.publicationDate || show.publishedAt,
      pageCount: show.pageCount,
      bookLevelLabel: show.bookLevelLabel,
      bookIntro: show.bookIntro,
      tableOfContents: show.tableOfContents,
      isBooks: true,
      isCurated: true,
      isArchival: true,
      feedUrl,
      artworkUrl: show.coverImageUrl || '',
    };
    channels.push(ch);
    channelByFeedUrl.set(feedUrl, ch);
  }

  for (const [showId, list] of episodesByShowId.entries()) {
    list.sort((a, b) => (a.episodeNumber ?? 0) - (b.episodeNumber ?? 0));
    episodesByShowId.set(showId, list);
  }

  return { channels, channelByFeedUrl, episodesByShowId };
}

let activeIndex: BookCatalogIndex = buildLazyBookCatalogIndex(CATALOG_SHOWS_SEED);
let refreshPromise: Promise<void> | null = null;

function resolveEpisodesForShow(showId: string): PodcastEpisode[] {
  const cached = activeIndex.episodesByShowId.get(showId);
  if (cached) return cached;
  if (!activeIndex.lazyBundled || !activeIndex.showById) return [];
  const show = activeIndex.showById.get(showId);
  if (!show) return [];
  const rawEps = getBundledShowEpisodes(show);
  if (rawEps.length === 0) return [];
  const mapped: PodcastEpisode[] = [];
  for (let i = 0; i < rawEps.length; i += 1) {
    const ep = rawEps[i];
    if (!ep.audioUri) continue;
    mapped.push(mapBookEpisodeToPodcastEpisode(ep, show));
  }
  mapped.sort((a, b) => (a.episodeNumber ?? 0) - (b.episodeNumber ?? 0));
  activeIndex.episodesByShowId.set(showId, mapped);
  return mapped;
}

export async function ensureBookShowEpisodesLoaded(feedUrl: string): Promise<boolean> {
  if (!isBookShowFeedUrl(feedUrl)) return false;
  const showId = extractBookShowIdFromFeedUrl(feedUrl);
  if (activeIndex.episodesByShowId.has(showId)) return true;
  if (!activeIndex.lazyBundled || !activeIndex.showById) return false;
  const show = activeIndex.showById.get(showId);
  if (!show) return false;
  await ensurePublisherEpisodesShard(show.publisherId);
  return resolveEpisodesForShow(showId).length > 0;
}

export function matchesBookChannelRegion(
  ch: PodcastChannel,
  regionOrLang?: string
): boolean {
  if (!regionOrLang) return true;
  const key = regionOrLang.trim().toLowerCase();
  if (!key || key === 'all') return true;
  if (key === 'ambient') return false;
  if (key === 'en' || key === 'ja' || key === 'de') {
    const lang: 'en' | 'ja' | 'de' =
      ch.language === 'ja' ? 'ja' : ch.language === 'de' ? 'de' : 'en';
    return matchesStudyRegion({ language: lang }, key as StudyRegionFilter);
  }
  if (key === 'kr' || key === 'ko') {
    return ch.language === 'ko' || ch.country?.toLowerCase() === 'kr';
  }
  if (key === 'us') {
    return ch.language === 'en';
  }
  if (key === 'jp') {
    return ch.language === 'ja' || ch.country?.toLowerCase() === 'jp';
  }
  return ch.country?.toLowerCase() === key || ch.language.toLowerCase() === key;
}

export function getBookPodcastChannels(regionOrLang?: string): PodcastChannel[] {
  if (!regionOrLang) return activeIndex.channels;
  return activeIndex.channels.filter((ch) =>
    matchesBookChannelRegion(ch, regionOrLang)
  );
}

export function getBookChannelByFeedUrl(feedUrl: string): PodcastChannel | null {
  return activeIndex.channelByFeedUrl.get(feedUrl) ?? null;
}

export function getBookChannelById(channelId?: string | null): PodcastChannel | null {
  if (!channelId) return null;
  return (
    activeIndex.channels.find((ch) => ch.id === channelId) ??
    getBookChannelByFeedUrl(`${BOOK_SHOW_FEED_PREFIX}${channelId}`)
  );
}

export function getBookAllEpisodes(
  feedUrl: string,
  sort: 'newest' | 'oldest' = 'oldest'
): PodcastEpisode[] {
  const showId = extractBookShowIdFromFeedUrl(feedUrl);
  const raw = resolveEpisodesForShow(showId);
  return sort === 'newest' ? [...raw].reverse() : [...raw];
}

export function getBookEpisodesPage(
  feedUrl: string,
  options: {
    page?: number;
    pageSize?: number;
    sort?: 'newest' | 'oldest';
    query?: string;
    year?: string;
  } = {}
): {
  episodes: PodcastEpisode[];
  totalCount: number;
  hasMore: boolean;
  years: YearCount[];
} {
  const showId = extractBookShowIdFromFeedUrl(feedUrl);
  const raw = resolveEpisodesForShow(showId);

  const yearCounts = new Map<string, number>();
  for (const ep of raw) {
    const yr = ep.publishedAt ? ep.publishedAt.slice(0, 4) : '';
    if (/^\d{4}$/.test(yr)) {
      yearCounts.set(yr, (yearCounts.get(yr) ?? 0) + 1);
    }
  }
  const years: YearCount[] = Array.from(yearCounts.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([year, count]) => ({ year, count }));

  const {
    page = 0,
    pageSize = 30,
    sort = 'oldest',
    query = '',
    year = '',
  } = options;

  let ordered = sort === 'newest' ? [...raw].reverse() : [...raw];
  if (year) {
    ordered = ordered.filter((ep) => ep.publishedAt?.startsWith(year));
  }
  const q = query.trim().toLowerCase();
  if (q) {
    ordered = ordered.filter((ep) => {
      const hay = `${ep.title} ${ep.description}`.toLowerCase();
      return hay.includes(q);
    });
  }

  const totalCount = ordered.length;
  const start = page * pageSize;
  const episodes = ordered.slice(start, start + pageSize);
  const hasMore = start + episodes.length < totalCount;

  return { episodes, totalCount, hasMore, years };
}

export async function refreshBookCatalogRemote(): Promise<boolean> {
  // Bundled v4 split catalog (catalogShows.json + lazy per-publisher episode shards)
  // is already loaded without materializing 198k+ episodes in memory or AsyncStorage.
  if (refreshPromise) {
    await refreshPromise;
  }
  return true;
}

export type { BookEpisode, BookShow };
