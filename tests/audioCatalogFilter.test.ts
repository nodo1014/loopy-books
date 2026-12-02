import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import type { CuratedCatalogFeed } from '../src/types/feed';

const storageMap = new Map<string, string>();
const asyncStorageMock = {
  async getItem(key: string): Promise<string | null> {
    return storageMap.get(key) ?? null;
  },
  async setItem(key: string, value: string): Promise<void> {
    storageMap.set(key, value);
  },
  async removeItem(key: string): Promise<void> {
    storageMap.delete(key);
  },
};

type LoadFn = (request: string, parent: unknown, isMain: boolean) => unknown;
const mod = Module as unknown as { _load: LoadFn };
const originalLoad = mod._load;
mod._load = function patchedLoad(request: string, parent: unknown, isMain: boolean) {
  if (request === '@react-native-async-storage/async-storage') {
    return { __esModule: true, default: asyncStorageMock };
  }
  return originalLoad.call(this, request, parent, isMain);
};

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { filterAudioOnlyCatalog } = require('../src/services/catalogFeedService') as typeof import('../src/services/catalogFeedService');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { CURATED_CATALOG_SEED } = require('../src/data/curatedCatalog') as typeof import('../src/data/curatedCatalog');

test('filterAudioOnlyCatalog strips YouTube feeds/episodes while keeping audio shows and episodes', () => {
  const sampleCatalog: CuratedCatalogFeed = {
    version: 1,
    updatedAt: '2026-12-02T00:00:00.000Z',
    publishers: [
      { publisherId: 'pub_yt', name: 'YT Only', partnershipStatus: 'curated', isActive: true },
      { publisherId: 'pub_audio', name: 'Audio Book', partnershipStatus: 'curated', isActive: true },
    ],
    shows: [
      {
        showId: 'show_yt',
        publisherId: 'pub_yt',
        title: 'YT Show',
        coverImageUrl: '',
        primaryCategory: 'SPEAKING',
        subCategory: 'DAILY_CONVERSATION',
        skills: ['LISTENING'],
        level: 'LV2_BASIC',
        episodeCount: 1,
        updatedAt: '2026-12-02T00:00:00.000Z',
      },
      {
        showId: 'show_mp3',
        publisherId: 'pub_audio',
        title: 'MP3 Book',
        coverImageUrl: 'https://example.com/cover.jpg',
        primaryCategory: 'SPEAKING',
        subCategory: 'DAILY_CONVERSATION',
        skills: ['LISTENING'],
        level: 'LV2_BASIC',
        episodeCount: 2,
        updatedAt: '2026-12-02T00:00:00.000Z',
      },
    ],
    episodes: [
      {
        episodeId: 'ep_yt',
        showId: 'show_yt',
        orderIndex: 1,
        title: 'YT Video',
        durationSeconds: 120,
        sourceType: 'youtube',
        youtubeId: 'dQw4w9WgXcQ',
        embeddable: true,
        lastCheckedAt: '2026-12-02T00:00:00.000Z',
      },
      {
        episodeId: 'ep_mp3',
        showId: 'show_mp3',
        orderIndex: 1,
        title: 'Track 1',
        durationSeconds: 180,
        sourceType: 'podcast_rss_mp3',
        audioUri: 'https://example.com/001.mp3',
        embeddable: true,
        lastCheckedAt: '2026-12-02T00:00:00.000Z',
      },
    ],
  };

  const filtered = filterAudioOnlyCatalog(sampleCatalog);
  assert.deepEqual(filtered.publishers.map((p) => p.publisherId), ['pub_audio']);
  assert.deepEqual(filtered.shows.map((s) => s.showId), ['show_mp3']);
  assert.deepEqual(filtered.episodes.map((e) => e.episodeId), ['ep_mp3']);
});

test('CURATED_CATALOG_SEED filtered for app contains zero youtube episodes and preserves audio shows', () => {
  const appCatalog = filterAudioOnlyCatalog(CURATED_CATALOG_SEED);
  assert.ok(appCatalog.shows.length > 0, 'App catalog must keep audio shows');
  assert.ok(appCatalog.episodes.length > 0, 'App catalog must keep audio episodes');
  assert.equal(
    appCatalog.episodes.some((ep) => ep.sourceType === 'youtube'),
    false,
    'App catalog must exclude all youtube episodes'
  );
});
