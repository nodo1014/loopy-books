import { Sentence, ExportedFileItem } from '../types';
import { mergeDualSrtSentences } from './srtManager';
import { detectLanguage } from '../services/translation';

/**
 * Remove extension from filename to get base title.
 */
export function getBaseFileName(fileName: string): string {
  return fileName.replace(/\.[^/.]+$/, '').trim();
}

const LANG_TAG_INNER =
  '(?:en(?:[-_][a-z0-9]{2,8})?|ko(?:[-_][a-z0-9]{2,8})?|eng|kor|kr|korean|english|영어|한글|영자막|한자막)';

const EN_TAG_INNER =
  '(?:en(?:[-_][a-z0-9]{2,8})?|eng|english|영어|영문|영자막|영문자막)';

const KO_TAG_INNER =
  '(?:ko(?:[-_][a-z0-9]{2,8})?|kor|kr|korean|한국어|한글|한자막|한글자막)';

/**
 * Regex to detect standard subtitle language suffixes like:
 * .en, .ko, .eng, .kor, _en, _ko, -en, -ko,
 * (en), [en], (ko), [ko], (영어), [영어], (한글), [한글], etc.
 *
 * NOTE: Never match arbitrary spaces + words (e.g. "Learn English" or "Daily Korean").
 * A language tag must be separated by [._\-] or enclosed in brackets.
 */
const ANY_LANG_SUFFIX_REGEX = new RegExp(
  `(?:[._\\-]+(?:\\(${LANG_TAG_INNER}\\)|\\[${LANG_TAG_INNER}\\]|${LANG_TAG_INNER})|\\s*(?:\\(${LANG_TAG_INNER}\\)|\\[${LANG_TAG_INNER}\\]))$`,
  'i'
);

const EN_SUFFIX_REGEX = new RegExp(
  `(?:[._\\-]+(?:\\(${EN_TAG_INNER}\\)|\\[${EN_TAG_INNER}\\]|${EN_TAG_INNER})|\\s*(?:\\(${EN_TAG_INNER}\\)|\\[${EN_TAG_INNER}\\]))$`,
  'i'
);

const KO_SUFFIX_REGEX = new RegExp(
  `(?:[._\\-]+(?:\\(${KO_TAG_INNER}\\)|\\[${KO_TAG_INNER}\\]|${KO_TAG_INNER})|\\s*(?:\\(${KO_TAG_INNER}\\)|\\[${KO_TAG_INNER}\\]))$`,
  'i'
);

/**
 * Remove file extension and trailing language suffix (.en, .ko, _en, _ko, (en), etc.)
 * to compare base media/subtitle names cleanly.
 */
export function getCleanMediaBaseName(fileName: string): string {
  const withoutExt = getBaseFileName(fileName);
  return withoutExt.replace(ANY_LANG_SUFFIX_REGEX, '').trim().toLowerCase();
}

/**
 * Detect explicit language tag ('en' | 'ko') from subtitle filename if present.
 */
export function detectSubtitleFileLanguageHint(fileName: string): 'en' | 'ko' | undefined {
  const withoutExt = getBaseFileName(fileName).trim();
  if (EN_SUFFIX_REGEX.test(withoutExt)) return 'en';
  if (KO_SUFFIX_REGEX.test(withoutExt)) return 'ko';
  return undefined;
}

/**
 * Check whether a subtitle filename belongs to the same base title as a target media/subtitle filename.
 * Strict equality after removing extensions and standard language tags.
 * NO fuzzy prefix-matching (starts-with) is allowed to avoid cross-movie / cross-episode pollution.
 */
export function isMatchingSubtitleName(targetFileName: string, subFileName: string): boolean {
  if (!targetFileName || !subFileName) return false;

  const targetRaw = getBaseFileName(targetFileName).toLowerCase().trim();
  const subRaw = getBaseFileName(subFileName).toLowerCase().trim();
  if (!targetRaw || !subRaw) return false;
  if (targetRaw === subRaw) return true;

  const targetClean = getCleanMediaBaseName(targetFileName);
  const subClean = getCleanMediaBaseName(subFileName);
  if (!targetClean || !subClean) return false;
  if (targetClean === subClean) return true;

  // Normalized comparison (treating dots, underscores, dashes, and spaces equivalently)
  const norm = (s: string) => s.replace(/[\s._\-]+/g, ' ').trim();
  if (norm(targetRaw) === norm(subRaw)) return true;
  if (norm(targetClean) === norm(subClean)) return true;

  return false;
}

export function isSubtitleItem(file: ExportedFileItem): boolean {
  const ext = (file.fileName.split('.').pop() || '').toLowerCase();
  return (
    file.format === 'srt' ||
    file.format === 'smi' ||
    file.format === 'lrc' ||
    ['srt', 'smi', 'vtt', 'lrc'].includes(ext)
  );
}

function classifySubtitleItemSync(item: ExportedFileItem): 'en' | 'ko' | undefined {
  const hint = detectSubtitleFileLanguageHint(item.fileName);
  if (hint) return hint;
  if (item.sentences && item.sentences.length > 0) {
    const sample = item.sentences.slice(0, 12).map((s) => s.text).join(' ');
    if (sample.trim()) {
      return detectLanguage(sample) === 'ko' ? 'ko' : 'en';
    }
  }
  if (item.content && item.content.trim()) {
    return detectLanguage(item.content.slice(0, 600)) === 'ko' ? 'ko' : 'en';
  }
  return undefined;
}

/**
 * Find matching English and Korean subtitle pairs for a given media/subtitle file.
 */
export function findMatchingDualSrtFiles(
  mediaFileName: string,
  candidateFiles: ExportedFileItem[],
  folderId?: string | null
): { enFile?: ExportedFileItem; koFile?: ExportedFileItem } {
  const folderFiltered =
    folderId !== undefined
      ? candidateFiles.filter((f) => (f.folderId ?? null) === (folderId ?? null))
      : candidateFiles;

  const matched = folderFiltered.filter(
    (f) => isSubtitleItem(f) && isMatchingSubtitleName(mediaFileName, f.fileName)
  );

  const enFile =
    matched.find((f) => detectSubtitleFileLanguageHint(f.fileName) === 'en') ||
    matched.find((f) => classifySubtitleItemSync(f) === 'en');

  const koFile =
    matched.find((f) => f.id !== enFile?.id && detectSubtitleFileLanguageHint(f.fileName) === 'ko') ||
    matched.find((f) => f.id !== enFile?.id && classifySubtitleItemSync(f) === 'ko');

  return { enFile, koFile };
}

/**
 * Find automatically matching subtitle file with the same base name.
 * Prefers English or primary subtitle when both English and Korean subtitles exist.
 */
export function findAutoMatchingSubtitle(
  mediaFileName: string,
  candidateFiles: ExportedFileItem[],
  folderId?: string | null
): ExportedFileItem | undefined {
  const folderFiltered =
    folderId !== undefined
      ? candidateFiles.filter((f) => (f.folderId ?? null) === (folderId ?? null))
      : candidateFiles;

  const matched = folderFiltered.filter(
    (f) => isSubtitleItem(f) && isMatchingSubtitleName(mediaFileName, f.fileName)
  );
  if (matched.length === 0) return undefined;

  return (
    matched.find((f) => detectSubtitleFileLanguageHint(f.fileName) === 'en') ||
    matched.find((f) => classifySubtitleItemSync(f) === 'en') ||
    matched[0]
  );
}

/**
 * Resolve local subtitle sentences for a media or subtitle file.
 * - If matching English and Korean subtitle files exist with the same base name, merges both as dual subtitles.
 * - If only an English subtitle file exists, loads it as-is without sentence re-parsing.
 * - Guarantees strict folder isolation and strict filename equality (no cross-file/cross-folder bleeding).
 */
export async function resolveLocalSubtitleSentences(
  targetFileName: string,
  primarySubtitleItem?: ExportedFileItem,
  allCandidateFiles?: ExportedFileItem[],
  folderId?: string | null,
  loader?: (item: ExportedFileItem) => Promise<Sentence[]>
): Promise<{
  sentences: Sentence[];
  sourceLanguage?: string;
  isDualSubtitle: boolean;
  resolvedSubtitleItem?: ExportedFileItem;
}> {
  // ⭐️ 1. 동일 폴더 내의 파일들만 자막 매칭 후보군으로 제한 (폴더 격리 원칙)
  const pool = (allCandidateFiles || []).filter((f) => {
    if (!isSubtitleItem(f)) return false;
    if (folderId !== undefined && (f.folderId ?? null) !== (folderId ?? null)) {
      return false;
    }
    return true;
  });

  const candidateMap = new Map<string, ExportedFileItem>();

  // ⭐️ 2. 수동 지정된 자막이 있는 경우, 유효한 자막 파일인지 확인 후 등록
  if (primarySubtitleItem && isSubtitleItem(primarySubtitleItem)) {
    candidateMap.set(primarySubtitleItem.id || primarySubtitleItem.fileName, primarySubtitleItem);
  }

  // ⭐️ 3. 엄격한 파일명 일치 검사로만 자막 후보군 수집 (앞부분 접두사 매칭 영구 금지)
  for (const f of pool) {
    if (!isSubtitleItem(f)) continue;
    const matchesTarget = isMatchingSubtitleName(targetFileName, f.fileName);
    const matchesPrimary = primarySubtitleItem
      ? isMatchingSubtitleName(primarySubtitleItem.fileName, f.fileName) &&
        isMatchingSubtitleName(targetFileName, f.fileName)
      : false;

    if (matchesTarget || matchesPrimary) {
      const key = f.id || f.fileUri || f.fileName;
      if (!candidateMap.has(key)) {
        candidateMap.set(key, f);
      }
    }
  }

  const candidates = Array.from(candidateMap.values());
  if (candidates.length === 0) {
    return {
      sentences: [],
      sourceLanguage: undefined,
      isDualSubtitle: false,
      resolvedSubtitleItem: primarySubtitleItem,
    };
  }

  let enCandidate: { item: ExportedFileItem; sentences: Sentence[]; lang: string } | undefined;
  let koCandidate: { item: ExportedFileItem; sentences: Sentence[] } | undefined;

  for (const item of candidates) {
    const parsed = loader
      ? await loader(item)
      : (item.sentences || []);
    if (parsed.length === 0) continue;

    const hint = detectSubtitleFileLanguageHint(item.fileName);
    const sample = parsed
      .slice(0, 15)
      .map((s) => s.text)
      .join(' ');
    const detected = detectLanguage(sample);
    const hasEmbeddedKo = parsed.some(
      (s) => Boolean(s.ko && s.ko.trim() && s.ko.trim() !== s.text.trim())
    );

    if (hasEmbeddedKo && detected !== 'ko') {
      if (!enCandidate) {
        enCandidate = { item, sentences: parsed, lang: detected };
      }
      continue;
    }

    if (hint === 'ko' || detected === 'ko') {
      if (!koCandidate) {
        koCandidate = { item, sentences: parsed };
      }
    } else {
      if (!enCandidate) {
        enCandidate = { item, sentences: parsed, lang: hint === 'en' ? 'en' : detected };
      }
    }
  }

  // ⭐️ 4. 영어 자막 + 한글 자막 병합 시 양측 파일명의 엄격 동일성 재검증
  if (enCandidate && koCandidate) {
    const isPairValid =
      isMatchingSubtitleName(targetFileName, enCandidate.item.fileName) &&
      isMatchingSubtitleName(targetFileName, koCandidate.item.fileName) &&
      isMatchingSubtitleName(enCandidate.item.fileName, koCandidate.item.fileName) &&
      (enCandidate.item.folderId ?? null) === (koCandidate.item.folderId ?? null);

    if (isPairValid) {
      const merged = mergeDualSrtSentences(enCandidate.sentences, koCandidate.sentences);
      return {
        sentences: merged,
        sourceLanguage: enCandidate.lang || 'en',
        isDualSubtitle: true,
        resolvedSubtitleItem: enCandidate.item,
      };
    }

    // ⭐️ 파일명이 일치하지 않거나 폴더가 다른 무관한 한글 자막은 즉시 폐기하고 영어 원본만 단독 로드
    console.warn(
      `[SubtitleMatcher] Rejected mismatched secondary subtitle '${koCandidate.item.fileName}' for media '${targetFileName}'`
    );
    return {
      sentences: enCandidate.sentences,
      sourceLanguage: enCandidate.lang || 'en',
      isDualSubtitle: false,
      resolvedSubtitleItem: enCandidate.item,
    };
  }

  // 5. 영어(또는 외국어) 자막 파일만 존재하는 경우 -> 있는 그대로 단독 로드
  if (enCandidate) {
    const alreadyDual = enCandidate.sentences.some(
      (s) => Boolean(s.ko && s.ko.trim() && s.ko.trim() !== s.text.trim())
    );
    return {
      sentences: enCandidate.sentences,
      sourceLanguage: enCandidate.lang || 'en',
      isDualSubtitle: alreadyDual,
      resolvedSubtitleItem: enCandidate.item,
    };
  }

  // 6. 한글 자막 파일만 존재하는 경우
  if (koCandidate) {
    const isKoMatchingTarget = isMatchingSubtitleName(targetFileName, koCandidate.item.fileName);
    if (!isKoMatchingTarget) {
      return {
        sentences: [],
        sourceLanguage: undefined,
        isDualSubtitle: false,
      };
    }
    const koFilled = koCandidate.sentences.map((s) =>
      !s.ko || !s.ko.trim() ? { ...s, ko: s.text } : s
    );
    return {
      sentences: koFilled,
      sourceLanguage: 'ko',
      isDualSubtitle: true,
      resolvedSubtitleItem: koCandidate.item,
    };
  }

  return {
    sentences: [],
    sourceLanguage: undefined,
    isDualSubtitle: false,
    resolvedSubtitleItem: primarySubtitleItem,
  };
}
