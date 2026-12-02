import {
  FALLBACK_CURATED_CHANNELS,
  matchesRegionOrLanguage,
} from '../data/fallbackChannels';
import {
  HostFormat,
  PodcastChannel,
  PodcastLanguage,
  VoiceAge,
  VoiceGender,
  VoiceToneCategory,
} from '../types/podcast';
import { getBookPodcastChannels } from '../services/bookCatalogAdapter';
import { getDb, normalizeFeedKey, normalizeLanguage } from './client';

export type EpisodeSortOrder = 'newest' | 'oldest';

export interface ChannelSettings {
  feedKey: string;
  sortOrder: EpisodeSortOrder;
  continuousPlay: boolean;
  playbackRate: number | null;
  skipIntroSec?: number | null;
  skipEndingSec?: number | null;
  updatedAt: number;
}

export interface ChannelTagOverride {
  feedKey: string;
  language?: PodcastLanguage;
  country?: string;
  voiceGender?: VoiceGender;
  voiceAge?: VoiceAge;
  hostFormat?: HostFormat;
  toneCategory?: VoiceToneCategory;
  voiceTone?: string;
  voiceDescription?: string;
  mood?: string;
  isKids?: boolean;
  isHoneyVoice?: boolean;
  isLegend?: boolean;
  isArchival?: boolean;
  isEnded?: boolean;
  isBooks?: boolean;
  is19?: boolean;
  isTheater?: boolean;
  hasTranscript?: boolean;
  hasDai?: boolean;
  updatedAt?: number;
}

const MAX_CATALOG_CHANNELS = 500;

export function getChannelSettingsKey(
  target: { id: string; feedUrl?: string } | string
): string {
  if (typeof target !== 'string') {
    if (target.feedUrl && target.feedUrl.trim()) {
      return normalizeFeedKey(target.feedUrl);
    }
    if (target.id && target.id.trim()) {
      try {
        const sub = getDb().getFirstSync<{ feedUrl: string }>(
          'SELECT feedUrl FROM subscriptions WHERE id = ? LIMIT 1',
          [target.id.trim()]
        );
        if (sub?.feedUrl) {
          return normalizeFeedKey(sub.feedUrl);
        }
      } catch {
        // ignore DB error
      }
      return target.id.trim();
    }
    return '';
  }

  const raw = target.trim();
  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    return normalizeFeedKey(raw);
  }
  try {
    const sub = getDb().getFirstSync<{ feedUrl: string }>(
      'SELECT feedUrl FROM subscriptions WHERE id = ? LIMIT 1',
      [raw]
    );
    if (sub?.feedUrl) {
      return normalizeFeedKey(sub.feedUrl);
    }
  } catch {
    // ignore DB error
  }
  return normalizeFeedKey(raw);
}

type ChannelSettingsTarget =
  | {
      id: string;
      feedUrl?: string;
      isArchival?: boolean;
      isTheater?: boolean;
      mood?: string;
    }
  | string;

function resolveDefaultSortOrder(
  _target: ChannelSettingsTarget,
  _feedKey: string
): EpisodeSortOrder {
  // Publisher MP3 books always play sequentially from Track 1 (oldest first).
  return 'oldest';
}

export function getChannelSettings(
  target: ChannelSettingsTarget
): ChannelSettings {
  const feedKey = getChannelSettingsKey(target);
  let row = getDb().getFirstSync<{
    feedKey: string;
    sortOrder: string;
    continuousPlay: number;
    playbackRate: number | null;
    skipIntroSec: number | null;
    skipEndingSec: number | null;
    updatedAt: number;
  }>(
    'SELECT feedKey, sortOrder, continuousPlay, playbackRate, skipIntroSec, skipEndingSec, updatedAt FROM channel_settings WHERE feedKey = ?',
    [feedKey]
  );

  // fallback: primary feedKey로 못 찾았는데 target 객체에 id가 있는 경우
  if (!row && typeof target !== 'string' && target.id && target.id !== feedKey) {
    try {
      row = getDb().getFirstSync<{
        feedKey: string;
        sortOrder: string;
        continuousPlay: number;
        playbackRate: number | null;
        skipIntroSec: number | null;
        skipEndingSec: number | null;
        updatedAt: number;
      }>(
        'SELECT feedKey, sortOrder, continuousPlay, playbackRate, skipIntroSec, skipEndingSec, updatedAt FROM channel_settings WHERE feedKey = ?',
        [target.id]
      );
    } catch {
      // ignore
    }
  }

  if (!row) {
    return {
      feedKey,
      sortOrder: resolveDefaultSortOrder(target, feedKey),
      continuousPlay: true,
      playbackRate: null,
      skipIntroSec: null,
      skipEndingSec: null,
      updatedAt: 0,
    };
  }
  const sortOrder: EpisodeSortOrder = 'oldest';
  const playbackRate =
    row.playbackRate != null &&
    Number.isFinite(row.playbackRate) &&
    row.playbackRate > 0
      ? row.playbackRate
      : null;
  const skipIntroSec =
    row.skipIntroSec != null &&
    Number.isFinite(row.skipIntroSec) &&
    row.skipIntroSec > 0
      ? row.skipIntroSec
      : null;
  const skipEndingSec =
    row.skipEndingSec != null &&
    Number.isFinite(row.skipEndingSec) &&
    row.skipEndingSec > 0
      ? row.skipEndingSec
      : null;
  return {
    feedKey,
    sortOrder,
    continuousPlay: row.continuousPlay !== 0,
    playbackRate,
    skipIntroSec,
    skipEndingSec,
    updatedAt: row.updatedAt,
  };
}

export function updateChannelSettings(
  target: ChannelSettingsTarget,
  patch: Partial<Pick<ChannelSettings, 'sortOrder' | 'continuousPlay' | 'playbackRate' | 'skipIntroSec' | 'skipEndingSec'>>
): ChannelSettings {
  const current = getChannelSettings(target);
  const next: ChannelSettings = {
    feedKey: current.feedKey,
    sortOrder: 'oldest',
    continuousPlay: patch.continuousPlay ?? current.continuousPlay,
    playbackRate:
      patch.playbackRate !== undefined
        ? patch.playbackRate
        : current.playbackRate,
    skipIntroSec:
      patch.skipIntroSec !== undefined
        ? patch.skipIntroSec
        : current.skipIntroSec,
    skipEndingSec:
      patch.skipEndingSec !== undefined
        ? patch.skipEndingSec
        : current.skipEndingSec,
    updatedAt: Date.now(),
  };
  getDb().runSync(
    `INSERT OR REPLACE INTO channel_settings (feedKey, sortOrder, continuousPlay, playbackRate, skipIntroSec, skipEndingSec, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      next.feedKey,
      next.sortOrder,
      next.continuousPlay ? 1 : 0,
      next.playbackRate,
      next.skipIntroSec ?? 0,
      next.skipEndingSec ?? 0,
      next.updatedAt,
    ]
  );
  return next;
}

export const CURATION_PLUGIN_PACK_KEY = 'curation_plugin_pack_json';

export interface CurationPluginPack {
  schemaVersion: number;
  version: string;
  updatedAt: number;
  mode?: 'full' | 'patch';
  channels?: PodcastChannel[];
  tags?: Record<string, Partial<ChannelTagOverride> & { isEmpty?: boolean }>;
}

export function normalizeCurationFeedKey(url: string): string {
  return url.trim().toLowerCase().replace(/\/+$/, '');
}

let _baseJsonTags: Map<string, ChannelTagOverride> | null = null;
let _archiveChannelsCache: PodcastChannel[] | null = null;
let _pluginPackCache: CurationPluginPack | null | undefined = undefined;
let _effectiveFallbackCache: PodcastChannel[] | null = null;
const _curationListeners = new Set<() => void>();

export function subscribeCurationUpdates(listener: () => void): () => void {
  _curationListeners.add(listener);
  return () => {
    _curationListeners.delete(listener);
  };
}

export function notifyCurationUpdated(): void {
  for (const listener of _curationListeners) {
    try {
      listener();
    } catch {
      // Non-fatal
    }
  }
}

export function invalidateBaseJsonTagsCache(): void {
  _baseJsonTags = null;
  _archiveChannelsCache = null;
  _pluginPackCache = undefined;
  _effectiveFallbackCache = null;
}

export function getInstalledCurationPluginPack(): CurationPluginPack | null {
  if (_pluginPackCache !== undefined) return _pluginPackCache;
  try {
    const row = getDb().getFirstSync<{ value: string }>(
      'SELECT value FROM settings WHERE key = ? LIMIT 1',
      [CURATION_PLUGIN_PACK_KEY]
    );
    if (!row?.value) {
      _pluginPackCache = null;
      return null;
    }
    const parsed = JSON.parse(row.value) as CurationPluginPack;
    if (!parsed || typeof parsed !== 'object') {
      _pluginPackCache = null;
      return null;
    }
    _pluginPackCache = parsed;
    return _pluginPackCache;
  } catch {
    _pluginPackCache = null;
    return null;
  }
}

export function getEffectiveCuratedFallbackChannels(
  regionOrLang?: string
): PodcastChannel[] {
  if (!_effectiveFallbackCache) {
    const pack = getInstalledCurationPluginPack();
    if (pack?.channels && Array.isArray(pack.channels) && pack.channels.length > 0) {
      if (pack.mode === 'patch') {
        const merged = new Map<string, PodcastChannel>();
        for (const ch of FALLBACK_CURATED_CHANNELS) {
          const k = normalizeCurationFeedKey(ch.feedUrl || '') || ch.id;
          if (k) merged.set(k, ch);
        }
        for (const ch of pack.channels) {
          if (!ch?.feedUrl || !ch?.title) continue;
          const k = normalizeCurationFeedKey(ch.feedUrl) || ch.id;
          if (k) merged.set(k, ch);
        }
        _effectiveFallbackCache = Array.from(merged.values());
      } else {
        _effectiveFallbackCache = pack.channels.filter(
          (ch) => Boolean(ch && ch.feedUrl && ch.title)
        );
      }
    } else {
      _effectiveFallbackCache = FALLBACK_CURATED_CHANNELS;
    }
  }

  const bookChannels = getBookPodcastChannels(regionOrLang);
  const fallbackFiltered = !regionOrLang
    ? _effectiveFallbackCache
    : _effectiveFallbackCache.filter((ch) =>
        matchesRegionOrLanguage(ch, regionOrLang)
      );

  if (bookChannels.length === 0) {
    return fallbackFiltered;
  }

  const seen = new Set(bookChannels.map((c) => normalizeCurationFeedKey(c.feedUrl || '') || c.id));
  return [
    ...bookChannels,
    ...fallbackFiltered.filter(
      (c) => !seen.has(normalizeCurationFeedKey(c.feedUrl || '') || c.id)
    ),
  ];
}

function getEffectiveRawTagSource(): Record<string, any> {
  const pack = getInstalledCurationPluginPack();
  const bundled = (() => {
    try {
      return require('../data/channelTags.json') as Record<string, any>;
    } catch {
      return {};
    }
  })();

  if (pack?.tags && typeof pack.tags === 'object') {
    if (pack.mode === 'patch') {
      return { ...bundled, ...pack.tags };
    }
    return pack.tags;
  }
  return bundled;
}

export function getCuratedArchiveChannels(regionOrLang?: string): PodcastChannel[] {
  if (!_archiveChannelsCache) {
    _archiveChannelsCache = [];
    try {
      const json = getEffectiveRawTagSource();
      const allTags = getAllChannelTags();
      const list: PodcastChannel[] = [];
      const seen = new Set<string>();

      for (const [key, val] of Object.entries(json)) {
        if (!val || typeof val !== 'object') continue;
        const feedUrl = val.feedUrl || (key.startsWith('http') ? key : '');
        const title = val.title || '';
        if (!feedUrl || !title || val.isEmpty) continue;

        const feedKey = normalizeCurationFeedKey(feedUrl);
        if (seen.has(feedKey)) continue;
        seen.add(feedKey);

        const override = allTags.get(feedKey);
        const lang = (override?.language || val.language || 'ko') as PodcastLanguage;
        const country =
          override?.country ||
          val.country ||
          (lang === 'ko' ? 'kr' : lang === 'ja' ? 'jp' : lang === 'en' ? 'us' : undefined);

        list.push({
          id: String(val.id || val.collectionId || feedKey),
          title: title.trim(),
          author: (val.author || '').trim(),
          feedUrl,
          artworkUrl: val.artworkUrl || 'https://via.placeholder.com/300',
          language: lang,
          country,
          mood: override?.mood || (override?.isTheater || val.isTheater ? '오디오 극장' : val.mood),
          voiceGender: override?.voiceGender || val.voiceGender,
          voiceAge: override?.voiceAge || val.voiceAge,
          hostFormat: override?.hostFormat || val.hostFormat,
          toneCategory: override?.toneCategory || val.toneCategory,
          voiceTone: override?.voiceTone || val.voiceTone,
          voiceDescription: override?.voiceDescription || val.voiceDescription,
          isBooks: override?.isBooks !== undefined ? override.isBooks : val.isBooks,
          is19: override?.is19 !== undefined ? override.is19 : val.is19,
          isTheater:
            override?.isTheater !== undefined
              ? override.isTheater
              : val.isTheater ?? (val.mood === '오디오 극장'),
          isKids: override?.isKids !== undefined ? override.isKids : val.isKids,
          isLegend: override?.isLegend !== undefined ? override.isLegend : val.isLegend,
          isHoneyVoice:
            override?.isHoneyVoice !== undefined
              ? override.isHoneyVoice
              : val.isHoneyVoice ?? false,
          isArchival:
            override?.isArchival !== undefined
              ? override.isArchival
              : val.isArchival ?? false,
          isEnded: override?.isEnded !== undefined ? override.isEnded : val.isEnded,
          hasTranscript:
            override?.hasTranscript !== undefined
              ? override.hasTranscript
              : val.hasTranscript,
          hasDai:
            override?.hasDai !== undefined
              ? override.hasDai
              : val.hasDai,
        });
      }

      const pack = getInstalledCurationPluginPack();
      if (pack?.channels && Array.isArray(pack.channels)) {
        for (const ch of pack.channels) {
          if (!ch?.feedUrl || !ch?.title) continue;
          const feedKey = normalizeCurationFeedKey(ch.feedUrl);
          if (seen.has(feedKey)) continue;
          seen.add(feedKey);
          const override = allTags.get(feedKey);
          list.push({
            ...ch,
            language: override?.language || ch.language,
            country: override?.country || ch.country,
            mood: override?.mood || ch.mood,
            voiceGender: override?.voiceGender || ch.voiceGender,
            voiceAge: override?.voiceAge || ch.voiceAge,
            hostFormat: override?.hostFormat || ch.hostFormat,
            toneCategory: override?.toneCategory || ch.toneCategory,
            voiceTone: override?.voiceTone || ch.voiceTone,
            voiceDescription: override?.voiceDescription || ch.voiceDescription,
            isBooks: override?.isBooks ?? ch.isBooks,
            is19: override?.is19 ?? ch.is19,
            isTheater: override?.isTheater ?? ch.isTheater,
            isKids: override?.isKids ?? ch.isKids,
            isLegend: override?.isLegend ?? ch.isLegend,
            isHoneyVoice: override?.isHoneyVoice ?? ch.isHoneyVoice,
            isArchival: override?.isArchival ?? ch.isArchival,
            isEnded: override?.isEnded ?? ch.isEnded,
            hasTranscript: override?.hasTranscript ?? ch.hasTranscript,
            hasDai: override?.hasDai ?? ch.hasDai,
          });
        }
      }
      _archiveChannelsCache = list;
    } catch {
      _archiveChannelsCache = [];
    }
  }

  if (!regionOrLang) return _archiveChannelsCache;
  const target = regionOrLang.trim().toLowerCase();
  if (target === 'ambient') {
    return _archiveChannelsCache.filter((c) => c.language === 'ambient');
  }
  return _archiveChannelsCache.filter((c) => {
    if (c.language === 'ambient') return false;
    if (target === 'kr' || target === 'ko') {
      return c.language === 'ko' || c.country === 'kr';
    }
    if (target === 'jp' || target === 'ja') {
      return c.country === 'jp' || c.language === 'ja';
    }
    if (target === 'us' || target === 'en') {
      return c.country === 'us' || (c.language === 'en' && (!c.country || c.country === 'us'));
    }
    if (target === 'gb') {
      return c.country === 'gb';
    }
    return c.country === target || c.language === target;
  });
}

function getBaseJsonTags(): Map<string, ChannelTagOverride> {
  if (_baseJsonTags) return _baseJsonTags;
  _baseJsonTags = new Map();
  try {
    const json = getEffectiveRawTagSource() as Record<
      string,
      Partial<ChannelTagOverride> & { isEmpty?: boolean }
    >;
    for (const [key, val] of Object.entries(json)) {
      if (!key || !val) continue;
      const feedKey = normalizeCurationFeedKey(key);
      _baseJsonTags.set(feedKey, {
        feedKey,
        language: val.language as PodcastLanguage,
        country: val.country,
        voiceGender: val.voiceGender,
        voiceAge: val.voiceAge,
        hostFormat: val.hostFormat,
        toneCategory: val.toneCategory as VoiceToneCategory,
        voiceTone: val.voiceTone,
        voiceDescription: val.voiceDescription,
        mood: val.mood,
        isKids: val.isKids,
        isLegend: val.isLegend,
        isHoneyVoice: val.isEmpty ? false : (val.isHoneyVoice ?? false),
        isArchival: val.isEmpty ? false : (val.isArchival ?? false),
        isEnded: val.isEnded,
        isBooks: val.isBooks,
        is19: val.is19,
        isTheater: val.isTheater,
        hasTranscript: val.hasTranscript,
        hasDai: val.hasDai,
      });
    }
  } catch {
    // Non-fatal if json not present
  }
  return _baseJsonTags;
}

export function getAllChannelTags(): Map<string, ChannelTagOverride> {
  const map = new Map<string, ChannelTagOverride>(getBaseJsonTags());
  try {
    const rows = getDb().getAllSync<{
      feedKey: string;
      language: string | null;
      country: string | null;
      voiceGender: string | null;
      voiceAge: string | null;
      hostFormat: string | null;
      toneCategory: string | null;
      voiceTone: string | null;
      voiceDescription: string | null;
      mood: string | null;
      isKids: number;
      isLegend: number;
      isEnded: number;
      isBooks: number;
      is19: number;
      isHoneyVoice: number | null;
      isArchival: number | null;
      isTheater: number | null;
      hasTranscript: number | null;
      hasDai: number | null;
    }>(
      'SELECT feedKey, language, country, voiceGender, voiceAge, hostFormat, toneCategory, voiceTone, voiceDescription, mood, isKids, isLegend, isEnded, isBooks, is19, isHoneyVoice, isArchival, isTheater, hasTranscript, hasDai FROM channel_tags'
    );
    for (const r of rows) {
      const normKey = normalizeCurationFeedKey(r.feedKey);
      const base = map.get(normKey);
      map.set(normKey, {
        feedKey: normKey,
        language: (r.language as PodcastLanguage) || base?.language || undefined,
        country: r.country || base?.country || undefined,
        voiceGender: (r.voiceGender as VoiceGender) || base?.voiceGender || undefined,
        voiceAge: (r.voiceAge as VoiceAge) || base?.voiceAge || undefined,
        hostFormat: (r.hostFormat as HostFormat) || base?.hostFormat || undefined,
        toneCategory: (r.toneCategory as VoiceToneCategory) || base?.toneCategory || undefined,
        voiceTone: r.voiceTone || base?.voiceTone || undefined,
        voiceDescription: r.voiceDescription || base?.voiceDescription || undefined,
        mood: r.mood || base?.mood || undefined,
        isKids: r.isKids === 1 ? true : (base?.isKids ?? undefined),
        isLegend: r.isLegend === 1 ? true : (base?.isLegend ?? undefined),
        isEnded: r.isEnded === 1 ? true : (base?.isEnded ?? undefined),
        isBooks: r.isBooks === 1 ? true : (base?.isBooks ?? undefined),
        is19: r.is19 === 1 ? true : (base?.is19 ?? undefined),
        isHoneyVoice:
          r.isHoneyVoice === 1
            ? true
            : r.isHoneyVoice === 0
              ? false
              : (base?.isHoneyVoice ?? undefined),
        isArchival:
          r.isArchival === 1
            ? true
            : r.isArchival === 0
              ? false
              : (base?.isArchival ?? undefined),
        isTheater:
          r.isTheater === 1
            ? true
            : r.isTheater === 0
              ? false
              : (base?.isTheater ?? undefined),
        hasTranscript:
          r.hasTranscript === 1
            ? true
            : r.hasTranscript === 0
              ? false
              : (base?.hasTranscript ?? undefined),
        hasDai:
          r.hasDai === 1
            ? true
            : r.hasDai === 0
              ? false
              : (base?.hasDai ?? undefined),
      });
    }
  } catch {
    // Non-fatal
  }
  return map;
}

export function saveChannelTags(
  target: { id: string; feedUrl?: string } | string,
  patch: {
    language?: PodcastLanguage | null;
    country?: string | null;
    voiceGender?: VoiceGender | null;
    voiceAge?: VoiceAge | null;
    hostFormat?: HostFormat | null;
    toneCategory?: VoiceToneCategory | null;
    voiceTone?: string | null;
    voiceDescription?: string | null;
    mood?: string | null;
    isKids?: boolean;
    isLegend?: boolean;
    isEnded?: boolean;
    isBooks?: boolean;
    is19?: boolean;
    isHoneyVoice?: boolean;
    isArchival?: boolean;
    isTheater?: boolean;
    hasTranscript?: boolean;
    hasDai?: boolean;
  }
): ChannelTagOverride {
  const feedKey = getChannelSettingsKey(target);
  const normKey = normalizeCurationFeedKey(feedKey);
  const allTags = getAllChannelTags();
  const existing = allTags.get(normKey) ?? allTags.get(feedKey);
  const next: ChannelTagOverride = {
    feedKey,
    language:
      patch.language === null ? undefined : patch.language ?? existing?.language,
    country:
      patch.country === null ? undefined : patch.country ?? existing?.country,
    voiceGender:
      patch.voiceGender === null
        ? undefined
        : patch.voiceGender ?? existing?.voiceGender,
    voiceAge:
      patch.voiceAge === null ? undefined : patch.voiceAge ?? existing?.voiceAge,
    hostFormat:
      patch.hostFormat === null
        ? undefined
        : patch.hostFormat ?? existing?.hostFormat,
    toneCategory:
      patch.toneCategory === null
        ? undefined
        : patch.toneCategory ?? existing?.toneCategory,
    voiceTone:
      patch.voiceTone === null
        ? undefined
        : patch.voiceTone ?? existing?.voiceTone,
    voiceDescription:
      patch.voiceDescription === null
        ? undefined
        : patch.voiceDescription ?? existing?.voiceDescription,
    mood: patch.mood === null ? undefined : patch.mood ?? existing?.mood,
    isKids: patch.isKids !== undefined ? patch.isKids : existing?.isKids,
    isLegend:
      patch.isLegend !== undefined ? patch.isLegend : existing?.isLegend,
    isEnded: patch.isEnded !== undefined ? patch.isEnded : existing?.isEnded,
    isBooks: patch.isBooks !== undefined ? patch.isBooks : existing?.isBooks,
    is19: patch.is19 !== undefined ? patch.is19 : existing?.is19,
    isHoneyVoice:
      patch.isHoneyVoice !== undefined ? patch.isHoneyVoice : existing?.isHoneyVoice,
    isArchival:
      patch.isArchival !== undefined ? patch.isArchival : existing?.isArchival,
    isTheater:
      patch.isTheater !== undefined ? patch.isTheater : existing?.isTheater,
    hasTranscript:
      patch.hasTranscript !== undefined ? patch.hasTranscript : existing?.hasTranscript,
    hasDai: patch.hasDai !== undefined ? patch.hasDai : existing?.hasDai,
  };
  getDb().runSync(
    `INSERT OR REPLACE INTO channel_tags
     (feedKey, language, country, voiceGender, voiceAge, hostFormat, toneCategory, voiceTone, voiceDescription, mood, isKids, isLegend, isEnded, isBooks, is19, isHoneyVoice, isArchival, isTheater, hasTranscript, hasDai, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      feedKey,
      next.language ?? null,
      next.country ?? null,
      next.voiceGender ?? null,
      next.voiceAge ?? null,
      next.hostFormat ?? null,
      next.toneCategory ?? null,
      next.voiceTone ?? null,
      next.voiceDescription ?? null,
      next.mood ?? null,
      next.isKids ? 1 : 0,
      next.isLegend ? 1 : 0,
      next.isEnded ? 1 : 0,
      next.isBooks ? 1 : 0,
      next.is19 ? 1 : 0,
      next.isHoneyVoice === undefined ? null : next.isHoneyVoice ? 1 : 0,
      next.isArchival === undefined ? null : next.isArchival ? 1 : 0,
      next.isTheater === undefined ? null : next.isTheater ? 1 : 0,
      next.hasTranscript === undefined ? null : next.hasTranscript ? 1 : 0,
      next.hasDai === undefined ? null : next.hasDai ? 1 : 0,
      Date.now(),
    ]
  );
  return next;
}

export function batchUpsertChannelTags(
  tagsMap: Record<string, Partial<ChannelTagOverride>> | Map<string, Partial<ChannelTagOverride>>
): number {
  const entries =
    tagsMap instanceof Map ? Array.from(tagsMap.entries()) : Object.entries(tagsMap);
  if (entries.length === 0) return 0;

  let count = 0;
  const db = getDb();
  try {
    db.withTransactionSync(() => {
      for (const [key, tag] of entries) {
        if (!key || !tag) continue;
        const feedKey = normalizeCurationFeedKey(key);
        db.runSync(
          `INSERT OR REPLACE INTO channel_tags
           (feedKey, language, country, voiceGender, voiceAge, hostFormat, toneCategory, voiceTone, voiceDescription, mood, isKids, isLegend, isEnded, isBooks, is19, isHoneyVoice, isArchival, isTheater, hasTranscript, hasDai, updatedAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            feedKey,
            tag.language ?? null,
            tag.country ?? null,
            tag.voiceGender ?? null,
            tag.voiceAge ?? null,
            tag.hostFormat ?? null,
            tag.toneCategory ?? null,
            tag.voiceTone ?? null,
            tag.voiceDescription ?? null,
            tag.mood ?? null,
            tag.isKids ? 1 : 0,
            tag.isLegend ? 1 : 0,
            tag.isEnded ? 1 : 0,
            tag.isBooks ? 1 : 0,
            tag.is19 ? 1 : 0,
            tag.isHoneyVoice === undefined ? null : tag.isHoneyVoice ? 1 : 0,
            tag.isArchival === undefined ? null : tag.isArchival ? 1 : 0,
            tag.isTheater === undefined ? null : tag.isTheater ? 1 : 0,
            tag.hasTranscript === undefined ? null : tag.hasTranscript ? 1 : 0,
            tag.hasDai === undefined ? null : tag.hasDai ? 1 : 0,
            tag.updatedAt ?? Date.now(),
          ]
        );
        count++;
      }
    });
  } catch {
    // Non-fatal
  }
  return count;
}

export function upsertCatalogChannels(
  channels: PodcastChannel[],
  genreId = '26'
): void {
  if (channels.length === 0) return;
  const db = getDb();
  const now = Date.now();
  try {
    for (const ch of channels) {
      if (!ch.feedUrl) continue;
      const feedKey = normalizeFeedKey(ch.feedUrl);
      const existing = db.getFirstSync<{
        genreIdsJson: string;
        isKids: number;
        isLegend: number;
        isEnded: number;
      }>(
        'SELECT genreIdsJson, isKids, isLegend, isEnded FROM channel_catalog WHERE feedKey = ? LIMIT 1',
        [feedKey]
      );
      let genreIds: string[] = [];
      if (existing?.genreIdsJson) {
        try {
          const parsed = JSON.parse(existing.genreIdsJson);
          if (Array.isArray(parsed)) genreIds = parsed.map(String);
        } catch {
          genreIds = [];
        }
      }
      if (genreId && !genreIds.includes(genreId)) {
        genreIds.push(genreId);
      }
      db.runSync(
        `INSERT OR REPLACE INTO channel_catalog
         (feedKey, id, title, author, language, country, feedUrl, artworkUrl, mood, genreIdsJson, isKids, isLegend, isEnded, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          feedKey,
          ch.id,
          ch.title,
          ch.author,
          ch.language,
          ch.country ?? null,
          ch.feedUrl,
          ch.artworkUrl,
          ch.mood ?? null,
          JSON.stringify(genreIds),
          ch.isKids || existing?.isKids === 1 || genreId === '1520' ? 1 : 0,
          ch.isLegend || existing?.isLegend === 1 ? 1 : 0,
          ch.isEnded || existing?.isEnded === 1 ? 1 : 0,
          now,
        ]
      );
    }
    db.runSync(
      `DELETE FROM channel_catalog
       WHERE feedKey NOT IN (
         SELECT feedKey FROM channel_catalog ORDER BY updatedAt DESC LIMIT ?
       )`,
      [MAX_CATALOG_CHANNELS]
    );
  } catch {
    // Non-fatal: catalog persistence should never interrupt browsing
  }
}

export function getCatalogChannels(regionOrLang: string): PodcastChannel[] {
  if (regionOrLang === 'ambient') return [];
  try {
    const key = regionOrLang.trim().toLowerCase();
    const db = getDb();
    type CatalogRow = {
      id: string;
      title: string;
      author: string;
      language: string;
      country: string | null;
      feedUrl: string;
      artworkUrl: string;
      mood: string | null;
      isKids: number;
      isLegend: number;
      isEnded: number;
    };
    const baseSelect =
      'SELECT id, title, author, language, country, feedUrl, artworkUrl, mood, isKids, isLegend, isEnded FROM channel_catalog';
    let rows: CatalogRow[];
    if (key === 'kr' || key === 'ko') {
      rows = db.getAllSync<CatalogRow>(
        `${baseSelect} WHERE country = 'kr' OR (country IS NULL AND language = 'ko') ORDER BY updatedAt DESC LIMIT ?`,
        [250]
      );
    } else if (key === 'us' || key === 'en') {
      rows = db.getAllSync<CatalogRow>(
        `${baseSelect} WHERE country = 'us' OR (country IS NULL AND language = 'en') ORDER BY updatedAt DESC LIMIT ?`,
        [250]
      );
    } else if (key === 'jp' || key === 'ja') {
      rows = db.getAllSync<CatalogRow>(
        `${baseSelect} WHERE country = 'jp' OR (country IS NULL AND language = 'ja') ORDER BY updatedAt DESC LIMIT ?`,
        [250]
      );
    } else {
      rows = db.getAllSync<CatalogRow>(
        `${baseSelect} WHERE country = ? ORDER BY updatedAt DESC LIMIT ?`,
        [key, 250]
      );
    }
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      author: r.author,
      language: normalizeLanguage(r.language),
      country: r.country || undefined,
      feedUrl: r.feedUrl,
      artworkUrl: r.artworkUrl,
      mood: r.mood || undefined,
      isKids: r.isKids === 1 ? true : undefined,
      isLegend: r.isLegend === 1 ? true : undefined,
      isEnded: r.isEnded === 1 ? true : undefined,
    }));
  } catch {
    return [];
  }
}
