import { Sentence, TargetLanguage } from '../types';
import { convertToSentenceMode } from './sentenceSplitter';
import { mergeDualSrtSentences } from './srtManager';
import { detectLanguage, resolveTargetLanguage } from '../services/translation';

export type SubtitleSourceType = 'youtube' | 'local';

export interface ShouldSkipSubtitlesParams {
  origLang?: string | null;
  sampleText?: string;
  targetLanguageSetting?: TargetLanguage;
}

export interface ProcessSubtitleSentencesOptions {
  source: SubtitleSourceType;
  sourceLang?: string | null;
  alreadySentenceSegmented?: boolean;
  existingCachedSentences?: Sentence[] | null;
}

export interface ProcessedSubtitleResult {
  sentences: Sentence[];
  sourceLanguage: string;
}

/**
 * Normalizes raw subtitle/audio language codes into primary ISO 639-1 codes.
 * Strips YouTube ASR prefixes (`a.en` -> `en`, `.en` -> `en`), lowercases,
 * and extracts the primary subtag (`en-US` -> `en`, `ko_KR` -> `ko`).
 */
export function normalizeSubtitleLangCode(lang?: string | null): string | undefined {
  if (!lang || typeof lang !== 'string') return undefined;
  const cleaned = lang
    .trim()
    .toLowerCase()
    .replace(/^a\./, '')
    .replace(/^\./, '');
  if (!cleaned) return undefined;
  const primary = cleaned.split(/[-_]/)[0]?.trim();
  return primary || undefined;
}

/**
 * Determines whether subtitle loading should be skipped because the video/subtitle's
 * original language is identical to the user's configured 2nd subtitle (target translation) language.
 */
export function shouldSkipSubtitlesForTargetLang(params: ShouldSkipSubtitlesParams): boolean {
  const normalizedOrig = normalizeSubtitleLangCode(params.origLang);
  const sample = params.sampleText?.trim();
  const detected = sample ? detectLanguage(sample) : undefined;
  const effectiveSourceLang = normalizedOrig || detected;
  const targetLang = resolveTargetLanguage(params.targetLanguageSetting, effectiveSourceLang);

  if (normalizedOrig && normalizedOrig === targetLang) {
    return true;
  }

  if (detected && detected === targetLang) {
    return true;
  }

  return false;
}

/**
 * Single Source of Truth (SSOT) post-processor for subtitle sentences by source:
 * - Rule 1 (YouTube vs Local):
 *   - `source === 'youtube'` + English (`sourceLanguage === 'en'`) + `!alreadySentenceSegmented`:
 *     runs `convertToSentenceMode` so YouTube English cues are segmented into natural sentences.
 *   - `source === 'local'`:
 *     NEVER runs `convertToSentenceMode`; preserves local subtitle cue boundaries as-is.
 * - Rule 2 (Merge existing cached translations):
 *   - If `existingCachedSentences` (or original cues prior to re-segmentation) contain `.ko`
 *     translations, merges them via `mergeDualSrtSentences` so translations are never lost.
 */
export function processSubtitleSentencesBySource(
  rawSentences: Sentence[],
  options: ProcessSubtitleSentencesOptions
): ProcessedSubtitleResult {
  const sample = (rawSentences || [])
    .slice(0, 5)
    .map((s) => s.text || '')
    .join(' ')
    .trim();
  const detectedLang = sample ? detectLanguage(sample) : 'en';
  const normalizedSourceLang = normalizeSubtitleLangCode(options.sourceLang);
  const sourceLanguage =
    detectedLang !== 'en' ? detectedLang : normalizedSourceLang || detectedLang;

  if (!rawSentences || rawSentences.length === 0) {
    return {
      sentences: [],
      sourceLanguage,
    };
  }

  let sentences: Sentence[] = rawSentences;

  if (
    options.source === 'youtube' &&
    sourceLanguage === 'en' &&
    !options.alreadySentenceSegmented
  ) {
    const segmented = convertToSentenceMode(
      rawSentences.map((s) => ({
        start: s.start,
        end: s.end,
        text: s.text,
      }))
    );
    if (segmented.length > 0) {
      sentences = segmented;
    }
  }

  const cachedWithTranslations =
    options.existingCachedSentences &&
    options.existingCachedSentences.some((s) => Boolean(s.ko && s.ko.trim()))
      ? options.existingCachedSentences
      : sentences !== rawSentences && rawSentences.some((s) => Boolean(s.ko && s.ko.trim()))
      ? rawSentences
      : null;

  if (cachedWithTranslations) {
    sentences = mergeDualSrtSentences(sentences, cachedWithTranslations);
  }

  return {
    sentences,
    sourceLanguage,
  };
}
