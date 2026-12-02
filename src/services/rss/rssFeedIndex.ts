import {
  getDownloads,
  markDownloadsArchived,
  normalizeFeedKey,
} from '../../db/storage';
import { YearCount } from '../../types/podcast';
import {
  EPISODE_CACHE_TTL_MS,
  readDiskFeedXml,
  writeDiskFeedXml,
} from './rssDiskCache';
import { fetchTextWithTimeout } from './rssHttp';
import { FeedIndexEntry, FeedItemRange } from './types';
import { getAttr, getText, xmlParser } from './xmlUtils';

export const feedIndexCache = new Map<string, FeedIndexEntry>();
export const inFlightFeedRequests = new Map<string, Promise<FeedIndexEntry>>();

export function extractYearFast(xml: string, itemStart: number, itemEnd: number): string {
  const pubStart = xml.indexOf('<pubDate', itemStart);
  if (pubStart !== -1 && pubStart < itemEnd) {
    const pubEnd = xml.indexOf('</pubDate>', pubStart);
    if (pubEnd !== -1 && pubEnd <= itemEnd) {
      const pubSlice = xml.slice(pubStart, pubEnd);
      const m = /(?:19|20)\d{2}/.exec(pubSlice);
      if (m) return m[0];
    }
  }
  // Fallback for Atom (<published> or <updated>) or lowercase pubdate
  const sub = xml.slice(itemStart, Math.min(itemEnd, itemStart + 600));
  const m = /(?:<pubDate|<published|<updated)[^>]*>(?:[^<]*?)(?:19|20)(\d{2})/i.exec(sub);
  if (m) {
    const full = m[0].match(/(?:19|20)\d{2}/);
    if (full) return full[0];
  }
  return '';
}

function extractItemDedupKeyFast(xml: string, itemStart: number, itemEnd: number): string {
  const guidStart = xml.indexOf('<guid', itemStart);
  if (guidStart === -1 || guidStart >= itemEnd) return '';
  const guidOpenEnd = xml.indexOf('>', guidStart);
  const guidClose = xml.indexOf('</guid>', guidOpenEnd);
  if (guidOpenEnd === -1 || guidClose === -1 || guidClose > itemEnd) return '';
  const rawGuid = xml
    .slice(guidOpenEnd + 1, guidClose)
    .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, '$1')
    .trim();
  if (!rawGuid) return '';

  const encStart = xml.indexOf('<enclosure', itemStart);
  if (encStart === -1 || encStart >= itemEnd) return '';
  const encEnd = xml.indexOf('>', encStart);
  if (encEnd === -1 || encEnd > itemEnd) return '';
  const encTag = xml.slice(encStart, encEnd + 1);
  const urlMatch = /\burl\s*=\s*["']([^"']+)["']/i.exec(encTag);
  const encUrl = urlMatch?.[1]?.trim() || '';
  if (!encUrl) return '';

  return `${rawGuid}\0${encUrl}`;
}

export function scanRssItemRanges(xml: string): {
  headerXml: string;
  ranges: FeedItemRange[];
  years: YearCount[];
} {
  let openTag = '<item';
  let closeTag = '</item>';
  let firstItemIdx = xml.indexOf('<item');

  if (firstItemIdx === -1) {
    const lowerHead = xml.slice(0, 10000).toLowerCase();
    if (lowerHead.includes('<item')) {
      firstItemIdx = lowerHead.indexOf('<item');
    } else if (lowerHead.includes('<entry')) {
      openTag = '<entry';
      closeTag = '</entry>';
      firstItemIdx = lowerHead.indexOf('<entry');
    }
  }

  const headerXml = firstItemIdx !== -1 ? xml.slice(0, firstItemIdx) : xml;
  const ranges: FeedItemRange[] = [];
  const yearMap = new Map<string, number>();
  const seenItemKeys = new Set<string>();

  let pos = firstItemIdx !== -1 ? firstItemIdx : 0;
  const isExactTag = xml.indexOf(openTag, pos) !== -1;

  while (pos < xml.length) {
    let start = -1;
    let end = -1;
    if (isExactTag) {
      start = xml.indexOf(openTag, pos);
      if (start === -1) break;
      end = xml.indexOf(closeTag, start);
      if (end === -1) break;
    } else {
      const sub = xml.slice(pos);
      const lowerSub = sub.toLowerCase();
      const matchIdx = lowerSub.indexOf(openTag);
      if (matchIdx === -1) break;
      start = pos + matchIdx;
      const closeIdx = lowerSub.indexOf(closeTag, matchIdx);
      if (closeIdx === -1) break;
      end = pos + closeIdx;
    }

    const blockEnd = end + closeTag.length;
    const dedupKey = extractItemDedupKeyFast(xml, start, blockEnd);
    if (dedupKey) {
      if (seenItemKeys.has(dedupKey)) {
        pos = blockEnd;
        continue;
      }
      seenItemKeys.add(dedupKey);
    }

    const year = extractYearFast(xml, start, blockEnd);
    if (year) {
      yearMap.set(year, (yearMap.get(year) ?? 0) + 1);
    }
    ranges.push({ start, end: blockEnd, year });
    pos = blockEnd;
  }

  const years: YearCount[] = Array.from(yearMap.entries())
    .sort((a, b) => Number(b[0]) - Number(a[0]))
    .map(([year, count]) => ({ year, count }));

  return { headerXml, ranges, years };
}

export function buildFeedIndexEntry(
  xml: string,
  channelTitle: string,
  fallbackArtwork: string,
  fetchedAt: number
): FeedIndexEntry {
  const { headerXml, ranges, years } = scanRssItemRanges(xml);
  const parsedHeader = xmlParser.parse(`${headerXml}</channel></rss>`) as {
    rss?: { channel?: Record<string, unknown> };
  };
  const ch = parsedHeader?.rss?.channel;
  const resolvedTitle = (ch ? getText(ch.title) : '') || channelTitle;
  const itunesImg = ch ? getAttr(ch['itunes:image'], 'href') : '';
  const stdImg =
    ch?.image && typeof ch.image === 'object'
      ? getText((ch.image as Record<string, unknown>).url)
      : '';

  const entry: FeedIndexEntry = {
    xml,
    channelTitle: resolvedTitle,
    defaultArtwork: itunesImg || stdImg || fallbackArtwork,
    ranges,
    years,
    fetchedAt,
  };

  // Detect downloaded episodes that disappeared from the live RSS feed
  if (ranges.length > 0) {
    const channelDownloads = getDownloads().filter(
      (d) =>
        !d.archivedFromFeed &&
        (d.channelTitle === resolvedTitle || d.channelTitle === channelTitle)
    );
    const missingIds = channelDownloads
      .filter((d) => {
        const escapedUrl = d.audioUrl.replace(/&/g, '&amp;');
        const escapedId = d.episodeId.replace(/&/g, '&amp;');
        return (
          !xml.includes(d.audioUrl) &&
          !xml.includes(escapedUrl) &&
          !xml.includes(d.episodeId) &&
          !xml.includes(escapedId)
        );
      })
      .map((d) => d.episodeId);
    if (missingIds.length > 0) {
      markDownloadsArchived(missingIds);
    }
  }

  return entry;
}

export async function getFeedIndex(
  feedUrl: string,
  channelTitle: string,
  fallbackArtwork = '',
  forceRefresh = false
): Promise<FeedIndexEntry> {
  const key = normalizeFeedKey(feedUrl);
  const cached = feedIndexCache.get(key);
  if (
    !forceRefresh &&
    cached &&
    Date.now() - cached.fetchedAt < EPISODE_CACHE_TTL_MS
  ) {
    return cached;
  }

  const existingReq = !forceRefresh ? inFlightFeedRequests.get(key) : undefined;
  if (existingReq) {
    return existingReq;
  }

  const promise = (async () => {
    const disk = await readDiskFeedXml(key);
    if (!forceRefresh && disk?.isFresh) {
      const diskEntry = buildFeedIndexEntry(
        disk.xml,
        channelTitle,
        fallbackArtwork,
        disk.fetchedAt
      );
      if (diskEntry.ranges.length > 0) {
        feedIndexCache.set(key, diskEntry);
        return diskEntry;
      }
    }

    try {
      const xml = await fetchTextWithTimeout(feedUrl);
      const entry = buildFeedIndexEntry(
        xml,
        channelTitle,
        fallbackArtwork,
        Date.now()
      );
      feedIndexCache.set(key, entry);
      if (entry.ranges.length > 0) {
        writeDiskFeedXml(key, xml);
      }
      return entry;
    } catch (err) {
      if (cached) return cached;
      if (disk) {
        const staleEntry = buildFeedIndexEntry(
          disk.xml,
          channelTitle,
          fallbackArtwork,
          disk.fetchedAt
        );
        if (staleEntry.ranges.length > 0) {
          feedIndexCache.set(key, staleEntry);
          return staleEntry;
        }
      }
      throw err;
    }
  })();

  inFlightFeedRequests.set(key, promise);
  try {
    return await promise;
  } finally {
    inFlightFeedRequests.delete(key);
  }
}
