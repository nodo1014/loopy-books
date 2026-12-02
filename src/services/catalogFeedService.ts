import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_STUDY_REGION,
  matchesStudyRegion,
  StudyRegionFilter,
} from '../constants/languages';
import {
  GOAL_PRESETS,
  LevelCode,
  PrimaryCategoryCode,
  SUBCATEGORY_TO_PRIMARY,
  SubCategoryCode,
} from '../constants/taxonomy';
import {
  applySignalBoostsToProfile,
  buildHomeFeedSections,
  BuildHomeFeedOptions,
  inferSignalsFromTitle,
} from '../core/feedRanker';
import { CURATED_CATALOG_SEED } from '../data/curatedCatalog';
import {
  BookEpisode,
  BookShow,
  CuratedCatalogFeed,
  CustomPdfOverrides,
  HomeFeedSection,
  ImportedBookCourse,
  PdfAttachment,
  ShowSortOrder,
  StudyProgressRecord,
  UserFeedProfile,
} from '../types/feed';

const STORAGE_KEYS = {
  CATALOG_CACHE: '@loopy_books/catalog_cache_v1',
  CATALOG_ETAG: '@loopy_books/catalog_etag_v1',
  USER_PROFILE: '@loopy_books/user_profile_v1',
  FOLLOWED_SHOWS: '@loopy_books/followed_shows_v1',
  SHOW_SORT_ORDERS: '@loopy_books/show_sort_orders_v1',
  PROGRESS_MAP: '@loopy_books/study_progress_v1',
  CUSTOM_PDFS: '@loopy_books/custom_pdfs_v1',
  IMPORTED_COURSES: '@loopy_books/imported_courses_v1',
} as const;

const REMOTE_SYNC_TIMEOUT_MS = 6000;
const EPISODE_COMPLETION_RATIO = 0.92;
const DEFAULT_REMOTE_CATALOG_URL =
  'https://raw.githubusercontent.com/nodo1014/loopy-books/main/src/data/curatedCatalog.json';

export const DEFAULT_USER_FEED_PROFILE: UserFeedProfile = {
  onboardingCompleted: false,
  selectedRegion: DEFAULT_STUDY_REGION,
  selectedGoalIds: [],
  selectedPrimaryCategories: [],
  selectedSubCategories: [],
  level: 'LV2_BASIC',
  preferredDailyMinutes: 10,
  subCategoryAffinityWeights: {},
  updatedAt: '2026-12-01T00:00:00.000Z',
};

export interface RemoteCatalogSyncResult {
  synced: boolean;
  catalog: CuratedCatalogFeed;
  notModified?: boolean;
  error?: string;
}

export interface ShowCompletionStats {
  completedCount: number;
  totalCount: number;
  completionRate: number;
  totalPlayCount: number;
}

export interface HomeFeedSnapshot {
  catalog: CuratedCatalogFeed;
  profile: UserFeedProfile;
  progressMap: Record<string, StudyProgressRecord>;
  followedShowIds: string[];
  importedCourses: ImportedBookCourse[];
  sections: HomeFeedSection[];
}

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T | null;
    return parsed ?? fallback;
  } catch (error) {
    console.warn(`[catalogFeedService] Failed to read ${key}:`, error);
    return fallback;
  }
}

async function writeJson<T>(key: string, value: T): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn(`[catalogFeedService] Failed to write ${key}:`, error);
  }
}

const VALID_EPISODE_SOURCE_TYPES = new Set([
  'youtube',
  'podcast_rss_mp3',
  'local_mp3',
]);

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function isValidCatalogFeed(data: unknown): data is CuratedCatalogFeed {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as Partial<CuratedCatalogFeed>;

  if (
    typeof candidate.version !== 'number' ||
    !Number.isFinite(candidate.version) ||
    candidate.version <= 0 ||
    !isNonEmptyString(candidate.updatedAt) ||
    !Array.isArray(candidate.publishers) ||
    !Array.isArray(candidate.shows) ||
    !Array.isArray(candidate.episodes) ||
    candidate.publishers.length === 0 ||
    candidate.shows.length === 0 ||
    candidate.episodes.length === 0
  ) {
    return false;
  }

  const publisherIds = new Set<string>();
  for (const pub of candidate.publishers) {
    if (!pub || typeof pub !== 'object') return false;
    if (!isNonEmptyString(pub.publisherId) || !isNonEmptyString(pub.name)) {
      return false;
    }
    publisherIds.add(pub.publisherId);
  }

  const showIds = new Set<string>();
  for (const show of candidate.shows) {
    if (!show || typeof show !== 'object') return false;
    if (
      !isNonEmptyString(show.showId) ||
      !isNonEmptyString(show.publisherId) ||
      !publisherIds.has(show.publisherId) ||
      !isNonEmptyString(show.title) ||
      !isNonEmptyString(show.primaryCategory) ||
      !isNonEmptyString(show.subCategory)
    ) {
      return false;
    }
    showIds.add(show.showId);
  }

  const episodeIds = new Set<string>();
  for (const ep of candidate.episodes) {
    if (!ep || typeof ep !== 'object') return false;
    if (
      !isNonEmptyString(ep.episodeId) ||
      episodeIds.has(ep.episodeId) ||
      !isNonEmptyString(ep.showId) ||
      !showIds.has(ep.showId) ||
      !isNonEmptyString(ep.title) ||
      typeof ep.durationSeconds !== 'number' ||
      !Number.isFinite(ep.durationSeconds) ||
      ep.durationSeconds < 0 ||
      typeof ep.embeddable !== 'boolean' ||
      !VALID_EPISODE_SOURCE_TYPES.has(ep.sourceType)
    ) {
      return false;
    }
    episodeIds.add(ep.episodeId);
  }

  return true;
}

function isCatalogAtLeast(
  candidate: CuratedCatalogFeed,
  baseline: CuratedCatalogFeed
): boolean {
  if (candidate.version > baseline.version) return true;
  if (candidate.version < baseline.version) return false;
  return candidate.updatedAt >= baseline.updatedAt;
}

/**
 * 오프라인 우선으로 로컬 캐시 카탈로그 또는 내장 시드 카탈로그를 반환합니다.
 */
export async function loadCachedOrSeedCatalog(): Promise<CuratedCatalogFeed> {
  const cached = await readJson<CuratedCatalogFeed | null>(
    STORAGE_KEYS.CATALOG_CACHE,
    null
  );
  if (
    cached &&
    isValidCatalogFeed(cached) &&
    isCatalogAtLeast(cached, CURATED_CATALOG_SEED)
  ) {
    return cached;
  }
  return CURATED_CATALOG_SEED;
}

/**
 * 원격 큐레이션 카탈로그 JSON을 ETag(`If-None-Match`) 조건부 요청으로 동기화하고
 * AsyncStorage에 캐시합니다. 오프라인/304/유효성 실패 시 안전하게 기존 캐시/시드로 폴백합니다.
 */
export async function syncRemoteCatalog(
  remoteUrl?: string
): Promise<RemoteCatalogSyncResult> {
  const cached = await readJson<CuratedCatalogFeed | null>(
    STORAGE_KEYS.CATALOG_CACHE,
    null
  );
  const hasValidCache = Boolean(
    cached &&
      isValidCatalogFeed(cached) &&
      isCatalogAtLeast(cached, CURATED_CATALOG_SEED)
  );
  const fallbackCatalog = hasValidCache && cached ? cached : CURATED_CATALOG_SEED;

  const configured = (
    remoteUrl ??
    process.env.EXPO_PUBLIC_CATALOG_URL ??
    DEFAULT_REMOTE_CATALOG_URL
  ).trim();
  const targetUrl =
    configured.toLowerCase() === 'off' || configured.toLowerCase() === 'none'
      ? ''
      : configured;

  if (!targetUrl) {
    return { synced: false, catalog: fallbackCatalog };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REMOTE_SYNC_TIMEOUT_MS);

  try {
    const headers: Record<string, string> = {};
    if (hasValidCache) {
      const savedEtag = await AsyncStorage.getItem(STORAGE_KEYS.CATALOG_ETAG).catch(
        () => null
      );
      if (savedEtag && savedEtag.trim()) {
        headers['If-None-Match'] = savedEtag.trim();
      }
    }

    const response = await fetch(targetUrl, {
      signal: controller.signal,
      headers: Object.keys(headers).length > 0 ? headers : undefined,
    });

    if (response.status === 304) {
      return {
        synced: true,
        notModified: true,
        catalog: fallbackCatalog,
      };
    }

    if (!response.ok) {
      return {
        synced: false,
        catalog: fallbackCatalog,
        error: `HTTP ${response.status}`,
      };
    }

    const parsed = (await response.json()) as unknown;
    if (!isValidCatalogFeed(parsed)) {
      return {
        synced: false,
        catalog: fallbackCatalog,
        error: 'Invalid catalog schema',
      };
    }
    if (!isCatalogAtLeast(parsed, CURATED_CATALOG_SEED)) {
      return {
        synced: false,
        catalog: fallbackCatalog,
        error: 'Remote catalog is older than bundled seed',
      };
    }

    const responseEtag =
      response.headers?.get?.('etag')?.trim() || parsed.etag?.trim();
    const nextCatalog: CuratedCatalogFeed = responseEtag
      ? { ...parsed, etag: responseEtag }
      : parsed;

    await writeJson(STORAGE_KEYS.CATALOG_CACHE, nextCatalog);
    if (responseEtag) {
      await AsyncStorage.setItem(STORAGE_KEYS.CATALOG_ETAG, responseEtag).catch(
        () => {}
      );
    }

    return { synced: true, catalog: nextCatalog };
  } catch (error) {
    return {
      synced: false,
      catalog: fallbackCatalog,
      error: error instanceof Error ? error.message : 'Network error',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 앱 내 노출용 카탈로그에서 유튜브 영상 피드(`sourceType === 'youtube'`)를 제외하고
 * 오디오 기반 피드(`podcast_rss_mp3`, `local_mp3`)와 유효한 쇼/출판사만 남깁니다.
 * (원본 스크래핑/동기화 스크립트는 그대로 유지됩니다.)
 */
export function filterAudioOnlyCatalog(
  catalog: CuratedCatalogFeed
): CuratedCatalogFeed {
  const audioEpisodes = catalog.episodes.filter(
    (ep) =>
      ep.sourceType !== 'youtube' &&
      (ep.sourceType === 'local_mp3' || Boolean(ep.audioUri && ep.audioUri.trim().length > 0))
  );
  const activeShowIds = new Set(audioEpisodes.map((ep) => ep.showId));
  const audioShows = catalog.shows.filter((show) => activeShowIds.has(show.showId));
  const activePublisherIds = new Set(audioShows.map((show) => show.publisherId));
  const audioPublishers = catalog.publishers.filter((pub) =>
    activePublisherIds.has(pub.publisherId)
  );

  return {
    ...catalog,
    publishers: audioPublishers,
    shows: audioShows,
    episodes: audioEpisodes,
  };
}

/**
 * 사용자 커스텀 PDF 오버라이드까지 반영된 유효 오디오 카탈로그를 반환합니다.
 */
export async function getCatalogFeed(options?: {
  remoteUrl?: string;
  syncRemote?: boolean;
}): Promise<CuratedCatalogFeed> {
  const baseCatalog = options?.syncRemote
    ? (await syncRemoteCatalog(options.remoteUrl)).catalog
    : await loadCachedOrSeedCatalog();
  const overrides = await getCustomPdfOverrides();
  return filterAudioOnlyCatalog(applyCustomPdfOverrides(baseCatalog, overrides));
}

// ---------------------------------------------------------------------------
// User Onboarding Profile
// ---------------------------------------------------------------------------

/**
 * 저장된 사용자 온보딩/추천 프로필을 불러옵니다.
 */
export async function getUserProfile(): Promise<UserFeedProfile> {
  const stored = await readJson<UserFeedProfile | null>(
    STORAGE_KEYS.USER_PROFILE,
    null
  );
  if (!stored || typeof stored !== 'object') {
    return { ...DEFAULT_USER_FEED_PROFILE };
  }
  return {
    ...DEFAULT_USER_FEED_PROFILE,
    ...stored,
    selectedGoalIds: Array.isArray(stored.selectedGoalIds)
      ? stored.selectedGoalIds
      : [],
    selectedPrimaryCategories: Array.isArray(stored.selectedPrimaryCategories)
      ? stored.selectedPrimaryCategories
      : [],
    selectedSubCategories: Array.isArray(stored.selectedSubCategories)
      ? stored.selectedSubCategories
      : [],
    subCategoryAffinityWeights: stored.subCategoryAffinityWeights ?? {},
  };
}

/**
 * 사용자 프로필을 저장합니다.
 */
export async function saveUserProfile(
  profile: UserFeedProfile
): Promise<UserFeedProfile> {
  const updated: UserFeedProfile = {
    ...profile,
    updatedAt: new Date().toISOString(),
  };
  await writeJson(STORAGE_KEYS.USER_PROFILE, updated);
  return updated;
}

/**
 * 온보딩 목표·난이도 선택 결과를 저장합니다.
 * goalIds만 전달된 경우 GOAL_PRESETS에서 서브카테고리와 상위 카테고리를 자동 채웁니다.
 */
export async function completeOnboarding(input: {
  region?: StudyRegionFilter;
  goalIds?: string[];
  primaryCategories?: PrimaryCategoryCode[];
  subCategories?: SubCategoryCode[];
  level?: LevelCode;
  preferredDailyMinutes?: number;
}): Promise<UserFeedProfile> {
  const current = await getUserProfile();
  const goalIds = input.goalIds ?? current.selectedGoalIds;
  const matchedPresets = GOAL_PRESETS.filter((preset) =>
    goalIds.includes(preset.id)
  );

  const subSet = new Set<SubCategoryCode>(input.subCategories ?? []);
  const primarySet = new Set<PrimaryCategoryCode>(input.primaryCategories ?? []);

  for (const preset of matchedPresets) {
    primarySet.add(preset.primaryCategory);
    for (const sub of preset.subCategories) {
      subSet.add(sub);
    }
  }

  for (const sub of subSet) {
    primarySet.add(SUBCATEGORY_TO_PRIMARY[sub]);
  }

  const nextLevel =
    input.level ?? matchedPresets[0]?.recommendedLevel ?? current.level;
  const nextDailyMinutes =
    input.preferredDailyMinutes ??
    matchedPresets[0]?.targetDailyMinutes ??
    current.preferredDailyMinutes;

  return saveUserProfile({
    ...current,
    onboardingCompleted: true,
    selectedRegion: input.region ?? current.selectedRegion ?? DEFAULT_STUDY_REGION,
    selectedGoalIds: goalIds,
    selectedPrimaryCategories: Array.from(primarySet),
    selectedSubCategories: Array.from(subSet),
    level: nextLevel,
    preferredDailyMinutes: nextDailyMinutes,
  });
}

/**
 * 선택된 국가/언어 필터를 저장합니다.
 */
export async function updateSelectedRegion(
  region: StudyRegionFilter
): Promise<UserFeedProfile> {
  const current = await getUserProfile();
  return saveUserProfile({
    ...current,
    selectedRegion: region,
  });
}

/**
 * 가져온 교재/코스 제목의 키워드를 분석해 사용자 선호 가중치를 보정합니다.
 */
export async function boostProfileAffinityFromTitle(
  title: string
): Promise<UserFeedProfile> {
  const current = await getUserProfile();
  const signals = inferSignalsFromTitle(title);
  if (signals.subCategories.length === 0) {
    return current;
  }
  const boosted = applySignalBoostsToProfile(current, signals);
  return saveUserProfile(boosted);
}

// ---------------------------------------------------------------------------
// Followed Shows (구독 / 팔로우)
// ---------------------------------------------------------------------------

export async function getFollowedShowIds(): Promise<string[]> {
  const list = await readJson<string[]>(STORAGE_KEYS.FOLLOWED_SHOWS, []);
  return Array.isArray(list) ? list : [];
}

export async function followShow(showId: string): Promise<string[]> {
  const current = await getFollowedShowIds();
  if (current.includes(showId)) return current;
  const next = [showId, ...current];
  await writeJson(STORAGE_KEYS.FOLLOWED_SHOWS, next);
  return next;
}

export async function unfollowShow(showId: string): Promise<string[]> {
  const current = await getFollowedShowIds();
  const next = current.filter((id) => id !== showId);
  await writeJson(STORAGE_KEYS.FOLLOWED_SHOWS, next);
  return next;
}

export async function toggleFollowShow(
  showId: string
): Promise<{ followed: boolean; followedShowIds: string[] }> {
  const current = await getFollowedShowIds();
  if (current.includes(showId)) {
    const next = await unfollowShow(showId);
    return { followed: false, followedShowIds: next };
  }
  const next = await followShow(showId);
  return { followed: true, followedShowIds: next };
}

// ---------------------------------------------------------------------------
// Per-Show Sort Order ('oldest_first' | 'newest_first')
// ---------------------------------------------------------------------------

export async function getAllShowSortOrders(): Promise<
  Record<string, ShowSortOrder>
> {
  return readJson<Record<string, ShowSortOrder>>(
    STORAGE_KEYS.SHOW_SORT_ORDERS,
    {}
  );
}

/**
 * 시리즈별 정렬 기준을 반환합니다. 교재 기본값은 'oldest_first'(1강부터)입니다.
 */
export async function getShowSortOrder(showId: string): Promise<ShowSortOrder> {
  const map = await getAllShowSortOrders();
  return map[showId] ?? 'oldest_first';
}

export async function setShowSortOrder(
  showId: string,
  sortOrder: ShowSortOrder
): Promise<void> {
  const map = await getAllShowSortOrders();
  map[showId] = sortOrder;
  await writeJson(STORAGE_KEYS.SHOW_SORT_ORDERS, map);
}

function parsePublishedTimestamp(publishedAt?: string): number | null {
  if (!publishedAt) return null;
  const ms = Date.parse(publishedAt);
  return Number.isFinite(ms) ? ms : null;
}

function comparePublishedAsc(a: BookEpisode, b: BookEpisode): number {
  if (
    typeof a.uploadOrder === 'number' &&
    typeof b.uploadOrder === 'number' &&
    a.uploadOrder !== b.uploadOrder
  ) {
    return a.uploadOrder - b.uploadOrder;
  }
  const tsA = parsePublishedTimestamp(a.publishedAt);
  const tsB = parsePublishedTimestamp(b.publishedAt);
  if (tsA !== null && tsB !== null && tsA !== tsB) {
    return tsA - tsB;
  }
  if (tsA !== null && tsB === null) return -1;
  if (tsA === null && tsB !== null) return 1;
  return a.orderIndex - b.orderIndex;
}

function comparePublishedDesc(a: BookEpisode, b: BookEpisode): number {
  const tsA = parsePublishedTimestamp(a.publishedAt);
  const tsB = parsePublishedTimestamp(b.publishedAt);
  if (tsA !== null && tsB !== null && tsA !== tsB) {
    return tsB - tsA;
  }
  if (tsA !== null && tsB === null) return -1;
  if (tsA === null && tsB !== null) return 1;
  if (
    typeof a.uploadOrder === 'number' &&
    typeof b.uploadOrder === 'number' &&
    a.uploadOrder !== b.uploadOrder
  ) {
    return b.uploadOrder - a.uploadOrder;
  }
  return b.orderIndex - a.orderIndex;
}

/**
 * ShowSortOrder에 따라 에피소드 목록을 정렬합니다 (순수 함수).
 */
export function sortEpisodesForShow(
  episodes: BookEpisode[],
  sortOrder: ShowSortOrder
): BookEpisode[] {
  return [...episodes].sort((a, b) => {
    if (sortOrder === 'newest_first') {
      return comparePublishedDesc(a, b);
    }
    if (sortOrder === 'playlist_order') {
      return a.orderIndex - b.orderIndex;
    }
    return comparePublishedAsc(a, b);
  });
}

/**
 * 최신 에피소드 목록을 반환합니다.
 * 팔로우한 시리즈를 우선 배치한 뒤 `publishedAt` 내림차순(없으면 `orderIndex` 내림차순)으로 정렬합니다.
 */
export function getLatestEpisodes(
  episodes: BookEpisode[],
  shows: BookShow[],
  followedShowIds: string[] = [],
  region: StudyRegionFilter = DEFAULT_STUDY_REGION,
  limit = 20
): BookEpisode[] {
  const allowedShowIds = new Set(
    shows
      .filter((show) => matchesStudyRegion(show, region))
      .map((show) => show.showId)
  );
  const followedSet = new Set(followedShowIds);

  return episodes
    .filter(
      (ep) =>
        allowedShowIds.has(ep.showId) &&
        (ep.embeddable || ep.sourceType === 'local_mp3')
    )
    .sort((a, b) => {
      const aFollowed = followedSet.has(a.showId);
      const bFollowed = followedSet.has(b.showId);
      if (aFollowed !== bFollowed) {
        return aFollowed ? -1 : 1;
      }
      return comparePublishedDesc(a, b);
    })
    .slice(0, Math.max(0, limit));
}

// ---------------------------------------------------------------------------
// Episode Progress & 회독(playCount)
// ---------------------------------------------------------------------------

export async function getProgressMap(): Promise<
  Record<string, StudyProgressRecord>
> {
  return readJson<Record<string, StudyProgressRecord>>(
    STORAGE_KEYS.PROGRESS_MAP,
    {}
  );
}

export async function getEpisodeProgress(
  episodeId: string
): Promise<StudyProgressRecord | null> {
  const map = await getProgressMap();
  return map[episodeId] ?? null;
}

/**
 * 에피소드 재생 위치·완료 여부·회독 수를 갱신합니다.
 * - durationSec의 92% 이상 재생 시 자동 완료 처리 및 회독 수(playCount) 1 증가
 */
export async function updateEpisodeProgress(params: {
  episodeId: string;
  showId: string;
  lastPositionSec: number;
  durationSec: number;
  completed?: boolean;
  incrementPlayCount?: boolean;
  bookmarkedSentenceCount?: number;
}): Promise<StudyProgressRecord> {
  const map = await getProgressMap();
  const prev = map[params.episodeId];
  const safeDuration = Math.max(0, params.durationSec || prev?.durationSec || 0);
  const safePos = Math.max(0, params.lastPositionSec);

  const reachedEnd =
    safeDuration > 0 && safePos >= safeDuration * EPISODE_COMPLETION_RATIO;
  const nowCompleted = Boolean(params.completed || reachedEnd || prev?.completed);

  const newlyCompleted = Boolean((params.completed || reachedEnd) && !prev?.completed);
  const shouldBumpPlayCount = Boolean(params.incrementPlayCount || newlyCompleted);

  const prevPlayCount = prev?.playCount ?? 0;
  const nextPlayCount = shouldBumpPlayCount
    ? prevPlayCount + 1
    : Math.max(prevPlayCount, safePos > 0 ? 1 : 0);

  const nextRecord: StudyProgressRecord = {
    episodeId: params.episodeId,
    showId: params.showId,
    lastPositionSec: safePos,
    durationSec: safeDuration,
    completed: nowCompleted,
    playCount: nextPlayCount,
    bookmarkedSentenceCount:
      params.bookmarkedSentenceCount ?? prev?.bookmarkedSentenceCount,
    lastStudiedAt: new Date().toISOString(),
  };

  map[params.episodeId] = nextRecord;
  await writeJson(STORAGE_KEYS.PROGRESS_MAP, map);
  return nextRecord;
}

/**
 * 특정 에피소드의 회독 수를 수동으로 +1 증가시키고 완료 상태로 기록합니다.
 */
export async function incrementEpisodePlayCount(
  episodeId: string,
  showId: string
): Promise<StudyProgressRecord> {
  const map = await getProgressMap();
  const prev = map[episodeId];
  const nextRecord: StudyProgressRecord = {
    episodeId,
    showId,
    lastPositionSec: prev?.lastPositionSec ?? 0,
    durationSec: prev?.durationSec ?? 0,
    completed: true,
    playCount: (prev?.playCount ?? 0) + 1,
    bookmarkedSentenceCount: prev?.bookmarkedSentenceCount,
    lastStudiedAt: new Date().toISOString(),
  };
  map[episodeId] = nextRecord;
  await writeJson(STORAGE_KEYS.PROGRESS_MAP, map);
  return nextRecord;
}

/**
 * 시리즈의 전체 완료율 및 누적 회독 통계를 계산합니다.
 */
export function computeShowCompletionStats(
  showId: string,
  episodes: BookEpisode[],
  progressMap: Record<string, StudyProgressRecord>
): ShowCompletionStats {
  const showEpisodes = episodes.filter((ep) => ep.showId === showId);
  const totalCount = showEpisodes.length;
  if (totalCount === 0) {
    return {
      completedCount: 0,
      totalCount: 0,
      completionRate: 0,
      totalPlayCount: 0,
    };
  }

  let completedCount = 0;
  let totalPlayCount = 0;
  for (const ep of showEpisodes) {
    const rec = progressMap[ep.episodeId];
    if (!rec) continue;
    if (rec.completed) completedCount += 1;
    totalPlayCount += rec.playCount;
  }

  return {
    completedCount,
    totalCount,
    completionRate: completedCount / totalCount,
    totalPlayCount,
  };
}

// ---------------------------------------------------------------------------
// Custom Local PDF Attachments (Show / Episode)
// ---------------------------------------------------------------------------

export async function getCustomPdfOverrides(): Promise<CustomPdfOverrides> {
  const stored = await readJson<CustomPdfOverrides | null>(
    STORAGE_KEYS.CUSTOM_PDFS,
    null
  );
  return {
    shows: stored?.shows ?? {},
    episodes: stored?.episodes ?? {},
  };
}

export async function attachPdfToShow(
  showId: string,
  pdf: PdfAttachment
): Promise<CustomPdfOverrides> {
  const overrides = await getCustomPdfOverrides();
  overrides.shows[showId] = pdf;
  await writeJson(STORAGE_KEYS.CUSTOM_PDFS, overrides);
  return overrides;
}

export async function removePdfFromShow(
  showId: string
): Promise<CustomPdfOverrides> {
  const overrides = await getCustomPdfOverrides();
  delete overrides.shows[showId];
  await writeJson(STORAGE_KEYS.CUSTOM_PDFS, overrides);
  return overrides;
}

export async function attachPdfToEpisode(
  episodeId: string,
  pdf: PdfAttachment
): Promise<CustomPdfOverrides> {
  const overrides = await getCustomPdfOverrides();
  overrides.episodes[episodeId] = pdf;
  await writeJson(STORAGE_KEYS.CUSTOM_PDFS, overrides);
  return overrides;
}

export async function removePdfFromEpisode(
  episodeId: string
): Promise<CustomPdfOverrides> {
  const overrides = await getCustomPdfOverrides();
  delete overrides.episodes[episodeId];
  await writeJson(STORAGE_KEYS.CUSTOM_PDFS, overrides);
  return overrides;
}

/**
 * 카탈로그에 사용자 로컬 PDF 첨부 내역을 병합합니다 (순수 함수).
 */
export function applyCustomPdfOverrides(
  catalog: CuratedCatalogFeed,
  overrides: CustomPdfOverrides
): CuratedCatalogFeed {
  const shows: BookShow[] = catalog.shows.map((show) => {
    const customPdf = overrides.shows[show.showId];
    return customPdf ? { ...show, defaultPdf: customPdf } : show;
  });

  const episodes: BookEpisode[] = catalog.episodes.map((ep) => {
    const customPdf = overrides.episodes[ep.episodeId];
    return customPdf ? { ...ep, pdf: customPdf } : ep;
  });

  return {
    ...catalog,
    shows,
    episodes,
  };
}

// ---------------------------------------------------------------------------
// Imported Local Courses (MP3 ZIP 등)
// ---------------------------------------------------------------------------

export async function getImportedCourses(): Promise<ImportedBookCourse[]> {
  const courses = await readJson<ImportedBookCourse[]>(
    STORAGE_KEYS.IMPORTED_COURSES,
    []
  );
  if (!Array.isArray(courses)) return [];

  const overrides = await getCustomPdfOverrides();
  return courses.map((course) => {
    const showOverride = overrides.shows[course.show.showId];
    const nextShow = showOverride
      ? { ...course.show, defaultPdf: showOverride }
      : course.show;
    const nextEpisodes = course.episodes.map((ep) => {
      const epOverride = overrides.episodes[ep.episodeId];
      return epOverride ? { ...ep, pdf: epOverride } : ep;
    });
    return {
      ...course,
      show: nextShow,
      episodes: nextEpisodes,
    };
  });
}

export async function saveImportedCourse(
  course: ImportedBookCourse
): Promise<ImportedBookCourse[]> {
  const current = await readJson<ImportedBookCourse[]>(
    STORAGE_KEYS.IMPORTED_COURSES,
    []
  );
  const filtered = current.filter((c) => c.courseId !== course.courseId);
  const next = [course, ...filtered];
  await writeJson(STORAGE_KEYS.IMPORTED_COURSES, next);
  return next;
}

export async function removeImportedCourse(
  courseId: string
): Promise<ImportedBookCourse[]> {
  const current = await readJson<ImportedBookCourse[]>(
    STORAGE_KEYS.IMPORTED_COURSES,
    []
  );
  const next = current.filter((c) => c.courseId !== courseId);
  await writeJson(STORAGE_KEYS.IMPORTED_COURSES, next);
  return next;
}

// ---------------------------------------------------------------------------
// Home Feed Aggregated Snapshot
// ---------------------------------------------------------------------------

/**
 * 홈 탭 렌더링에 필요한 카탈로그·프로필·진도·임포트 코스·추천 섹션을 한 번에 구성합니다.
 */
export async function getHomeFeedSnapshot(
  options?: BuildHomeFeedOptions & {
    remoteCatalogUrl?: string;
    syncRemote?: boolean;
  }
): Promise<HomeFeedSnapshot> {
  const [catalog, profile, progressMap, followedShowIds, importedCourses] =
    await Promise.all([
      getCatalogFeed({
        remoteUrl: options?.remoteCatalogUrl,
        syncRemote: options?.syncRemote,
      }),
      getUserProfile(),
      getProgressMap(),
      getFollowedShowIds(),
      getImportedCourses(),
    ]);

  const sections = buildHomeFeedSections(
    catalog,
    profile,
    progressMap,
    importedCourses,
    {
      ...options,
      followedShowIds,
    }
  );

  return {
    catalog,
    profile,
    progressMap,
    followedShowIds,
    importedCourses,
    sections,
  };
}
