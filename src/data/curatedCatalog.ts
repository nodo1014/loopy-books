import { CuratedCatalogFeed } from '../types/feed';
import curatedCatalogJson from './curatedCatalog.json';

/**
 * 유튜브 플레이리스트 소스 마스터(`src/data/sourceFeeds.ts`)에서 동기화된
 * 기본 번들 카탈로그 시드 (버전 3 — 노이즈 제거, 일본어 분류 분리, 쇼츠 스낵 분리, 자동 품질 점수 제거)
 */
export const CURATED_CATALOG_SEED: CuratedCatalogFeed =
  curatedCatalogJson as CuratedCatalogFeed;
