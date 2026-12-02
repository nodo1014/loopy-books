import { Platform } from 'react-native';
import { resolveAppleCountryCode } from '../../i18n/languages';
import { PodcastChannel } from '../../types/podcast';
import { isExplicitContentAllowed, MAX_CHART_LIMIT, REQUEST_TIMEOUT_MS } from './genres';
import { mapItunesResultToChannel } from './moodNormalizer';
import {
  AppleRssResponse,
  ItunesSearchResponse,
  LegacyAppleRssResponse,
} from './types';

export function getCountryCode(regionOrLang: string): string {
  return resolveAppleCountryCode(regionOrLang);
}

function isCorsEnabledAppleUrl(rawUrl: string): boolean {
  try {
    const { hostname } = new URL(rawUrl);
    return hostname.toLowerCase() === 'itunes.apple.com';
  } catch {
    return false;
  }
}

export async function fetchJsonWithTimeout<T>(url: string): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const isWeb = Platform.OS === 'web' && typeof window !== 'undefined';
  const proxyUrl = `/api/proxy/json?url=${encodeURIComponent(url)}`;
  // itunes.apple.com natively sends Access-Control-Allow-Origin: *, whereas
  // Cloudflare Pages Functions egress IPs are blocked (HTTP 403) by Apple/Akamai.
  const candidates = !isWeb
    ? [url]
    : isCorsEnabledAppleUrl(url)
      ? [url, proxyUrl]
      : [proxyUrl];

  try {
    let lastError: unknown;
    for (const targetUrl of candidates) {
      if (controller.signal.aborted) {
        break;
      }
      try {
        const response = await fetch(targetUrl, { signal: controller.signal });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status} fetching ${url}`);
        }
        return (await response.json()) as T;
      } catch (err) {
        lastError = err;
        if (controller.signal.aborted) {
          throw err;
        }
      }
    }
    throw lastError ?? new Error(`Failed fetching ${url}`);
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function fetchChartIdsAndGenres(
  country: string,
  genreId: string,
  limit = MAX_CHART_LIMIT
): Promise<{ ids: string[]; genreById: Map<string, string[]> }> {
  const genreById = new Map<string, string[]>();
  const ids: string[] = [];

  if (!genreId || genreId === '26') {
    try {
      const chartsUrl = `https://rss.marketingtools.apple.com/api/v2/${country}/podcasts/top/${limit}/podcasts.json`;
      const chartsData = await fetchJsonWithTimeout<AppleRssResponse>(chartsUrl);
      for (const item of chartsData.feed?.results ?? []) {
        if (!item.id) continue;
        ids.push(item.id);
        const genreNames = (item.genres ?? [])
          .map((g) => g.name)
          .filter((name): name is string => Boolean(name));
        genreById.set(item.id, genreNames);
      }
      if (ids.length > 0) {
        return { ids, genreById };
      }
    } catch {
      // Fallback to iTunes legacy toppodcasts RSS endpoint if marketingtools fails
    }
  }

  const effectiveGenreId = genreId || '26';
  const explicitSeg = effectiveGenreId === '1516' ? 'explicit=true/' : '';
  const genreUrl = `https://itunes.apple.com/${country}/rss/toppodcasts/limit=${limit}/${explicitSeg}genre=${encodeURIComponent(effectiveGenreId)}/json`;
  const data = await fetchJsonWithTimeout<LegacyAppleRssResponse>(genreUrl);
  const rawEntry = data.feed?.entry;
  const entries = Array.isArray(rawEntry) ? rawEntry : rawEntry ? [rawEntry] : [];
  for (const entry of entries) {
    const id = entry.id?.attributes?.['im:id']?.trim();
    if (!id) continue;
    ids.push(id);
    const label = entry.category?.attributes?.label || entry.category?.attributes?.term;
    if (label) {
      genreById.set(id, [label]);
    }
  }
  return { ids, genreById };
}

/**
 * Extract an Apple Podcasts numeric collection ID from a podcasts.apple.com URL.
 */
export function extractApplePodcastId(input: string): string | null {
  const match = input.match(/podcasts\.apple\.com\/[^?#]*\/id(\d+)/i);
  return match?.[1] ?? null;
}

/**
 * Resolve a single Apple Podcasts show by numeric ID into a PodcastChannel.
 */
export async function lookupApplePodcastById(
  podcastId: string,
  regionOrLang: string
): Promise<PodcastChannel | null> {
  if (!podcastId) return null;
  const country = regionOrLang === 'ambient' ? 'kr' : getCountryCode(regionOrLang);
  const candidates = [
    `https://itunes.apple.com/lookup?id=${encodeURIComponent(podcastId)}&country=${country}`,
    `https://itunes.apple.com/lookup?id=${encodeURIComponent(podcastId)}`,
  ];

  for (const url of candidates) {
    try {
      const data = await fetchJsonWithTimeout<ItunesSearchResponse>(url);
      const entry = data.results?.find((r) => Boolean(r.feedUrl));
      if (entry) {
        return mapItunesResultToChannel(entry, country);
      }
    } catch {
      // Try fallback lookup URL cleanly
    }
  }
  return null;
}

/**
 * Search podcasts via the iTunes Search API for a given query and storefront/language.
 */
export async function searchPodcasts(
  query: string,
  regionOrLang: string,
  includeExplicit = isExplicitContentAllowed()
): Promise<PodcastChannel[]> {
  const trimmed = query.trim();
  if (!trimmed) {
    return [];
  }

  const country = getCountryCode(regionOrLang);
  const searchUrl =
    `https://itunes.apple.com/search?media=podcast&entity=podcast&limit=20` +
    `&country=${country}&explicit=${includeExplicit ? 'Yes' : 'No'}&term=${encodeURIComponent(trimmed)}`;

  const data = await fetchJsonWithTimeout<ItunesSearchResponse>(searchUrl);
  const channels: PodcastChannel[] = [];

  for (const entry of data.results ?? []) {
    const channel = mapItunesResultToChannel(entry, country);
    if (channel) {
      channels.push(channel);
    }
  }

  return channels;
}
