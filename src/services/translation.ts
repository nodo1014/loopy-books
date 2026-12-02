import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Sentence, TargetLanguage } from '../types';
import { SrtManager } from '../core/srtManager';
import { isTranslatableSentence } from '../core/subtitleValidator';

type TranslateModule = typeof import('@bsky.app/expo-translate-text');

let moduleCache: TranslateModule | null | undefined;

/**
 * 환경설정의 번역 언어 설정을 기반으로 실제 번역 대상 언어 코드('ko' | 'en' | 'ja')를 반환합니다.
 */
export function resolveTargetLanguage(setting: TargetLanguage = 'ko', sourceLang?: string): 'ko' | 'en' | 'ja' {
  if (setting && setting !== 'system') return setting;
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase();
    if (locale.startsWith('ko')) return 'ko';
    if (locale.startsWith('ja')) return 'ja';
    if (locale.startsWith('en')) {
      return (sourceLang && sourceLang.toLowerCase().startsWith('en')) ? 'ko' : 'en';
    }
  } catch {}
  return 'ko';
}

/**
 * 텍스트 샘플의 유니코드 문자셋을 기반으로 언어('ko' | 'ja' | 'en')를 판별합니다.
 */
export function detectLanguage(text: string): 'ko' | 'ja' | 'en' {
  if (!text) return 'en';
  if (/[\uAC00-\uD7AF\u1100-\u11FF]/.test(text)) return 'ko';
  if (/[\u3040-\u309F\u30A0-\u30FF]/.test(text)) return 'ja';
  return 'en';
}

/**
 * 웹페이지 인라인 번역 언어 규칙 (시스템 설정값 연동):
 * - 한국어가 아닌 경우 -> 한국어('ko') (시스템 번역 설정값)로 자동 번역
 * - 한국어인 경우 -> 영어('en')로 번역
 */
export function resolveInlineTargetLanguage(sampleText: string, targetLanguageSetting: TargetLanguage = 'system'): 'ko' | 'en' | 'ja' {
  const detected = detectLanguage(sampleText);
  const preferred = resolveTargetLanguage(targetLanguageSetting, detected);

  // 한국어가 아닌 외국어인 경우 -> 시스템 설정 언어(기본 한국어 'ko')로 번역
  if (detected !== 'ko') {
    return preferred === 'en' ? 'en' : preferred === 'ja' ? 'ja' : 'ko';
  }

  // 한국어인 경우 -> 영어('en')로 번역
  return preferred === 'ko' ? 'en' : preferred;
}

function getTranslateModule(): TranslateModule | null {
  if (moduleCache !== undefined) return moduleCache;

  try {
    const nativeModule = requireOptionalNativeModule('ExpoTranslateText');
    if (!nativeModule) {
      moduleCache = null;
      return null;
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    moduleCache = require('@bsky.app/expo-translate-text') as TranslateModule;
  } catch (error) {
    console.warn('[Translation] Native translation module unavailable, using web fallback:', error);
    moduleCache = null;
  }

  return moduleCache;
}

/** Run Apple/MLKit on-device translation as fallback when Google web translation is unavailable. */
async function translateOnDeviceFallback(
  module: TranslateModule,
  input: string[],
  targetLang: string,
  sourceLangCode?: string
): Promise<string[]> {
  const detectedSource = sourceLangCode || detectLanguage(input.join(' '));
  const runTranslate = module.onTranslateTask || (module as any).translateTask;
  const result = await runTranslate({
    input: input.length === 1 && sourceLangCode === 'auto' ? input[0] : input,
    sourceLangCode: detectedSource || 'en',
    targetLangCode: targetLang,
    requiresWifi: false,
    requireCharging: false,
  });

  const rawTranslated = Array.isArray(result?.translatedTexts)
    ? result.translatedTexts
    : result?.translatedTexts
      ? [result.translatedTexts as string]
      : [];

  if (!rawTranslated.some((t) => typeof t === 'string' && t.trim().length > 0)) {
    throw new Error('Empty on-device translation result');
  }
  return rawTranslated;
}

const SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';

let lastErrorWasTimeout = false;

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs: number = 6000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers = {
    'User-Agent': SAFARI_UA,
    'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7',
    ...(options.headers || {})
  };
  try {
    const res = await fetch(url, { ...options, headers, signal: controller.signal });
    lastErrorWasTimeout = false;
    return res;
  } catch (err: any) {
    if (err?.name === 'AbortError' || err?.message?.toLowerCase().includes('timeout') || err?.message?.toLowerCase().includes('abort')) {
      lastErrorWasTimeout = true;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTranslateJson(url: string, options: RequestInit = {}, timeoutMs: number = 6000): Promise<any> {
  try {
    const res = await fetchWithTimeout(url, options, timeoutMs);
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

async function translateWebBatch(texts: string[], targetLang: string = 'ko'): Promise<string[]> {
  if (texts.length === 0) return [];
  const combined = texts.map((t, i) => `§§${i}§§ ${t.trim()}`).join('\n');

  const extractResults = (rawText: string): string[] => {
    const results: string[] = [];
    for (let i = 0; i < texts.length; i++) {
      const regex = new RegExp(`(?:§§|§\\s*§)\\s*${i}\\s*(?:§§|§\\s*§)[:.]?\\s*([\\s\\S]*?)(?=(?:§§|§\\s*§)\\s*\\d+\\s*(?:§§|§\\s*§)|$)`);
      const match = rawText.match(regex);
      results.push(match ? match[1].trim() : '');
    }
    return results;
  };

  const tryParse = (data: any): string[] | null => {
    if (!data) return null;
    const raw = Array.isArray(data) ? (typeof data[0] === 'string' ? data[0] : (data[0]?.[0] || '')) : '';
    if (!raw) return null;
    const res = extractResults(raw);
    return res.some(r => r.length > 0) ? res : null;
  };

  const encodedBody = `q=${encodeURIComponent(combined)}`;
  const formHeaders = { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' };

  // 1순위: Chrome Extension POST (URL 길이 제한 및 인코딩 잘림 방지)
  const extPost = await fetchTranslateJson(
    `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=${targetLang}`,
    { method: 'POST', headers: formHeaders, body: encodedBody },
    6000
  );
  const extPostRes = tryParse(extPost);
  if (extPostRes) return extPostRes;

  // 2순위: GTX POST
  const gtxPost = await fetchTranslateJson(
    `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t`,
    { method: 'POST', headers: formHeaders, body: encodedBody },
    6000
  );
  if (gtxPost && Array.isArray(gtxPost[0])) {
    const full = gtxPost[0].map((item: any) => item?.[0] || '').join('');
    const res = extractResults(full);
    if (res.some(r => r.length > 0)) return res;
  }

  // 3순위: Chrome Extension GET fallback
  const extGet = await fetchTranslateJson(
    `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=${targetLang}&q=${encodeURIComponent(combined)}`,
    {},
    5000
  );
  const extGetRes = tryParse(extGet);
  if (extGetRes) return extGetRes;

  // 4순위: 개별 문장 병렬 번역 fallback
  try {
    const individualResults: string[] = await Promise.all(
      texts.map(async (t) => {
        if (!t.trim()) return '';
        const d = await fetchTranslateJson(
          `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=${targetLang}&q=${encodeURIComponent(t.trim())}`,
          {},
          3500
        );
        return Array.isArray(d) ? (typeof d[0] === 'string' ? d[0] : (d[0]?.[0] || '')) : '';
      })
    );
    if (individualResults.some(r => r.length > 0)) return individualResults;
  } catch (e) {
    console.warn('[Translation] Individual sentence fallback failed:', e);
  }

  return [];
}

const activeJobsByVideo = new Map<string, number>();
let globalJobSequence = 0;

export interface TranslationStatus {
  isTranslating: boolean;
  translated: number;
  total: number;
  percent: number;
  engine?: 'on-device' | 'google';
  isStalled?: boolean;
  error?: string;
  errorCode?: 'ERR_TIMEOUT' | string;
  missingCount?: number;
}

export const TranslationService = {
  cancelTranslation(videoId?: string): void {
    if (videoId) {
      activeJobsByVideo.set(videoId, ++globalJobSequence);
    } else {
      activeJobsByVideo.clear();
      globalJobSequence++;
    }
  },

  isAvailable(): boolean {
    return true;
  },

  /**
   * Translate a batch of text items on-device (Apple Translation / Android ML Kit)
   * or via Google web fallback, chunked safely into batches of 15.
   */
  async translateBatch(texts: string[], targetLang: string = 'ko'): Promise<string[]> {
    if (!texts || texts.length === 0) return [];

    const module = getTranslateModule();
    let isNativeSupported = false;
    try {
      isNativeSupported = Platform.OS !== 'web' && !!module && module.isTranslationSupported();
    } catch {
      isNativeSupported = false;
    }

    const CHUNK_SIZE = 18;
    const allResults: string[] = [];

    for (let i = 0; i < texts.length; i += CHUNK_SIZE) {
      const chunk = texts.slice(i, i + CHUNK_SIZE);
      let chunkTranslated: string[] = [];

      // 1순위: Google 웹 번역 우선 사용 (품질 우선)
      try {
        const webResult = await translateWebBatch(chunk, targetLang);
        if (webResult && webResult.length === chunk.length && webResult.some(t => typeof t === 'string' && t.trim().length > 0)) {
          chunkTranslated = webResult.map((t, idx) => (t && t.trim() ? t.trim() : chunk[idx]));
        }
      } catch (webErr) {
        console.warn('[Translation] Web translateBatch failed, trying native fallback:', webErr);
      }

      // 2순위: 웹 번역 실패 시 Apple 온디바이스 폴백
      if (chunkTranslated.length !== chunk.length && isNativeSupported && module) {
        try {
          const rawTranslated = await translateOnDeviceFallback(module, chunk, targetLang);
          if (rawTranslated.length === chunk.length) {
            chunkTranslated = rawTranslated.map((t, idx) => (typeof t === 'string' && t.trim() ? t.trim() : chunk[idx]));
          }
        } catch (nativeErr) {
          console.warn('[Translation] Native translateBatch fallback failed:', nativeErr);
          isNativeSupported = false;
        }
      }

      // 만약 둘 다 실패하면 원문 유지
      if (chunkTranslated.length !== chunk.length) {
        chunkTranslated = [...chunk];
      }

      allResults.push(...chunkTranslated);
    }

    return allResults;
  },

  /**
   * Translate a single short text (for example a dictionary definition or residual cue).
   */
  async translateText(text: string, targetLang: string = 'ko'): Promise<string | null> {
    if (!text.trim()) return null;

    // 1순위: Google 웹 번역
    try {
      const data = await fetchTranslateJson(
        `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t&q=${encodeURIComponent(text)}`,
        {},
        4000
      );
      const translated = Array.isArray(data?.[0]) ? data[0].map((item: any) => item?.[0] || '').join('') : '';
      if (translated.trim()) {
        return translated.trim();
      }
    } catch (webErr) {
      console.warn('[Translation] Web text translation failed, trying native fallback:', webErr);
    }

    // 2순위: 웹 번역 실패 시 Apple 온디바이스 폴백
    const module = getTranslateModule();
    if (module) {
      try {
        if (module.isTranslationSupported()) {
          const [translated] = await translateOnDeviceFallback(module, [text], targetLang, 'auto');
          if (typeof translated === 'string' && translated.trim()) {
            return translated.trim();
          }
        }
      } catch (error) {
        console.warn('[Translation] Native text translation fallback failed:', error);
      }
    }

    return null;
  },

  /**
   * Translate missing sentence translations on-device (iOS) or via web fallback,
   * streaming partial progress to the UI and persisting to local SRT storage.
   */
  async translateSentences(
    videoId: string,
    sentences: Sentence[],
    targetLang: string = 'ko',
    onProgress?: (sentences: Sentence[]) => void,
    activeSentenceIndex: number = 0,
    onStatusChange?: (status: TranslationStatus) => void,
    forceReset: boolean = false,
    windowRange?: { start: number; end: number }
  ): Promise<Sentence[]> {
    if (!sentences || sentences.length === 0) return sentences;

    const jobId = ++globalJobSequence;
    activeJobsByVideo.set(videoId, jobId);
    const isCancelled = () => activeJobsByVideo.get(videoId) !== jobId;

    const module = getTranslateModule();
    let isNativeSupported = false;
    try {
      isNativeSupported = Platform.OS !== 'web' && !!module && module.isTranslationSupported();
    } catch {
      isNativeSupported = false;
    }

    let currentEngine: 'on-device' | 'google' = 'google';

    // ⭐️ 비음성/음악/특수기호 등 번역이 불필요한 문장은 원문(또는 '♪')으로 자동 보정하여 199/200 잔류 방지
    const updated = sentences.map(sentence => {
      const isTranslatable = isTranslatableSentence(sentence);
      let ko = forceReset ? undefined : sentence.ko;
      if (!isTranslatable && (!ko || !ko.trim())) {
        ko = sentence.text?.trim() || '♪';
      }
      return { ...sentence, ko };
    });

    const pendingIndices = updated
      .map((sentence, index) => ({ sentence, index }))
      .filter(({ sentence, index }) => {
        if (windowRange && (index < windowRange.start || index >= windowRange.end)) return false;
        if (!isTranslatableSentence(sentence)) return false;
        return !sentence.ko || !sentence.ko.trim() || sentence.ko.includes('동기화된 문장 단위 학습 구간');
      })
      .map(({ index }) => index);

    if (pendingIndices.length === 0) {
      const alreadyTranslated = updated.filter(s => s.ko && s.ko.trim()).length;
      onStatusChange?.({
        isTranslating: false,
        translated: alreadyTranslated,
        total: sentences.length,
        percent: 100,
        engine: currentEngine,
        isStalled: false
      });
      onProgress?.(updated);
      return updated;
    }

    const initialTranslated = updated.filter(s => s.ko && s.ko.trim()).length;
    onStatusChange?.({
      isTranslating: true,
      translated: initialTranslated,
      total: sentences.length,
      percent: Math.min(100, Math.round((initialTranslated / sentences.length) * 100)),
      engine: currentEngine
    });

    // ⭐️ 스마트 재생 우선순위 정렬: 현재 재생 중인 위치(activeSentenceIndex)부터 즉시 번역
    if (activeSentenceIndex >= 0 && pendingIndices.length > 0) {
      pendingIndices.sort((a, b) => {
        const scoreA = a >= activeSentenceIndex ? a - activeSentenceIndex : (a - activeSentenceIndex) + sentences.length * 2;
        const scoreB = b >= activeSentenceIndex ? b - activeSentenceIndex : (b - activeSentenceIndex) + sentences.length * 2;
        return scoreA - scoreB;
      });
    } else {
      pendingIndices.sort((a, b) => a - b);
    }

    const BATCH_SIZE = 18;
    let batchCount = 0;
    let consecutiveFailures = 0;

    for (let start = 0; start < pendingIndices.length; start += BATCH_SIZE) {
      if (isCancelled()) break;

      const batchIndices = pendingIndices.slice(start, start + BATCH_SIZE);
      const input = batchIndices.map(index => updated[index].text);

      let translatedTexts: string[] = [];
      let batchSuccess = false;
      const MAX_BATCH_RETRIES = 2;

      for (let attempt = 0; attempt <= MAX_BATCH_RETRIES; attempt++) {
        if (isCancelled()) break;

        try {
          // 1순위: Google 웹 번역 우선 시도
          try {
            currentEngine = 'google';
            if (batchCount > 0 || attempt > 0) {
              await new Promise(resolve => setTimeout(resolve, attempt > 0 ? 800 * attempt : 250));
            }
            translatedTexts = await translateWebBatch(input, targetLang);
            if (!translatedTexts.some(t => typeof t === 'string' && t.trim().length > 0)) {
              throw new Error('Empty Google web translation result');
            }
          } catch (webErr) {
            // 2순위: Google 웹 번역 실패 시 Apple 온디바이스 폴백
            if (isNativeSupported && module) {
              console.warn('[Translation] Google web failed, falling back to native:', webErr);
              try {
                translatedTexts = await translateOnDeviceFallback(module, input, targetLang);
                currentEngine = 'on-device';
              } catch (nativeErr) {
                console.warn('[Translation] Native fallback failed:', nativeErr);
                isNativeSupported = false;
                throw webErr;
              }
            } else {
              throw webErr;
            }
          }

          if (translatedTexts && translatedTexts.some(t => typeof t === 'string' && t.trim().length > 0)) {
            batchSuccess = true;
            break;
          }
        } catch (batchErr) {
          console.warn(`[Translation] Batch attempt ${attempt + 1} at ${start} failed:`, batchErr);
          if (attempt < MAX_BATCH_RETRIES) {
            await new Promise(resolve => setTimeout(resolve, 600 * (attempt + 1)));
          }
        }
      }

      if (isCancelled()) break;

      let batchSuccessCount = 0;
      if (batchSuccess) {
        batchIndices.forEach((sentenceIndex, batchIndex) => {
          const translated = translatedTexts[batchIndex];
          if (typeof translated === 'string' && translated.trim()) {
            updated[sentenceIndex].ko = translated.trim();
            batchSuccessCount++;
          }
        });
      }

      if (batchSuccessCount > 0) {
        consecutiveFailures = 0;
      } else {
        consecutiveFailures++;
        if (consecutiveFailures >= 4) {
          console.warn('[Translation] 4 consecutive batch failures, pausing background translation.');
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 800));
      }

      batchCount++;

      const isEarly = batchCount <= 2;
      const isThrottled = batchCount % 4 === 0;
      const isFinished = start + BATCH_SIZE >= pendingIndices.length;

      if (isEarly || isThrottled || isFinished) {
        onProgress?.(updated.map(sentence => ({ ...sentence })));
      }

      const currentTranslated = updated.filter(s => s.ko && s.ko.trim()).length;
      const isStalledBatch = consecutiveFailures >= 4 && !isFinished;
      onStatusChange?.({
        isTranslating: !isFinished && consecutiveFailures < 4,
        translated: currentTranslated,
        total: sentences.length,
        percent: Math.min(100, Math.round((currentTranslated / sentences.length) * 100)),
        engine: currentEngine,
        isStalled: isStalledBatch,
        errorCode: isStalledBatch && lastErrorWasTimeout ? 'ERR_TIMEOUT' : undefined,
        missingCount: sentences.length - currentTranslated
      });

      if (batchCount % 8 === 0 || isFinished) {
        await SrtManager.saveSrt(videoId, updated);
      }
      await new Promise(resolve => setTimeout(resolve, 50));
    }

    // ⭐️ 후처리: 배치 구분자 누락 등으로 1~5개만 남은 경우 단독 번역 fallback 수행 (199/200 방지)
    if (!isCancelled() && consecutiveFailures < 4) {
      const remainingMissing = pendingIndices.filter(
        idx => !updated[idx].ko || !updated[idx].ko!.trim()
      );
      if (remainingMissing.length > 0 && remainingMissing.length <= 5) {
        for (const idx of remainingMissing) {
          if (isCancelled()) break;
          const text = updated[idx].text;
          if (isTranslatableSentence(updated[idx])) {
            try {
              const single = await TranslationService.translateText(text, targetLang);
              updated[idx].ko = single?.trim() || text.trim();
            } catch {
              updated[idx].ko = text.trim();
            }
          } else {
            updated[idx].ko = text.trim() || '♪';
          }
        }
      }
    }

    if (!isCancelled()) {
      const finalTranslated = updated.filter(s => s.ko && s.ko.trim()).length;
      const missingCount = sentences.length - finalTranslated;
      const isPracticallyComplete =
        missingCount === 0 ||
        (sentences.length >= 30 && missingCount <= 1) ||
        (sentences.length > 0 && finalTranslated / sentences.length >= 0.98);

      // 사실상 완료된 경우 잔여 미번역 문장(공백/특수문자 등)도 원문으로 깔끔히 채워 100% 보장
      if (isPracticallyComplete && !windowRange) {
        updated.forEach(s => {
          if (!s.ko || !s.ko.trim()) s.ko = s.text.trim() || '♪';
        });
      }

      await SrtManager.saveSrt(videoId, updated);

      const resolvedTranslated = updated.filter(s => s.ko && s.ko.trim()).length;
      const resolvedMissing = sentences.length - resolvedTranslated;
      const isFinished = windowRange
        ? pendingIndices.every(index => updated[index].ko && updated[index].ko!.trim())
        : isPracticallyComplete || resolvedMissing === 0;
      const isStalled = !isFinished && consecutiveFailures >= 4;

      onStatusChange?.({
        isTranslating: false,
        translated: isFinished ? sentences.length : resolvedTranslated,
        total: sentences.length,
        percent: isFinished ? 100 : Math.min(100, Math.round((resolvedTranslated / sentences.length) * 100)),
        engine: currentEngine,
        isStalled,
        errorCode: isStalled && lastErrorWasTimeout ? 'ERR_TIMEOUT' : undefined,
        missingCount: isFinished ? 0 : resolvedMissing,
        error: isStalled ? `번역 중단됨 (${resolvedMissing}문장 미완료)` : undefined
      });
    }
    return updated;
  },

  async resumeTranslation(
    videoId: string,
    sentences: Sentence[],
    targetLang: string = 'ko',
    onProgress?: (sentences: Sentence[]) => void,
    onStatusChange?: (status: TranslationStatus) => void
  ): Promise<Sentence[]> {
    return this.translateSentences(videoId, sentences, targetLang, onProgress, 0, onStatusChange, false);
  }
};
