import {
  LEVEL_LABELS,
  PODCAST_TAXONOMY,
  type LevelCode,
  type PrimaryCategoryCode,
  type SubCategoryCode,
} from '../constants/taxonomy';
import type { PodcastChannel } from '../types/podcast';

export const ALL_BOOK_CATEGORY_ID = 'all';

export interface BookCategoryOption {
  id: string;
  label: string;
  emoji: string;
  accent: string;
  kind: 'all' | 'primary' | 'sub';
  primaryCategory?: PrimaryCategoryCode;
  subCategory?: SubCategoryCode;
  count?: number;
}

const PRIMARY_VISUALS: Record<
  PrimaryCategoryCode,
  { label: string; emoji: string; accent: string }
> = {
  FOUNDATIONS: { label: '기초 · 어휘', emoji: '🔤', accent: '#2563EB' },
  SPEAKING: { label: '회화 · 패턴', emoji: '💬', accent: '#0D9488' },
  BUSINESS: { label: '비즈니스', emoji: '💼', accent: '#0F766E' },
  TEST_PREP: { label: '시험 대비', emoji: '🎯', accent: '#EA580C' },
  NEWS_CULTURE: { label: '시사 · 컬처', emoji: '🎬', accent: '#8B5CF6' },
};

const SUBCATEGORY_UI_META: Record<
  SubCategoryCode,
  { label: string; emoji: string; accent: string }
> = {
  STARTER_PHONICS: { label: '입문 · 발음', emoji: '🔤', accent: '#2563EB' },
  VOCAB_IDIOMS: { label: '핵심 어휘 · 표현', emoji: '📘', accent: '#3B82F6' },
  GRAMMAR_SYNTAX: { label: '필수 문법 · 구문', emoji: '📐', accent: '#1D4ED8' },
  DAILY_CONVERSATION: { label: '일상 회화', emoji: '💬', accent: '#0D9488' },
  PATTERN_DRILL: { label: '패턴 따라하기', emoji: '🗣️', accent: '#059669' },
  TRAVEL_SITUATIONAL: { label: '여행 · 상황별', emoji: '✈️', accent: '#0284C7' },
  BIZ_CONVERSATION: { label: '회의 · 오피스', emoji: '🏢', accent: '#0F766E' },
  EMAIL_PRESENTATION: { label: '이메일 · 발표', emoji: '📊', accent: '#047857' },
  TECH_CAREER: { label: '직무 · IT', emoji: '💻', accent: '#0369A1' },
  TOEIC: { label: '토익 (TOEIC)', emoji: '📝', accent: '#EA580C' },
  TEPS: { label: '텝스 (TEPS)', emoji: '📄', accent: '#D97706' },
  SUNEUNG: { label: '수능 · 내신', emoji: '🎓', accent: '#C2410C' },
  OPIC_TOS: { label: '오픽 · 토스', emoji: '🎤', accent: '#E11D48' },
  JLPT: { label: 'JLPT · JPT', emoji: '🇯🇵', accent: '#DC2626' },
  NEWS_BRIEFING: { label: '뉴스 · 시사', emoji: '📰', accent: '#7C3AED' },
  TALKS_PODCAST: { label: '오디오 강연', emoji: '🎧', accent: '#6366F1' },
  SCREEN_ENGLISH: { label: '스크린 · 명대사', emoji: '🎬', accent: '#9333EA' },
  ENTERTAINMENT: { label: '인터뷰 · 컬처', emoji: '✨', accent: '#EC4899' },
};

export const ALL_BOOK_CATEGORY_OPTION: BookCategoryOption = {
  id: ALL_BOOK_CATEGORY_ID,
  label: '전체 교재',
  emoji: '📚',
  accent: '#2563EB',
  kind: 'all',
};

export function getBookPrimaryCategoryOptions(): BookCategoryOption[] {
  return PODCAST_TAXONOMY.map((group) => {
    const visual = PRIMARY_VISUALS[group.code];
    return {
      id: group.code,
      label: visual.label,
      emoji: visual.emoji,
      accent: visual.accent,
      kind: 'primary',
      primaryCategory: group.code,
    };
  });
}

export function getBookSubCategoryOptions(
  primaryCategory?: PrimaryCategoryCode
): BookCategoryOption[] {
  const groups = primaryCategory
    ? PODCAST_TAXONOMY.filter((g) => g.code === primaryCategory)
    : PODCAST_TAXONOMY;
  const list: BookCategoryOption[] = [];
  for (const group of groups) {
    for (const sub of group.subcategories) {
      const ui = SUBCATEGORY_UI_META[sub.code];
      list.push({
        id: sub.code,
        label: ui.label,
        emoji: ui.emoji,
        accent: ui.accent,
        kind: 'sub',
        primaryCategory: group.code,
        subCategory: sub.code,
      });
    }
  }
  return list;
}

export function getBookSubCategoryLabel(subCategory?: SubCategoryCode): string {
  if (!subCategory) return '';
  return SUBCATEGORY_UI_META[subCategory]?.label ?? '';
}

export function getBookCategoryOption(categoryId: string): BookCategoryOption {
  if (!categoryId || categoryId === ALL_BOOK_CATEGORY_ID) {
    return ALL_BOOK_CATEGORY_OPTION;
  }
  if (categoryId in PRIMARY_VISUALS) {
    const code = categoryId as PrimaryCategoryCode;
    const visual = PRIMARY_VISUALS[code];
    return {
      id: code,
      label: visual.label,
      emoji: visual.emoji,
      accent: visual.accent,
      kind: 'primary',
      primaryCategory: code,
    };
  }
  if (categoryId in SUBCATEGORY_UI_META) {
    const code = categoryId as SubCategoryCode;
    const ui = SUBCATEGORY_UI_META[code];
    return {
      id: code,
      label: ui.label,
      emoji: ui.emoji,
      accent: ui.accent,
      kind: 'sub',
      subCategory: code,
    };
  }
  return ALL_BOOK_CATEGORY_OPTION;
}

export function matchesBookCategory(
  channel: PodcastChannel,
  categoryId: string
): boolean {
  if (!categoryId || categoryId === ALL_BOOK_CATEGORY_ID) {
    return true;
  }
  return (
    channel.primaryCategory === categoryId ||
    channel.subCategory === categoryId
  );
}

/**
 * Returns book categories actually present in the loaded catalog (plus 'all'),
 * keeping UI pills and pickers free of empty or legacy podcast categories.
 */
export function getAvailableBookCategories(
  channels: PodcastChannel[]
): {
  primaryOptions: BookCategoryOption[];
  subOptions: BookCategoryOption[];
  allOptions: BookCategoryOption[];
} {
  const primaryCounts = new Map<PrimaryCategoryCode, number>();
  const subCounts = new Map<SubCategoryCode, number>();

  for (const ch of channels) {
    if (ch.primaryCategory) {
      primaryCounts.set(
        ch.primaryCategory,
        (primaryCounts.get(ch.primaryCategory) ?? 0) + 1
      );
    }
    if (ch.subCategory) {
      subCounts.set(ch.subCategory, (subCounts.get(ch.subCategory) ?? 0) + 1);
    }
  }

  const primaryOptions = getBookPrimaryCategoryOptions()
    .map((opt) => ({
      ...opt,
      count: opt.primaryCategory ? (primaryCounts.get(opt.primaryCategory) ?? 0) : 0,
    }))
    .filter((opt) => opt.count > 0);

  const subOptions = getBookSubCategoryOptions()
    .map((opt) => ({
      ...opt,
      count: opt.subCategory ? (subCounts.get(opt.subCategory) ?? 0) : 0,
    }))
    .filter((opt) => opt.count > 0);

  const allOptions: BookCategoryOption[] = [
    { ...ALL_BOOK_CATEGORY_OPTION, count: channels.length },
    ...primaryOptions,
    ...subOptions,
  ];

  return { primaryOptions, subOptions, allOptions };
}

export function getBookChannelCategoryLabel(channel: PodcastChannel): string {
  if (channel.subCategory && SUBCATEGORY_UI_META[channel.subCategory]) {
    return SUBCATEGORY_UI_META[channel.subCategory].label;
  }
  if (channel.primaryCategory && PRIMARY_VISUALS[channel.primaryCategory]) {
    return PRIMARY_VISUALS[channel.primaryCategory].label;
  }
  return channel.mood || '어학 교재';
}

export function getBookChannelLevelLabel(level?: LevelCode): string {
  if (!level) return '';
  return LEVEL_LABELS[level] ?? '';
}
