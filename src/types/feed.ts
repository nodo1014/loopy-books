import {
  LevelCode,
  PrimaryCategoryCode,
  SkillCode,
  SubCategoryCode,
} from '../constants/taxonomy';
import {
  StudyCountryCode,
  StudyLanguageCode,
  StudyRegionFilter,
} from '../constants/languages';

export type PartnershipStatus = 'curated' | 'contacted' | 'official_partner';

export type EpisodeSourceType =
  | 'youtube'
  | 'podcast_rss_mp3'
  | 'local_mp3';

export type CaptionQuality = 'recommended' | 'unrecommended' | 'none';

/**
 * 시리즈(교재) 에피소드 정렬 기준
 * - oldest_first: 실제 유튜브 등록순 (오래된 순, 기본값)
 * - newest_first: 최신 업로드 순
 * - playlist_order: 유튜브 재생목록 순서 그대로
 */
export type ShowSortOrder = 'oldest_first' | 'newest_first' | 'playlist_order';

/**
 * 출판사 / 교육 크리에이터 마스터
 */
export interface Publisher {
  publisherId: string;
  name: string;
  youtubeChannelId?: string;
  siteUrl?: string;
  rssUrl?: string;
  language?: StudyLanguageCode;
  countryCode?: StudyCountryCode;
  partnershipStatus: PartnershipStatus;
  isActive: boolean;
}

/**
 * 첨부 교재 PDF / 학습지 정보
 */
export interface PdfAttachment {
  title: string;
  /** 제휴/공식 공개 원격 PDF URL */
  remoteUrl?: string;
  /** 사용자가 기기에서 직접 첨부한 로컬 PDF URI */
  localUri?: string;
  attributionLabel?: string;
}

export type BookShowType = 'course' | 'podcast' | 'snack';

/**
 * 팟캐스트 Show에 해당하는 교재 / 강의 시리즈 단위
 */
export interface BookShow {
  showId: string;
  publisherId: string;
  title: string;
  description?: string;
  coverImageUrl: string;
  showType?: BookShowType;
  primaryCategory: PrimaryCategoryCode;
  subCategory: SubCategoryCode;
  secondarySubCategories?: SubCategoryCode[];
  skills: SkillCode[];
  level: LevelCode;
  language?: StudyLanguageCode;
  countryCode?: StudyCountryCode;
  youtubePlaylistId?: string;
  bookPurchaseUrl?: string;
  author?: string;
  price?: string;
  isbn?: string;
  publicationDate?: string;
  pageCount?: string;
  bookLevelLabel?: string;
  bookIntro?: string;
  tableOfContents?: string;
  defaultPdf?: PdfAttachment;
  isSponsored?: boolean;
  episodeCount: number;
  publishedAt?: string;
  updatedAt: string;
}

/**
 * 팟캐스트 Episode에 해당하는 개별 영상 / MP3 트랙 단위
 */
export interface BookEpisode {
  episodeId: string;
  showId: string;
  orderIndex: number;
  /** 실제 유튜브 업로드(등록) 순서 (1 = 가장 오래된 영상) */
  uploadOrder?: number;
  title: string;
  durationSeconds: number;
  sourceType: EpisodeSourceType;
  /** sourceType === 'youtube' 인 경우 11자리 videoId */
  youtubeId?: string;
  /** podcast_rss_mp3 또는 local_mp3 인 경우 오디오 주소/URI */
  audioUri?: string;
  /** ZIP 등에서 함께 추출된 로컬 자막(.srt/.lrc) URI */
  subtitleUri?: string;
  thumbUrl?: string;
  pdf?: PdfAttachment;
  /** 재생 가능 여부 및 메타데이터 */
  embeddable: boolean;
  isShort?: boolean;
  subCategory?: SubCategoryCode;
  skills?: SkillCode[];
  level?: LevelCode;
  tags?: string[];
  captionQuality?: CaptionQuality;
  isManualCaption?: boolean;
  hasPunctuation?: boolean;
  /** 분당 단어 수 (난이도/말하기 속도 자동 보정용) */
  wpm?: number;
  qualityScore?: number;
  publishedAt?: string;
  lastCheckedAt: string;
}

/**
 * 원격 큐레이션 피드 루트 JSON 포맷
 */
export interface CuratedCatalogFeed {
  version: number;
  updatedAt: string;
  etag?: string;
  publishers: Publisher[];
  shows: BookShow[];
  episodes: BookEpisode[];
}

/**
 * 사용자 온보딩 목표 및 행동 기반 관심 가중치 프로필
 */
export interface UserFeedProfile {
  onboardingCompleted: boolean;
  selectedRegion?: StudyRegionFilter;
  selectedGoalIds: string[];
  selectedPrimaryCategories: PrimaryCategoryCode[];
  selectedSubCategories: SubCategoryCode[];
  level: LevelCode;
  preferredDailyMinutes?: number;
  /** 수동 URL 추가·완주·팔로우 등으로 누적 보정된 서브카테고리 가중치 (0 ~ 50) */
  subCategoryAffinityWeights: Partial<Record<SubCategoryCode, number>>;
  updatedAt: string;
}

/**
 * 에피소드별 학습 진도 및 회독 기록
 */
export interface StudyProgressRecord {
  episodeId: string;
  showId: string;
  lastPositionSec: number;
  durationSec: number;
  completed: boolean;
  /** 완주·반복 회독 수 */
  playCount: number;
  bookmarkedSentenceCount?: number;
  lastStudiedAt: string;
}

export type HomeFeedSectionType =
  | 'continue_learning'
  | 'goal_matches'
  | 'similar_categories'
  | 'quick_drills'
  | 'snack_shorts'
  | 'latest_episodes'
  | 'with_pdf'
  | 'step_up';

/**
 * 홈 피드 섹션 내부 개별 시리즈 추천 카드 아이템
 */
export interface HomeFeedItem {
  show: BookShow;
  publisher?: Publisher;
  score: number;
  /** 추천 사유 배지/서브텍스트 (예: "토익 학습자에게 추천하는 비즈니스 회화") */
  reasonLabel?: string;
  /** 이어 듣기 또는 빠른 반복에서 바로 재생할 대표 에피소드 */
  highlightEpisode?: BookEpisode;
  matchedSubCategory?: SubCategoryCode;
  hasPdf: boolean;
  /** 시리즈 전체 진도율 (0 ~ 1) */
  completionRate?: number;
}

/**
 * Apple Podcasts 스타일 홈 피드 섹션 단위
 */
export interface HomeFeedSection {
  id: HomeFeedSectionType;
  title: string;
  subtitle?: string;
  items: HomeFeedItem[];
}

/**
 * 사용자가 MP3 ZIP 등으로 가져온 로컬 교재 코스
 */
export interface ImportedBookCourse {
  courseId: string;
  importType: 'mp3_zip';
  sourceInput: string;
  show: BookShow;
  episodes: BookEpisode[];
  importedAt: string;
  localDirectoryUri?: string;
  subtitlesByEpisodeId?: Record<string, string>;
}

/**
 * 사용자 로컬 PDF 첨부 오버라이드 맵
 */
export interface CustomPdfOverrides {
  shows: Record<string, PdfAttachment>;
  episodes: Record<string, PdfAttachment>;
}
