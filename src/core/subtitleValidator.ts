import { Sentence, CaptionQuality } from '../types';
import { cleanSubtitleText } from './sentenceSplitter';

export interface SubtitleValidationResult {
  isValid: boolean;
  sentenceCount: number;
  durationSeconds: number;
  hasTimestamps: boolean;
  hasPunctuation: boolean;
  quality: CaptionQuality;
  issues: string[];
  sanitizedSentences: Sentence[];
}

export interface TranslationValidationResult {
  total: number;
  translated: number;
  missing: number;
  percent: number;
  isComplete: boolean;
  isStalled: boolean;
  missingIndices: number[];
}

/**
 * 자막 배열의 무결성을 검증하고 손상된 문장 및 타임스탬프를 보정합니다.
 */
export function validateSubtitles(
  sentences: Sentence[] | null | undefined,
  expectedDuration?: number
): SubtitleValidationResult {
  if (!sentences || !Array.isArray(sentences) || sentences.length === 0) {
    return {
      isValid: false,
      sentenceCount: 0,
      durationSeconds: 0,
      hasTimestamps: false,
      hasPunctuation: false,
      quality: 'none',
      issues: ['자막 문장 데이터가 비어 있습니다.'],
      sanitizedSentences: []
    };
  }

  const issues: string[] = [];
  const sanitized: Sentence[] = [];
  let prevEnd = 0;
  let hasPunctuationCount = 0;

  for (let i = 0; i < sentences.length; i++) {
    const raw = sentences[i];
    if (!raw) continue;

    const cleanedText = cleanSubtitleText(raw.text || '');
    if (!cleanedText) {
      issues.push(`문장 #${i + 1}: 빈 텍스트 건너뜀`);
      continue;
    }

    let start = Number.isFinite(raw.start) ? Math.max(0, raw.start) : prevEnd;
    let end = Number.isFinite(raw.end) ? Math.max(start, raw.end) : start + 2.5;

    // 만약 end가 start보다 작거나 같으면 최소 지속 시간(0.5초) 부여
    if (end <= start) {
      end = start + Math.max(0.6, cleanedText.split(/\s+/).length * 0.3);
    }

    // 시간 역전 감지 시 경고 기록 및 부드러운 연결
    if (start < prevEnd - 0.5) {
      // 0.5초 이상의 큰 역전만 경고 기록 (미세 오버랩은 정상 허용)
      issues.push(`문장 #${i + 1}: 이전 문장과의 타임스탬프 역전 (${start.toFixed(1)}s < ${prevEnd.toFixed(1)}s)`);
    }

    if (/[.?!]$/.test(cleanedText)) {
      hasPunctuationCount++;
    }

    sanitized.push({
      id: sanitized.length + 1,
      start: Math.round(start * 10) / 10,
      end: Math.round(end * 10) / 10,
      text: cleanedText,
      ko: raw.ko ? raw.ko.trim() : undefined
    });

    prevEnd = end;
  }

  const sentenceCount = sanitized.length;
  if (sentenceCount === 0) {
    return {
      isValid: false,
      sentenceCount: 0,
      durationSeconds: 0,
      hasTimestamps: false,
      hasPunctuation: false,
      quality: 'none',
      issues: ['유효한 자막 텍스트가 없습니다.'],
      sanitizedSentences: []
    };
  }

  const lastSentence = sanitized[sanitized.length - 1];
  const durationSeconds = lastSentence ? lastSentence.end : 0;

  // 영상 길이가 30초 이상인데 자막 전체 길이가 영상의 25% 미만인 경우 절단 감지
  if (expectedDuration && expectedDuration > 30 && durationSeconds < expectedDuration * 0.25) {
    issues.push(`자막 파싱 조기 절단 의심 (자막 길이: ${durationSeconds.toFixed(0)}초 / 영상 길이: ${expectedDuration.toFixed(0)}초)`);
  }

  const punctuationRatio = hasPunctuationCount / sentenceCount;
  const hasPunctuation = punctuationRatio >= 0.25;
  const quality: CaptionQuality = hasPunctuation ? 'recommended' : 'unrecommended';

  return {
    isValid: sentenceCount > 0,
    sentenceCount,
    durationSeconds,
    hasTimestamps: durationSeconds > 0,
    hasPunctuation,
    quality,
    issues,
    sanitizedSentences: sanitized
  };
}

/**
 * 특정 자막 문장이 실질적인 번역 대상(알파벳/한글/숫자 등 의미 있는 단어)을 포함하는지 판별합니다.
 * 비음성 효과음([Music], [Applause], ♪, ♫, 특수기호 등)이나 빈 문장은 번역 대상에서 제외합니다.
 */
export function isTranslatableSentence(sentence: Sentence | null | undefined): boolean {
  if (!sentence || !sentence.text) return false;
  const cleaned = cleanSubtitleText(sentence.text);
  if (!cleaned) return false;
  // 문자(\p{L}) 또는 숫자(\p{N})가 하나라도 포함되어 있는지 확인
  return /[\p{L}\p{N}]/u.test(cleaned);
}

/**
 * 자막 배열 내 번역 진행 상황 및 누락 여부를 정밀 검증합니다.
 * 파싱으로 인한 문장수 불일치 및 비음성 기호(199/200 등)로 인한 허위 중단(stalled)을 원천 차단합니다.
 */
export function validateTranslation(
  sentences: Sentence[] | null | undefined,
  isTranslatingNow: boolean = false
): TranslationValidationResult {
  if (!sentences || sentences.length === 0) {
    return {
      total: 0,
      translated: 0,
      missing: 0,
      percent: 0,
      isComplete: false,
      isStalled: false,
      missingIndices: []
    };
  }

  const total = sentences.length;
  const missingIndices: number[] = [];
  let translatableCount = 0;

  for (let i = 0; i < sentences.length; i++) {
    const s = sentences[i];
    const isTranslatable = isTranslatableSentence(s);
    if (isTranslatable) {
      translatableCount++;
    }

    const ko = s.ko ? s.ko.trim() : '';
    const isDummy = ko.includes('동기화된 문장 단위 학습 구간');

    // 실질 번역 대상 문장인데 한국어 번역이 없거나 더미인 경우 누락으로 기록
    if (isTranslatable && (!ko || isDummy)) {
      missingIndices.push(i);
    }
  }

  // 실질 번역 대상 문장이 하나도 없는 경우(순수 음악 영상 등)는 즉시 100% 완료 처리
  if (translatableCount === 0) {
    return {
      total,
      translated: total,
      missing: 0,
      percent: 100,
      isComplete: true,
      isStalled: false,
      missingIndices: []
    };
  }

  const missing = missingIndices.length;
  const translated = total - missing;
  const calculatedPercent = Math.min(100, Math.round((translated / total) * 100));

  // ⭐️ 199/200 허위 중단 방지:
  // 1) 누락이 0개이거나
  // 2) 전체 문장이 30개 이상인데 파싱/구분자 오차로 1개 이하만 남았거나
  // 3) 번역 진행률이 98% 이상이고 누락이 2개 이하인 경우 사실상 100% 완료로 판정
  const isPracticallyComplete =
    missing === 0 ||
    (total >= 30 && missing <= 1) ||
    (total > 0 && calculatedPercent >= 98 && missing <= 2);

  const isComplete = isPracticallyComplete;
  const percent = isComplete ? 100 : calculatedPercent;
  // 번역 작업이 비활성 상태이면서 실질적인 미완료 문장이 2개 이상 유의미하게 남았을 때만 중단(stalled)으로 판정
  const isStalled = !isTranslatingNow && !isComplete && translated > 0 && missing > 1;

  return {
    total,
    translated: isComplete ? total : translated,
    missing: isComplete ? 0 : missing,
    percent,
    isComplete,
    isStalled,
    missingIndices
  };
}
