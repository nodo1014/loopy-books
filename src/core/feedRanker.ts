import {
  DEFAULT_STUDY_REGION,
  matchesStudyRegion,
  StudyRegionFilter,
} from '../constants/languages';
import {
  EN_ONLY_SUBCATEGORIES,
  JA_ONLY_SUBCATEGORIES,
  LEVEL_LABELS,
  LEVEL_ORDER,
  LevelCode,
  NEXT_LEVEL_MAP,
  PrimaryCategoryCode,
  SIMILAR_SUBCATEGORY_MAP,
  SkillCode,
  SUBCATEGORY_LABELS,
  SUBCATEGORY_TO_PRIMARY,
  SubCategoryCode,
} from '../constants/taxonomy';
import {
  BookEpisode,
  BookShow,
  CuratedCatalogFeed,
  HomeFeedItem,
  HomeFeedSection,
  ImportedBookCourse,
  Publisher,
  StudyProgressRecord,
  UserFeedProfile,
} from '../types/feed';

export interface ShowScoreBreakdown {
  score: number;
  completionRate: number;
  completedCount: number;
  totalCount: number;
}

export interface InferredTitleSignals {
  primaryCategory?: PrimaryCategoryCode;
  subCategories: SubCategoryCode[];
  skills: SkillCode[];
  suggestedLevel?: LevelCode;
  affinityBoosts: Partial<Record<SubCategoryCode, number>>;
  matchedKeywords: string[];
}

export interface BuildHomeFeedOptions {
  /** 섹션당 최대 노출 시리즈 수 (기본값: 8) */
  maxItemsPerSection?: number;
  /** 현재 레벨 숙련 여부와 무관하게 step_up 섹션을 미리보기 형태로 포함할지 여부 */
  forceIncludeStepUp?: boolean;
  /** 사용자가 팔로우(구독)한 시리즈 ID 목록 (로컬 행동 가중치 보정용) */
  followedShowIds?: string[];
  /** 선택된 국가/언어 필터 (기본값: profile.selectedRegion ?? 'all') */
  region?: StudyRegionFilter;
}

interface TitleKeywordRule {
  subCategory: SubCategoryCode;
  skills: SkillCode[];
  keywords: string[];
  boost: number;
  suggestedLevel?: LevelCode;
}

const TITLE_KEYWORD_RULES: TitleKeywordRule[] = [
  {
    subCategory: 'TOEIC',
    skills: ['LISTENING', 'VOCAB'],
    keywords: ['toeic', '토익', 'part 1', 'part 2', 'part 3', 'part 4', 'lc', 'rc'],
    boost: 16,
    suggestedLevel: 'LV3_INTERMEDIATE',
  },
  {
    subCategory: 'TEPS',
    skills: ['LISTENING', 'VOCAB'],
    keywords: ['teps', '텝스'],
    boost: 16,
    suggestedLevel: 'LV4_ADVANCED',
  },
  {
    subCategory: 'SUNEUNG',
    skills: ['LISTENING', 'GRAMMAR'],
    keywords: ['수능', '평가원', '모의고사', '내신', '듣기평가'],
    boost: 16,
    suggestedLevel: 'LV3_INTERMEDIATE',
  },
  {
    subCategory: 'OPIC_TOS',
    skills: ['SPEAKING', 'PATTERN'],
    keywords: ['opic', '오픽', '토스', '토익스피킹', 'toeic speaking', '서베이', '돌발'],
    boost: 16,
    suggestedLevel: 'LV3_INTERMEDIATE',
  },
  {
    subCategory: 'JLPT',
    skills: ['LISTENING', 'VOCAB', 'GRAMMAR'],
    keywords: ['jlpt', 'jpt', '한끝', 'n1', 'n2', 'n3', 'n4', 'n5'],
    boost: 16,
    suggestedLevel: 'LV3_INTERMEDIATE',
  },
  {
    subCategory: 'BIZ_CONVERSATION',
    skills: ['SPEAKING', 'PATTERN'],
    keywords: ['business', '비즈니스', '회의', '미팅', 'meeting', '오피스', '직장인', '협상'],
    boost: 14,
    suggestedLevel: 'LV3_INTERMEDIATE',
  },
  {
    subCategory: 'EMAIL_PRESENTATION',
    skills: ['SPEAKING', 'GRAMMAR'],
    keywords: ['email', '이메일', 'presentation', '프레젠테이션', '발표', '보고서', 'pitch'],
    boost: 14,
    suggestedLevel: 'LV3_INTERMEDIATE',
  },
  {
    subCategory: 'TECH_CAREER',
    skills: ['SPEAKING', 'VOCAB'],
    keywords: ['it', '개발자', 'tech', 'standup', '스탠드업', '프로덕트', '면접', 'interview'],
    boost: 14,
    suggestedLevel: 'LV3_INTERMEDIATE',
  },
  {
    subCategory: 'PATTERN_DRILL',
    skills: ['PATTERN', 'SPEAKING'],
    keywords: ['패턴', 'pattern', '무작정 따라하기', '233', '입트영', '드릴', 'drill', '쉐도잉', 'shadowing'],
    boost: 14,
    suggestedLevel: 'LV2_BASIC',
  },
  {
    subCategory: 'DAILY_CONVERSATION',
    skills: ['SPEAKING', 'LISTENING'],
    keywords: ['일상', '생활영어', '회화', 'conversation', 'daily', '스몰토크', 'small talk'],
    boost: 12,
    suggestedLevel: 'LV2_BASIC',
  },
  {
    subCategory: 'TRAVEL_SITUATIONAL',
    skills: ['SPEAKING', 'LISTENING'],
    keywords: ['여행', 'travel', '공항', 'airport', '호텔', 'hotel', '식당', '입국'],
    boost: 14,
    suggestedLevel: 'LV2_BASIC',
  },
  {
    subCategory: 'STARTER_PHONICS',
    skills: ['SPEAKING', 'LISTENING'],
    keywords: ['왕초보', '초보', '기초', '입문', '파닉스', 'phonics', '발음', '연음', 'beginner', 'starter'],
    boost: 15,
    suggestedLevel: 'LV1_STARTER',
  },
  {
    subCategory: 'VOCAB_IDIOMS',
    skills: ['VOCAB', 'LISTENING'],
    keywords: ['단어', '어휘', '영단어', 'vocab', 'vocabulary', '구동사', 'phrasal', '숙어', 'idiom', '슬랭'],
    boost: 14,
    suggestedLevel: 'LV2_BASIC',
  },
  {
    subCategory: 'GRAMMAR_SYNTAX',
    skills: ['GRAMMAR', 'PATTERN'],
    keywords: ['문법', 'grammar', '구문', '시제', '전치사', '관계대명사'],
    boost: 14,
    suggestedLevel: 'LV2_BASIC',
  },
  {
    subCategory: 'NEWS_BRIEFING',
    skills: ['LISTENING', 'VOCAB'],
    keywords: ['뉴스', 'news', 'bbc', 'cnn', 'voa', 'npr', '시사', '브리핑'],
    boost: 14,
    suggestedLevel: 'LV3_INTERMEDIATE',
  },
  {
    subCategory: 'TALKS_PODCAST',
    skills: ['LISTENING', 'VOCAB'],
    keywords: ['ted', '강연', 'podcast', '팟캐스트', 'lecture', 'talk'],
    boost: 13,
    suggestedLevel: 'LV3_INTERMEDIATE',
  },
  {
    subCategory: 'SCREEN_ENGLISH',
    skills: ['LISTENING', 'SPEAKING', 'VOCAB'],
    keywords: ['스크린', '스크린영어', 'screen', '명대사', '영화', '미드', '시트콤', '애니', 'movie'],
    boost: 14,
    suggestedLevel: 'LV2_BASIC',
  },
  {
    subCategory: 'ENTERTAINMENT',
    skills: ['LISTENING', 'SPEAKING'],
    keywords: ['인터뷰', '쇼츠', 'shorts', '토크쇼', '예능', 'vlog'],
    boost: 12,
    suggestedLevel: 'LV2_BASIC',
  },
];

const IDEAL_WPM_RANGE: Record<LevelCode, { min: number; max: number }> = {
  LV1_STARTER: { min: 70, max: 110 },
  LV2_BASIC: { min: 95, max: 135 },
  LV3_INTERMEDIATE: { min: 120, max: 158 },
  LV4_ADVANCED: { min: 140, max: 190 },
};

const QUICK_DRILL_MIN_SECONDS = 60;
const QUICK_DRILL_MAX_SECONDS = 360; // 1~6분 핵심 반복 기준
const SHORT_MAX_SECONDS = 59; // 1분 미만 스낵 쇼츠 기준
const MAX_AFFINITY_WEIGHT = 50;

/**
 * 코스 또는 MP3 교재 제목에서 카테고리·스킬·난이도·선호 가중치 신호를 추론합니다.
 */
export function inferSignalsFromTitle(title: string): InferredTitleSignals {
  const normalized = title.trim().toLowerCase();
  if (!normalized) {
    return {
      subCategories: [],
      skills: [],
      affinityBoosts: {},
      matchedKeywords: [],
    };
  }

  const subCategories: SubCategoryCode[] = [];
  const skillSet = new Set<SkillCode>();
  const matchedKeywords: string[] = [];
  const affinityBoosts: Partial<Record<SubCategoryCode, number>> = {};
  let suggestedLevel: LevelCode | undefined;

  for (const rule of TITLE_KEYWORD_RULES) {
    const hits = rule.keywords.filter((kw) => normalized.includes(kw));
    if (hits.length === 0) continue;

    if (!subCategories.includes(rule.subCategory)) {
      subCategories.push(rule.subCategory);
    }
    for (const s of rule.skills) {
      skillSet.add(s);
    }
    for (const hit of hits) {
      if (!matchedKeywords.includes(hit)) {
        matchedKeywords.push(hit);
      }
    }

    const extraHitBonus = Math.min(8, (hits.length - 1) * 3);
    const totalBoost = rule.boost + extraHitBonus;
    affinityBoosts[rule.subCategory] = Math.max(
      affinityBoosts[rule.subCategory] ?? 0,
      totalBoost
    );

    if (!suggestedLevel && rule.suggestedLevel) {
      suggestedLevel = rule.suggestedLevel;
    }
  }

  const hasJapaneseSignal =
    /[\u3040-\u30ff]/.test(normalized) || normalized.includes('일본어');
  const hasGermanSignal = normalized.includes('독일어') || normalized.includes('german');

  const filteredSubCategories = hasGermanSignal
    ? subCategories.filter(
        (sub) => !EN_ONLY_SUBCATEGORIES.has(sub) && !JA_ONLY_SUBCATEGORIES.has(sub)
      )
    : hasJapaneseSignal
      ? subCategories.filter((sub) => !EN_ONLY_SUBCATEGORIES.has(sub))
      : subCategories;

  if (hasJapaneseSignal || hasGermanSignal) {
    for (const sub of Object.keys(affinityBoosts) as SubCategoryCode[]) {
      if (
        EN_ONLY_SUBCATEGORIES.has(sub) ||
        (hasGermanSignal && JA_ONLY_SUBCATEGORIES.has(sub))
      ) {
        delete affinityBoosts[sub];
      }
    }
    if (
      filteredSubCategories.length === 0 &&
      (normalized.includes('입문') ||
        normalized.includes('기초') ||
        normalized.includes('첫걸음') ||
        normalized.includes('무작정') ||
        normalized.includes('히라가나') ||
        normalized.includes('가타카나'))
    ) {
      filteredSubCategories.push('STARTER_PHONICS');
      skillSet.add('SPEAKING');
      skillSet.add('LISTENING');
      affinityBoosts.STARTER_PHONICS = 14;
      if (!suggestedLevel) suggestedLevel = 'LV1_STARTER';
    }
  }

  const primaryCategory =
    filteredSubCategories.length > 0
      ? SUBCATEGORY_TO_PRIMARY[filteredSubCategories[0]]
      : undefined;

  return {
    primaryCategory,
    subCategories: filteredSubCategories,
    skills: Array.from(skillSet),
    suggestedLevel,
    affinityBoosts,
    matchedKeywords,
  };
}

/**
 * 하위 호환용 별칭 (교재/수동 코스 제목 신호 추론)
 */
export const inferSignalsFromManualUrlTitle = inferSignalsFromTitle;

/**
 * 추론된 신호의 선호 가중치를 UserFeedProfile에 병합합니다 (순수 함수).
 */
export function applySignalBoostsToProfile(
  profile: UserFeedProfile,
  signals: InferredTitleSignals
): UserFeedProfile {
  const nextWeights: Partial<Record<SubCategoryCode, number>> = {
    ...profile.subCategoryAffinityWeights,
  };

  for (const [sub, boost] of Object.entries(signals.affinityBoosts) as [
    SubCategoryCode,
    number,
  ][]) {
    const prev = nextWeights[sub] ?? 0;
    nextWeights[sub] = Math.min(MAX_AFFINITY_WEIGHT, prev + boost);
  }

  return {
    ...profile,
    subCategoryAffinityWeights: nextWeights,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * 로컬 학습 이력(진도·완주·회독·북마크·팔로우)을 바탕으로
 * 시리즈별 서브카테고리 행동 가중치를 실시간 계산합니다.
 */
export function computeBehaviorAffinityWeights(
  shows: BookShow[],
  progressMap: Record<string, StudyProgressRecord>,
  followedShowIds: string[] = []
): Partial<Record<SubCategoryCode, number>> {
  const weights: Partial<Record<SubCategoryCode, number>> = {};
  const showById = new Map<string, BookShow>();
  for (const show of shows) {
    showById.set(show.showId, show);
  }

  const addWeight = (sub: SubCategoryCode, delta: number) => {
    const current = weights[sub] ?? 0;
    weights[sub] = Math.min(MAX_AFFINITY_WEIGHT, current + delta);
  };

  for (const showId of followedShowIds) {
    const show = showById.get(showId);
    if (show) {
      addWeight(show.subCategory, 8);
    }
  }

  for (const record of Object.values(progressMap)) {
    const show = showById.get(record.showId);
    if (!show) continue;

    let delta = 2;
    if (record.completed) delta += 5;
    if (record.playCount > 1) delta += Math.min(6, (record.playCount - 1) * 2);
    if ((record.bookmarkedSentenceCount ?? 0) > 0) {
      delta += Math.min(4, record.bookmarkedSentenceCount ?? 0);
    }
    addWeight(show.subCategory, delta);
  }

  return weights;
}

/**
 * 시리즈의 상세 랭킹 점수 및 학습 통계 계산
 */
export function explainShowScore(
  show: BookShow,
  episodes: BookEpisode[],
  profile: UserFeedProfile,
  progressMap: Record<string, StudyProgressRecord>
): ShowScoreBreakdown {
  const showEpisodes = episodes.filter((ep) => ep.showId === show.showId);
  const embeddableEpisodes = showEpisodes.filter(
    (ep) => ep.embeddable || ep.sourceType === 'local_mp3'
  );

  if (embeddableEpisodes.length === 0) {
    return {
      score: 0,
      completionRate: 0,
      completedCount: 0,
      totalCount: showEpisodes.length,
    };
  }

  const totalCount = showEpisodes.length;
  let completedCount = 0;
  for (const ep of showEpisodes) {
    if (progressMap[ep.episodeId]?.completed) {
      completedCount += 1;
    }
  }
  const completionRate = totalCount > 0 ? completedCount / totalCount : 0;

  let score = 10;

  // 1. 온보딩 목표 일치 (최대 34점)
  if (profile.selectedSubCategories.includes(show.subCategory)) {
    score += 34;
  } else if (
    show.secondarySubCategories?.some((sub) =>
      profile.selectedSubCategories.includes(sub)
    )
  ) {
    score += 20;
  } else if (profile.selectedPrimaryCategories.includes(show.primaryCategory)) {
    score += 14;
  }

  // 2. 학습/행동 기반 누적 관심 가중치 (최대 24점)
  const primaryAffinity =
    profile.subCategoryAffinityWeights[show.subCategory] ?? 0;
  const secondaryAffinity = (show.secondarySubCategories ?? []).reduce(
    (max, sub) => Math.max(max, profile.subCategoryAffinityWeights[sub] ?? 0),
    0
  );
  score += Math.min(24, primaryAffinity * 0.48 + secondaryAffinity * 0.22);

  // 3. 난이도 적합도 (-12 ~ +22점)
  const levelDiff = LEVEL_ORDER[show.level] - LEVEL_ORDER[profile.level];
  if (levelDiff === 0) {
    score += 22;
  } else if (levelDiff === 1) {
    score += 8;
  } else if (levelDiff === -1) {
    score += 7;
  } else {
    score -= 12;
  }

  // 4. 말하기 속도(WPM) 적합도 (-4 ~ +10점)
  const wpmList = embeddableEpisodes
    .map((ep) => ep.wpm)
    .filter((v): v is number => typeof v === 'number' && v > 0);
  if (wpmList.length > 0) {
    const avgWpm = wpmList.reduce((a, b) => a + b, 0) / wpmList.length;
    const range = IDEAL_WPM_RANGE[profile.level];
    if (avgWpm >= range.min && avgWpm <= range.max) {
      score += 10;
    } else if (avgWpm > range.max + 25 && levelDiff > 0) {
      score -= 4;
    }
  }

  // 5. 교재 PDF 학습지 보유 보너스 (+5점)
  const hasAnyPdf =
    Boolean(show.defaultPdf) || embeddableEpisodes.some((ep) => Boolean(ep.pdf));
  if (hasAnyPdf) {
    score += 5;
  }

  // 6. 선호 일일 학습 시간 적합도 (+6점)
  if (profile.preferredDailyMinutes && embeddableEpisodes.length > 0) {
    const targetSec = profile.preferredDailyMinutes * 60;
    const avgDuration =
      embeddableEpisodes.reduce((acc, ep) => acc + ep.durationSeconds, 0) /
      embeddableEpisodes.length;
    if (Math.abs(avgDuration - targetSec) <= 240) {
      score += 6;
    }
  }

  // 7. 이미 100% 완주한 시리즈는 신규 추천에서 약간 뒤로 배치 (복습용은 별도)
  if (totalCount > 0 && completionRate >= 1) {
    score -= 8;
  }

  // 8. 도서 출간일 / 자료 등록일 최신성 보너스 (최대 +3점)
  if (show.publishedAt) {
    const pubMs = Date.parse(show.publishedAt);
    if (Number.isFinite(pubMs)) {
      const ageDays = (Date.now() - pubMs) / (1000 * 60 * 60 * 24);
      if (ageDays <= 365) {
        score += 3;
      } else if (ageDays <= 365 * 3) {
        score += 1.5;
      }
    }
  }

  return {
    score: Math.max(1, Math.round(score * 10) / 10),
    completionRate,
    completedCount,
    totalCount,
  };
}

/**
 * 사용자 프로필 및 학습 이력을 기준으로 시리즈의 개인화 추천 점수를 계산합니다.
 */
export function scoreShowForUser(
  show: BookShow,
  episodes: BookEpisode[],
  profile: UserFeedProfile,
  progressMap: Record<string, StudyProgressRecord>
): number {
  return explainShowScore(show, episodes, profile, progressMap).score;
}

function formatRemainingTimeLabel(
  lastPositionSec: number,
  durationSec: number
): string {
  const remaining = Math.max(0, durationSec - lastPositionSec);
  if (remaining < 60) {
    return `${Math.max(1, Math.round(remaining))}초 남음`;
  }
  return `${Math.max(1, Math.round(remaining / 60))}분 남음`;
}

function getShowHasPdf(show: BookShow, episodes: BookEpisode[]): boolean {
  return Boolean(show.defaultPdf) || episodes.some((ep) => Boolean(ep.pdf));
}

function sortEpisodesAscending(episodes: BookEpisode[]): BookEpisode[] {
  return [...episodes].sort((a, b) => {
    if (
      typeof a.uploadOrder === 'number' &&
      typeof b.uploadOrder === 'number' &&
      a.uploadOrder !== b.uploadOrder
    ) {
      return a.uploadOrder - b.uploadOrder;
    }
    const tsA = a.publishedAt ? Date.parse(a.publishedAt) : NaN;
    const tsB = b.publishedAt ? Date.parse(b.publishedAt) : NaN;
    if (Number.isFinite(tsA) && Number.isFinite(tsB) && tsA !== tsB) {
      return tsA - tsB;
    }
    return a.orderIndex - b.orderIndex;
  });
}

function isEmbeddableEpisode(ep: BookEpisode): boolean {
  return ep.embeddable || ep.sourceType === 'local_mp3';
}

function isShortEpisode(ep: BookEpisode): boolean {
  return Boolean(
    ep.isShort || (ep.durationSeconds > 0 && ep.durationSeconds <= SHORT_MAX_SECONDS)
  );
}

/**
 * Apple Podcasts 스타일 홈 큐레이션 피드 섹션을 생성합니다.
 *
 * 1) continue_learning (이어서 학습하기 — 독립 섹션)
 * 2) goal_matches (목표 맞춤 시리즈)
 * 3) similar_categories (유사 카테고리 교차 추천)
 * 4) quick_drills (1~6분 핵심 반복 — 쇼츠 제외)
 * 5) snack_shorts (1분 미만 스낵 쇼츠)
 * 6) step_up (현재 레벨 완주/숙련 시 다음 레벨 도전)
 */
export function buildHomeFeedSections(
  catalog: CuratedCatalogFeed,
  profile: UserFeedProfile,
  progressMap: Record<string, StudyProgressRecord>,
  importedCourses: ImportedBookCourse[] = [],
  options: BuildHomeFeedOptions = {}
): HomeFeedSection[] {
  const maxItems = options.maxItemsPerSection ?? 8;

  // 큐레이션 카탈로그 + 로컬 MP3 ZIP 임포트 코스 통합 뷰 구성
  const publisherMap = new Map<string, Publisher>();
  for (const pub of catalog.publishers) {
    publisherMap.set(pub.publisherId, pub);
  }

  const activeRegion: StudyRegionFilter =
    options.region ?? profile.selectedRegion ?? DEFAULT_STUDY_REGION;

  const regionShows: BookShow[] = catalog.shows.filter((show) =>
    matchesStudyRegion(show, activeRegion)
  );
  const allEpisodes: BookEpisode[] = [...catalog.episodes];
  const seenShowIds = new Set(regionShows.map((s) => s.showId));

  for (const course of importedCourses) {
    if (
      !seenShowIds.has(course.show.showId) &&
      matchesStudyRegion(course.show, activeRegion)
    ) {
      regionShows.push(course.show);
      seenShowIds.add(course.show.showId);
    }
    allEpisodes.push(...course.episodes);
  }

  // 로컬 학습 행동(진도·팔로우)을 프로필 가중치와 결합해 실시간 개인화 반영
  const behaviorWeights = computeBehaviorAffinityWeights(
    regionShows,
    progressMap,
    options.followedShowIds ?? []
  );
  const mergedWeights: Partial<Record<SubCategoryCode, number>> = {
    ...profile.subCategoryAffinityWeights,
  };
  for (const [sub, weight] of Object.entries(behaviorWeights) as [
    SubCategoryCode,
    number,
  ][]) {
    mergedWeights[sub] = Math.min(
      MAX_AFFINITY_WEIGHT,
      (mergedWeights[sub] ?? 0) + weight
    );
  }
  const effectiveProfile: UserFeedProfile = {
    ...profile,
    subCategoryAffinityWeights: mergedWeights,
  };

  const episodesByShow = new Map<string, BookEpisode[]>();
  for (const ep of allEpisodes) {
    const list = episodesByShow.get(ep.showId) ?? [];
    list.push(ep);
    episodesByShow.set(ep.showId, list);
  }

  const scoreCache = new Map<string, ShowScoreBreakdown>();
  for (const show of regionShows) {
    const eps = sortEpisodesAscending(episodesByShow.get(show.showId) ?? []);
    episodesByShow.set(show.showId, eps);
    scoreCache.set(
      show.showId,
      explainShowScore(show, eps, effectiveProfile, progressMap)
    );
  }

  // 재생 가능한 에피소드가 0개인 시리즈는 모든 추천에서 제외
  const allShows = regionShows.filter(
    (show) => (scoreCache.get(show.showId)?.score ?? 0) > 0
  );

  const sections: HomeFeedSection[] = [];

  // -------------------------------------------------------------------------
  // 1. continue_learning (이어서 학습하기 — 다른 섹션과 독립)
  // -------------------------------------------------------------------------
  const showLastActivity = new Map<
    string,
    { latestAt: string; latestRecord: StudyProgressRecord }
  >();

  for (const record of Object.values(progressMap)) {
    const prev = showLastActivity.get(record.showId);
    if (!prev || record.lastStudiedAt > prev.latestAt) {
      showLastActivity.set(record.showId, {
        latestAt: record.lastStudiedAt,
        latestRecord: record,
      });
    }
  }

  const continueItems: { sortKey: string; item: HomeFeedItem }[] = [];
  for (const [showId, activity] of showLastActivity.entries()) {
    const show = allShows.find((s) => s.showId === showId);
    if (!show) continue;
    const eps = (episodesByShow.get(showId) ?? []).filter(isEmbeddableEpisode);
    if (eps.length === 0) continue;

    const breakdown = scoreCache.get(showId)!;
    const { latestRecord } = activity;
    const currentEpIndex = eps.findIndex(
      (ep) => ep.episodeId === latestRecord.episodeId
    );
    const currentEp = currentEpIndex >= 0 ? eps[currentEpIndex] : eps[0];

    let highlightEpisode = currentEp;
    let reasonLabel = '';

    if (latestRecord.completed) {
      // 직전 에피소드를 완료했으면 다음 미완료 Unit으로 자동 연결
      const nextUnfinished =
        eps.slice(currentEpIndex + 1).find((ep) => !progressMap[ep.episodeId]?.completed) ??
        eps.find((ep) => !progressMap[ep.episodeId]?.completed);
      if (nextUnfinished) {
        highlightEpisode = nextUnfinished;
        reasonLabel = `다음 학습 · ${nextUnfinished.title}`;
      } else {
        // 모든 에피소드를 완주한 경우 회독 복습용으로 첫 번째 에피소드 연결
        highlightEpisode = eps[0];
        const minPlayCount = Math.max(1, latestRecord.playCount);
        reasonLabel = `완주 완료 (${minPlayCount}회독) · 처음부터 다시 듣기`;
      }
    } else {
      const remainingText = formatRemainingTimeLabel(
        latestRecord.lastPositionSec,
        latestRecord.durationSec || currentEp.durationSeconds
      );
      reasonLabel = `${remainingText} · ${currentEp.title}`;
    }

    continueItems.push({
      sortKey: activity.latestAt,
      item: {
        show,
        publisher: publisherMap.get(show.publisherId),
        score: breakdown.score,
        reasonLabel,
        highlightEpisode,
        matchedSubCategory: show.subCategory,
        hasPdf: getShowHasPdf(show, eps),
        completionRate: breakdown.completionRate,
      },
    });
  }

  continueItems.sort((a, b) => b.sortKey.localeCompare(a.sortKey));
  if (continueItems.length > 0) {
    sections.push({
      id: 'continue_learning',
      title: '이어서 학습하기',
      subtitle: '최근 듣던 문장과 다음 Unit으로 바로 연결합니다',
      items: continueItems.slice(0, maxItems).map((entry) => entry.item),
    });
  }

  // 탐색형 캐러셀(goal_matches, similar_categories, quick_drills, step_up) 간 중복 카드 방지
  const usedShowIds = new Set<string>();

  // -------------------------------------------------------------------------
  // 2. goal_matches (목표 맞춤 시리즈)
  // -------------------------------------------------------------------------
  const curatedShows = catalog.shows.filter((show) => {
    if (!matchesStudyRegion(show, activeRegion)) return false;
    const breakdown = scoreCache.get(show.showId);
    return Boolean(breakdown && breakdown.score > 0);
  });

  const nonSnackCuratedShows = curatedShows.filter(
    (show) => show.showType !== 'snack'
  );
  const goalCandidatePool =
    nonSnackCuratedShows.length > 0 ? nonSnackCuratedShows : curatedShows;

  const hasExplicitGoal =
    effectiveProfile.selectedSubCategories.length > 0 ||
    effectiveProfile.selectedPrimaryCategories.length > 0;

  const filteredGoalShows = goalCandidatePool.filter((show) => {
    if (!hasExplicitGoal) return true;
    return (
      effectiveProfile.selectedSubCategories.includes(show.subCategory) ||
      Boolean(
        show.secondarySubCategories?.some((sub) =>
          effectiveProfile.selectedSubCategories.includes(sub)
        )
      ) ||
      effectiveProfile.selectedPrimaryCategories.includes(show.primaryCategory)
    );
  });

  const isFallbackGoal = !hasExplicitGoal || filteredGoalShows.length === 0;
  const effectiveGoalShows =
    filteredGoalShows.length > 0 ? filteredGoalShows : goalCandidatePool;
  const goalLimit =
    isFallbackGoal && goalCandidatePool.length > 3
      ? Math.min(maxItems, Math.max(3, Math.ceil(goalCandidatePool.length * 0.45)))
      : maxItems;

  const goalMatches = effectiveGoalShows
    .map((show): HomeFeedItem => {
      const eps = (episodesByShow.get(show.showId) ?? []).filter(isEmbeddableEpisode);
      const breakdown = scoreCache.get(show.showId)!;
      const nextEp =
        eps.find((ep) => !progressMap[ep.episodeId]?.completed) ?? eps[0];
      return {
        show,
        publisher: publisherMap.get(show.publisherId),
        score: breakdown.score,
        reasonLabel: `${SUBCATEGORY_LABELS[show.subCategory]} · ${LEVEL_LABELS[show.level]}`,
        highlightEpisode: nextEp,
        matchedSubCategory: show.subCategory,
        hasPdf: getShowHasPdf(show, eps),
        completionRate: breakdown.completionRate,
      };
    })
    .sort((a, b) => {
      if (Math.abs(b.score - a.score) >= 0.01) return b.score - a.score;
      const tsA = a.show.publishedAt ? Date.parse(a.show.publishedAt) : 0;
      const tsB = b.show.publishedAt ? Date.parse(b.show.publishedAt) : 0;
      return (Number.isFinite(tsB) ? tsB : 0) - (Number.isFinite(tsA) ? tsA : 0);
    })
    .slice(0, goalLimit);

  if (goalMatches.length > 0) {
    for (const item of goalMatches) {
      usedShowIds.add(item.show.showId);
    }
    sections.push({
      id: 'goal_matches',
      title: '목표 맞춤 시리즈',
      subtitle: hasExplicitGoal
        ? `${LEVEL_LABELS[effectiveProfile.level]} 레벨과 학습 목표에 맞춘 추천 교재`
        : `${LEVEL_LABELS[effectiveProfile.level]} 레벨 학습자를 위한 인기 교재 피드`,
      items: goalMatches,
    });
  }

  // -------------------------------------------------------------------------
  // 3. similar_categories (유사 카테고리 교차 추천)
  // -------------------------------------------------------------------------
  const seedSubCategories: SubCategoryCode[] = [
    ...effectiveProfile.selectedSubCategories,
  ];
  const sortedAffinitySubs = (
    Object.entries(effectiveProfile.subCategoryAffinityWeights) as [
      SubCategoryCode,
      number,
    ][]
  )
    .filter(([, weight]) => (weight ?? 0) >= 6)
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
    .map(([sub]) => sub);

  for (const sub of sortedAffinitySubs) {
    if (!seedSubCategories.includes(sub)) {
      seedSubCategories.push(sub);
    }
  }
  if (seedSubCategories.length === 0) {
    if (activeRegion === 'ja' || activeRegion === 'jp' || activeRegion === 'de') {
      seedSubCategories.push('STARTER_PHONICS', 'DAILY_CONVERSATION', 'PATTERN_DRILL');
    } else {
      seedSubCategories.push('DAILY_CONVERSATION', 'PATTERN_DRILL');
    }
  }

  const bestSimilarRelationByTarget = new Map<
    SubCategoryCode,
    { weight: number; reasonLabel: string }
  >();
  const directGoalSet = new Set(effectiveProfile.selectedSubCategories);

  for (const sourceSub of seedSubCategories) {
    const relations = SIMILAR_SUBCATEGORY_MAP[sourceSub] ?? [];
    for (const rel of relations) {
      if (directGoalSet.has(rel.subCategory)) continue;
      const existing = bestSimilarRelationByTarget.get(rel.subCategory);
      if (!existing || rel.weight > existing.weight) {
        bestSimilarRelationByTarget.set(rel.subCategory, {
          weight: rel.weight,
          reasonLabel: rel.reasonLabel,
        });
      }
    }
  }

  const similarItems: HomeFeedItem[] = [];
  for (const show of goalCandidatePool) {
    if (usedShowIds.has(show.showId)) continue;
    if (directGoalSet.has(show.subCategory)) continue;

    const directRel = bestSimilarRelationByTarget.get(show.subCategory);
    const secondaryRel = (show.secondarySubCategories ?? [])
      .map((sub) => bestSimilarRelationByTarget.get(sub))
      .find((r): r is { weight: number; reasonLabel: string } => Boolean(r));
    const rel = directRel ?? secondaryRel;
    if (!rel) continue;

    const eps = (episodesByShow.get(show.showId) ?? []).filter(isEmbeddableEpisode);
    const breakdown = scoreCache.get(show.showId)!;
    const crossScore =
      Math.round((rel.weight * 45 + breakdown.score * 0.65) * 10) / 10;

    similarItems.push({
      show,
      publisher: publisherMap.get(show.publisherId),
      score: crossScore,
      reasonLabel: rel.reasonLabel,
      highlightEpisode: eps[0],
      matchedSubCategory: show.subCategory,
      hasPdf: getShowHasPdf(show, eps),
      completionRate: breakdown.completionRate,
    });
  }

  similarItems.sort((a, b) => b.score - a.score);
  const topSimilarItems = similarItems.slice(0, maxItems);
  if (topSimilarItems.length > 0) {
    for (const item of topSimilarItems) {
      usedShowIds.add(item.show.showId);
    }
    sections.push({
      id: 'similar_categories',
      title: '함께 보면 좋은 유사 카테고리',
      subtitle: '현재 학습 중인 주제와 시너지가 높은 연관 시리즈입니다',
      items: topSimilarItems,
    });
  }

  // -------------------------------------------------------------------------
  // 4. quick_drills (1~6분 핵심 반복 — 1분 미만 쇼츠 제외)
  // -------------------------------------------------------------------------
  const quickDrillItems: HomeFeedItem[] = [];
  for (const show of allShows) {
    if (show.showType === 'snack') continue;
    if (usedShowIds.has(show.showId)) continue;

    const eps = episodesByShow.get(show.showId) ?? [];
    const focusedEps = eps.filter(
      (ep) =>
        isEmbeddableEpisode(ep) &&
        !isShortEpisode(ep) &&
        ep.durationSeconds >= QUICK_DRILL_MIN_SECONDS &&
        ep.durationSeconds <= QUICK_DRILL_MAX_SECONDS
    );
    if (focusedEps.length === 0) continue;

    const bestFocusedEp =
      focusedEps.find((ep) => !progressMap[ep.episodeId]?.completed) ??
      focusedEps[0];
    const breakdown = scoreCache.get(show.showId)!;
    const durationText = `${Math.max(1, Math.round(bestFocusedEp.durationSeconds / 60))}분 핵심 반복`;

    quickDrillItems.push({
      show,
      publisher: publisherMap.get(show.publisherId),
      score: breakdown.score + (bestFocusedEp.durationSeconds <= 240 ? 10 : 5),
      reasonLabel: `${durationText} · ${bestFocusedEp.title}`,
      highlightEpisode: bestFocusedEp,
      matchedSubCategory: show.subCategory,
      hasPdf: getShowHasPdf(show, eps),
      completionRate: breakdown.completionRate,
    });
  }

  quickDrillItems.sort((a, b) => b.score - a.score);
  const topQuickDrills = quickDrillItems.slice(0, maxItems);
  if (topQuickDrills.length > 0) {
    for (const item of topQuickDrills) {
      usedShowIds.add(item.show.showId);
    }
    sections.push({
      id: 'quick_drills',
      title: '5분 내외 가볍게 반복하기',
      subtitle: '1~6분 집중 트랙으로 부담 없이 쉐도잉하세요',
      items: topQuickDrills,
    });
  }

  // -------------------------------------------------------------------------
  // 5. snack_shorts (1분 미만 스낵 쇼츠)
  // -------------------------------------------------------------------------
  const snackShortItems: HomeFeedItem[] = [];
  for (const show of allShows) {
    const eps = episodesByShow.get(show.showId) ?? [];
    const shortEps = eps.filter(
      (ep) => isEmbeddableEpisode(ep) && isShortEpisode(ep)
    );
    if (shortEps.length === 0) continue;
    if (show.showType !== 'snack' && usedShowIds.has(show.showId)) continue;

    const bestShortEp =
      shortEps.find((ep) => !progressMap[ep.episodeId]?.completed) ?? shortEps[0];
    const breakdown = scoreCache.get(show.showId)!;
    const sec = Math.max(1, Math.round(bestShortEp.durationSeconds || 45));

    snackShortItems.push({
      show,
      publisher: publisherMap.get(show.publisherId),
      score: breakdown.score + (show.showType === 'snack' ? 12 : 4),
      reasonLabel: `${sec}초 스낵 쇼츠 · ${bestShortEp.title}`,
      highlightEpisode: bestShortEp,
      matchedSubCategory: bestShortEp.subCategory ?? show.subCategory,
      hasPdf: getShowHasPdf(show, eps),
      completionRate: breakdown.completionRate,
    });
  }

  snackShortItems.sort((a, b) => b.score - a.score);
  const topSnackShorts = snackShortItems.slice(0, maxItems);
  if (topSnackShorts.length > 0) {
    for (const item of topSnackShorts) {
      usedShowIds.add(item.show.showId);
    }
    sections.push({
      id: 'snack_shorts',
      title: '1분 미만 스낵 쇼츠',
      subtitle: '자투리 시간에 가볍게 듣고 따라 말하는 짧은 학습 클립',
      items: topSnackShorts,
    });
  }

  // -------------------------------------------------------------------------
  // 6. step_up (현재 레벨 완주/숙련 시 다음 레벨 도전)
  // -------------------------------------------------------------------------
  const nextLevel = NEXT_LEVEL_MAP[effectiveProfile.level];
  if (nextLevel) {
    let completedEpisodesAtCurrentLevel = 0;
    let completedShowsAtCurrentLevel = 0;

    for (const show of allShows) {
      if (LEVEL_ORDER[show.level] < LEVEL_ORDER[effectiveProfile.level]) {
        continue;
      }
      const eps = episodesByShow.get(show.showId) ?? [];
      const doneInShow = eps.filter(
        (ep) => progressMap[ep.episodeId]?.completed
      ).length;
      if (show.level === effectiveProfile.level) {
        completedEpisodesAtCurrentLevel += doneInShow;
        if (eps.length > 0 && doneInShow >= eps.length) {
          completedShowsAtCurrentLevel += 1;
        }
      }
    }

    const isReadyForStepUp =
      options.forceIncludeStepUp === true ||
      completedShowsAtCurrentLevel >= 1 ||
      completedEpisodesAtCurrentLevel >= 2;

    if (isReadyForStepUp) {
      const stepUpItems: HomeFeedItem[] = goalCandidatePool
        .filter((show) => show.level === nextLevel && !usedShowIds.has(show.showId))
        .map((show): HomeFeedItem => {
          const eps = (episodesByShow.get(show.showId) ?? []).filter(isEmbeddableEpisode);
          const breakdown = scoreCache.get(show.showId)!;
          return {
            show,
            publisher: publisherMap.get(show.publisherId),
            score: breakdown.score + 15,
            reasonLabel: `${LEVEL_LABELS[effectiveProfile.level]} 숙련 → ${LEVEL_LABELS[nextLevel]} 스텝업`,
            highlightEpisode: eps[0],
            matchedSubCategory: show.subCategory,
            hasPdf: getShowHasPdf(show, eps),
            completionRate: breakdown.completionRate,
          };
        })
        .sort((a, b) => {
      if (Math.abs(b.score - a.score) >= 0.01) return b.score - a.score;
      const tsA = a.show.publishedAt ? Date.parse(a.show.publishedAt) : 0;
      const tsB = b.show.publishedAt ? Date.parse(b.show.publishedAt) : 0;
      return (Number.isFinite(tsB) ? tsB : 0) - (Number.isFinite(tsA) ? tsA : 0);
    })
        .slice(0, maxItems);

      if (stepUpItems.length > 0) {
        for (const item of stepUpItems) {
          usedShowIds.add(item.show.showId);
        }
        sections.push({
          id: 'step_up',
          title: `${LEVEL_LABELS[nextLevel]} 레벨 도전하기`,
          subtitle: `${LEVEL_LABELS[effectiveProfile.level]} 학습을 충분히 소화했어요. 한 단계 높은 시리즈를 시작해 보세요`,
          items: stepUpItems,
        });
      }
    }
  }

  return sections;
}
