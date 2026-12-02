import { SubtitleDisplayState, SubtitleLanguage, SubtitleMode } from '../types';

export interface SubtitleDisplayStates {
  original: SubtitleDisplayState;
  translation: SubtitleDisplayState;
}

export const getSubtitleDisplayStates = (mode: SubtitleMode): SubtitleDisplayStates => {
  switch (mode) {
    case 'en':
      return { original: 'on', translation: 'off' };
    case 'ko':
      return { original: 'off', translation: 'on' };
    case 'blur':
      return { original: 'blur', translation: 'blur' };
    case 'hidden':
    case 'off' as any:
      return { original: 'off', translation: 'off' };
    case 'original-on-translation-blur':
      return { original: 'on', translation: 'blur' };
    case 'original-blur-translation-on':
      return { original: 'blur', translation: 'on' };
    case 'original-off-translation-blur':
      return { original: 'off', translation: 'blur' };
    case 'original-blur-translation-off':
      return { original: 'blur', translation: 'off' };
    case 'dual':
    default:
      return { original: 'on', translation: 'on' };
  }
};

export const setSubtitleDisplayState = (
  mode: SubtitleMode,
  language: SubtitleLanguage,
  state: SubtitleDisplayState
): SubtitleMode => {
  const states = getSubtitleDisplayStates(mode);
  const next = { ...states, [language]: state };
  const key = `${next.original}:${next.translation}`;
  const modeByState: Record<string, SubtitleMode> = {
    'on:on': 'dual',
    'on:off': 'en',
    'off:on': 'ko',
    'blur:blur': 'blur',
    'off:off': 'hidden',
    'on:blur': 'original-on-translation-blur',
    'blur:on': 'original-blur-translation-on',
    'off:blur': 'original-off-translation-blur',
    'blur:off': 'original-blur-translation-off'
  };
  return modeByState[key] ?? 'dual';
};

export const SUBTITLE_CYCLE_MODES: SubtitleMode[] = ['dual', 'en', 'ko', 'hidden'];

export const getNextSubtitleMode = (current: SubtitleMode): SubtitleMode => {
  const idx = SUBTITLE_CYCLE_MODES.indexOf(current);
  if (idx === -1) return 'dual';
  return SUBTITLE_CYCLE_MODES[(idx + 1) % SUBTITLE_CYCLE_MODES.length];
};

export const getSubtitleModeLabel = (mode: SubtitleMode): string => {
  switch (mode) {
    case 'dual':
      return '1+2자막 (원문+해석)';
    case 'en':
      return '1자막 (원문만)';
    case 'ko':
      return '2자막 (해석만)';
    case 'hidden':
      return '자막 끄기 (OFF)';
    case 'blur':
      return '자막: 블러';
    case 'original-on-translation-blur':
      return '자막: 원문+해석블러';
    case 'original-blur-translation-on':
      return '자막: 원문블러+해석';
    case 'original-off-translation-blur':
      return '자막: 원문OFF+해석블러';
    case 'original-blur-translation-off':
      return '자막: 원문블러+해석OFF';
    default:
      return '자막 모드 변경';
  }
};

const LANGUAGE_LABELS: Record<string, { flag: string; name: string }> = {
  ja: { flag: '🇯🇵', name: '일본어' },
  en: { flag: '🇺🇸', name: '영어' },
  ko: { flag: '🇰🇷', name: '한국어' },
  zh: { flag: '🇨🇳', name: '중국어' },
  es: { flag: '🇪🇸', name: '스페인어' },
  fr: { flag: '🇫🇷', name: '프랑스어' },
  de: { flag: '🇩🇪', name: '독일어' },
  ru: { flag: '🇷🇺', name: '러시아어' },
  it: { flag: '🇮🇹', name: '이탈리아어' },
  pt: { flag: '🇵🇹', name: '포르투갈어' },
  vi: { flag: '🇻🇳', name: '베트남어' },
  th: { flag: '🇹🇭', name: '태국어' },
  id: { flag: '🇮🇩', name: '인도네시아어' },
};

export function getLanguageDisplayInfo(code: string): { flag: string; name: string; label: string } {
  const normalized = (code || '').toLowerCase().split(/[-_.]/)[0];
  const info = LANGUAGE_LABELS[normalized];
  if (info) {
    return {
      flag: info.flag,
      name: info.name,
      label: `${info.flag} ${info.name}`,
    };
  }
  return {
    flag: '🌐',
    name: code ? code.toUpperCase() : '기타',
    label: `🌐 ${code ? code.toUpperCase() : '기타'}`,
  };
}

