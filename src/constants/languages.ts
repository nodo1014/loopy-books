/**
 * 학습 언어별 분류 상수 및 매칭 헬퍼
 *
 * - 학습 언어 필터(전체, 영어, 일본어, 독일어)만 분리하며 출판사 국적/국가는 분리하지 않습니다.
 */

export type StudyLanguageCode = 'en' | 'ja' | 'de';

export type StudyCountryCode = 'kr' | 'us' | 'gb' | 'jp';

export type StudyRegionFilter = 'all' | StudyLanguageCode | StudyCountryCode;

export interface StudyRegionOption {
  code: StudyRegionFilter;
  flag: string;
  name: string;
  language: StudyLanguageCode | 'all';
  langLabel: string;
  featured: boolean;
}

export const DEFAULT_STUDY_REGION: StudyRegionFilter = 'all';

export const STUDY_REGIONS: StudyRegionOption[] = [
  {
    code: 'all',
    flag: '🌐',
    name: '전체',
    language: 'all',
    langLabel: '모든 학습 언어',
    featured: true,
  },
  {
    code: 'en',
    flag: '🇺🇸',
    name: '영어',
    language: 'en',
    langLabel: 'English',
    featured: true,
  },
  {
    code: 'ja',
    flag: '🇯🇵',
    name: '일본어',
    language: 'ja',
    langLabel: '日本語',
    featured: true,
  },
  {
    code: 'de',
    flag: '🇩🇪',
    name: '독일어',
    language: 'de',
    langLabel: 'Deutsch',
    featured: true,
  },
];

export const FEATURED_STUDY_REGIONS = STUDY_REGIONS;
export const EXTRA_STUDY_REGIONS: StudyRegionOption[] = [];

export function normalizeStudyLanguageFilter(
  code?: string | null
): 'all' | StudyLanguageCode {
  const normalized = (code || '').trim().toLowerCase();
  if (normalized === 'en') return 'en';
  if (normalized === 'ja' || normalized === 'jp') return 'ja';
  if (normalized === 'de') return 'de';
  return 'all';
}

export function getStudyRegionOption(
  code?: string | null
): StudyRegionOption {
  const normalized = normalizeStudyLanguageFilter(code);
  return (
    STUDY_REGIONS.find((r) => r.code === normalized) ?? STUDY_REGIONS[0]
  );
}

/**
 * 시리즈(BookShow) 또는 출판사 메타데이터가 선택된 학습 언어 필터에 일치하는지 판별합니다.
 * (출판사 국적은 필터링하지 않습니다.)
 */
export function matchesStudyRegion(
  item: { language?: StudyLanguageCode; countryCode?: StudyCountryCode },
  region: StudyRegionFilter
): boolean {
  const normalized = normalizeStudyLanguageFilter(region);
  if (normalized === 'all') return true;
  const itemLang: StudyLanguageCode = item.language ?? 'en';
  return itemLang === normalized;
}
