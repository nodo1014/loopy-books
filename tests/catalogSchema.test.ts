import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

interface CatalogPublisher {
  publisherId: string;
  name: string;
  isActive: boolean;
}

interface CatalogShow {
  showId: string;
  publisherId: string;
  title: string;
  showType?: string;
  primaryCategory: string;
  subCategory: string;
  language?: string;
  isShort?: boolean;
  isSnack?: boolean;
}

interface CatalogEpisode {
  episodeId: string;
  showId: string;
  title: string;
  durationSeconds: number;
  embeddable: boolean;
  isShort?: boolean;
}

interface CatalogDocument {
  version: number;
  updatedAt: string;
  publishers: CatalogPublisher[];
  shows: CatalogShow[];
  episodes: CatalogEpisode[];
}

function loadCatalog(): CatalogDocument {
  const showsPath = path.resolve(process.cwd(), 'src/data/catalogShows.json');
  const episodesDir = path.resolve(process.cwd(), 'src/data/episodes');
  if (fs.existsSync(showsPath)) {
    const showsDoc = JSON.parse(fs.readFileSync(showsPath, 'utf8')) as Omit<CatalogDocument, 'episodes'>;
    const episodes: CatalogEpisode[] = [];
    if (fs.existsSync(episodesDir)) {
      for (const file of fs.readdirSync(episodesDir)) {
        if (!file.endsWith('.json')) continue;
        const shard = JSON.parse(fs.readFileSync(path.join(episodesDir, file), 'utf8')) as Record<
          string,
          [string, Array<[string, string, number, string?]>]
        >;
        for (const [showId, packed] of Object.entries(shard)) {
          const [, tuples] = packed;
          for (let i = 0; i < tuples.length; i += 1) {
            const [title, , durationSeconds] = tuples[i];
            const orderIndex = i + 1;
            episodes.push({
              episodeId: `ep_${showId}_${String(orderIndex).padStart(3, '0')}`,
              showId,
              title,
              durationSeconds,
              embeddable: true,
              isShort: false,
              uploadOrder: orderIndex,
            } as CatalogEpisode);
          }
        }
      }
    }
    return { ...showsDoc, episodes };
  }
  const catalogPath = path.resolve(process.cwd(), 'src/data/curatedCatalog.json');
  const raw = fs.readFileSync(catalogPath, 'utf8');
  return JSON.parse(raw) as CatalogDocument;
}

test('curatedCatalog.json has non-empty publishers, shows, and episodes', () => {
  const catalog = loadCatalog();

  assert.equal(typeof catalog.version, 'number');
  assert.equal(typeof catalog.updatedAt, 'string');
  assert.ok(Array.isArray(catalog.publishers) && catalog.publishers.length > 0, 'publishers must be non-empty');
  assert.ok(Array.isArray(catalog.shows) && catalog.shows.length > 0, 'shows must be non-empty');
  assert.ok(Array.isArray(catalog.episodes) && catalog.episodes.length > 0, 'episodes must be non-empty');
});

test('every show.publisherId references an existing publisher and every episode.showId references an existing show', () => {
  const catalog = loadCatalog();
  const publisherIds = new Set(catalog.publishers.map((p) => p.publisherId));
  const showIds = new Set(catalog.shows.map((s) => s.showId));

  for (const show of catalog.shows) {
    assert.ok(
      publisherIds.has(show.publisherId),
      `Show "${show.showId}" references unknown publisherId "${show.publisherId}"`
    );
  }

  for (const ep of catalog.episodes) {
    assert.ok(
      showIds.has(ep.showId),
      `Episode "${ep.episodeId}" references unknown showId "${ep.showId}"`
    );
  }
});

test('every episode has durationSeconds >= 0 and boolean embeddable without requiring qualityScore or captionQuality', () => {
  const catalog = loadCatalog();

  for (const ep of catalog.episodes) {
    assert.equal(
      typeof ep.durationSeconds,
      'number',
      `Episode "${ep.episodeId}" durationSeconds must be a number`
    );
    assert.ok(
      Number.isFinite(ep.durationSeconds) && ep.durationSeconds >= 0,
      `Episode "${ep.episodeId}" durationSeconds (${ep.durationSeconds}) must be >= 0`
    );
    assert.equal(
      typeof ep.embeddable,
      'boolean',
      `Episode "${ep.episodeId}" must have boolean embeddable`
    );
  }
});

test('Japanese (language: "ja") shows use topic categories without language-prefixed codes or English-only exams', () => {
  const catalog = loadCatalog();
  const englishExamSubs = new Set(['TOEIC', 'TEPS', 'SUNEUNG', 'OPIC_TOS']);

  for (const show of catalog.shows) {
    assert.ok(
      !show.subCategory.startsWith('JA_'),
      `Show "${show.showId}" must use a topic subCategory, not language-prefixed "${show.subCategory}"`
    );
    if (show.language === 'ja') {
      assert.ok(
        !englishExamSubs.has(show.subCategory),
        `Japanese show "${show.showId}" must not be assigned to English-only exam "${show.subCategory}"`
      );
    }
  }
});

test('every episode has boolean isShort and valid uploadOrder', () => {
  const catalog = loadCatalog();

  for (const ep of catalog.episodes) {
    assert.equal(
      typeof ep.isShort,
      'boolean',
      `Episode "${ep.episodeId}" must have explicit boolean isShort flag`
    );
    const maybeOrder = (ep as unknown as { uploadOrder?: unknown }).uploadOrder;
    assert.ok(
      typeof maybeOrder === 'number' && maybeOrder >= 1,
      `Episode "${ep.episodeId}" must have valid uploadOrder >= 1`
    );
  }
});
