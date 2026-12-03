import {
  normalizeStudyLanguageFilter,
  STUDY_REGIONS,
  type StudyRegionOption,
} from '../../constants/languages';
import type { BookCategoryOption } from '../../services/bookCategories';
import { matchesBookChannelRegion } from '../../services/bookCatalogAdapter';
import {
  PodcastChannel,
  VoiceToneCategory,
} from '../../types/podcast';
import {
  TOPIC_MOOD_SETS,
  VoiceGenderFilter,
} from './types';

export function detectVoiceToneCategory(
  ch: PodcastChannel
): VoiceToneCategory | null {
  if (ch.toneCategory) {
    return ch.toneCategory;
  }
  const combined = `${ch.voiceTone || ''} ${ch.mood || ''} ${ch.title || ''}`.toLowerCase();
  if (
    /차분|힐링|수면|고요|심야|사색|잔잔|알토|바리톤|낭독|bedtime|sleep|calm|quiet|sooth|relax|ambient|중저음|따뜻|나직|감미|섹시|관능|벨벳/.test(
      combined
    )
  ) {
    return 'calm';
  }
  if (
    /밝|유쾌|생기|경쾌|포근|웃음|활기|코미디|위트|만담|재치|수다|또래|cheerful|bright|comedy|humor|laugh|upbeat|쾌활|청량/.test(
      combined
    )
  ) {
    return 'bright';
  }
  if (
    /신뢰|명쾌|정통|아나운서|표준|지적|뉴스|스토리텔러|스토리텔링|딕션|인문|역사|탐사|news|journal|articulate|trust|clear|명료|또렷/.test(
      combined
    )
  ) {
    return 'trust';
  }
  return null;
}

export function isVoiceActorChannel(ch: PodcastChannel): boolean {
  if (ch.isVoiceActor) return true;
  const combined = `${ch.title} ${ch.author} ${ch.voiceTone || ''} ${ch.id}`.toLowerCase();
  return /성우|声優|cv\b|花澤香菜|佐倉綾音|宮野真守|緒方恵美|羽多野渉|古賀葵|寺島尚正|井本ゆうこ|安部礼司|こむちゃっと|voice actor/i.test(
    combined
  );
}

export function getChannelTopicLabel(mood?: string): string {
  if (!mood) return '';
  if (TOPIC_MOOD_SETS.talk.has(mood)) return '일상·토크';
  if (TOPIC_MOOD_SETS.night.has(mood)) return '심야·힐링';
  if (TOPIC_MOOD_SETS.humanities.has(mood)) return '인문·스토리';
  if (TOPIC_MOOD_SETS.tech.has(mood)) return '시사·테크';
  if (TOPIC_MOOD_SETS.theater.has(mood)) return '오디오 극장';
  return mood;
}

export interface VoiceFilterMatcherParams {
  genderFilter: VoiceGenderFilter;
}

export function matchesVoiceFilters(
  ch: PodcastChannel,
  filters: VoiceFilterMatcherParams,
  _hasTranscript?: boolean
): boolean {
  const isTheaterChannel =
    ch.mood === '오디오 극장' || ch.mood === '드라마' || Boolean(ch.isTheater);

  // Solo hosting is the default standard: exclude double/duo hosting
  // 오디오 극장(성우극회/배우 다역 연기) 채널은 다인 연기이므로 더블 포맷 허용
  if (!isTheaterChannel && ch.hostFormat === '더블') {
    return false;
  }
  if (filters.genderFilter !== '전체' && ch.voiceGender !== filters.genderFilter) {
    return false;
  }
  return true;
}

const HANGUL_CHOSEONG = [
  'ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ',
  'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
];

function extractHangulChoseong(text: string): string {
  let result = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const idx = Math.floor((code - 0xac00) / 588);
      result += HANGUL_CHOSEONG[idx] || text[i];
    } else {
      result += text[i].toLowerCase();
    }
  }
  return result;
}

function stripBracketPrefix(title: string): string {
  return title.replace(/^\[[^\]]+\]\s*/, '').trim();
}

function normalizeChannelDedupeKey(ch: PodcastChannel): string {
  const feed = (ch.feedUrl || '').trim().toLowerCase().replace(/\/+$/, '');
  return feed || ch.id;
}

function normalizeIsbn(value?: string): string {
  return (value || '').replace(/[-\s]/g, '').trim().toLowerCase();
}

function scoreSearchMatch(
  ch: PodcastChannel,
  qLower: string,
  isChoseongQuery: boolean,
  isRemote: boolean
): number {
  const rawTitle = (ch.title || '').trim().toLowerCase();
  const cleanTitle = stripBracketPrefix(ch.title || '').toLowerCase();
  const author = (ch.author || '').trim().toLowerCase();
  const publisher = (ch.publisherName || '').trim().toLowerCase();
  const isbnNorm = normalizeIsbn(ch.isbn);
  const toc = (ch.tableOfContents || '').trim().toLowerCase();
  const bookIntro = (ch.bookIntro || '').trim().toLowerCase();
  const mood = (ch.mood || '').trim().toLowerCase();

  if (isChoseongQuery) {
    const cleanCho = extractHangulChoseong(cleanTitle);
    const rawCho = extractHangulChoseong(rawTitle);
    const authorCho = extractHangulChoseong(author);
    const publisherCho = extractHangulChoseong(publisher);
    const moodCho = extractHangulChoseong(mood);

    if (cleanCho.startsWith(qLower) || rawCho.startsWith(qLower)) return 100;
    if (cleanCho.includes(qLower) || rawCho.includes(qLower)) return 75;
    if (authorCho.startsWith(qLower)) return 60;
    if (publisherCho.startsWith(qLower)) return 56;
    if (authorCho.includes(qLower)) return 52;
    if (publisherCho.includes(qLower)) return 48;
    if (moodCho.includes(qLower)) return 25;
    return isRemote ? 20 : 0;
  }

  if (cleanTitle.startsWith(qLower) || rawTitle.startsWith(qLower)) return 100;

  const words = cleanTitle.split(/[\s\-·:,./()[\]]+/).filter(Boolean);
  if (words.some((w) => w.startsWith(qLower))) return 85;

  if (cleanTitle.includes(qLower) || rawTitle.includes(qLower)) return 70;
  if (author.startsWith(qLower)) return 60;

  const qIsbn = normalizeIsbn(qLower);
  if (qIsbn.length > 0 && isbnNorm.length > 0) {
    if (isbnNorm === qIsbn) return 58;
    if (isbnNorm.startsWith(qIsbn)) return 55;
  }

  if (publisher.startsWith(qLower)) return 56;
  if (author.includes(qLower)) return 52;
  if (qIsbn.length > 0 && isbnNorm.includes(qIsbn)) return 50;
  if (publisher.includes(qLower)) return 48;

  if (toc.includes(qLower)) return 38;
  if (bookIntro.includes(qLower)) return 28;
  if (mood.includes(qLower)) return 25;
  return isRemote ? 20 : 0;
}

/**
 * Count available channels per study region filter ('all', 'en', 'ja', 'de').
 */
export function computeStudyRegionCounts(
  channels: PodcastChannel[]
): Record<string, number> {
  const counts: Record<string, number> = { all: channels.length };
  for (const opt of STUDY_REGIONS) {
    if (opt.code === 'all') continue;
    counts[opt.code] = channels.filter((ch) =>
      matchesBookChannelRegion(ch, opt.code)
    ).length;
  }
  return counts;
}

/**
 * Return study region options with at least 1 channel, always keeping 'all' and the active region.
 */
export function getVisibleStudyRegions(
  activeRegion: string,
  regionCounts?: Record<string, number>
): StudyRegionOption[] {
  if (!regionCounts) return STUDY_REGIONS;
  const normalized = normalizeStudyLanguageFilter(activeRegion);
  return STUDY_REGIONS.filter(
    (region) =>
      region.code === 'all' ||
      region.code === normalized ||
      (regionCounts[region.code] ?? 0) > 0
  );
}

/**
 * Exclude empty category options whose channel count is zero.
 */
export function filterNonEmptyBookCategoryOptions(
  options: BookCategoryOption[]
): BookCategoryOption[] {
  return options.filter(
    (opt) => typeof opt.count !== 'number' || opt.count > 0
  );
}

/**
 * Match and rank local and remote podcast search candidates, supporting single-character
 * prefix and Korean initial-consonant (choseong) queries.
 */
export function matchAndRankSearchChannels(
  rawQuery: string,
  localChannels: PodcastChannel[],
  remoteChannels: PodcastChannel[]
): PodcastChannel[] {
  const qLower = rawQuery.trim().toLowerCase();
  if (!qLower) return [];

  const isChoseongQuery = /^[ㄱ-ㅎ]+$/.test(qLower);
  const byKey = new Map<string, { ch: PodcastChannel; score: number; order: number }>();
  let order = 0;

  const consider = (list: PodcastChannel[], isRemote: boolean) => {
    for (const ch of list) {
      const key = normalizeChannelDedupeKey(ch);
      if (!key) continue;
      const score = scoreSearchMatch(ch, qLower, isChoseongQuery, isRemote);
      if (score <= 0) continue;

      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, { ch, score, order: order++ });
      } else if (score > existing.score) {
        byKey.set(key, { ch: existing.ch, score, order: existing.order });
      }
    }
  };

  consider(localChannels, false);
  consider(remoteChannels, true);

  return Array.from(byKey.values())
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.order - b.order))
    .map((entry) => entry.ch);
}
