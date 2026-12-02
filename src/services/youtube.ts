import { Platform } from 'react-native';
import { Sentence } from '../types';
import {
  parseYouTubeJson3Exact,
  checkSubtitlePunctuationQuality,
  cleanSubtitleText
} from '../core/sentenceSplitter';
import { CachedVideoMeta, SrtManager } from '../core/srtManager';
import { SAMPLE_VIDEOS } from '../data/videos';
import { validateSubtitles } from '../core/subtitleValidator';
import { StorageService } from './storage';
import { detectLanguage } from './translation';
import {
  normalizeSubtitleLangCode,
  shouldSkipSubtitlesForTargetLang,
  processSubtitleSentencesBySource
} from '../core/subtitlePipeline';
import { extractYouTubeAudioSpec } from '../core/audioSpecHelper';

export interface AvailableCaptionTrack {
  languageCode: string;
  name: string;
  isAsr?: boolean;
  vssId?: string;
  baseUrl?: string;
}

export interface SubtitleResult {
  hasCaptions: boolean;
  sentences: Sentence[];
  quality: 'recommended' | 'unrecommended' | 'none';
  isManual?: boolean;
  hasPunctuation?: boolean;
  sourceLanguage?: string;
  availableTracks?: AvailableCaptionTrack[];
  meta?: CachedVideoMeta;
  source?: 'cache' | 'innertube' | 'timedtext' | 'none';
  error?: string;
}

export interface SearchVideoItem {
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  views?: string;
  thumb: string;
  isShorts: boolean;
  isManualCaption?: boolean;
  hasPunctuation?: boolean;
  captionQuality?: 'recommended' | 'unrecommended' | 'none';
}

const INNERTUBE_KEY = 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8';
const INNERTUBE_URL = `https://www.youtube.com/youtubei/v1/player?key=${INNERTUBE_KEY}&prettyPrint=false`;
const SAFARI_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const VISITOR_TTL_MS = 30 * 60 * 1000;

let visitorCache: { value: string; ts: number } | null = null;
const shortsDetectionCache = new Map<string, boolean>();

async function fetchWithTimeout(url: string, init: any = {}, timeoutMs = 12000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function getVisitorData(videoId: string): Promise<string | null> {
  if (visitorCache && Date.now() - visitorCache.ts < VISITOR_TTL_MS) {
    return visitorCache.value;
  }

  const response = await fetchWithTimeout(
    `https://www.youtube.com/watch?v=${videoId}&hl=en&gl=US`,
    {
      headers: {
        'User-Agent': SAFARI_UA,
        'Accept-Language': 'en-US,en;q=0.9'
      }
    },
    12000
  );

  if (!response.ok) return null;

  const html = await response.text();
  const match = html.match(/"visitorData":"(.*?)"/);
  if (!match?.[1]) return null;

  const value = match[1].replace(/\\x3d/g, '=').replace(/\\u003d/g, '=');
  visitorCache = { value, ts: Date.now() };
  return value;
}

// In-memory stream URL cache (HLS URLs expire in ~6 hours; we cache for 2 hours)
const streamUrlCache = new Map<string, { url: string; expiresAt: number }>();

function cacheStreamUrl(videoId: string, hlsUrl: string | undefined | null) {
  if (typeof hlsUrl === 'string' && hlsUrl.startsWith('http')) {
    streamUrlCache.set(videoId, {
      url: hlsUrl,
      expiresAt: Date.now() + 2 * 60 * 60 * 1000
    });
  }
}

// 🛡️ 429 Circuit Breaker: Prevents YouTube rate-limit penalty extensions
let circuitBreakerUntil = 0;
const CIRCUIT_BREAKER_DURATION_MS = 60 * 1000; // ⭐️ 1분 쿨다운 (30분 과도한 차단 완화)

export function getSubtitleRateLimitStatus(): { isBlocked: boolean; remainingMinutes: number } {
  const remaining = circuitBreakerUntil - Date.now();
  return {
    isBlocked: remaining > 0,
    remainingMinutes: Math.max(0, Math.ceil(remaining / 60000))
  };
}

export function resetSubtitleRateLimit(): void {
  circuitBreakerUntil = 0;
}

// Shared InnerTube player response cache to avoid duplicate parallel requests
const inFlightPlayerPromises = new Map<string, Promise<any | null>>();
const playerResponseCache = new Map<string, { data: any; expiresAt: number }>();
const inFlightSubtitleRequests = new Map<string, Promise<SubtitleResult>>();

async function getPlayerResponse(videoId: string): Promise<any | null> {
  const cached = playerResponseCache.get(videoId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const inFlight = inFlightPlayerPromises.get(videoId);
  if (inFlight) {
    return inFlight;
  }

  const promise = (async () => {
    try {
      const visitorData = (await getVisitorData(videoId)) || '';
      const player = await fetchInnerTubePlayer(videoId, visitorData);
      if (player) {
        playerResponseCache.set(videoId, {
          data: player,
          expiresAt: Date.now() + 5 * 60 * 1000
        });
      }
      return player;
    } finally {
      inFlightPlayerPromises.delete(videoId);
    }
  })();

  inFlightPlayerPromises.set(videoId, promise);
  return promise;
}

async function fetchInnerTubePlayer(videoId: string, visitorData: string): Promise<any | null> {
  const body = {
    context: {
      client: {
        clientName: 'VISIONOS',
        clientVersion: '1.02',
        deviceMake: 'Apple',
        deviceModel: 'RealityDevice17,1',
        osName: 'visionOS',
        osVersion: '26.5.23O471',
        hl: 'ko',
        gl: 'KR',
        visitorData
      }
    },
    videoId,
    contentCheckOk: true,
    racyCheckOk: true
  };

  const response = await fetchWithTimeout(
    INNERTUBE_URL,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': SAFARI_UA,
        'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7',
        'X-Goog-Visitor-Id': visitorData,
        Origin: 'https://www.youtube.com',
        Referer: `https://www.youtube.com/watch?v=${videoId}`
      },
      body: JSON.stringify(body)
    },
    12000
  );

  if (!response.ok) {
    if (response.status === 429) {
      circuitBreakerUntil = Date.now() + CIRCUIT_BREAKER_DURATION_MS;
      console.warn('[YouTube] HTTP 429 on Player API. Circuit breaker activated for 30 minutes.');
    }
    return null;
  }
  return response.json();
}

async function getConfiguredTargetLang(): Promise<'ko' | 'en' | 'ja' | 'system'> {
  try {
    const settings = await StorageService.getSettings();
    return settings.targetLanguage || 'ko';
  } catch {
    return 'ko';
  }
}

function chooseCaptionTrack(tracks: any[] | undefined, preferredLang?: string): any | null {
  if (!Array.isArray(tracks) || tracks.length === 0) return null;

  const matchesLang = (track: any, lang: string) =>
    typeof track?.languageCode === 'string' &&
    track.languageCode.toLowerCase().startsWith(lang.toLowerCase()) &&
    (!track?.baseUrl || !track.baseUrl.includes('tlang='));

  // 1. 영상 원어(preferredLang)가 있는 경우, 해당 원어 자막 우선 선택 (원어 original)
  if (preferredLang) {
    const manualOrig = tracks.find(track => matchesLang(track, preferredLang) && track.kind !== 'asr' && Boolean(track.baseUrl));
    if (manualOrig) return manualOrig;
    const asrOrig = tracks.find(track => matchesLang(track, preferredLang) && Boolean(track.baseUrl));
    if (asrOrig) return asrOrig;
  }

  const isEnglish = (track: any) => matchesLang(track, 'en');

  // 2. 수동 영어 자막 (Manual English)
  const manualEn = tracks.find(track => isEnglish(track) && track.kind !== 'asr' && Boolean(track.baseUrl));
  if (manualEn) return manualEn;

  // 3. 자동(ASR) 영어 자막 (Automatic English)
  const asrEn = tracks.find(track => isEnglish(track) && Boolean(track.baseUrl));
  if (asrEn) return asrEn;

  // 4. 영어 자막이 없는 경우 기타 수동 자막 -> 기타 자동 자막 폴백
  const manualOther = tracks.find(track => track.kind !== 'asr' && Boolean(track.baseUrl));
  if (manualOther) return manualOther;

  return tracks.find(track => Boolean(track.baseUrl)) || null;
}

function parseYouTubeJson3Cues(json: any): Sentence[] {
  if (!json || !Array.isArray(json.events)) return [];
  const cues: Sentence[] = [];
  for (const ev of json.events) {
    if (!ev || ev.tStartMs === undefined || !Array.isArray(ev.segs)) continue;
    const text = cleanSubtitleText(
      ev.segs.map((s: any) => (typeof s?.utf8 === 'string' ? s.utf8 : '')).join('')
    );
    if (!text) continue;
    const start = Math.round((Number(ev.tStartMs) / 1000) * 100) / 100;
    const dur = Number(ev.dDurationMs) > 0 ? Number(ev.dDurationMs) / 1000 : 2.0;
    const end = Math.round((start + Math.max(0.4, dur)) * 100) / 100;
    cues.push({
      id: cues.length + 1,
      start,
      end,
      text
    });
  }
  return cues;
}

function withJson3Format(baseUrl: string): string {
  const withoutFormat = baseUrl
    .replace(/([?&])fmt=[^&]*/g, '$1')
    .replace(/[?&]$/, '');

  return `${withoutFormat}${withoutFormat.includes('?') ? '&' : '?'}fmt=json3`;
}

function buildMeta(player: any, videoId: string): CachedVideoMeta {
  const details = player?.videoDetails ?? {};
  const lengthSeconds = Number(details?.lengthSeconds);
  const thumbnails = details?.thumbnail?.thumbnails;
  const thumb = Array.isArray(thumbnails) && thumbnails.length > 0
    ? thumbnails[thumbnails.length - 1]?.url
    : undefined;
  const audioSpec = extractYouTubeAudioSpec(player?.streamingData?.adaptiveFormats);

  return {
    title: typeof details?.title === 'string' ? details.title : undefined,
    channel: typeof details?.author === 'string' ? details.author : undefined,
    durationSeconds: Number.isFinite(lengthSeconds) && lengthSeconds > 0 ? lengthSeconds : undefined,
    thumb: thumb || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    fetchedAt: Date.now(),
    audioSpec,
  };
}

function getSentenceQuality(sentences: Sentence[]): 'recommended' | 'unrecommended' | 'none' {
  if (sentences.length === 0) return 'none';

  return checkSubtitlePunctuationQuality(
    sentences.map(sentence => ({
      start: sentence.start,
      end: sentence.end,
      text: sentence.text
    }))
  ).quality;
}

interface InnerTubeResult {
  sentences: Sentence[];
  meta: CachedVideoMeta;
  quality: 'recommended' | 'unrecommended' | 'none';
  sourceLanguage?: string;
  isManual?: boolean;
  availableTracks?: AvailableCaptionTrack[];
  error?: string;
}

async function fetchViaWebProxy(
  videoId: string,
  targetLang?: 'ko' | 'en' | 'ja' | 'system',
  preferredTrackLang?: string
): Promise<InnerTubeResult | null> {
  try {
    const query = new URLSearchParams({ v: videoId });
    if (preferredTrackLang) query.set('lang', preferredTrackLang);
    const res = await fetchWithTimeout(`/api/youtube-subtitles?${query.toString()}`, {}, 15000);
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.ok) return null;

    const details = data.videoDetails ?? {};
    const meta = buildMeta({ videoDetails: details }, videoId);
    const tracks = Array.isArray(data.tracks) ? data.tracks : [];
    const chosen = data.selectedTrack;
    const availableTracks: AvailableCaptionTrack[] = tracks
      .filter((t: any) => Boolean(t?.baseUrl))
      .map((t: any) => {
        const code = normalizeSubtitleLangCode(t.languageCode || t.vssId) || 'unknown';
        const rawName = t.name?.simpleText || t.name?.runs?.[0]?.text || code;
        const isAsrTrack = t.kind === 'asr' || (typeof t.vssId === 'string' && t.vssId.startsWith('a.'));
        return {
          languageCode: code,
          name: rawName,
          isAsr: isAsrTrack,
          vssId: t.vssId,
          baseUrl: t.baseUrl,
        };
      });

    if (!data.json3) {
      return {
        sentences: [],
        meta,
        quality: 'none',
        availableTracks,
        error: '자막이 없는 영상입니다.',
      };
    }

    const captionLanguage = normalizeSubtitleLangCode(chosen?.languageCode);
    const resolvedTargetLang = targetLang || (await getConfiguredTargetLang());
    if (
      shouldSkipSubtitlesForTargetLang({
        origLang: captionLanguage,
        targetLanguageSetting: resolvedTargetLang,
      })
    ) {
      return {
        sentences: [],
        meta,
        quality: 'none',
        sourceLanguage: captionLanguage,
        isManual: false,
        error: '원어와 번역 설정 언어가 동일하여 자막을 로드하지 않습니다.',
      };
    }

    const isEnglishTrack = !captionLanguage || captionLanguage === 'en';
    const sentences = isEnglishTrack
      ? parseYouTubeJson3Exact(data.json3)
      : parseYouTubeJson3Cues(data.json3);

    return {
      sentences,
      meta,
      quality: getSentenceQuality(sentences),
      sourceLanguage: captionLanguage,
      isManual: chosen?.kind !== 'asr',
      availableTracks,
      error: sentences.length === 0 ? '자막 파싱 결과가 없습니다.' : undefined,
    };
  } catch {
    return null;
  }
}

async function fetchViaInnerTube(
  videoId: string,
  targetLang?: 'ko' | 'en' | 'ja' | 'system',
  preferredTrackLang?: string
): Promise<InnerTubeResult | null> {
  if (Platform.OS === 'web') {
    return fetchViaWebProxy(videoId, targetLang, preferredTrackLang);
  }

  try {
    const player = await getPlayerResponse(videoId);
    if (!player) return null;

    // Cache HLS stream URL if available
    cacheStreamUrl(videoId, player?.streamingData?.hlsManifestUrl);

    const meta = buildMeta(player, videoId);
    const playability = player?.playabilityStatus?.status;

    if (playability && playability !== 'OK') {
      return {
        sentences: [],
        meta,
        quality: 'none',
        error: `영상 재생 불가: ${playability}`
      };
    }

    const tracks = player?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
    const details = player?.videoDetails ?? {};
    const rawOriginalLang = details?.defaultAudioLanguage || details?.defaultLanguage;
    let actualOriginalLanguage: string | undefined = normalizeSubtitleLangCode(rawOriginalLang);

    if (!actualOriginalLanguage && Array.isArray(tracks)) {
      const asrTrack = tracks.find(
        (t: any) =>
          (t.kind === 'asr' || t.vssId?.startsWith('a.')) &&
          (!t.baseUrl || !t.baseUrl.includes('tlang='))
      );
      if (asrTrack?.languageCode) {
        actualOriginalLanguage = normalizeSubtitleLangCode(asrTrack.languageCode);
      }
    }
    if (!actualOriginalLanguage) {
      const title = details?.title || '';
      const author = details?.author || '';
      if (/[\uac00-\ud7a3]/.test(title) || /[\uac00-\ud7a3]/.test(author)) {
        actualOriginalLanguage = 'ko';
      }
    }

    const resolvedTargetLang = targetLang || (await getConfiguredTargetLang());

    // ⭐️ 환경설정의 자막2(번역 대상 언어) 설정값과 오리지널 자막/영상의 언어가 같은 경우 자막을 로딩하지 않음
    if (
      shouldSkipSubtitlesForTargetLang({
        origLang: actualOriginalLanguage,
        targetLanguageSetting: resolvedTargetLang
      })
    ) {
      return {
        sentences: [],
        meta,
        quality: 'none',
        sourceLanguage: actualOriginalLanguage,
        isManual: false,
        error: '원어와 번역 설정 언어가 동일하여 자막을 로드하지 않습니다.'
      };
    }

    const availableTracks: AvailableCaptionTrack[] = Array.isArray(tracks)
      ? tracks
          .filter((t: any) => Boolean(t.baseUrl))
          .map((t: any) => {
            const code = normalizeSubtitleLangCode(t.languageCode || t.vssId) || 'unknown';
            const rawName = t.name?.simpleText || t.name?.runs?.[0]?.text || code;
            const isAsrTrack = t.kind === 'asr' || (typeof t.vssId === 'string' && t.vssId.startsWith('a.'));
            return {
              languageCode: code,
              name: rawName,
              isAsr: isAsrTrack,
              vssId: t.vssId,
              baseUrl: t.baseUrl,
            };
          })
      : [];

    let track = null;
    if (preferredTrackLang && Array.isArray(tracks)) {
      track = tracks.find((t: any) => {
        const code = normalizeSubtitleLangCode(t.languageCode) || normalizeSubtitleLangCode(t.vssId);
        return code === preferredTrackLang && Boolean(t.baseUrl);
      });
    }
    if (!track) {
      track = chooseCaptionTrack(tracks, actualOriginalLanguage);
    }

    if (!track?.baseUrl) {
      return {
        sentences: [],
        meta,
        quality: 'none',
        sourceLanguage: actualOriginalLanguage,
        availableTracks,
        error: '자막이 없는 영상입니다.'
      };
    }

    const captionLanguage = normalizeSubtitleLangCode(track?.languageCode);
    const sourceLanguage = actualOriginalLanguage || captionLanguage;

    // ⭐️ 선택된 자막 트랙의 언어가 자막2(번역 대상 언어) 설정값과 동일한 경우 자막을 로딩하지 않음
    if (
      shouldSkipSubtitlesForTargetLang({
        origLang: sourceLanguage,
        targetLanguageSetting: resolvedTargetLang
      }) ||
      shouldSkipSubtitlesForTargetLang({
        origLang: captionLanguage,
        targetLanguageSetting: resolvedTargetLang
      })
    ) {
      return {
        sentences: [],
        meta,
        quality: 'none',
        sourceLanguage: sourceLanguage || captionLanguage,
        isManual: false,
        error: '원어와 번역 설정 언어가 동일하여 자막을 로드하지 않습니다.'
      };
    }

    const response = await fetchWithTimeout(
      withJson3Format(track.baseUrl),
      {
        headers: {
          'User-Agent': SAFARI_UA,
          'Accept-Language': 'en-US,en;q=0.9'
        }
      },
      30000
    );

    if (!response.ok) {
      if (response.status === 429) {
        circuitBreakerUntil = Date.now() + CIRCUIT_BREAKER_DURATION_MS;
        console.warn('[YouTube] HTTP 429 on timedtext API. Circuit breaker activated for 30 minutes.');
        return {
          sentences: [],
          meta,
          quality: 'none',
          sourceLanguage,
          error: '자막 요청 빈도 초과(429)로 일시 제한되었습니다. 네트워크 보호를 위해 잠시 후 다시 시도해주세요. (모바일 데이터 전환 시 즉시 이용 가능)'
        };
      }
      return {
        sentences: [],
        meta,
        quality: 'none',
        sourceLanguage,
        error: `자막 요청 실패 (${response.status})`
      };
    }

    const text = await response.text();
    if (!text.trim().startsWith('{')) {
      return {
        sentences: [],
        meta,
        quality: 'none',
        sourceLanguage,
        error: '자막 응답이 비어 있습니다.'
      };
    }

    const parsedJson = JSON.parse(text);
    // ⭐️ 1자막 로딩한 자막이 영어인 경우 문장단위 파싱로직(parseYouTubeJson3Exact)까지 진행
    const isEnglishTrack = !captionLanguage || captionLanguage === 'en';
    const sentences = isEnglishTrack
      ? parseYouTubeJson3Exact(parsedJson)
      : parseYouTubeJson3Cues(parsedJson);

    if (sentences.length > 0) {
      const sampleText = sentences.slice(0, 5).map(s => s.text).join(' ');
      const detectedLang = detectLanguage(sampleText);
      if (
        shouldSkipSubtitlesForTargetLang({
          sampleText,
          targetLanguageSetting: resolvedTargetLang
        })
      ) {
        return {
          sentences: [],
          meta,
          quality: 'none',
          sourceLanguage: detectedLang,
          isManual: false,
          error: '원어와 번역 설정 언어가 동일하여 자막을 로드하지 않습니다.'
        };
      }
    }

    const isManual = track?.kind !== 'asr';

    return {
      sentences,
      meta,
      quality: getSentenceQuality(sentences),
      sourceLanguage,
      isManual,
      availableTracks,
      error: sentences.length === 0 ? '자막 파싱 결과가 없습니다.' : undefined
    };
  } catch (error: any) {
    console.warn('[YouTube] InnerTube transcript failed:', error?.message || error);
    return null;
  }
}

export const YouTubeService = {
  /**
   * Extract standard 11-character YouTube Video ID from any URL or raw string
   */
  extractVideoId(input: string): string {
    if (!input) return '';
    const trimmed = input.trim();
    const isInternalNonYouTubeId = (id: string) =>
      id.startsWith('web-') ||
      id.startsWith('file-') ||
      id.startsWith('local-') ||
      id.startsWith('export-') ||
      id.startsWith('wifi-');

    if (isInternalNonYouTubeId(trimmed)) return '';

    // Direct ID (11 chars like dQw4w9WgXcQ)
    if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
      return trimmed;
    }

    // URL 형태인 경우 YouTube 도메인일 때만 추출 (타 웹비디오 사이트의 ?v= 또는 /v/ 오인식 방지)
    if (!/(?:^|\/\/|\.)(?:youtube\.com|youtu\.be|youtube-nocookie\.com)(?:\/|:|$)/i.test(trimmed)) {
      return '';
    }

    // youtu.be/ID
    const shortMatch = trimmed.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/);
    if (shortMatch && !isInternalNonYouTubeId(shortMatch[1])) return shortMatch[1];

    // Standard ?v=ID or &v=ID in watch URLs (handles &t=3s, ?feature=shared, etc.)
    const vParamMatch = trimmed.match(/[?&]v=([a-zA-Z0-9_-]{11})(?:[&?]|$)/);
    if (vParamMatch && !isInternalNonYouTubeId(vParamMatch[1])) return vParamMatch[1];

    // youtube.com/watch?v=ID or /embed/ID or /v/ID or /shorts/ID
    const longMatch = trimmed.match(/(?:watch\?v=|embed\/|v\/|shorts\/)([a-zA-Z0-9_-]{11})/);
    if (longMatch && !isInternalNonYouTubeId(longMatch[1])) return longMatch[1];

    return '';
  },

  /**
   * Check if input URL or path is a YouTube Shorts URL
   */
  isShortsUrl(input: string): boolean {
    if (!input) return false;
    return /(?:youtube\.com\/shorts\/|youtu\.be\/shorts\/|\/shorts\/)/i.test(input.trim());
  },

  /**
   * 플레이리스트 항목처럼 `/shorts/` URL 정보가 유실된 영상에 대해
   * 실제 YouTube Shorts(세로형) 여부를 oEmbed 및 /shorts 엔드포인트로 판별합니다.
   */
  async detectIsShorts(videoId: string): Promise<boolean> {
    const vid = this.extractVideoId(videoId) || videoId.trim();
    if (!/^[\w-]{11}$/.test(vid)) return false;
    const cached = shortsDetectionCache.get(vid);
    if (cached !== undefined) return cached;

    try {
      const watchUrl = `https://www.youtube.com/watch?v=${vid}`;
      const oembedRes = await fetchWithTimeout(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`,
        {},
        5000
      );
      if (oembedRes.ok) {
        const json = await oembedRes.json();
        if (
          typeof json?.width === 'number' &&
          typeof json?.height === 'number' &&
          json.height > json.width
        ) {
          shortsDetectionCache.set(vid, true);
          return true;
        }
      }
    } catch {}

    if (Platform.OS !== 'web') {
      try {
        const shortsRes = await fetchWithTimeout(
          `https://www.youtube.com/shorts/${vid}`,
          { method: 'HEAD' },
          5000
        );
        const isShort = Boolean(
          shortsRes.ok &&
            typeof shortsRes.url === 'string' &&
            shortsRes.url.includes('/shorts/')
        );
        shortsDetectionCache.set(vid, isShort);
        return isShort;
      } catch {}
    }

    shortsDetectionCache.set(vid, false);
    return false;
  },

  /**
   * ⭐️ 썸네일 중복 방지: 영상의 특정 시간대(startSec)에 맞춰 유튜브 서버의 실제 비디오 프레임 스냅샷(hq1, hq2, hq3) 반환
   */
  getTimeframeThumbnail(videoId: string, startSec: number = 0, durationSec?: number): string {
    const vid = this.extractVideoId(videoId);
    if (!vid) return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    if (durationSec && durationSec > 0) {
      const ratio = startSec / durationSec;
      if (ratio <= 0.35) return `https://img.youtube.com/vi/${vid}/hq1.jpg`;
      if (ratio <= 0.70) return `https://img.youtube.com/vi/${vid}/hq2.jpg`;
      return `https://img.youtube.com/vi/${vid}/hq3.jpg`;
    }

    const idx = (Math.floor(startSec / 20) % 3) + 1;
    return `https://img.youtube.com/vi/${vid}/hq${idx}.jpg`;
  },

  /**
   * Build YouTube Mobile Search URL (CC filter removed per user request)
   */
  getSearchUrl(query: string): string {
    const encoded = encodeURIComponent(query.trim());
    return `https://m.youtube.com/results?search_query=${encoded}`;
  },

  getCcFilteredSearchUrl(query: string): string {
    return this.getSearchUrl(query);
  },

  /**
   * Search YouTube videos and Shorts with optional CC (Closed Captions) and Language filter
   */
  async searchVideos(
    query: string,
    options: { onlyCC?: boolean; globalEnglish?: boolean } = {}
  ): Promise<SearchVideoItem[]> {
    if (!query || !query.trim()) return [];

    const isKoreanQuery = /[가-힣]/.test(query);
    const globalEnglish = options.globalEnglish !== undefined ? options.globalEnglish : !isKoreanQuery;
    const onlyCC = options.onlyCC !== undefined ? options.onlyCC : true;

    try {
      const body: any = {
        context: {
          client: {
            clientName: 'WEB',
            clientVersion: '2.20240501.01.00',
            hl: globalEnglish ? 'en' : 'ko',
            gl: globalEnglish ? 'US' : 'KR'
          }
        },
        query: query.trim()
      };

      if (onlyCC) {
        body.params = 'EgIoAQ%3D%3D'; // ⭐️ YouTube InnerTube CC (Closed Captions) Filter
      }

      const response = await fetchWithTimeout(
        `https://www.youtube.com/youtubei/v1/search?key=${INNERTUBE_KEY}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': SAFARI_UA
          },
          body: JSON.stringify(body)
        },
        8000
      );

      if (!response.ok) return [];
      const res = await response.json();
      const results: SearchVideoItem[] = [];
      const seen = new Set<string>();

      const parseNode = (node: any) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
          for (const item of node) parseNode(item);
          return;
        }

        // 1. Regular YouTube Videos
        if (node.videoRenderer) {
          const vr = node.videoRenderer;
          const vid = vr.videoId;
          if (vid && !seen.has(vid)) {
            seen.add(vid);
            const title =
              vr.title?.runs?.[0]?.text ||
              vr.title?.simpleText ||
              'YouTube Video';
            const channel =
              vr.ownerText?.runs?.[0]?.text ||
              vr.shortBylineText?.runs?.[0]?.text ||
              'YouTube';
            const dur = vr.lengthText?.simpleText || '';
            const views = vr.viewCountText?.simpleText || '';
            const thumbs = vr.thumbnail?.thumbnails || [];
            const thumb =
              thumbs.length > 0
                ? thumbs[thumbs.length - 1].url
                : `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;

            const badges = Array.isArray(vr.badges)
              ? vr.badges.map((b: any) => b?.metadataBadgeRenderer?.label).filter(Boolean)
              : [];
            const isCC = badges.includes('CC') || badges.some((b: string) => b.includes('자막') || b === 'CC') || onlyCC;

            results.push({
              videoId: vid,
              title,
              channel,
              duration: dur,
              views,
              thumb,
              isShorts: false,
              isManualCaption: isCC,
              hasPunctuation: isCC,
              captionQuality: isCC ? 'recommended' : 'unrecommended'
            });
          }
        }

        // 2. YouTube Shorts (shortsLockupViewModel)
        if (node.shortsLockupViewModel) {
          const sl = node.shortsLockupViewModel;
          let vid =
            sl.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId ||
            (sl.entityId?.startsWith('shorts-shelf-item-')
              ? sl.entityId.replace('shorts-shelf-item-', '')
              : '');
          if (vid && !seen.has(vid)) {
            seen.add(vid);
            const title =
              sl.overlayMetadata?.primaryText?.content ||
              sl.accessibilityText ||
              'YouTube Shorts';
            const views = sl.overlayMetadata?.secondaryText?.content || '';
            results.push({
              videoId: vid,
              title,
              channel: 'Shorts',
              duration: 'Shorts',
              views,
              thumb: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
              isShorts: true
            });
          }
        }

        // 3. YouTube Shorts (reelItemRenderer fallback)
        if (node.reelItemRenderer) {
          const rr = node.reelItemRenderer;
          const vid = rr.videoId;
          if (vid && !seen.has(vid)) {
            seen.add(vid);
            const title =
              rr.headline?.simpleText ||
              rr.headline?.runs?.[0]?.text ||
              'YouTube Shorts';
            const views = rr.viewCountText?.simpleText || '';
            results.push({
              videoId: vid,
              title,
              channel: 'Shorts',
              duration: 'Shorts',
              views,
              thumb: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
              isShorts: true
            });
          }
        }

        for (const key of Object.keys(node)) {
          parseNode(node[key]);
        }
      };

      parseNode(res);
      return results;
    } catch (error) {
      console.warn('[YouTube] Search failed:', error);
      return [];
    }
  },

  /**
   * Fetch live autocomplete search suggestions from YouTube Suggest API
   * Supports both Korean and English queries without API keys
   */
  async getSearchSuggestions(query: string): Promise<string[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];
    try {
      const url = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(trimmed)}`;
      const res = await fetch(url);
      if (!res.ok) return [];
      const data = await res.json();
      if (Array.isArray(data) && Array.isArray(data[1])) {
        return (data[1] as string[]).slice(0, 8);
      }
    } catch (e) {
      console.warn('[YouTube] Failed to fetch search suggestions:', e);
    }
    return [];
  },

  /**
   * Retrieves the video's original audio language code (e.g. 'en', 'ko', 'ja').
   * Derived from the InnerTube player response, so it works even for videos
   * without captions. Returns null on web or when metadata is unavailable.
   */
  async fetchOriginalAudioLanguage(videoId: string): Promise<string | null> {
    if (Platform.OS === 'web' || !videoId) return null;

    try {
      const player = await getPlayerResponse(videoId);
      const details = player?.videoDetails ?? {};

      // 1. 제목 또는 채널명 한글 감지 시 한국어 원본 판정 (뉴스, 한국 방송 등 AI 영어 더빙 오판단 방지)
      const title = details.title || '';
      const author = details.author || '';
      if (/[\uac00-\ud7a3]/.test(title) || /[\uac00-\ud7a3]/.test(author)) {
        return 'ko';
      }

      // 2. 순수 원본 ASR 음성 인식 자막(kind === 'asr') 언어로 추출
      const tracks = player?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
      if (Array.isArray(tracks)) {
        const asr = tracks.find((t: any) => t.kind === 'asr' || t.vssId?.startsWith('a.'));
        const asrLang = normalizeSubtitleLangCode(asr?.languageCode);
        if (asrLang) return asrLang;
      }

      // 3. InnerTube 메타데이터의 defaultAudioLanguage 조회
      const raw = details.defaultAudioLanguage || details.defaultLanguage;
      const primary = normalizeSubtitleLangCode(raw);
      if (primary) return primary;

      return null;
    } catch (e) {
      console.warn('[YouTube] Failed to fetch original audio language for', videoId, e);
      return null;
    }
  },

  /**
   * Synchronously check if stream URL is already cached and valid
   */
  getCachedStreamUrl(videoId: string): string | null {
    if (Platform.OS === 'web' || !videoId) return null;
    const cached = streamUrlCache.get(videoId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.url;
    }
    return null;
  },

  /**
   * Retrieves native HLS stream URL (index.m3u8) for direct AVPlayer playback.
   * Returns null on web, if video is ciphered/restricted, or if extraction fails.
   */
  async fetchStreamUrl(videoId: string): Promise<string | null> {
    if (Platform.OS === 'web' || !videoId) return null;

    const cached = streamUrlCache.get(videoId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.url;
    }

    try {
      const player = await getPlayerResponse(videoId);
      if (!player || player?.playabilityStatus?.status !== 'OK') {
        return null;
      }
      const hls = player?.streamingData?.hlsManifestUrl;
      if (typeof hls === 'string' && hls.startsWith('http')) {
        cacheStreamUrl(videoId, hls);
        return hls;
      }
      return null;
    } catch (e) {
      console.warn('[YouTube] Failed to fetch stream URL for', videoId, e);
      return null;
    }
  },

  /**
   * Retrieves single Progressive MP4 stream URL (audio + video muxed) if available without cipher.
   */
  async fetchProgressiveStreamUrl(videoId: string): Promise<string | null> {
    if (Platform.OS === 'web' || !videoId) return null;
    try {
      const player = await getPlayerResponse(videoId);
      if (!player || player?.playabilityStatus?.status !== 'OK') return null;
      const formats: any[] = player?.streamingData?.formats || [];
      const directFormats = formats.filter(
        (f) => typeof f?.url === 'string' && f.url.startsWith('http') && f?.mimeType?.includes('video/mp4')
      );
      if (directFormats.length > 0) {
        directFormats.sort((a, b) => (b.height || 0) - (a.height || 0));
        return directFormats[0].url;
      }
      return null;
    } catch {
      return null;
    }
  },

  /**
   * Get YouTube Subscriptions Feed URL (Avoids recommendation algorithm)
   */
  getSubscriptionsUrl(): string {
    return 'https://m.youtube.com/feed/subscriptions';
  },

  /**
   * Load captions from the local SRT cache first, then from YouTube InnerTube.
   * The parsed transcript is written back to the SRT cache for offline reuse.
   */
  async fetchSubtitles(
    videoId: string,
    forceRefresh: boolean = false,
    preferredLang?: string
  ): Promise<SubtitleResult> {
    if (!videoId) {
      return {
        hasCaptions: false,
        sentences: [],
        quality: 'none',
        source: 'none',
        error: '동영상 ID가 없습니다.'
      };
    }

    const targetLang = await getConfiguredTargetLang();

    // 0. Circuit Breaker check: do not hit network if under 429 cooldown
    if (Date.now() < circuitBreakerUntil) {
      // Local SRT cache check is still safe during circuit breaker
      try {
        const cached = await SrtManager.loadSrt(videoId);
        if (cached && cached.length > 0) {
          const sampleText = cached.slice(0, 5).map(s => s.text).join(' ');
          const detectedCachedLang = detectLanguage(sampleText);
          if (
            shouldSkipSubtitlesForTargetLang({
              sampleText,
              targetLanguageSetting: targetLang
            })
          ) {
            await SrtManager.deleteSrt(videoId);
            const meta = await SrtManager.loadMeta(videoId);
            return {
              hasCaptions: false,
              sentences: [],
              quality: 'none',
              sourceLanguage: detectedCachedLang,
              meta: meta ?? undefined,
              source: 'none',
              error: '원어와 번역 설정 언어가 동일하여 자막을 로드하지 않습니다.'
            };
          }

          let validation = validateSubtitles(cached);
          if (validation.isValid) {
            const meta = await SrtManager.loadMeta(videoId);
            // ⭐️ 캐시 무결성 검증: 메타데이터의 영상 길이와 자막 길이가 심각하게 불일치하면 오염된 캐시로 판단하여 파기
            if (meta && typeof meta.durationSeconds === 'number' && meta.durationSeconds > 20) {
              const subDur = validation.durationSeconds;
              if (subDur < meta.durationSeconds * 0.2 || subDur > meta.durationSeconds * 2.5) {
                console.warn(`[YouTubeService] Corrupted cache detected for ${videoId} (sub: ${subDur}s, meta: ${meta.durationSeconds}s). Discarding...`);
                await SrtManager.deleteSrt(videoId);
                throw new Error('Cache corrupted');
              }
            }
            if (detectedCachedLang === 'en' && !validation.hasPunctuation) {
              const { sentences: restored } = processSubtitleSentencesBySource(
                validation.sanitizedSentences,
                {
                  source: 'youtube',
                  sourceLang: detectedCachedLang,
                  existingCachedSentences: cached
                }
              );
              if (restored.length > 0) {
                validation = validateSubtitles(restored);
                await SrtManager.saveSrt(videoId, validation.sanitizedSentences);
              }
            }
            return {
              hasCaptions: true,
              sentences: validation.sanitizedSentences,
              quality: validation.quality,
              isManual: validation.quality === 'recommended',
              hasPunctuation: validation.hasPunctuation,
              sourceLanguage: detectedCachedLang,
              meta: meta ?? undefined,
              source: 'cache'
            };
          }
        }
      } catch {}

      const sample = SAMPLE_VIDEOS.find(v => v.youtubeId === videoId || v.id === videoId);
      if (sample?.sentences && sample.sentences.length > 0) {
        return {
          hasCaptions: true,
          sentences: sample.sentences,
          quality: sample.captionQuality || getSentenceQuality(sample.sentences),
          isManual: sample.isManualCaption ?? true,
          hasPunctuation: sample.hasPunctuation ?? true,
          meta: {
            title: sample.title,
            channel: sample.channel,
            durationSeconds: sample.durationSeconds,
            thumb: sample.thumb,
            fetchedAt: Date.now()
          },
          source: 'cache'
        };
      }

      const waitMin = Math.max(1, Math.ceil((circuitBreakerUntil - Date.now()) / 60000));
      return {
        hasCaptions: false,
        sentences: [],
        quality: 'none',
        source: 'none',
        error: `자막 요청 빈도 제한 보호 중 (${waitMin}분 남음). 잠시 후 다시 시도해주세요. (모바일 데이터 전환 시 즉시 가능)`
      };
    }

    // 1. Local SRT / metadata cache (forceRefresh가 아니며 preferredLang 지정이 아닐 때만 캐시 사용)
    if (!forceRefresh && !preferredLang) {
      try {
        const cached = await SrtManager.loadSrt(videoId);
        if (cached && cached.length > 0) {
          const sampleText = cached.slice(0, 5).map(s => s.text).join(' ');
          const detectedCachedLang = detectLanguage(sampleText);
          if (
            shouldSkipSubtitlesForTargetLang({
              sampleText,
              targetLanguageSetting: targetLang
            })
          ) {
            await SrtManager.deleteSrt(videoId);
            const meta = await SrtManager.loadMeta(videoId);
            return {
              hasCaptions: false,
              sentences: [],
              quality: 'none',
              sourceLanguage: detectedCachedLang,
              meta: meta ?? undefined,
              source: 'none',
              error: '원어와 번역 설정 언어가 동일하여 자막을 로드하지 않습니다.'
            };
          }

          let validation = validateSubtitles(cached);
          if (validation.isValid) {
            // ⭐️ 1자막 로딩한 자막이 영어(en)이고 구두점 없는 ASR인 경우 문장단위 파싱로직(convertToSentenceMode) 진행
            if (detectedCachedLang === 'en' && !validation.hasPunctuation) {
              const { sentences: restored } = processSubtitleSentencesBySource(
                validation.sanitizedSentences,
                {
                  source: 'youtube',
                  sourceLang: detectedCachedLang,
                  existingCachedSentences: cached
                }
              );
              if (restored.length > 0) {
                validation = validateSubtitles(restored);
                await SrtManager.saveSrt(videoId, validation.sanitizedSentences);
              }
            }

            const meta = await SrtManager.loadMeta(videoId);
            // ⭐️ 캐시 무결성 검증: 메타데이터의 영상 길이와 자막 길이가 심각하게 불일치하면 오염된 캐시로 판단하여 파기
            if (meta && typeof meta.durationSeconds === 'number' && meta.durationSeconds > 20) {
              const subDur = validation.durationSeconds;
              if (subDur < meta.durationSeconds * 0.2 || subDur > meta.durationSeconds * 2.5) {
                console.warn(`[YouTubeService] Corrupted cache detected for ${videoId} (sub: ${subDur}s, meta: ${meta.durationSeconds}s). Discarding...`);
                await SrtManager.deleteSrt(videoId);
                throw new Error('Cache corrupted');
              }
            }
            return {
              hasCaptions: true,
              sentences: validation.sanitizedSentences,
              quality: validation.quality,
              isManual: validation.quality === 'recommended',
              hasPunctuation: validation.hasPunctuation,
              sourceLanguage: detectedCachedLang,
              meta: meta ?? undefined,
              source: 'cache'
            };
          } else {
            console.warn('[YouTube] Cached SRT was invalid, re-fetching:', validation.issues);
          }
        }
      } catch (error) {
        console.warn('[YouTube] SRT cache read failed:', error);
      }
    }

    // 2. Preset curated video catalog check (기본 피드 영상의 즉시 자막 로드 보장)
    const sample = SAMPLE_VIDEOS.find(v => v.youtubeId === videoId || v.id === videoId);
    if (sample) {
      if (sample.sentences && sample.sentences.length > 0) {
        return {
          hasCaptions: true,
          sentences: sample.sentences,
          quality: sample.captionQuality || getSentenceQuality(sample.sentences),
          isManual: sample.isManualCaption ?? true,
          hasPunctuation: sample.hasPunctuation ?? true,
          meta: {
            title: sample.title,
            channel: sample.channel,
            durationSeconds: sample.durationSeconds,
            thumb: sample.thumb,
            fetchedAt: Date.now()
          },
          source: 'cache'
        };
      } else if (sample.captionQuality === 'none') {
        return {
          hasCaptions: false,
          sentences: [],
          quality: 'none',
          isManual: false,
          hasPunctuation: false,
          meta: {
            title: sample.title,
            channel: sample.channel,
            durationSeconds: sample.durationSeconds,
            thumb: sample.thumb,
            fetchedAt: Date.now()
          },
          source: 'none',
          error: '자막이 없는 영상입니다.'
        };
      }
    }

    // In-flight deduplication check: if another request for this videoId is in flight, reuse it
    if (!forceRefresh && !preferredLang) {
      const inFlight = inFlightSubtitleRequests.get(videoId);
      if (inFlight) return inFlight;
    }

    const fetchPromise = (async (): Promise<SubtitleResult> => {
      // 3. On-device InnerTube transcript (native only).
      const innerTube = await fetchViaInnerTube(videoId, targetLang, preferredLang);
      if (innerTube) {
        if (innerTube.meta) {
          await SrtManager.saveMeta(videoId, innerTube.meta);
        }

        if (innerTube.sentences.length > 0) {
          const validation = validateSubtitles(innerTube.sentences, innerTube.meta?.durationSeconds);
          if (validation.isValid) {
            await SrtManager.saveSrt(videoId, validation.sanitizedSentences);
            return {
              hasCaptions: true,
              sentences: validation.sanitizedSentences,
              quality: validation.quality,
              sourceLanguage: innerTube.sourceLanguage,
              isManual: innerTube.isManual,
              availableTracks: innerTube.availableTracks,
              meta: innerTube.meta,
              source: 'innertube'
            };
          }
        }

        return {
          hasCaptions: false,
          sentences: [],
          quality: 'none',
          sourceLanguage: innerTube.sourceLanguage,
          availableTracks: innerTube.availableTracks,
          meta: innerTube.meta,
          source: 'innertube',
          error: innerTube.error || '원어 자막이 없는 영상입니다.'
        };
      }

      return {
        hasCaptions: false,
        sentences: [],
        quality: 'none',
        source: 'none',
        error: '자막을 불러오지 못했습니다. (자막 없음 또는 일시적 오류)'
      };
    })();

    inFlightSubtitleRequests.set(videoId, fetchPromise);
    try {
      return await fetchPromise;
    } finally {
      inFlightSubtitleRequests.delete(videoId);
    }
  },

  resetSubtitleRateLimit(): void {
    resetSubtitleRateLimit();
  }
};
