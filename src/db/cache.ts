import { PodcastChannel, PodcastEpisode, TranscriptCue, YearCount } from '../types/podcast';
import { getDb, normalizeFeedKey } from './client';

// ---------------------------------------------------------------------------
// Transcript & Translation Cache
// ---------------------------------------------------------------------------

export interface CachedTranscriptData {
  cues: TranscriptCue[];
  translatedParagraphs: string[];
  audioDurationSec?: number;
}

const MAX_CACHED_TRANSCRIPTS = 500;

const transcriptCacheListeners = new Set<(episodeId: string) => void>();

function notifyTranscriptCacheChange(episodeId: string): void {
  transcriptCacheListeners.forEach((listener) => {
    try {
      listener(episodeId);
    } catch {
      // Non-fatal listener guard
    }
  });
}

export function subscribeTranscriptCacheChange(
  listener: (episodeId: string) => void
): () => void {
  transcriptCacheListeners.add(listener);
  return () => {
    transcriptCacheListeners.delete(listener);
  };
}

const DUMMY_CUE_REGEX = /^\s*(구간|세그먼트|segment|section)\s*\d+\s*$/i;

/**
 * 음성 인식 결과가 "구간 1", "구간 2" 등 무의미한 더미 텍스트인지 판별합니다.
 * 더미 텍스트인 경우 캐시 저장 거부 및 기존 캐시 자동 무효화 대상이 됩니다.
 */
export function isDummyTranscript(cues: TranscriptCue[]): boolean {
  if (!Array.isArray(cues) || cues.length === 0) return true;
  let dummyCount = 0;
  let nonEmptyCount = 0;
  for (const c of cues) {
    const text = (c?.text || '').trim();
    if (!text) continue;
    nonEmptyCount++;
    if (DUMMY_CUE_REGEX.test(text)) {
      dummyCount++;
    }
  }
  if (nonEmptyCount === 0) return true;
  return dummyCount > 0 && dummyCount / nonEmptyCount >= 0.5;
}

export function deleteCachedTranscript(episodeId: string): void {
  if (!episodeId) return;
  try {
    getDb().runSync('DELETE FROM transcript_cache WHERE episodeId = ?', [episodeId]);
    notifyTranscriptCacheChange(episodeId);
  } catch {
    // Non-fatal
  }
}

export function getCachedTranscript(
  episodeId: string,
  transcriptUrl: string,
  targetLang = 'ko'
): CachedTranscriptData | null {
  if (!episodeId || !transcriptUrl) return null;
  try {
    const row = getDb().getFirstSync<{
      transcriptUrl: string;
      cuesJson: string;
      translatedJson: string;
      translatedLang: string | null;
      audioDurationSec: number | null;
    }>(
      'SELECT transcriptUrl, cuesJson, translatedJson, translatedLang, audioDurationSec FROM transcript_cache WHERE episodeId = ? LIMIT 1',
      [episodeId]
    );
    if (!row || row.transcriptUrl !== transcriptUrl) return null;
    const cues = JSON.parse(row.cuesJson) as TranscriptCue[];
    if (!Array.isArray(cues) || cues.length === 0) return null;

    if (isDummyTranscript(cues)) {
      // 오염된 더미 스크립트 캐시 자동 삭제
      deleteCachedTranscript(episodeId);
      return null;
    }

    const parsedTranslated = JSON.parse(row.translatedJson) as string[];
    const matchesTarget = (row.translatedLang || 'ko') === (targetLang || 'ko');
    return {
      cues,
      translatedParagraphs:
        matchesTarget && Array.isArray(parsedTranslated)
          ? parsedTranslated
          : [],
      audioDurationSec:
        typeof row.audioDurationSec === 'number' && row.audioDurationSec > 0
          ? row.audioDurationSec
          : 0,
    };
  } catch {
    return null;
  }
}

export function saveCachedTranscript(
  episodeId: string,
  transcriptUrl: string,
  cues: TranscriptCue[],
  translatedParagraphs: string[],
  targetLang = 'ko',
  audioDurationSec?: number
): void {
  if (!episodeId || !transcriptUrl || !Array.isArray(cues) || cues.length === 0) return;
  if (isDummyTranscript(cues)) {
    // 더미 스크립트는 캐시에 저장하지 않음
    return;
  }
  const db = getDb();
  try {
    let resolvedDuration =
      typeof audioDurationSec === 'number' &&
      Number.isFinite(audioDurationSec) &&
      audioDurationSec > 0
        ? audioDurationSec
        : 0;
    if (audioDurationSec === undefined) {
      const prev = db.getFirstSync<{ audioDurationSec: number | null }>(
        'SELECT audioDurationSec FROM transcript_cache WHERE episodeId = ? LIMIT 1',
        [episodeId]
      );
      if (
        prev &&
        typeof prev.audioDurationSec === 'number' &&
        prev.audioDurationSec > 0
      ) {
        resolvedDuration = prev.audioDurationSec;
      }
    }
    db.runSync(
      `INSERT OR REPLACE INTO transcript_cache (episodeId, transcriptUrl, cuesJson, translatedJson, translatedLang, audioDurationSec, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        episodeId,
        transcriptUrl,
        JSON.stringify(cues),
        JSON.stringify(translatedParagraphs),
        targetLang || 'ko',
        resolvedDuration,
        Date.now(),
      ]
    );
    db.runSync(
      `DELETE FROM transcript_cache
       WHERE episodeId NOT IN (
         SELECT episodeId FROM transcript_cache ORDER BY updatedAt DESC LIMIT ?
       )`,
      [MAX_CACHED_TRANSCRIPTS]
    );
    notifyTranscriptCacheChange(episodeId);
  } catch {
    // Non-fatal: cache persistence failure should not interrupt UI
  }
}

// ---------------------------------------------------------------------------
// Top Charts Cache
// ---------------------------------------------------------------------------

export interface CachedChartsData {
  channels: PodcastChannel[];
  updatedAt: number;
}

const CHART_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const CHART_CACHE_KEY_VERSION = 'v3';

function chartCacheKey(regionOrLang: string, genreId = '26'): string {
  return genreId && genreId !== '26'
    ? `${regionOrLang}:${genreId}:${CHART_CACHE_KEY_VERSION}`
    : `${regionOrLang}:${CHART_CACHE_KEY_VERSION}`;
}

export function getCachedCharts(
  regionOrLang: string,
  genreId = '26'
): CachedChartsData | null {
  try {
    const candidates = [regionOrLang];
    if (regionOrLang === 'kr') candidates.push('ko');
    if (regionOrLang === 'us') candidates.push('en');
    if (regionOrLang === 'jp') candidates.push('ja');

    for (const candidate of candidates) {
      const row = getDb().getFirstSync<{
        channelsJson: string;
        updatedAt: number;
      }>(
        'SELECT channelsJson, updatedAt FROM chart_cache WHERE lang = ? LIMIT 1',
        [chartCacheKey(candidate, genreId)]
      );
      if (!row) continue;
      if (Date.now() - Number(row.updatedAt) > CHART_CACHE_TTL_MS) continue; // stale
      const channels = JSON.parse(row.channelsJson) as PodcastChannel[];
      if (Array.isArray(channels) && channels.length > 0) {
        return {
          channels,
          updatedAt: Number(row.updatedAt) || 0,
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function saveCachedCharts(
  regionOrLang: string,
  channels: PodcastChannel[],
  genreId = '26'
): void {
  if (channels.length === 0) return;
  try {
    getDb().runSync(
      'INSERT OR REPLACE INTO chart_cache (lang, channelsJson, updatedAt) VALUES (?, ?, ?)',
      [chartCacheKey(regionOrLang, genreId), JSON.stringify(channels), Date.now()]
    );
  } catch {
    // Non-fatal: chart cache failure should not block rendering
  }
}

// ---------------------------------------------------------------------------
// Title Translation Cache (Channel & Episode Titles)
// ---------------------------------------------------------------------------

const MAX_CACHED_TITLES = 2000;

function titleTranslationKey(sourceText: string, targetLang: string): string {
  const clean = sourceText.trim();
  return !targetLang || targetLang === 'ko' ? clean : `${targetLang}::${clean}`;
}

export function getCachedTitleTranslations(
  texts: string[],
  targetLang = 'ko'
): Map<string, string> {
  const result = new Map<string, string>();
  const unique = Array.from(new Set(texts.map((t) => t.trim()).filter(Boolean)));
  if (unique.length === 0) return result;

  const keyToSource = new Map<string, string>();
  const lookupKeys: string[] = [];
  for (const src of unique) {
    const k = titleTranslationKey(src, targetLang);
    keyToSource.set(k, src);
    lookupKeys.push(k);
  }

  try {
    const db = getDb();
    for (let i = 0; i < lookupKeys.length; i += 80) {
      const slice = lookupKeys.slice(i, i + 80);
      const placeholders = slice.map(() => '?').join(',');
      const rows = db.getAllSync<{
        sourceText: string;
        translatedText: string;
      }>(
        `SELECT sourceText, translatedText FROM title_translations WHERE sourceText IN (${placeholders})`,
        slice
      );
      for (const r of rows) {
        const originalSrc = keyToSource.get(r.sourceText);
        if (r.translatedText && originalSrc) {
          result.set(originalSrc, r.translatedText);
        }
      }
    }
  } catch {
    // Non-fatal
  }
  return result;
}

export function saveCachedTitleTranslations(
  entries: [string, string][],
  targetLang = 'ko'
): void {
  if (entries.length === 0) return;
  const db = getDb();
  const now = Date.now();
  try {
    for (const [src, dst] of entries) {
      const cleanSrc = src.trim();
      const cleanDst = dst.trim();
      if (!cleanSrc || !cleanDst) continue;
      db.runSync(
        'INSERT OR REPLACE INTO title_translations (sourceText, translatedText, updatedAt) VALUES (?, ?, ?)',
        [titleTranslationKey(cleanSrc, targetLang), cleanDst, now]
      );
    }
    db.runSync(
      `DELETE FROM title_translations
       WHERE sourceText NOT IN (
         SELECT sourceText FROM title_translations ORDER BY updatedAt DESC LIMIT ?
       )`,
      [MAX_CACHED_TITLES]
    );
  } catch {
    // Non-fatal
  }
}

// ---------------------------------------------------------------------------
// Dead / Empty Feed Cache (자동 비활성화 & 홈 화면 필터링)
// ---------------------------------------------------------------------------

export function getDeadFeedUrls(): Set<string> {
  try {
    const rows = getDb().getAllSync<{ feedUrl: string }>(
      'SELECT feedUrl FROM dead_feeds'
    );
    return new Set(rows.map((r) => r.feedUrl));
  } catch {
    return new Set();
  }
}

export function markFeedDead(feedUrl: string, reason = 'empty_episodes'): void {
  const key = normalizeFeedKey(feedUrl);
  if (!key) return;
  try {
    getDb().runSync(
      'INSERT OR REPLACE INTO dead_feeds (feedUrl, reason, updatedAt) VALUES (?, ?, ?)',
      [key, reason, Date.now()]
    );
  } catch {
    // Non-fatal
  }
}

export function unmarkFeedDead(feedUrl: string): void {
  const key = normalizeFeedKey(feedUrl);
  if (!key) return;
  try {
    getDb().runSync('DELETE FROM dead_feeds WHERE feedUrl = ?', [key]);
  } catch {
    // Non-fatal
  }
}

// ---------------------------------------------------------------------------
// Learned Transcript Feeds (per-channel transcript discovery)
// ---------------------------------------------------------------------------

export function getTranscriptFeedUrls(): Set<string> {
  try {
    const rows = getDb().getAllSync<{ feedUrl: string }>(
      'SELECT feedUrl FROM transcript_feeds'
    );
    return new Set(rows.map((r) => r.feedUrl));
  } catch {
    return new Set();
  }
}

export function markFeedHasTranscript(feedUrl: string): void {
  const key = normalizeFeedKey(feedUrl);
  if (!key) return;
  try {
    getDb().runSync(
      'INSERT OR REPLACE INTO transcript_feeds (feedUrl, updatedAt) VALUES (?, ?)',
      [key, Date.now()]
    );
  } catch {
    // Non-fatal: badge cache failure should not block episode loading
  }
}

// ---------------------------------------------------------------------------
// Channel Episode First-Page Cache (SWR speed optimization)
// ---------------------------------------------------------------------------

export interface CachedFeedData {
  episodes: PodcastEpisode[];
  years: YearCount[];
  totalCount: number;
  updatedAt: number;
}

const MAX_CACHED_FEEDS = 250;
const FEED_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export function getCachedFeedPage(feedUrl: string): CachedFeedData | null {
  const key = normalizeFeedKey(feedUrl);
  if (!key) return null;
  try {
    const row = getDb().getFirstSync<{
      episodesJson: string;
      yearsJson: string;
      totalCount: number;
      updatedAt: number;
    }>(
      'SELECT episodesJson, yearsJson, totalCount, updatedAt FROM feed_cache WHERE feedUrl = ? LIMIT 1',
      [key]
    );
    if (!row) return null;
    if (Date.now() - Number(row.updatedAt) > FEED_CACHE_TTL_MS) return null; // stale
    const rawEpisodes = JSON.parse(row.episodesJson) as PodcastEpisode[];
    const years = JSON.parse(row.yearsJson) as YearCount[];
    if (!Array.isArray(rawEpisodes) || rawEpisodes.length === 0) return null;
    const seenIds = new Set<string>();
    const episodes: PodcastEpisode[] = [];
    for (const ep of rawEpisodes) {
      if (!ep?.id || seenIds.has(ep.id)) continue;
      seenIds.add(ep.id);
      episodes.push(ep);
    }
    if (episodes.length === 0) return null;
    return {
      episodes,
      years: Array.isArray(years) ? years : [],
      totalCount: Number(row.totalCount) || episodes.length,
      updatedAt: Number(row.updatedAt) || 0,
    };
  } catch {
    return null;
  }
}

export function saveCachedFeedPage(
  feedUrl: string,
  episodes: PodcastEpisode[],
  years: YearCount[],
  totalCount: number
): void {
  const key = normalizeFeedKey(feedUrl);
  if (!key || episodes.length === 0) return;
  const db = getDb();
  try {
    db.runSync(
      `INSERT OR REPLACE INTO feed_cache (feedUrl, episodesJson, yearsJson, totalCount, updatedAt)
       VALUES (?, ?, ?, ?, ?)`,
      [
        key,
        JSON.stringify(episodes),
        JSON.stringify(years),
        totalCount,
        Date.now(),
      ]
    );
    db.runSync(
      `DELETE FROM feed_cache
       WHERE feedUrl NOT IN (
         SELECT feedUrl FROM feed_cache ORDER BY updatedAt DESC LIMIT ?
       )`,
      [MAX_CACHED_FEEDS]
    );
  } catch {
    // Non-fatal: cache write failure should not block list display
  }
}
