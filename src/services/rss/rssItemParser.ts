import { PodcastEpisode } from '../../types/podcast';
import {
  getAttr,
  getText,
  MAX_PARSED_ITEMS,
  normalizePublishedAt,
  parseDurationSec,
  stripHtml,
  toArray,
  trimRssToMaxItems,
  xmlParser,
} from './xmlUtils';

export function extractTranscript(item: Record<string, unknown>): {
  transcriptUrl?: string;
  transcriptType?: string;
} {
  const candidates = toArray(item['podcast:transcript'] as Record<string, unknown> | Record<string, unknown>[]);
  if (candidates.length === 0) {
    return {};
  }

  const preferredOrder = [
    'application/srt',
    'application/x-subrip',
    'text/srt',
    'text/vtt',
    'application/json',
    'text/plain',
  ];
  let chosen: Record<string, unknown> | undefined;

  for (const preferred of preferredOrder) {
    chosen = candidates.find((c) => getAttr(c, 'type').toLowerCase().includes(preferred));
    if (chosen) break;
  }

  chosen = chosen ?? candidates[0];
  const url = getAttr(chosen, 'url');
  if (!url) return {};

  const type = getAttr(chosen, 'type') || undefined;
  return { transcriptUrl: url, transcriptType: type };
}

function extractAudioUrl(item: Record<string, unknown>): string {
  // 1. Check enclosure (can be single object or array)
  if (item.enclosure) {
    const encList = toArray(
      item.enclosure as Record<string, unknown> | Record<string, unknown>[]
    );
    for (const enc of encList) {
      const url = getAttr(enc, 'url') || getAttr(enc, 'href');
      if (url) return url;
    }
  }

  // 2. Check media:content (can be single object or array)
  if (item['media:content']) {
    const mediaList = toArray(
      item['media:content'] as Record<string, unknown> | Record<string, unknown>[]
    );
    for (const med of mediaList) {
      const url = getAttr(med, 'url') || getAttr(med, 'href');
      if (url) return url;
    }
  }

  // 3. Check Atom link elements
  if (item.link) {
    const links = toArray(
      item.link as Record<string, unknown> | Record<string, unknown>[]
    );
    for (const l of links) {
      const rel = getAttr(l, 'rel');
      const type = getAttr(l, 'type');
      const href = getAttr(l, 'href');
      if (
        href &&
        (rel === 'enclosure' ||
          type.includes('audio') ||
          href.endsWith('.mp3') ||
          href.endsWith('.m4a') ||
          href.includes('.mp3?'))
      ) {
        return href;
      }
    }
  }

  return '';
}

/**
 * Parse podcast RSS XML string into PodcastEpisode[].
 */
export function parsePodcastRss(
  xml: string,
  channelId: string,
  channelTitle: string,
  fallbackArtwork = '',
  maxItems = MAX_PARSED_ITEMS
): PodcastEpisode[] {
  const trimmedXml = maxItems > 0 ? trimRssToMaxItems(xml, maxItems) : xml;
  const parsed = xmlParser.parse(trimmedXml) as {
    rss?: {
      channel?: Record<string, unknown>;
    };
    feed?: Record<string, unknown>;
  };

  const channel = parsed?.rss?.channel ?? parsed?.feed;
  if (!channel) {
    return [];
  }

  const resolvedChannelTitle = getText(channel.title) || channelTitle;
  const channelItunesImg = getAttr(channel['itunes:image'], 'href');
  const channelStdImg =
    channel.image && typeof channel.image === 'object'
      ? getText((channel.image as Record<string, unknown>).url)
      : '';
  const defaultArtwork = channelItunesImg || channelStdImg || fallbackArtwork;

  const rawItems = (channel.item ?? channel.entry) as
    | Record<string, unknown>
    | Record<string, unknown>[]
    | undefined;
  const items = toArray(rawItems);
  const episodes: PodcastEpisode[] = [];
  const seenIdToAudio = new Map<string, string>();
  const usedIds = new Set<string>();

  items.forEach((item, index) => {
    const audioUrl = extractAudioUrl(item);

    if (!audioUrl) {
      return;
    }

    const guid = getText(item.guid) || getText(item.id);
    let id = guid || `${channelId}::${audioUrl}::${index}`;
    if (usedIds.has(id)) {
      // Skip true duplicates (same guid + same audioUrl, common in legacy RSS feeds)
      if (seenIdToAudio.get(id) === audioUrl) {
        return;
      }
      // Disambiguate distinct audio items that share a broken static guid
      id = `${id}::${audioUrl}`;
      if (usedIds.has(id)) {
        id = `${id}::${index}`;
      }
    }
    usedIds.add(id);
    seenIdToAudio.set(id, audioUrl);
    const title = stripHtml(getText(item.title)) || `Episode ${index + 1}`;
    const rawDescription =
      getText(item.description) ||
      getText(item['itunes:summary']) ||
      getText(item['content:encoded']) ||
      getText(item.summary);
    const clippedRaw =
      rawDescription.length > 1600
        ? rawDescription.slice(0, 1600)
        : rawDescription;
    const description = stripHtml(clippedRaw).slice(0, 600);

    const itemArtwork = getAttr(item['itunes:image'], 'href') || defaultArtwork;
    const durationSec = parseDurationSec(item['itunes:duration']);
    const rawEpisodeNum = getText(item['itunes:episode']);
    const parsedEpNum = rawEpisodeNum ? parseInt(rawEpisodeNum, 10) : NaN;
    const episodeNumber = !Number.isNaN(parsedEpNum) && parsedEpNum > 0 ? parsedEpNum : undefined;

    const publishedAt = normalizePublishedAt(
      item.pubDate ?? item.published ?? item.updated
    );

    episodes.push({
      id,
      channelId,
      channelTitle: resolvedChannelTitle,
      title,
      description,
      audioUrl,
      artworkUrl: itemArtwork,
      durationSec,
      publishedAt,
      episodeNumber,
    });
  });

  return episodes;
}
