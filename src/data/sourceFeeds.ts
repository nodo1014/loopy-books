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
export type SourceFeedKind =
  | 'youtube'
  | 'gilbut_book'
  | 'rss_audio'
  | 'nexus_zip'
  | 'zip_audio';

export interface PlaylistSourceFeed {
  showId: string;
  publisherId: string;
  publisherName: string;
  youtubeChannelId: string;
  sourceKind?: SourceFeedKind;
  playlistId?: string;
  youtubePlaylistId: string;
  playlistUrl: string;
  gilbutBookCode?: string;
  gilbutTypeName?: string;
  nexusBookId?: string;
  nexusZipUrl?: string;
  zipUrl?: string;
  rssUrl?: string;
  coverImageUrl?: string;
  publishedAt?: string;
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
  sourceKind?: SourceFeedKind;
  playlistId: string;
  gilbutBookCode?: string;
  gilbutTypeName?: string;
  nexusBookId?: string;
  nexusZipUrl?: string;
  zipUrl?: string;
  rssUrl?: string;
  coverImageUrl?: string;
  publishedAt?: string;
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
    channel.playlists.map((seed) => {
      const sourceKind: SourceFeedKind =
        seed.sourceKind ??
        (seed.gilbutBookCode
          ? 'gilbut_book'
          : seed.nexusBookId || seed.nexusZipUrl
            ? 'nexus_zip'
            : seed.zipUrl
              ? 'zip_audio'
              : seed.rssUrl
                ? 'rss_audio'
                : 'youtube');
      const playlistUrl =
        sourceKind === 'gilbut_book' && seed.gilbutBookCode
          ? `https://www.gilbut.co.kr/book/view?bookcode=${encodeURIComponent(seed.gilbutBookCode)}#MP3`
          : sourceKind === 'nexus_zip' && seed.nexusBookId
            ? `https://www.nexusbook.com/innerFile/book/book_details.asp?bookID=${encodeURIComponent(seed.nexusBookId)}`
            : sourceKind === 'nexus_zip' && seed.nexusZipUrl
              ? seed.nexusZipUrl
              : sourceKind === 'zip_audio' && (seed.zipUrl || seed.nexusZipUrl)
                ? (seed.zipUrl || seed.nexusZipUrl)!
                : sourceKind === 'rss_audio' && seed.rssUrl
                  ? seed.rssUrl
                  : `https://www.youtube.com/playlist?list=${seed.playlistId}`;

      return {
        showId: seed.showId,
        publisherId: channel.publisherId,
        publisherName: channel.publisherName,
        youtubeChannelId: channel.youtubeChannelId,
        sourceKind,
        playlistId: seed.playlistId,
        youtubePlaylistId: seed.playlistId,
        playlistUrl,
        gilbutBookCode: seed.gilbutBookCode,
        gilbutTypeName: seed.gilbutTypeName,
        nexusBookId: seed.nexusBookId,
        nexusZipUrl: seed.nexusZipUrl,
        zipUrl: seed.zipUrl,
        rssUrl: seed.rssUrl,
        coverImageUrl: seed.coverImageUrl,
        publishedAt: seed.publishedAt,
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
      };
    })
);
