import AsyncStorage from '@react-native-async-storage/async-storage';
import { Sentence, AudioSpecInfo, CaptionQuality } from '../types';
import { validateSubtitles } from './subtitleValidator';

/**
 * Format seconds (e.g. 72.35) into SRT timestamp string: HH:MM:SS,mmm
 */
export function formatSrtTimestamp(seconds: number): string {
  const totalMs = Math.max(0, Math.round(seconds * 1000));
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);

  const pad = (n: number, z = 2) => String(n).padStart(z, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms, 3)}`;
}

/**
 * Parse SRT timestamp string (HH:MM:SS,mmm or HH:MM:SS.mmm) into seconds
 */
export function parseSrtTimestamp(timeStr: string): number {
  if (!timeStr) return 0;
  const clean = timeStr.trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length === 3) {
    const h = parseFloat(parts[0]);
    const m = parseFloat(parts[1]);
    const s = parseFloat(parts[2]);
    return h * 3600 + m * 60 + s;
  }
  return 0;
}

/**
 * Convert structured sentences into standard .srt text format
 * Supports dual subtitles: English line + Korean line (if available)
 */
export function sentencesToSrt(sentences: Sentence[]): string {
  return sentences.map((s, idx) => {
    const num = idx + 1;
    const timeRange = `${formatSrtTimestamp(s.start)} --> ${formatSrtTimestamp(s.end)}`;
    const safeText = s.text?.trim() || s.ko?.trim() || '♪';
    const textLines = s.ko && s.ko.trim() && s.ko.trim() !== safeText
      ? `${safeText}\n${s.ko.trim()}`
      : safeText;
    return `${num}\n${timeRange}\n${textLines}\n`;
  }).join('\n');
}

/**
 * Convert structured sentences into mono-language standard .srt format
 * e.g. for creating discrete `movie.en.srt` and `movie.ko.srt` files.
 */
export function sentencesToMonoSrt(sentences: Sentence[], lang: 'en' | 'ko'): string {
  return sentences.map((s, idx) => {
    const num = idx + 1;
    const timeRange = `${formatSrtTimestamp(s.start)} --> ${formatSrtTimestamp(s.end)}`;
    const line = lang === 'ko' ? (s.ko || s.text) : s.text;
    return `${num}\n${timeRange}\n${line}\n`;
  }).join('\n');
}

/**
 * Strip common HTML formatting tags from subtitle text.
 */
function cleanSubText(str: string): string {
  if (!str) return '';
  return str
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Merge two independent subtitle streams (e.g. primary English + secondary Korean)
 * based on time range overlap into a single dual-subtitle Sentence array.
 */
export function mergeDualSrtSentences(
  primarySentences: Sentence[],
  secondarySentences: Sentence[],
  toleranceSec: number = 0.8
): Sentence[] {
  if (!secondarySentences || secondarySentences.length === 0) return primarySentences;
  if (!primarySentences || primarySentences.length === 0) return secondarySentences;

  return primarySentences.map((p, idx) => {
    const pStart = p.start;
    const pEnd = Math.max(p.end, p.start + 0.1);

    // 1. Exact or strong time-overlap matches
    const overlapping = secondarySentences.filter(s => {
      const sStart = s.start;
      const sEnd = Math.max(s.end, s.start + 0.1);
      const overlap = Math.min(pEnd, sEnd) - Math.max(pStart, sStart);
      if (overlap <= 0) return false;
      const sDuration = Math.max(0.1, sEnd - sStart);
      const pDuration = Math.max(0.1, pEnd - pStart);
      const sMid = (sStart + sEnd) / 2;
      return (
        Math.abs(pStart - sStart) <= 0.25 ||
        overlap / sDuration >= 0.45 ||
        overlap / pDuration >= 0.45 ||
        (sMid >= pStart && sMid <= pEnd)
      );
    });

    if (overlapping.length > 0) {
      const exactMatch = overlapping.find(
        s => Math.abs(pStart - s.start) <= 0.25 && Math.abs(pEnd - s.end) <= 0.4
      );
      if (exactMatch) {
        const koText = (exactMatch.ko || exactMatch.text || '').trim();
        return {
          ...p,
          id: idx + 1,
          ko: koText || p.ko,
        };
      }

      const mergedKo = overlapping
        .map(s => (s.ko || s.text || '').trim())
        .filter(Boolean)
        .filter((text, i, arr) => i === 0 || arr[i - 1] !== text)
        .join(' ');

      return {
        ...p,
        id: idx + 1,
        ko: mergedKo || p.ko,
      };
    }

    // 2. Fallback: closest start time within toleranceSec
    let bestMatch: Sentence | undefined;
    let minDiff = Infinity;
    for (const s of secondarySentences) {
      const startDiff = Math.abs(pStart - s.start);
      if (startDiff <= toleranceSec && startDiff < minDiff) {
        minDiff = startDiff;
        bestMatch = s;
      }
    }

    return {
      ...p,
      id: idx + 1,
      ko: bestMatch ? ((bestMatch.ko || bestMatch.text || '').trim() || p.ko) : p.ko,
    };
  });
}

/**
 * Parse standard .srt text content back into Sentence[] array
 */
export function srtToSentences(srtContent: string): Sentence[] {
  if (!srtContent || !srtContent.trim()) return [];

  const normalized = srtContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.split(/\n\n+/);
  const sentences: Sentence[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length < 2) continue;

    // Line 0: Index (e.g. "1") or Timestamp
    let timeLineIdx = lines.findIndex(l => l.includes('-->'));
    if (timeLineIdx === -1) continue;

    const timeLine = lines[timeLineIdx];
    const match = timeLine.match(/(\d{2}:\d{2}:\d{2}[,\.]\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}[,\.]\d{3})/);
    if (!match) continue;

    const start = parseSrtTimestamp(match[1]);
    const end = parseSrtTimestamp(match[2]);

    const textLines = lines.slice(timeLineIdx + 1).map(cleanSubText).filter(Boolean);

    // ⭐️ 빈 텍스트 블록이더라도 타임스탬프 큐를 탈락(200문장 -> 199문장 감소)시키지 않고 '♪'로 온전히 보존
    const firstKoreanLineIndex = textLines.findIndex(
      (line, index) => index > 0 && /[\uAC00-\uD7AF\u1100-\u11FF]/.test(line)
    );
    const hasKoreanOriginal = textLines.length > 0 && /[\uAC00-\uD7AF\u1100-\u11FF]/.test(textLines[0]);
    const hasSeparateKoreanTranslation = !hasKoreanOriginal && firstKoreanLineIndex > 0;
    const enText = textLines.length > 0
      ? (hasSeparateKoreanTranslation
          ? textLines.slice(0, firstKoreanLineIndex).join(' ')
          : textLines.join(' '))
      : '♪';
    const koText = hasSeparateKoreanTranslation
      ? textLines.slice(firstKoreanLineIndex).join(' ')
      : undefined;

    sentences.push({
      id: sentences.length + 1,
      start: Math.round(start * 10) / 10,
      end: Math.round(end * 10) / 10,
      text: enText,
      ko: koText
    });
  }

  return sentences;
}

const SRT_STORAGE_PREFIX = 'loopy_srt_sub_v2_';
const META_STORAGE_PREFIX = 'loopy_video_meta_v2_';
const CACHE_INDEX_KEY = 'loopy_srt_cache_index_v2';
const MAX_CACHED_ITEMS = 150;

async function updateLruIndex(videoId: string): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_INDEX_KEY);
    let list: string[] = raw ? JSON.parse(raw) : [];
    list = [videoId, ...list.filter(id => id !== videoId)];
    if (list.length > MAX_CACHED_ITEMS) {
      const evicted = list.slice(MAX_CACHED_ITEMS);
      list = list.slice(0, MAX_CACHED_ITEMS);
      for (const evId of evicted) {
        await AsyncStorage.removeItem(`${SRT_STORAGE_PREFIX}${evId}`);
        await AsyncStorage.removeItem(`${META_STORAGE_PREFIX}${evId}`);
      }
    }
    await AsyncStorage.setItem(CACHE_INDEX_KEY, JSON.stringify(list));
  } catch {}
}

async function removeFromLruIndex(videoId: string): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_INDEX_KEY);
    if (!raw) return;
    const list: string[] = JSON.parse(raw);
    const updated = list.filter(id => id !== videoId);
    await AsyncStorage.setItem(CACHE_INDEX_KEY, JSON.stringify(updated));
  } catch {}
}

export interface CachedVideoMeta {
  title?: string;
  channel?: string;
  durationSeconds?: number;
  thumb?: string;
  fetchedAt?: number;
  audioSpec?: AudioSpecInfo;
}

export const SrtManager = {
  /**
   * Save parsed sentences as local .srt text in AsyncStorage with LRU cache retention
   */
  async saveSrt(videoId: string, sentences: Sentence[]): Promise<void> {
    if (!videoId || videoId === 'undefined' || videoId === 'null' || videoId.trim().length === 0) return;
    try {
      const srtText = sentencesToSrt(sentences);
      await AsyncStorage.setItem(`${SRT_STORAGE_PREFIX}${videoId}`, srtText);
      await updateLruIndex(videoId);
    } catch (e) {
      console.warn('Failed to save SRT locally:', e);
    }
  },

  /**
   * Load locally cached .srt for a video and parse into Sentence[]
   */
  async loadSrt(videoId: string): Promise<Sentence[] | null> {
    if (!videoId || videoId === 'undefined' || videoId === 'null' || videoId.trim().length === 0) return null;
    try {
      const srtText = await AsyncStorage.getItem(`${SRT_STORAGE_PREFIX}${videoId}`);
      if (srtText) {
        return srtToSentences(srtText);
      }
    } catch (e) {
      console.warn('Failed to load SRT locally:', e);
    }
    return null;
  },

  /**
   * Delete locally cached .srt and metadata for a video
   */
  async deleteSrt(videoId: string): Promise<void> {
    if (!videoId || videoId === 'undefined' || videoId === 'null' || videoId.trim().length === 0) return;
    try {
      await AsyncStorage.removeItem(`${SRT_STORAGE_PREFIX}${videoId}`);
      await AsyncStorage.removeItem(`${META_STORAGE_PREFIX}${videoId}`);
      await removeFromLruIndex(videoId);
    } catch (e) {
      console.warn('Failed to delete SRT locally:', e);
    }
  },

  /**
   * Store the small amount of video metadata that is not part of SRT.
   */
  async saveMeta(videoId: string, meta: CachedVideoMeta): Promise<void> {
    try {
      await AsyncStorage.setItem(
        `${META_STORAGE_PREFIX}${videoId}`,
        JSON.stringify({ ...meta, fetchedAt: meta.fetchedAt ?? Date.now() })
      );
    } catch (e) {
      console.warn('Failed to save video metadata locally:', e);
    }
  },

  async loadMeta(videoId: string): Promise<CachedVideoMeta | null> {
    try {
      const raw = await AsyncStorage.getItem(`${META_STORAGE_PREFIX}${videoId}`);
      if (raw) return JSON.parse(raw) as CachedVideoMeta;
    } catch (e) {
      console.warn('Failed to load video metadata locally:', e);
    }
    return null;
  },

  /**
   * Get raw SRT text for export or file download
   */
  async getRawSrtText(videoId: string, sentences?: Sentence[]): Promise<string> {
    if (sentences && sentences.length > 0) {
      return sentencesToSrt(sentences);
    }
    try {
      const stored = await AsyncStorage.getItem(`${SRT_STORAGE_PREFIX}${videoId}`);
      if (stored) return stored;
    } catch {}
    return '';
  }
};

export interface ValidatedCachedSubtitles {
  cacheId: string;
  sentences: Sentence[];
  quality: CaptionQuality;
  hasPunctuation: boolean;
  isManualCaption: boolean;
  sourceLanguage: 'ko' | 'ja' | 'en';
  isDualSubtitle: boolean;
}

function detectCachedSubtitleLanguage(sampleText: string): 'ko' | 'ja' | 'en' {
  if (/[\uAC00-\uD7AF\u1100-\u11FF]/.test(sampleText)) return 'ko';
  if (/[\u3040-\u309F\u30A0-\u30FF]/.test(sampleText)) return 'ja';
  return 'en';
}

/**
 * Load and validate cached SRT subtitles from candidate IDs (e.g. playlist item ID or extracted YouTube ID).
 */
export async function loadValidatedCachedSubtitles(
  candidateIds: (string | null | undefined)[],
  expectedDuration?: number
): Promise<ValidatedCachedSubtitles | null> {
  const uniqueIds = Array.from(
    new Set(
      candidateIds
        .map((id) => (typeof id === 'string' ? id.trim() : ''))
        .filter((id) => id.length > 0 && id !== 'undefined' && id !== 'null')
    )
  );

  for (const id of uniqueIds) {
    const cached = await SrtManager.loadSrt(id);
    if (!cached || cached.length === 0) continue;

    const validation = validateSubtitles(cached, expectedDuration);
    if (!validation.isValid || validation.sanitizedSentences.length === 0) continue;

    const sampleText = validation.sanitizedSentences.slice(0, 12).map((s) => s.text).join(' ');
    const sourceLanguage = detectCachedSubtitleLanguage(sampleText);
    const isKoOrig = sourceLanguage === 'ko';
    const sentences = isKoOrig
      ? validation.sanitizedSentences.map((s) => (!s.ko || !s.ko.trim() ? { ...s, ko: s.text } : s))
      : validation.sanitizedSentences;
    const isDualSubtitle =
      isKoOrig || sentences.some((s) => Boolean(s.ko && s.ko.trim() && s.ko.trim() !== s.text.trim()));

    return {
      cacheId: id,
      sentences,
      quality: validation.quality,
      hasPunctuation: validation.hasPunctuation,
      isManualCaption: validation.quality === 'recommended',
      sourceLanguage,
      isDualSubtitle,
    };
  }

  return null;
}
