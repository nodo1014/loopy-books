import {
  getCachedCharts,
  saveCachedCharts,
  upsertCatalogChannels,
} from '../../db/storage';
import { PodcastChannel } from '../../types/podcast';
import {
  fetchChartIdsAndGenres,
  fetchJsonWithTimeout,
  getCountryCode,
} from './appleApiClient';
import { CHART_CACHE_TTL_MS, MAX_CHART_LIMIT, TOP_CHART_LIMIT } from './genres';
import { mapItunesResultToChannel } from './moodNormalizer';
import {
  ChartCacheEntry,
  ItunesSearchResponse,
  TopChartsSnapshot,
} from './types';

const chartMemoryCache = new Map<string, ChartCacheEntry>();

interface ChartIdsCacheEntry {
  ids: string[];
  genreById: Map<string, string[]>;
  updatedAt: number;
}
const chartIdsMemoryCache = new Map<string, ChartIdsCacheEntry>();
const channelLookupMemoryCache = new Map<string, PodcastChannel>();

function memoryCacheKey(regionOrLang: string, genreId = '26'): string {
  return `${regionOrLang}:${genreId}`;
}

/**
 * Synchronously return cached top charts from session memory or SQLite.
 */
export function getCachedTopChartsSnapshot(
  regionOrLang: string,
  genreId = '26'
): TopChartsSnapshot | null {
  if (regionOrLang === 'ambient') {
    return { channels: [], updatedAt: Date.now(), isFresh: true };
  }
  const country = getCountryCode(regionOrLang);
  const key = memoryCacheKey(country, genreId);
  let entry = chartMemoryCache.get(key) ?? null;
  if (!entry) {
    const stored = getCachedCharts(country, genreId);
    if (stored) {
      entry = stored;
      chartMemoryCache.set(key, stored);
      for (const ch of stored.channels) {
        if (ch.id) channelLookupMemoryCache.set(ch.id, ch);
      }
    }
  }
  if (!entry || entry.channels.length === 0) {
    return null;
  }
  return {
    channels: entry.channels,
    updatedAt: entry.updatedAt,
    isFresh: Date.now() - entry.updatedAt < CHART_CACHE_TTL_MS,
  };
}

export function getTotalChartIdsCount(regionOrLang: string, genreId = '26'): number {
  if (regionOrLang === 'ambient' || genreId === 'legend') return 0;
  const country = getCountryCode(regionOrLang);
  const entry = chartIdsMemoryCache.get(memoryCacheKey(country, genreId));
  return entry?.ids.length ?? 0;
}

/**
 * Fetch top podcasts from Apple overall or official genre RSS JSON and resolve each
 * podcast's RSS feedUrl via the iTunes Lookup API, cached for 24 hours.
 * Supports progressive pagination via the limit parameter (e.g. 20 -> 40 -> 60 -> 100).
 */
export async function fetchTopCharts(
  regionOrLang: string,
  forceRefresh = false,
  genreId = '26',
  limit = TOP_CHART_LIMIT
): Promise<PodcastChannel[]> {
  if (regionOrLang === 'ambient' || genreId === 'legend') {
    return [];
  }
  const country = getCountryCode(regionOrLang);
  const key = memoryCacheKey(country, genreId);
  const snapshot = getCachedTopChartsSnapshot(country, genreId);

  // If cached charts already satisfy the requested limit, return from cache slice directly
  if (!forceRefresh && snapshot?.isFresh && snapshot.channels.length >= limit) {
    return snapshot.channels.slice(0, limit);
  }

  try {
    let idsEntry = chartIdsMemoryCache.get(key);
    const isIdsFresh = idsEntry && Date.now() - idsEntry.updatedAt < CHART_CACHE_TTL_MS;

    if (forceRefresh || !isIdsFresh) {
      const fetched = await fetchChartIdsAndGenres(country, genreId, MAX_CHART_LIMIT);
      idsEntry = {
        ids: fetched.ids,
        genreById: fetched.genreById,
        updatedAt: Date.now(),
      };
      chartIdsMemoryCache.set(key, idsEntry);
    }

    const allIds = idsEntry?.ids ?? [];
    if (allIds.length === 0) {
      return snapshot?.channels ?? [];
    }

    const targetLimit = Math.min(limit, allIds.length);
    const targetIds = allIds.slice(0, targetLimit);

    // Identify which IDs still need to be looked up via iTunes API
    const missingIds = targetIds.filter((id) => !channelLookupMemoryCache.has(id));

    if (missingIds.length > 0) {
      // Chunk lookups by 50 to avoid URL length issues
      const chunkSize = 50;
      for (let i = 0; i < missingIds.length; i += chunkSize) {
        const chunk = missingIds.slice(i, i + chunkSize);
        const lookupUrl = `https://itunes.apple.com/lookup?id=${chunk.join(',')}&country=${country}`;
        try {
          const lookupData = await fetchJsonWithTimeout<ItunesSearchResponse>(lookupUrl);
          for (const entry of lookupData.results ?? []) {
            const entryId = String(entry.collectionId ?? entry.trackId ?? '');
            if (entryId) {
              const ch = mapItunesResultToChannel(
                entry,
                country,
                idsEntry?.genreById.get(entryId),
                genreId
              );
              if (ch) {
                channelLookupMemoryCache.set(entryId, ch);
              }
            }
          }
        } catch (lookupErr) {
          console.warn('Failed chunk lookup for IDs:', chunk, lookupErr);
        }
      }
    }

    // Assemble channels strictly in rank order
    const channels: PodcastChannel[] = [];
    for (const id of targetIds) {
      const ch = channelLookupMemoryCache.get(id);
      if (ch) {
        channels.push(ch);
      }
    }

    if (channels.length > 0) {
      const nextEntry = { channels, updatedAt: Date.now() };
      chartMemoryCache.set(key, nextEntry);
      saveCachedCharts(country, channels, genreId);
      upsertCatalogChannels(channels, genreId);
      return channels;
    }

    return snapshot?.channels ?? [];
  } catch (err) {
    if (snapshot && snapshot.channels.length > 0) {
      return snapshot.channels.slice(0, limit);
    }
    throw err;
  }
}
