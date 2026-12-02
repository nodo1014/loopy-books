import { Platform } from 'react-native';
import {
  getTranslationStatusAsync,
  prepareTranslationPackAsync,
  translateOnDeviceAsync,
  type OnDeviceTranslationStatus,
} from '../../modules/speater-vad/src';
import { getCachedTitleTranslations, saveCachedTitleTranslations } from '../db/storage';
import { getLearnerLanguageOption } from '../i18n/languages';
import { needsTranslation } from '../utils/language';
import { WORKER_BASE_URL } from './curatedService';

export type { OnDeviceTranslationStatus };

export async function getOnDeviceTranslationStatus(
  sourceLang: string | null,
  targetLang: string,
  sampleText?: string | null
): Promise<OnDeviceTranslationStatus> {
  return getTranslationStatusAsync(sourceLang, targetLang, sampleText ?? null);
}

export async function prepareOnDeviceTranslationPack(
  sourceLang: string,
  targetLang: string
): Promise<OnDeviceTranslationStatus> {
  return prepareTranslationPackAsync(sourceLang, targetLang);
}

export async function translateParagraphsOnDevice(
  paragraphs: string[],
  sourceLang: string | null,
  targetLang: string,
  allowDownloadPrompt = false
): Promise<string[]> {
  if (paragraphs.length === 0) return [];
  return translateOnDeviceAsync(paragraphs, sourceLang, targetLang, allowDownloadPrompt);
}

function extractGoogleTranslatedText(data: unknown): string {
  if (!Array.isArray(data) || data.length === 0) return '';
  const first = data[0];
  // 1) translate_a/single?client=gtx: Array<[translated, original, ...]>
  if (Array.isArray(first) && Array.isArray(first[0])) {
    return first
      .map((part) => (Array.isArray(part) && typeof part[0] === 'string' ? part[0] : ''))
      .join('');
  }
  // 2) translate_a/t?client=dict-chrome-ex (sl=auto): Array<[translated, detectedLang]>
  if (Array.isArray(first) && typeof first[0] === 'string') {
    return data
      .map((entry) => (Array.isArray(entry) && typeof entry[0] === 'string' ? entry[0] : ''))
      .join('');
  }
  // 3) translate_a/t?client=dict-chrome-ex (explicit sl): string[]
  if (typeof first === 'string') {
    return data.filter((item): item is string => typeof item === 'string').join('');
  }
  return '';
}

export async function translateChunkWithGoogle(text: string, targetLang = 'ko'): Promise<string> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);
  const tl = encodeURIComponent(targetLang || 'ko');
  const q = encodeURIComponent(text);
  const dictChromeUrl = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=${tl}&q=${q}`;
  const gtxUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${tl}&dt=t&q=${q}`;
  const isWeb = Platform.OS === 'web' && typeof window !== 'undefined';

  // clients5.google.com natively sends Access-Control-Allow-Origin: *, avoiding
  // shared Cloudflare edge proxy HTTP 429 rate-limits on translate.googleapis.com.
  const candidates = isWeb
    ? [
        dictChromeUrl,
        `/api/proxy/json?url=${encodeURIComponent(dictChromeUrl)}`,
        `/api/proxy/json?url=${encodeURIComponent(gtxUrl)}`,
      ]
    : [dictChromeUrl, gtxUrl];

  try {
    let lastError: unknown;
    for (const url of candidates) {
      if (controller.signal.aborted) break;
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const data = (await response.json()) as unknown;
        const translated = extractGoogleTranslatedText(data);
        if (translated) return translated;
        throw new Error('Empty translation response');
      } catch (err) {
        lastError = err;
        if (controller.signal.aborted) throw err;
      }
    }
    throw lastError ?? new Error('Google translation failed');
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Translate cleaned script paragraphs to the learner's target language in bounded batches.
 * Skips paragraphs already in the target language, and uses Worker /translate when
 * configured, otherwise Google Translate GTX.
 */
export async function translateTranscriptParagraphs(
  paragraphs: string[],
  targetLang = 'ko',
  sourceLangHint?: string
): Promise<string[]> {
  if (paragraphs.length === 0) return [];
  const tl = (targetLang || 'ko').trim() || 'ko';

  const translatableIndices: number[] = [];
  for (let i = 0; i < paragraphs.length; i += 1) {
    if (needsTranslation(paragraphs[i], tl, sourceLangHint, true)) {
      translatableIndices.push(i);
    }
  }
  if (translatableIndices.length === 0) {
    return [...paragraphs];
  }

  const targetParagraphs = translatableIndices.map((idx) => paragraphs[idx]);
  let translatedSubset: string[] | null = null;

  if (WORKER_BASE_URL) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(`${WORKER_BASE_URL}/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paragraphs: targetParagraphs,
          targetLang: tl,
          targetLangName: getLearnerLanguageOption(tl).promptName,
        }),
        signal: controller.signal,
      });
      if (response.ok) {
        const data = (await response.json()) as { translated?: unknown[] };
        if (Array.isArray(data?.translated) && data.translated.length > 0) {
          translatedSubset = data.translated.map((item) => String(item).trim()).filter(Boolean);
        }
      }
    } catch {
      // Fall back to public translator
    } finally {
      clearTimeout(timeoutId);
    }
  }

  if (!translatedSubset) {
    const MAX_CHUNK_CHARS = 1200;
    const MAX_ENCODED_CHARS = 3200;
    const SEP = '\n\n§§\n\n';
    const chunks: string[][] = [];
    let current: string[] = [];
    let charCount = 0;
    let encodedCount = 0;

    for (const p of targetParagraphs) {
      const pEncoded = encodeURIComponent(p).length;
      const sepEncoded = encodeURIComponent(SEP).length;
      const nextLen = current.length === 0 ? p.length : charCount + p.length + SEP.length;
      const nextEncoded =
        current.length === 0 ? pEncoded : encodedCount + pEncoded + sepEncoded;
      if (
        current.length > 0 &&
        (nextLen > MAX_CHUNK_CHARS || nextEncoded > MAX_ENCODED_CHARS)
      ) {
        chunks.push(current);
        current = [p];
        charCount = p.length;
        encodedCount = pEncoded;
      } else {
        current.push(p);
        charCount = nextLen;
        encodedCount = nextEncoded;
      }
    }
    if (current.length > 0) chunks.push(current);

    const output: string[] = [];
    for (const group of chunks) {
      const rawTranslated = await translateChunkWithGoogle(group.join(SEP), tl);
      const parts = rawTranslated.split(/\s*§§\s*/).map((s) => s.trim()).filter(Boolean);
      if (parts.length > 0) output.push(...parts);
      else output.push(rawTranslated.trim());
    }
    translatedSubset = output;
  }

  if (translatableIndices.length === paragraphs.length) {
    return translatedSubset;
  }

  const merged = [...paragraphs];
  if (translatedSubset.length === translatableIndices.length) {
    for (let i = 0; i < translatableIndices.length; i += 1) {
      merged[translatableIndices[i]] = translatedSubset[i] || paragraphs[translatableIndices[i]];
    }
  } else {
    for (let i = 0; i < Math.min(translatableIndices.length, translatedSubset.length); i += 1) {
      merged[translatableIndices[i]] = translatedSubset[i] || paragraphs[translatableIndices[i]];
    }
  }
  return merged;
}

const titleTranslationMemCache = new Map<string, string>();

/**
 * Translate podcast/episode titles to the learner's target language with index-locked batch
 * markers and two-tier (memory + SQLite) persistent caching.
 */
export async function translateTitles(
  texts: string[],
  targetLang = 'ko',
  sourceLangHint?: string
): Promise<Map<string, string>> {
  const tl = (targetLang || 'ko').trim() || 'ko';
  const result = new Map<string, string>();
  const targets = Array.from(
    new Set(
      texts
        .map((t) => t.replace(/\s+/g, ' ').trim())
        .filter((t) => needsTranslation(t, tl, sourceLangHint))
    )
  );
  if (targets.length === 0) return result;

  const missing: string[] = [];
  for (const t of targets) {
    const mem = titleTranslationMemCache.get(`${tl}::${t}`);
    if (mem) {
      result.set(t, mem);
    } else {
      missing.push(t);
    }
  }

  if (missing.length > 0) {
    const dbHits = getCachedTitleTranslations(missing, tl);
    const stillMissing: string[] = [];
    for (const t of missing) {
      const hit = dbHits.get(t);
      if (hit) {
        titleTranslationMemCache.set(`${tl}::${t}`, hit);
        result.set(t, hit);
      } else {
        stillMissing.push(t);
      }
    }

    if (stillMissing.length > 0) {
      const toPersist: Array<[string, string]> = [];
      const BATCH_SIZE = 12;

      for (let i = 0; i < stillMissing.length; i += BATCH_SIZE) {
        const group = stillMissing.slice(i, i + BATCH_SIZE);
        try {
          const numbered = group.map((line, idx) => `[[${idx}]] ${line}`).join('\n');
          const translatedRaw = await translateChunkWithGoogle(numbered, tl);
          const markerRegex = /\[\s*\[\s*(\d+)\s*\]\s*\]\s*([\s\S]*?)(?=\[\s*\[\s*\d+\s*\]\s*\]|$)/g;
          const mappedIndices = new Set<number>();
          let match: RegExpExecArray | null;
          while ((match = markerRegex.exec(translatedRaw)) !== null) {
            const idx = Number(match[1]);
            const val = match[2].replace(/\s+/g, ' ').trim();
            if (idx >= 0 && idx < group.length && val) {
              const src = group[idx];
              titleTranslationMemCache.set(`${tl}::${src}`, val);
              result.set(src, val);
              toPersist.push([src, val]);
              mappedIndices.add(idx);
            }
          }

          // Fallback solo translation for any item whose marker was altered
          if (mappedIndices.size < group.length) {
            for (let idx = 0; idx < group.length; idx += 1) {
              if (mappedIndices.has(idx)) continue;
              const src = group[idx];
              try {
                const single = (await translateChunkWithGoogle(src, tl)).replace(/\s+/g, ' ').trim();
                if (single) {
                  titleTranslationMemCache.set(`${tl}::${src}`, single);
                  result.set(src, single);
                  toPersist.push([src, single]);
                }
              } catch {
                // Keep original title cleanly on failure
              }
            }
          }
        } catch {
          // Graceful degradation: original titles remain visible
        }
      }

      if (toPersist.length > 0) {
        saveCachedTitleTranslations(toPersist, tl);
      }
    }
  }

  return result;
}

export async function translateTitlesToKorean(texts: string[]): Promise<Map<string, string>> {
  return translateTitles(texts, 'ko');
}
