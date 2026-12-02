import type {
  LevelCode,
  PrimaryCategoryCode,
  SkillCode,
  SubCategoryCode,
} from '../constants/taxonomy';
import type {
  StudyCountryCode,
  StudyLanguageCode,
} from '../constants/languages';
import type { BookShowType } from '../types/feed';
import channelFeedsJson from './channelFeeds.json';

/**
 * 공식 큐레이션 유튜브 플레이리스트 소스 마스터
 *
 * - 실제 채널/재생목록 목록은 `src/data/channelFeeds.json`에서 관리합니다.
 * - 내부 관리 툴(`npm run admin:feeds`)로 `channelFeeds.json`을 직접 편집하고
 *   `npm run sync:catalog`로 `curatedCatalog.json`을 동기화할 수 있습니다.
 */
export interface PlaylistSourceFeed {
  showId: string;
  publisherId: string;
  publisherName: string;
  youtubeChannelId: string;
  youtubePlaylistId: string;
  playlistUrl: string;
  title: string;
  description: string;
  language: StudyLanguageCode;
  countryCode: StudyCountryCode;
  primaryCategory: PrimaryCategoryCode;
  subCategory: SubCategoryCode;
  secondarySubCategories?: SubCategoryCode[];
  skills: SkillCode[];
  level: LevelCode;
  defaultWpm: number;
  showType?: BookShowType;
  /** 설정 시 하나 이상의 패턴과 일치하는 영상만 포함합니다 (대소문자 무시 정규식 문자열) */
  includeTitlePatterns?: string[];
  /** 하나라도 일치하면 카탈로그에서 제외합니다 (홍보/교사팁/타언어 노이즈 필터) */
  excludeTitlePatterns?: string[];
  /** 1분 미만 쇼츠 에피소드를 분리 저장할 전용 스낵 쇼 ID */
  snackShowId?: string;
  snackShowTitle?: string;
  snackShowDescription?: string;
}

interface ChannelFeedPlaylistEntry {
  showId: string;
  playlistId: string;
  title: string;
  description: string;
  language: StudyLanguageCode;
  primaryCategory: PrimaryCategoryCode;
  subCategory: SubCategoryCode;
  secondarySubCategories?: SubCategoryCode[];
  skills: SkillCode[];
  level: LevelCode;
  defaultWpm?: number;
  showType?: BookShowType;
  includeTitlePatterns?: string[];
  excludeTitlePatterns?: string[];
  snackShowId?: string;
  snackShowTitle?: string;
  snackShowDescription?: string;
}

interface ChannelFeedGroup {
  publisherId: string;
  publisherName: string;
  youtubeChannelId: string;
  countryCode?: StudyCountryCode;
  playlists: ChannelFeedPlaylistEntry[];
}

interface ChannelFeedsDocument {
  version: number;
  updatedAt: string;
  channels: ChannelFeedGroup[];
}

const parsedChannelsDoc = channelFeedsJson as ChannelFeedsDocument;

export const SOURCE_PLAYLIST_FEEDS: PlaylistSourceFeed[] = parsedChannelsDoc.channels.flatMap(
  (channel) =>
    channel.playlists.map((seed) => ({
      showId: seed.showId,
      publisherId: channel.publisherId,
      publisherName: channel.publisherName,
      youtubeChannelId: channel.youtubeChannelId,
      youtubePlaylistId: seed.playlistId,
      playlistUrl: `https://www.youtube.com/playlist?list=${seed.playlistId}`,
      title: seed.title,
      description: seed.description,
      language: seed.language,
      countryCode: channel.countryCode ?? 'kr',
      primaryCategory: seed.primaryCategory,
      subCategory: seed.subCategory,
      secondarySubCategories: seed.secondarySubCategories,
      skills: seed.skills,
      level: seed.level,
      defaultWpm: seed.defaultWpm ?? (seed.language === 'ja' ? 115 : 120),
      showType: seed.showType ?? 'course',
      includeTitlePatterns: seed.includeTitlePatterns,
      excludeTitlePatterns: seed.excludeTitlePatterns,
      snackShowId: seed.snackShowId,
      snackShowTitle: seed.snackShowTitle,
      snackShowDescription: seed.snackShowDescription,
    }))
);
