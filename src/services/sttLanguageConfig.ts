import { getSettingString, setSettingString } from '../db/storage';
import type { PodcastEpisode, PodcastLanguage } from '../types/podcast';

export type SttLanguageCode =
  | 'auto'
  | 'en-US'
  | 'ko-KR'
  | 'ja-JP'
  | 'zh-CN'
  | 'es-ES'
  | 'fr-FR'
  | 'de-DE';

export interface SttLanguageOption {
  code: SttLanguageCode;
  label: string;
  shortLabel: string;
  whisperLanguage: string | null;
}

export const STT_LANGUAGE_SETTING_KEY = 'stt_language';

export const STT_LANGUAGE_OPTIONS: SttLanguageOption[] = [
  {
    code: 'auto',
    label: '자동 감지 (채널·에피소드 기반)',
    shortLabel: '자동 감지',
    whisperLanguage: null,
  },
  {
    code: 'en-US',
    label: '영어 (en-US)',
    shortLabel: '영어',
    whisperLanguage: 'english',
  },
  {
    code: 'ko-KR',
    label: '한국어 (ko-KR)',
    shortLabel: '한국어',
    whisperLanguage: 'korean',
  },
  {
    code: 'ja-JP',
    label: '일본어 (ja-JP)',
    shortLabel: '일본어',
    whisperLanguage: 'japanese',
  },
  {
    code: 'zh-CN',
    label: '중국어 (zh-CN)',
    shortLabel: '중국어',
    whisperLanguage: 'chinese',
  },
  {
    code: 'es-ES',
    label: '스페인어 (es-ES)',
    shortLabel: '스페인어',
    whisperLanguage: 'spanish',
  },
  {
    code: 'fr-FR',
    label: '프랑스어 (fr-FR)',
    shortLabel: '프랑스어',
    whisperLanguage: 'french',
  },
  {
    code: 'de-DE',
    label: '독일어 (de-DE)',
    shortLabel: '독일어',
    whisperLanguage: 'german',
  },
];

const OPTION_BY_CODE = new Map<string, SttLanguageOption>(
  STT_LANGUAGE_OPTIONS.map((opt) => [opt.code, opt])
);

const PREFIX_TO_CODE: Record<string, Exclude<SttLanguageCode, 'auto'>> = {
  en: 'en-US',
  ko: 'ko-KR',
  ja: 'ja-JP',
  jp: 'ja-JP',
  zh: 'zh-CN',
  es: 'es-ES',
  fr: 'fr-FR',
  de: 'de-DE',
};

export function getSttLanguageSetting(): SttLanguageCode {
  const raw = getSettingString(STT_LANGUAGE_SETTING_KEY, 'auto');
  return OPTION_BY_CODE.has(raw) ? (raw as SttLanguageCode) : 'auto';
}

export function setSttLanguageSetting(code: SttLanguageCode): void {
  setSettingString(STT_LANGUAGE_SETTING_KEY, code);
}

export function getSttLanguageOption(code: SttLanguageCode): SttLanguageOption {
  return OPTION_BY_CODE.get(code) ?? STT_LANGUAGE_OPTIONS[0];
}

export interface ResolvedSttLanguage {
  locale: Exclude<SttLanguageCode, 'auto'>;
  whisperLanguage: string;
  label: string;
  isKorean: boolean;
  source: 'forced' | 'metadata' | 'heuristic';
}

function toResolved(
  code: Exclude<SttLanguageCode, 'auto'>,
  source: ResolvedSttLanguage['source']
): ResolvedSttLanguage {
  const opt = getSttLanguageOption(code);
  return {
    locale: code,
    whisperLanguage: opt.whisperLanguage ?? 'english',
    label: opt.shortLabel,
    isKorean: code === 'ko-KR',
    source,
  };
}

interface ScriptFlags {
  hasKana: boolean;
  hasHangul: boolean;
  hasHan: boolean;
  hasLatin: boolean;
}

function inspectEpisodeScripts(episode: PodcastEpisode | null): ScriptFlags {
  const textToCheck = `${episode?.title ?? ''} ${episode?.channelTitle ?? ''} ${episode?.description ?? ''}`;
  return {
    hasKana: /[\u3040-\u30ff]/.test(textToCheck),
    hasHangul: /[가-힣]/.test(textToCheck),
    hasHan: /[\u4e00-\u9fff]/.test(textToCheck),
    hasLatin: /[A-Za-z]/.test(textToCheck),
  };
}

function detectLanguageByScript(
  flags: ScriptFlags
): Exclude<SttLanguageCode, 'auto'> {
  if (flags.hasKana) return 'ja-JP';
  if (flags.hasHangul) return 'ko-KR';
  if (flags.hasHan) return 'zh-CN';
  return 'en-US';
}

export function inferEpisodeLanguageCode(
  episode: PodcastEpisode | null
): PodcastLanguage {
  return (detectLanguageByScript(inspectEpisodeScripts(episode)).split('-')[0] || 'en') as PodcastLanguage;
}

/**
 * 받아쓰기 언어 결정:
 * 1) 설정에서 특정 언어가 고정되어 있으면 해당 언어 사용
 * 2) 'auto'이면 채널 메타데이터(sourceLangHint) 우선 확인하되,
 *    한국/미국 차트·검색 등에서 지역 코드(kr/us)로 인해 잘못 태그된 경우는 스크립트 휴리스틱으로 보정
 * 3) 메타데이터가 없거나 ambient 등 모호하면 제목·채널명·설명 스크립트 휴리스틱 사용
 */
export function resolveSttLanguage(
  episode: PodcastEpisode | null,
  sourceLangHint?: string | null,
  overrideSetting?: SttLanguageCode
): ResolvedSttLanguage {
  const setting = overrideSetting ?? getSttLanguageSetting();
  if (setting !== 'auto') {
    return toResolved(setting, 'forced');
  }

  const scripts = inspectEpisodeScripts(episode);
  const normalizedHint = sourceLangHint?.trim().toLowerCase() ?? '';
  if (normalizedHint && normalizedHint !== 'ambient') {
    const base = normalizedHint.split(/[-_]/)[0] ?? '';
    const mapped = PREFIX_TO_CODE[base];
    if (mapped) {
      const isMislabeledKo =
        base === 'ko' &&
        episode !== null &&
        !scripts.hasHangul &&
        (scripts.hasKana || scripts.hasHan || scripts.hasLatin);
      const isMislabeledEn =
        base === 'en' &&
        episode !== null &&
        !scripts.hasLatin &&
        (scripts.hasKana || scripts.hasHangul || scripts.hasHan);
      if (!isMislabeledKo && !isMislabeledEn) {
        return toResolved(mapped, 'metadata');
      }
    }
  }

  return toResolved(detectLanguageByScript(scripts), 'heuristic');
}
