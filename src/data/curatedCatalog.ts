import type { BookEpisode, BookShow, CuratedCatalogFeed, Publisher } from '../types/feed';
import catalogShowsJson from './catalogShows.json';
import { loadPublisherEpisodesShard } from './episodes';

export interface CatalogShowsDocument {
  version: number;
  updatedAt: string;
  publishers: Publisher[];
  shows: BookShow[];
}

/**
 * 경량 카탈로그 메타 시드 (출판사 + 도서 목록만 포함, 에피소드는 온디맨드 로드)
 */
export const CATALOG_SHOWS_SEED: CatalogShowsDocument =
  catalogShowsJson as CatalogShowsDocument;

/**
 * 특정 도서의 에피소드 목록만 출판사별 샤드(`src/data/episodes/<publisherId>.json`)에서
 * 온디맨드로 복원합니다. 앱 시작 시 수십만 개의 에피소드 객체를 한꺼번에 생성하지 않도록 합니다.
 */
export function getBundledShowEpisodes(show: BookShow): BookEpisode[] {
  const shard = loadPublisherEpisodesShard(show.publisherId);
  const packed = shard?.[show.showId];
  if (!packed) return [];

  const [baseUrl, tuples] = packed;
  const result: BookEpisode[] = new Array(tuples.length);
  for (let i = 0; i < tuples.length; i += 1) {
    const [title, relUri, durationSeconds, publishedAt] = tuples[i];
    const orderIndex = i + 1;
    result[i] = {
      episodeId: `ep_${show.showId}_${String(orderIndex).padStart(3, '0')}`,
      showId: show.showId,
      orderIndex,
      uploadOrder: orderIndex,
      title: title || `${show.title} #${orderIndex}`,
      durationSeconds: durationSeconds || 180,
      sourceType: 'podcast_rss_mp3',
      audioUri: baseUrl ? `${baseUrl}${relUri}` : relUri,
      ...(show.coverImageUrl ? { thumbUrl: show.coverImageUrl } : {}),
      embeddable: true,
      isShort: false,
      subCategory: show.subCategory,
      skills: show.skills,
      level: show.level,
      ...(publishedAt ? { publishedAt } : {}),
      lastCheckedAt: show.updatedAt || CATALOG_SHOWS_SEED.updatedAt,
    };
  }
  return result;
}

let cachedAllEpisodes: BookEpisode[] | null = null;

/**
 * 하위 호환용 전체 카탈로그 시드.
 * `episodes`는 실제 접근 시에만 지연 복원되어 앱 기동 메모리(OOM)에 영향을 주지 않습니다.
 */
export const CURATED_CATALOG_SEED: CuratedCatalogFeed = {
  version: CATALOG_SHOWS_SEED.version,
  updatedAt: CATALOG_SHOWS_SEED.updatedAt,
  publishers: CATALOG_SHOWS_SEED.publishers,
  shows: CATALOG_SHOWS_SEED.shows,
  get episodes(): BookEpisode[] {
    if (!cachedAllEpisodes) {
      const all: BookEpisode[] = [];
      for (const show of CATALOG_SHOWS_SEED.shows) {
        const eps = getBundledShowEpisodes(show);
        for (let i = 0; i < eps.length; i += 1) {
          all.push(eps[i]);
        }
      }
      cachedAllEpisodes = all;
    }
    return cachedAllEpisodes;
  },
};
