/**
 * 팟캐스트 디렉토리형 영어 학습 분류 체계 (Taxonomy)
 *
 * - Primary Category > Subcategory 2단 트리
 * - 시험(Exam), 스킬(Skill), 난이도(Level) 다차원 속성 코드 분리
 * - 유사 카테고리 교차 추천 매트릭스(SIMILAR_SUBCATEGORY_MAP) 및 온보딩 목표 프리셋(GOAL_PRESETS) 포함
 */

import { StudyRegionFilter } from './languages';

export type PrimaryCategoryCode =
  | 'FOUNDATIONS'
  | 'SPEAKING'
  | 'BUSINESS'
  | 'TEST_PREP'
  | 'NEWS_CULTURE';

export type SubCategoryCode =
  // Foundations
  | 'STARTER_PHONICS'
  | 'VOCAB_IDIOMS'
  | 'GRAMMAR_SYNTAX'
  // Speaking & Patterns
  | 'DAILY_CONVERSATION'
  | 'PATTERN_DRILL'
  | 'TRAVEL_SITUATIONAL'
  // Business
  | 'BIZ_CONVERSATION'
  | 'EMAIL_PRESENTATION'
  | 'TECH_CAREER'
  // Test Prep
  | 'TOEIC'
  | 'TEPS'
  | 'SUNEUNG'
  | 'OPIC_TOS'
  | 'JLPT'
  // News & Culture
  | 'NEWS_BRIEFING'
  | 'TALKS_PODCAST'
  | 'SCREEN_ENGLISH'
  | 'ENTERTAINMENT';

export type SkillCode =
  | 'VOCAB'
  | 'PATTERN'
  | 'LISTENING'
  | 'SPEAKING'
  | 'GRAMMAR';

export type LevelCode =
  | 'LV1_STARTER'
  | 'LV2_BASIC'
  | 'LV3_INTERMEDIATE'
  | 'LV4_ADVANCED';

export interface SubCategoryMeta {
  code: SubCategoryCode;
  label: string;
}

export interface PrimaryCategoryMeta {
  code: PrimaryCategoryCode;
  label: string;
  subcategories: SubCategoryMeta[];
}

export const PODCAST_TAXONOMY: PrimaryCategoryMeta[] = [
  {
    code: 'FOUNDATIONS',
    label: '기초 · 어휘',
    subcategories: [
      { code: 'STARTER_PHONICS', label: '입문 · 발음' },
      { code: 'VOCAB_IDIOMS', label: '핵심 어휘 · 표현' },
      { code: 'GRAMMAR_SYNTAX', label: '필수 문법 · 구문' },
    ],
  },
  {
    code: 'SPEAKING',
    label: '회화 · 패턴',
    subcategories: [
      { code: 'DAILY_CONVERSATION', label: '일상 회화' },
      { code: 'PATTERN_DRILL', label: '패턴 따라하기' },
      { code: 'TRAVEL_SITUATIONAL', label: '여행 · 상황별' },
    ],
  },
  {
    code: 'BUSINESS',
    label: '비즈니스',
    subcategories: [
      { code: 'BIZ_CONVERSATION', label: '회의 · 오피스' },
      { code: 'EMAIL_PRESENTATION', label: '이메일 · 발표' },
      { code: 'TECH_CAREER', label: '직무 · IT' },
    ],
  },
  {
    code: 'TEST_PREP',
    label: '시험 대비',
    subcategories: [
      { code: 'TOEIC', label: '토익 (TOEIC)' },
      { code: 'TEPS', label: '텝스 (TEPS)' },
      { code: 'SUNEUNG', label: '수능 · 내신' },
      { code: 'OPIC_TOS', label: '오픽 · 토스' },
      { code: 'JLPT', label: 'JLPT · JPT' },
    ],
  },
  {
    code: 'NEWS_CULTURE',
    label: '뉴스 · 컬처',
    subcategories: [
      { code: 'NEWS_BRIEFING', label: '뉴스 · 시사' },
      { code: 'TALKS_PODCAST', label: '강연 · 팟캐스트' },
      { code: 'SCREEN_ENGLISH', label: '스크린 · 명대사' },
      { code: 'ENTERTAINMENT', label: '엔터 · 인터뷰' },
    ],
  },
];

export const LEVEL_LABELS: Record<LevelCode, string> = {
  LV1_STARTER: '입문',
  LV2_BASIC: '초급',
  LV3_INTERMEDIATE: '중급',
  LV4_ADVANCED: '실전',
};

export const LEVEL_ORDER: Record<LevelCode, number> = {
  LV1_STARTER: 1,
  LV2_BASIC: 2,
  LV3_INTERMEDIATE: 3,
  LV4_ADVANCED: 4,
};

export const NEXT_LEVEL_MAP: Record<LevelCode, LevelCode | null> = {
  LV1_STARTER: 'LV2_BASIC',
  LV2_BASIC: 'LV3_INTERMEDIATE',
  LV3_INTERMEDIATE: 'LV4_ADVANCED',
  LV4_ADVANCED: null,
};

export const PRIMARY_CATEGORY_LABELS: Record<PrimaryCategoryCode, string> = {
  FOUNDATIONS: '기초 · 어휘',
  SPEAKING: '회화 · 패턴',
  BUSINESS: '비즈니스',
  TEST_PREP: '시험 대비',
  NEWS_CULTURE: '뉴스 · 컬처',
};

export const SUBCATEGORY_LABELS: Record<SubCategoryCode, string> = {
  STARTER_PHONICS: '입문 · 발음',
  VOCAB_IDIOMS: '핵심 어휘 · 표현',
  GRAMMAR_SYNTAX: '필수 문법 · 구문',
  DAILY_CONVERSATION: '일상 회화',
  PATTERN_DRILL: '패턴 따라하기',
  TRAVEL_SITUATIONAL: '여행 · 상황별',
  BIZ_CONVERSATION: '회의 · 오피스',
  EMAIL_PRESENTATION: '이메일 · 발표',
  TECH_CAREER: '직무 · IT',
  TOEIC: '토익 (TOEIC)',
  TEPS: '텝스 (TEPS)',
  SUNEUNG: '수능 · 내신',
  OPIC_TOS: '오픽 · 토스',
  JLPT: 'JLPT · JPT',
  NEWS_BRIEFING: '뉴스 · 시사',
  TALKS_PODCAST: '강연 · 팟캐스트',
  SCREEN_ENGLISH: '스크린 · 명대사',
  ENTERTAINMENT: '엔터 · 인터뷰',
};

export const SUBCATEGORY_TO_PRIMARY: Record<SubCategoryCode, PrimaryCategoryCode> = {
  STARTER_PHONICS: 'FOUNDATIONS',
  VOCAB_IDIOMS: 'FOUNDATIONS',
  GRAMMAR_SYNTAX: 'FOUNDATIONS',
  DAILY_CONVERSATION: 'SPEAKING',
  PATTERN_DRILL: 'SPEAKING',
  TRAVEL_SITUATIONAL: 'SPEAKING',
  BIZ_CONVERSATION: 'BUSINESS',
  EMAIL_PRESENTATION: 'BUSINESS',
  TECH_CAREER: 'BUSINESS',
  TOEIC: 'TEST_PREP',
  TEPS: 'TEST_PREP',
  SUNEUNG: 'TEST_PREP',
  OPIC_TOS: 'TEST_PREP',
  JLPT: 'TEST_PREP',
  NEWS_BRIEFING: 'NEWS_CULTURE',
  TALKS_PODCAST: 'NEWS_CULTURE',
  SCREEN_ENGLISH: 'NEWS_CULTURE',
  ENTERTAINMENT: 'NEWS_CULTURE',
};

/**
 * 유사 카테고리 교차 추천 관계 정의
 */
export interface SimilarSubCategoryRelation {
  /** 추천 대상 서브카테고리 */
  subCategory: SubCategoryCode;
  /** 연관 가중치 (0 ~ 1) */
  weight: number;
  /** 홈 피드 카드/섹션에 노출할 추천 사유 라벨 */
  reasonLabel: string;
}

/**
 * 서브카테고리 기반 교차 추천 매트릭스
 *
 * 예: TOEIC 학습자에게는 BIZ_CONVERSATION / VOCAB_IDIOMS / OPIC_TOS를 자연스럽게 교차 제안
 */
export const SIMILAR_SUBCATEGORY_MAP: Record<
  SubCategoryCode,
  SimilarSubCategoryRelation[]
> = {
  STARTER_PHONICS: [
    {
      subCategory: 'PATTERN_DRILL',
      weight: 0.95,
      reasonLabel: '입문 발음 학습자에게 추천하는 패턴 따라하기',
    },
    {
      subCategory: 'VOCAB_IDIOMS',
      weight: 0.85,
      reasonLabel: '기초 발음과 함께 다지는 필수 핵심 어휘',
    },
    {
      subCategory: 'DAILY_CONVERSATION',
      weight: 0.75,
      reasonLabel: '입문자가 부담 없이 듣는 쉬운 일상 회화',
    },
  ],
  VOCAB_IDIOMS: [
    {
      subCategory: 'DAILY_CONVERSATION',
      weight: 0.9,
      reasonLabel: '익힌 어휘·구동사를 바로 써먹는 일상 회화',
    },
    {
      subCategory: 'PATTERN_DRILL',
      weight: 0.85,
      reasonLabel: '핵심 단어를 문장으로 연결하는 패턴 훈련',
    },
    {
      subCategory: 'TOEIC',
      weight: 0.7,
      reasonLabel: '어휘력을 점수로 연결하는 토익 빈출 청해',
    },
  ],
  GRAMMAR_SYNTAX: [
    {
      subCategory: 'PATTERN_DRILL',
      weight: 0.9,
      reasonLabel: '문법 구조를 입으로 체화하는 패턴 따라하기',
    },
    {
      subCategory: 'SUNEUNG',
      weight: 0.8,
      reasonLabel: '구문 독해력과 직결되는 수능·내신 집중 훈련',
    },
    {
      subCategory: 'BIZ_CONVERSATION',
      weight: 0.7,
      reasonLabel: '정확한 문장으로 말하는 오피스 실무 회화',
    },
  ],
  DAILY_CONVERSATION: [
    {
      subCategory: 'PATTERN_DRILL',
      weight: 0.95,
      reasonLabel: '회화 응용력을 높이는 핵심 패턴 따라하기',
    },
    {
      subCategory: 'SCREEN_ENGLISH',
      weight: 0.88,
      reasonLabel: '영화·드라마 명대사로 익히는 생생한 스크린 · 명대사',
    },
    {
      subCategory: 'TRAVEL_SITUATIONAL',
      weight: 0.82,
      reasonLabel: '일상 표현을 그대로 활용하는 여행·상황별 회화',
    },
  ],
  PATTERN_DRILL: [
    {
      subCategory: 'DAILY_CONVERSATION',
      weight: 0.95,
      reasonLabel: '패턴 학습자에게 추천하는 실전 일상 회화',
    },
    {
      subCategory: 'TRAVEL_SITUATIONAL',
      weight: 0.85,
      reasonLabel: '익힌 패턴으로 바로 말하는 여행·상황별 영어',
    },
    {
      subCategory: 'OPIC_TOS',
      weight: 0.8,
      reasonLabel: '패턴 숙달로 등급을 올리는 오픽·토스 대비',
    },
  ],
  TRAVEL_SITUATIONAL: [
    {
      subCategory: 'DAILY_CONVERSATION',
      weight: 0.95,
      reasonLabel: '여행 영어를 일상으로 넓히는 생활 회화',
    },
    {
      subCategory: 'PATTERN_DRILL',
      weight: 0.85,
      reasonLabel: '상황별 응용이 빠른 필수 패턴 드릴',
    },
    {
      subCategory: 'VOCAB_IDIOMS',
      weight: 0.75,
      reasonLabel: '현지에서 자주 쓰이는 필수 구동사·표현',
    },
  ],
  BIZ_CONVERSATION: [
    {
      subCategory: 'EMAIL_PRESENTATION',
      weight: 0.92,
      reasonLabel: '오피스 회화와 함께 챙기는 비즈니스 이메일·발표',
    },
    {
      subCategory: 'TECH_CAREER',
      weight: 0.88,
      reasonLabel: '직장인을 위한 직무·IT 실무 영어',
    },
    {
      subCategory: 'TOEIC',
      weight: 0.78,
      reasonLabel: '실무 맥락과 맞닿아 있는 토익 비즈니스 청해',
    },
  ],
  EMAIL_PRESENTATION: [
    {
      subCategory: 'BIZ_CONVERSATION',
      weight: 0.95,
      reasonLabel: '발표·이메일에 이어 바로 쓰는 회의·오피스 회화',
    },
    {
      subCategory: 'TECH_CAREER',
      weight: 0.85,
      reasonLabel: '글로벌 협업과 리포트를 위한 직무·IT 영어',
    },
    {
      subCategory: 'GRAMMAR_SYNTAX',
      weight: 0.7,
      reasonLabel: '격식 있는 비즈니스 문장을 만드는 필수 구문',
    },
  ],
  TECH_CAREER: [
    {
      subCategory: 'BIZ_CONVERSATION',
      weight: 0.92,
      reasonLabel: 'IT·직무 영어와 함께 필요한 회의·협업 회화',
    },
    {
      subCategory: 'TALKS_PODCAST',
      weight: 0.82,
      reasonLabel: '최신 기술과 인사이트를 듣는 영어 강연·팟캐스트',
    },
    {
      subCategory: 'EMAIL_PRESENTATION',
      weight: 0.8,
      reasonLabel: '글로벌 팀 소통을 돕는 이메일·발표 영어',
    },
  ],
  TOEIC: [
    {
      subCategory: 'BIZ_CONVERSATION',
      weight: 0.95,
      reasonLabel: '토익 학습자에게 추천하는 비즈니스 회화',
    },
    {
      subCategory: 'VOCAB_IDIOMS',
      weight: 0.88,
      reasonLabel: '토익 빈출 어휘를 확장하는 핵심 구동사·표현',
    },
    {
      subCategory: 'OPIC_TOS',
      weight: 0.82,
      reasonLabel: '토익 리스닝 감각을 말하기로 잇는 오픽·토스',
    },
  ],
  TEPS: [
    {
      subCategory: 'NEWS_BRIEFING',
      weight: 0.92,
      reasonLabel: '텝스 고난도 청해에 최적화된 영어 뉴스 브리핑',
    },
    {
      subCategory: 'TALKS_PODCAST',
      weight: 0.86,
      reasonLabel: '논리적 청해력을 키우는 영어 강연·팟캐스트',
    },
    {
      subCategory: 'VOCAB_IDIOMS',
      weight: 0.8,
      reasonLabel: '텝스 독해·청해 어휘를 다지는 핵심 어휘',
    },
  ],
  SUNEUNG: [
    {
      subCategory: 'GRAMMAR_SYNTAX',
      weight: 0.92,
      reasonLabel: '수능·내신과 직결되는 필수 문법·구문',
    },
    {
      subCategory: 'VOCAB_IDIOMS',
      weight: 0.88,
      reasonLabel: '독해와 듣기를 잡아주는 핵심 어휘·구동사',
    },
    {
      subCategory: 'TALKS_PODCAST',
      weight: 0.72,
      reasonLabel: '배경지식과 장문 청해를 넓히는 강연·팟캐스트',
    },
  ],
  OPIC_TOS: [
    {
      subCategory: 'DAILY_CONVERSATION',
      weight: 0.95,
      reasonLabel: '오픽·토스 답변이 자연스러워지는 일상 회화',
    },
    {
      subCategory: 'PATTERN_DRILL',
      weight: 0.88,
      reasonLabel: '스피킹 시험 만능 템플릿용 패턴 따라하기',
    },
    {
      subCategory: 'BIZ_CONVERSATION',
      weight: 0.8,
      reasonLabel: '직장·회사 주제 대비를 위한 회의·오피스 회화',
    },
  ],
  JLPT: [
    {
      subCategory: 'VOCAB_IDIOMS',
      weight: 0.92,
      reasonLabel: 'JLPT·JPT 합격에 필수적인 핵심 어휘·표현',
    },
    {
      subCategory: 'GRAMMAR_SYNTAX',
      weight: 0.88,
      reasonLabel: '독해·청해 점수를 올려주는 필수 문법·구문',
    },
    {
      subCategory: 'DAILY_CONVERSATION',
      weight: 0.78,
      reasonLabel: '실전 청해 감각을 키우는 일상 회화',
    },
  ],
  NEWS_BRIEFING: [
    {
      subCategory: 'TALKS_PODCAST',
      weight: 0.92,
      reasonLabel: '뉴스 청취자에게 추천하는 심층 강연·팟캐스트',
    },
    {
      subCategory: 'TEPS',
      weight: 0.82,
      reasonLabel: '시사 청해력을 실력으로 검증하는 텝스 대비',
    },
    {
      subCategory: 'BIZ_CONVERSATION',
      weight: 0.76,
      reasonLabel: '글로벌 비즈니스 이슈와 연결되는 오피스 영어',
    },
  ],
  TALKS_PODCAST: [
    {
      subCategory: 'NEWS_BRIEFING',
      weight: 0.9,
      reasonLabel: '강연·팟캐스트와 함께 듣기 좋은 영어 뉴스',
    },
    {
      subCategory: 'ENTERTAINMENT',
      weight: 0.82,
      reasonLabel: '자연스러운 원어민 토크를 익히는 엔터·인터뷰',
    },
    {
      subCategory: 'TECH_CAREER',
      weight: 0.78,
      reasonLabel: '커리어 인사이트를 넓히는 직무·IT 영어',
    },
  ],
  SCREEN_ENGLISH: [
    {
      subCategory: 'DAILY_CONVERSATION',
      weight: 0.95,
      reasonLabel: '스크린 명대사를 실생활로 옮기는 일상 회화',
    },
    {
      subCategory: 'VOCAB_IDIOMS',
      weight: 0.88,
      reasonLabel: '영화·미드 속 원어민 구동사와 생생한 어휘',
    },
    {
      subCategory: 'ENTERTAINMENT',
      weight: 0.82,
      reasonLabel: '실제 원어민 토크와 리듬을 익히는 엔터·인터뷰',
    },
  ],
  ENTERTAINMENT: [
    {
      subCategory: 'SCREEN_ENGLISH',
      weight: 0.94,
      reasonLabel: '명장면 대사로 반복 쉐도잉하는 스크린 영어',
    },
    {
      subCategory: 'DAILY_CONVERSATION',
      weight: 0.9,
      reasonLabel: '인터뷰 속 원어민 표현을 내 말로 만드는 일상 회화',
    },
    {
      subCategory: 'VOCAB_IDIOMS',
      weight: 0.8,
      reasonLabel: '원어민 슬랭·구동사를 정리하는 핵심 어휘',
    },
  ],
};

/**
 * 온보딩 학습 목표 프리셋
 */
export interface GoalPreset {
  id: string;
  title: string;
  subtitle: string;
  primaryCategory: PrimaryCategoryCode;
  subCategories: SubCategoryCode[];
  recommendedLevel: LevelCode;
  defaultSkills: SkillCode[];
  targetDailyMinutes: number;
}

export const GOAL_PRESETS: GoalPreset[] = [
  {
    id: 'goal_starter_foundation',
    title: '입문 발음 · 기초 다지기',
    subtitle: '천천히 발음·구문·기초 단어를 반복하며 듣기·말하기 기초 열기',
    primaryCategory: 'FOUNDATIONS',
    subCategories: ['STARTER_PHONICS', 'VOCAB_IDIOMS', 'GRAMMAR_SYNTAX'],
    recommendedLevel: 'LV1_STARTER',
    defaultSkills: ['VOCAB', 'GRAMMAR', 'LISTENING'],
    targetDailyMinutes: 10,
  },
  {
    id: 'goal_daily_pattern',
    title: '매일 5~10분 회화 · 패턴 훈련',
    subtitle: '출퇴근길에 핵심 패턴과 일상 회화를 입으로 따라 말하기',
    primaryCategory: 'SPEAKING',
    subCategories: ['PATTERN_DRILL', 'DAILY_CONVERSATION', 'TRAVEL_SITUATIONAL'],
    recommendedLevel: 'LV2_BASIC',
    defaultSkills: ['PATTERN', 'SPEAKING', 'LISTENING'],
    targetDailyMinutes: 10,
  },
  {
    id: 'goal_business_career',
    title: '직장인 비즈니스 · IT 실무',
    subtitle: '회의, 이메일, 발표, 글로벌 협업 표현을 집중 쉐도잉',
    primaryCategory: 'BUSINESS',
    subCategories: ['BIZ_CONVERSATION', 'EMAIL_PRESENTATION', 'TECH_CAREER'],
    recommendedLevel: 'LV3_INTERMEDIATE',
    defaultSkills: ['SPEAKING', 'PATTERN', 'LISTENING'],
    targetDailyMinutes: 15,
  },
  {
    id: 'goal_test_toeic_opic',
    title: '토익 · 오픽 · 시험 단기 고득점',
    subtitle: '빈출 LC/스피킹 문장을 구간 반복과 PDF 학습지로 완전 정복',
    primaryCategory: 'TEST_PREP',
    subCategories: ['TOEIC', 'OPIC_TOS'],
    recommendedLevel: 'LV3_INTERMEDIATE',
    defaultSkills: ['LISTENING', 'SPEAKING', 'VOCAB'],
    targetDailyMinutes: 20,
  },
  {
    id: 'goal_academic_exam',
    title: '수능 · 텝스 고난도 청해·구문',
    subtitle: '정확한 구문 분석과 고밀도 청해 훈련으로 실전 감각 유지',
    primaryCategory: 'TEST_PREP',
    subCategories: ['SUNEUNG', 'TEPS'],
    recommendedLevel: 'LV3_INTERMEDIATE',
    defaultSkills: ['LISTENING', 'GRAMMAR', 'VOCAB'],
    targetDailyMinutes: 20,
  },
  {
    id: 'goal_screen_english',
    title: '스크린 · 명대사 쉐도잉',
    subtitle: '영화·드라마·애니메이션 명장면 대사로 듣기와 회화를 함께 훈련',
    primaryCategory: 'NEWS_CULTURE',
    subCategories: ['SCREEN_ENGLISH', 'ENTERTAINMENT', 'DAILY_CONVERSATION'],
    recommendedLevel: 'LV2_BASIC',
    defaultSkills: ['LISTENING', 'SPEAKING', 'VOCAB'],
    targetDailyMinutes: 15,
  },
  {
    id: 'goal_news_talks',
    title: '뉴스 · 강연 원어민 리스닝',
    subtitle: '시사 뉴스, 강연, 원어민 팟캐스트로 실전 청해 확장',
    primaryCategory: 'NEWS_CULTURE',
    subCategories: ['NEWS_BRIEFING', 'TALKS_PODCAST', 'ENTERTAINMENT'],
    recommendedLevel: 'LV4_ADVANCED',
    defaultSkills: ['LISTENING', 'VOCAB'],
    targetDailyMinutes: 15,
  },
];

export const EN_ONLY_SUBCATEGORIES: ReadonlySet<SubCategoryCode> = new Set([
  'TOEIC',
  'TEPS',
  'SUNEUNG',
  'OPIC_TOS',
]);

export const JA_ONLY_SUBCATEGORIES: ReadonlySet<SubCategoryCode> = new Set([
  'JLPT',
]);

/**
 * 선택된 학습 언어 필터에서 해당 서브카테고리가 노출되어야 하는지 판별합니다.
 */
export function isSubCategoryAllowedForRegion(
  sub: SubCategoryCode,
  region: StudyRegionFilter
): boolean {
  if (region === 'ja' || region === 'jp') {
    return !EN_ONLY_SUBCATEGORIES.has(sub);
  }
  if (region === 'de') {
    return !EN_ONLY_SUBCATEGORIES.has(sub) && !JA_ONLY_SUBCATEGORIES.has(sub);
  }
  if (region === 'en' || region === 'us' || region === 'gb') {
    return !JA_ONLY_SUBCATEGORIES.has(sub);
  }
  return true;
}

/**
 * 국가/언어 필터에 맞게 서브카테고리가 정리된 분류 트리를 반환합니다.
 */
export function getPodcastTaxonomyForRegion(
  region: StudyRegionFilter
): PrimaryCategoryMeta[] {
  return PODCAST_TAXONOMY.map((cat) => ({
    ...cat,
    subcategories: cat.subcategories.filter((sub) =>
      isSubCategoryAllowedForRegion(sub.code, region)
    ),
  })).filter((cat) => cat.subcategories.length > 0);
}

export const getTaxonomyForRegion = getPodcastTaxonomyForRegion;

/**
 * 서브카테고리 코드에 해당하는 한국어 라벨을 반환합니다.
 */
export function getSubCategoryLabel(code: SubCategoryCode): string {
  return SUBCATEGORY_LABELS[code] ?? code;
}

/**
 * 서브카테고리 코드가 속한 상위 PrimaryCategoryCode를 반환합니다.
 */
export function getPrimaryCategoryForSub(
  code: SubCategoryCode
): PrimaryCategoryCode {
  return SUBCATEGORY_TO_PRIMARY[code];
}

/**
 * 유사 서브카테고리 목록을 가중치 내림차순으로 반환합니다.
 */
export function getSimilarSubCategories(
  code: SubCategoryCode
): SimilarSubCategoryRelation[] {
  return [...(SIMILAR_SUBCATEGORY_MAP[code] ?? [])].sort(
    (a, b) => b.weight - a.weight
  );
}
