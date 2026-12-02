export interface LearnerLanguageOption {
  code: string;
  nativeName: string;
  koLabel: string;
  displayLabel: string;
  promptName: string;
}

export const DEFAULT_LEARNER_LANG = 'ko';

export const LEARNER_LANGUAGES: LearnerLanguageOption[] = [
  {
    code: 'ko',
    nativeName: '한국어',
    koLabel: '한국어',
    displayLabel: '한국어',
    promptName: 'Korean (한국어)',
  },
  {
    code: 'en',
    nativeName: 'English',
    koLabel: '영어',
    displayLabel: 'English (영어)',
    promptName: 'English',
  },
  {
    code: 'ja',
    nativeName: '日本語',
    koLabel: '일본어',
    displayLabel: '日本語 (일본어)',
    promptName: 'Japanese',
  },
  {
    code: 'zh-CN',
    nativeName: '简体中文',
    koLabel: '중국어 간체',
    displayLabel: '简体中文 (중국어 간체)',
    promptName: 'Simplified Chinese',
  },
  {
    code: 'zh-TW',
    nativeName: '繁體中文',
    koLabel: '중국어 번체',
    displayLabel: '繁體中文 (중국어 번체)',
    promptName: 'Traditional Chinese',
  },
  {
    code: 'es',
    nativeName: 'Español',
    koLabel: '스페인어',
    displayLabel: 'Español (스페인어)',
    promptName: 'Spanish',
  },
  {
    code: 'fr',
    nativeName: 'Français',
    koLabel: '프랑스어',
    displayLabel: 'Français (프랑스어)',
    promptName: 'French',
  },
  {
    code: 'de',
    nativeName: 'Deutsch',
    koLabel: '독일어',
    displayLabel: 'Deutsch (독일어)',
    promptName: 'German',
  },
  {
    code: 'pt',
    nativeName: 'Português',
    koLabel: '포르투갈어',
    displayLabel: 'Português (포르투갈어)',
    promptName: 'Portuguese',
  },
  {
    code: 'it',
    nativeName: 'Italiano',
    koLabel: '이탈리아어',
    displayLabel: 'Italiano (이탈리아어)',
    promptName: 'Italian',
  },
  {
    code: 'vi',
    nativeName: 'Tiếng Việt',
    koLabel: '베트남어',
    displayLabel: 'Tiếng Việt (베트남어)',
    promptName: 'Vietnamese',
  },
  {
    code: 'th',
    nativeName: 'ไทย',
    koLabel: '태국어',
    displayLabel: 'ไทย (태국어)',
    promptName: 'Thai',
  },
  {
    code: 'id',
    nativeName: 'Bahasa Indonesia',
    koLabel: '인도네시아어',
    displayLabel: 'Bahasa Indonesia (인도네시아어)',
    promptName: 'Indonesian',
  },
  {
    code: 'ru',
    nativeName: 'Русский',
    koLabel: '러시아어',
    displayLabel: 'Русский (러시아어)',
    promptName: 'Russian',
  },
  {
    code: 'ar',
    nativeName: 'العربية',
    koLabel: '아랍어',
    displayLabel: 'العربية (아랍어)',
    promptName: 'Arabic',
  },
  {
    code: 'hi',
    nativeName: 'हिन्दी',
    koLabel: '힌디어',
    displayLabel: 'हिन्दी (힌디어)',
    promptName: 'Hindi',
  },
];

export function getLearnerLanguageOption(code?: string | null): LearnerLanguageOption {
  const normalized = (code || '').trim();
  return (
    LEARNER_LANGUAGES.find((item) => item.code === normalized) ??
    LEARNER_LANGUAGES[0]
  );
}

export interface ChartCountryOption {
  code: string;
  flag: string;
  name: string;
  language: string;
  langLabel: string;
  featured: boolean;
}

export const CHART_COUNTRIES: ChartCountryOption[] = [
  { code: 'kr', flag: '🇰🇷', name: '한국', language: 'ko', langLabel: '한국어', featured: true },
  { code: 'us', flag: '🇺🇸', name: '미국', language: 'en', langLabel: 'English', featured: true },
  { code: 'gb', flag: '🇬🇧', name: '영국', language: 'en', langLabel: 'English', featured: true },
  { code: 'jp', flag: '🇯🇵', name: '일본', language: 'ja', langLabel: '日本語', featured: true },
  { code: 'tw', flag: '🇹🇼', name: '대만', language: 'zh', langLabel: '繁體中文', featured: true },
  { code: 'fr', flag: '🇫🇷', name: '프랑스', language: 'fr', langLabel: 'Français', featured: true },
  { code: 'de', flag: '🇩🇪', name: '독일', language: 'de', langLabel: 'Deutsch', featured: true },
  { code: 'es', flag: '🇪🇸', name: '스페인', language: 'es', langLabel: 'Español', featured: true },
  { code: 'ca', flag: '🇨🇦', name: '캐나다', language: 'en', langLabel: 'English / Français', featured: false },
  { code: 'au', flag: '🇦🇺', name: '호주', language: 'en', langLabel: 'English', featured: false },
  { code: 'hk', flag: '🇭🇰', name: '홍콩', language: 'zh', langLabel: '粵語 / 中文', featured: false },
  { code: 'sg', flag: '🇸🇬', name: '싱가포르', language: 'en', langLabel: 'English', featured: false },
  { code: 'in', flag: '🇮🇳', name: '인도', language: 'en', langLabel: 'English / हिन्दी', featured: false },
  { code: 'it', flag: '🇮🇹', name: '이탈리아', language: 'it', langLabel: 'Italiano', featured: false },
  { code: 'br', flag: '🇧🇷', name: '브라질', language: 'pt', langLabel: 'Português', featured: false },
  { code: 'nl', flag: '🇳🇱', name: '네덜란드', language: 'nl', langLabel: 'Nederlands', featured: false },
  { code: 'se', flag: '🇸🇪', name: '스웨덴', language: 'sv', langLabel: 'Svenska', featured: false },
  { code: 'vn', flag: '🇻🇳', name: '베트남', language: 'vi', langLabel: 'Tiếng Việt', featured: false },
  { code: 'th', flag: '🇹🇭', name: '태국', language: 'th', langLabel: 'ไทย', featured: false },
  { code: 'id', flag: '🇮🇩', name: '인도네시아', language: 'id', langLabel: 'Indonesia', featured: false },
  { code: 'ru', flag: '🇷🇺', name: '러시아', language: 'ru', langLabel: 'Русский', featured: false },
];

export const FEATURED_CHART_COUNTRIES = CHART_COUNTRIES.filter((c) => c.featured);
export const EXTRA_CHART_COUNTRIES = CHART_COUNTRIES.filter((c) => !c.featured);

export function getChartCountryOption(code?: string | null): ChartCountryOption | undefined {
  if (!code) return undefined;
  const lower = code.trim().toLowerCase();
  return CHART_COUNTRIES.find((c) => c.code === lower);
}

/**
 * Convert a store country code or legacy language key into an Apple storefront country code.
 */
export function resolveAppleCountryCode(regionOrLang?: string | null): string {
  const lower = (regionOrLang || '').trim().toLowerCase();
  if (!lower || lower === 'ko') return 'kr';
  if (lower === 'en') return 'us';
  if (lower === 'ja') return 'jp';
  if (lower === 'zh' || lower === 'zh-tw') return 'tw';
  if (lower === 'zh-hk') return 'hk';
  if (lower === 'ambient') return 'kr';
  const match = getChartCountryOption(lower);
  if (match) return match.code;
  if (/^[a-z]{2}$/.test(lower)) return lower;
  return 'us';
}

/**
 * Convert an Apple storefront country code or legacy key into a PodcastLanguage ISO code.
 */
export function countryToLanguage(regionOrLang?: string | null): string {
  const lower = (regionOrLang || '').trim().toLowerCase();
  if (!lower) return 'en';
  if (lower === 'ambient') return 'ambient';
  const country = getChartCountryOption(lower);
  if (country) return country.language;
  return lower;
}
