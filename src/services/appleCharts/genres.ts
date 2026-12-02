import { getSettingNumber } from '../../db/storage';
import { AppleGenreOption } from './types';

export const CHART_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const TOP_CHART_LIMIT = 20;
export const MAX_CHART_LIMIT = 100;
export const CHART_PAGE_SIZE = 20;
export const REQUEST_TIMEOUT_MS = 10000;

export const APPLE_CHART_GENRES: AppleGenreOption[] = [
  { id: 'honey', label: '🍯 꿀보이스' },
  { id: 'archival', label: '💾 소장용' },
  { id: 'ambient', label: '🎧 Lo-Fi · 집중' },
  { id: '26', label: '실시간 차트' },
  { id: '1304', label: '교육' },
  { id: '1484', label: '드라마' },
  { id: '1489', label: '뉴스' },
  { id: '1303', label: '코미디' },
  { id: '1324', label: '사회 및 문화' },
  { id: '1321', label: '비즈니스' },
  { id: '1488', label: '실제 범죄' },
  { id: '1483', label: '소설' },
  { id: '1487', label: '역사' },
  { id: '1512', label: '건강 및 피트니스' },
  { id: '1301', label: '예술' },
  { id: '1318', label: '과학 기술' },
  { id: '1309', label: 'TV 및 영화' },
  { id: '1310', label: '음악' },
  { id: '1533', label: '과학' },
  { id: '1545', label: '스포츠' },
  { id: '1305', label: '가족' },
  { id: '1502', label: '레저' },
  { id: '1314', label: '종교 및 영성' },
  { id: '1511', label: '정부' },
];

export const ADULT_BEDTIME_GENRE: AppleGenreOption = {
  id: '1516',
  label: '심야·성인(19+)',
};

export const GENRE_VISUALS: Record<string, { emoji: string; accent: string }> = {
  honey: { emoji: '🍯', accent: '#F59E0B' },
  archival: { emoji: '💾', accent: '#0284C7' },
  ambient: { emoji: '🎧', accent: '#6366F1' },
  '26': { emoji: '🔥', accent: '#EF4444' },
  '1516': { emoji: '🌙', accent: '#6366F1' },
  '1304': { emoji: '🎓', accent: '#2563EB' },
  '1484': { emoji: '🎭', accent: '#8B5CF6' },
  '1489': { emoji: '🗞️', accent: '#DC2626' },
  '1303': { emoji: '😄', accent: '#F97316' },
  '1324': { emoji: '🌍', accent: '#0D9488' },
  '1321': { emoji: '💼', accent: '#0F766E' },
  '1488': { emoji: '🔍', accent: '#B91C1C' },
  '1483': { emoji: '📖', accent: '#9333EA' },
  '1487': { emoji: '🏛️', accent: '#B45309' },
  '1512': { emoji: '💪', accent: '#10B981' },
  '1301': { emoji: '🎨', accent: '#EC4899' },
  '1318': { emoji: '💻', accent: '#3B82F6' },
  '1309': { emoji: '🎬', accent: '#E11D48' },
  '1310': { emoji: '🎵', accent: '#8B5CF6' },
  '1533': { emoji: '🔬', accent: '#06B6D4' },
  '1545': { emoji: '⚽', accent: '#16A34A' },
  '1305': { emoji: '👨‍👩‍👧', accent: '#EA580C' },
  '1502': { emoji: '⛺', accent: '#65A30D' },
  '1314': { emoji: '🕊️', accent: '#7C3AED' },
  '1511': { emoji: '⚖️', accent: '#475569' },
};

export function isExplicitContentAllowed(): boolean {
  return getSettingNumber('allowExplicitContent', 0) === 1;
}

export function getAppleChartGenres(
  includeExplicit = isExplicitContentAllowed()
): AppleGenreOption[] {
  if (!includeExplicit) {
    return APPLE_CHART_GENRES;
  }
  // 순서: 🍯 꿀보이스 -> 💾 소장용 -> 실시간 차트 -> 🔞 심야·성인(19+) -> 교육 -> 드라마...
  const chartIdx = APPLE_CHART_GENRES.findIndex((g) => g.id === '26');
  if (chartIdx !== -1) {
    return [
      ...APPLE_CHART_GENRES.slice(0, chartIdx + 1),
      ADULT_BEDTIME_GENRE,
      ...APPLE_CHART_GENRES.slice(chartIdx + 1),
    ];
  }
  return [...APPLE_CHART_GENRES, ADULT_BEDTIME_GENRE];
}
