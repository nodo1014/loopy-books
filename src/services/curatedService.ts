import {
  FALLBACK_CURATED_CHANNELS,
  matchesRegionOrLanguage,
} from '../data/fallbackChannels';
import { getEffectiveCuratedFallbackChannels } from '../db/channelSettings';
import { PodcastChannel } from '../types/podcast';
import { getBookPodcastChannels } from './bookCatalogAdapter';

export {
  FALLBACK_CURATED_CHANNELS,
  matchesRegionOrLanguage,
};

export function getFallbackCuratedChannels(regionOrLang?: string): PodcastChannel[] {
  return getEffectiveCuratedFallbackChannels(regionOrLang);
}

export const WORKER_BASE_URL = (
  process.env.EXPO_PUBLIC_WORKER_URL || ''
).replace(/\/+$/, '');

export const REQUEST_TIMEOUT_MS = 6000;

/**
 * Fetch curated KO/EN/JA/Ambient channels from the Cloudflare Worker, falling back
 * to the active plugin/built-in catalog when offline or unconfigured.
 */
export async function fetchCuratedChannels(): Promise<PodcastChannel[]> {
  const effectiveFallback = getEffectiveCuratedFallbackChannels();
  if (!WORKER_BASE_URL) {
    return effectiveFallback;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${WORKER_BASE_URL}/curated`, {
      signal: controller.signal,
    });
    if (!response.ok) {
      return effectiveFallback;
    }

    const data = (await response.json()) as unknown;
    const list = Array.isArray(data)
      ? data
      : data && typeof data === 'object' && Array.isArray((data as { channels?: unknown[] }).channels)
        ? (data as { channels: unknown[] }).channels
        : [];

    const valid = list.filter(
      (item): item is PodcastChannel =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as PodcastChannel).id === 'string' &&
        typeof (item as PodcastChannel).feedUrl === 'string'
    );

    const merged = valid.length > 0 ? valid : effectiveFallback;
    const books = getBookPodcastChannels();
    if (books.length === 0) return merged;
    const seenIds = new Set(books.map((b) => b.id));
    return [...books, ...merged.filter((c) => !seenIds.has(c.id))];
  } catch {
    return effectiveFallback;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Sync voice tags updated by admin on the Web version from the Cloudflare Worker.
 * Automatically upserts them into local SQLite channel_tags table.
 */
export async function syncTagsFromRemote(): Promise<number> {
  if (!WORKER_BASE_URL) {
    return 0;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${WORKER_BASE_URL}/api/tags`, {
      signal: controller.signal,
    });
    if (!response.ok) {
      return 0;
    }

    const data = (await response.json()) as {
      success?: boolean;
      tags?: Record<string, unknown>;
    } | null;

    if (!data?.tags || typeof data.tags !== 'object') {
      return 0;
    }

    const { batchUpsertChannelTags } = await import('../db/channelSettings');
    const updatedCount = batchUpsertChannelTags(
      data.tags as Parameters<typeof batchUpsertChannelTags>[0]
    );
    return updatedCount;
  } catch {
    return 0;
  } finally {
    clearTimeout(timeoutId);
  }
}
