#!/usr/bin/env node
/**
 * src/data/channelFeeds.json에 등록된 출판사 MP3 · ZIP · RSS 피드를 수집하여
 * src/data/curatedCatalog.json을 생성합니다.
 *
 * 지원 소스:
 * - gilbut_book (길벗출판사 공개 MP3 + 도서 메타데이터·목차)
 * - darakwon_playlist (다락원 공개 MP3)
 * - pagoda_book (파고다북스 공개 MP3 + ZIP Range + 도서 메타데이터·목차)
 * - nexus_zip (넥서스북 공개 ZIP Range + 도서 메타데이터·목차)
 * - zip_audio (일반 공개 .zip MP3 Range)
 * - rss_audio (공개 오디오 RSS 피드)
 *
 * 사용법:
 *   node scripts/sync-source-feeds.mjs           (기본: 기존 동기화 도서 재사용, 신규/미동기화 도서만 증분 수집)
 *   node scripts/sync-source-feeds.mjs --full    (전체 도서 출판사 원본 재수집)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fetchDarakwonBookPublicAudio } from './darakwon-mp3.mjs';
import { probeRemoteMp3DurationSeconds } from './mp3-duration.mjs';
import { fetchPagodaBookPublicAudio } from './pagoda-mp3.mjs';
import {
  fetchGilbutBookPublicAudio,
  fetchNexusbookBookPublicZipAudio,
  fetchRssAudioFeed,
  parseZipCentralDirectoryOverHttp,
} from './source-parsers.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const CHANNEL_FEEDS_JSON_PATH = path.join(ROOT_DIR, 'src/data/channelFeeds.json');
const SOURCE_FEEDS_PATH = path.join(ROOT_DIR, 'src/data/sourceFeeds.ts');
const OUTPUT_JSON_PATH = path.join(ROOT_DIR, 'src/data/curatedCatalog.json');
const CATALOG_SHOWS_PATH = path.join(ROOT_DIR, 'src/data/catalogShows.json');
const EPISODES_DIR_PATH = path.join(ROOT_DIR, 'src/data/episodes');
const DURATION_CACHE_PATH = path.join(ROOT_DIR, 'tools/.cache/duration-cache.json');
const FEED_CHECKPOINT_PATH = path.join(ROOT_DIR, 'tools/.cache/sync-feed-checkpoint.json');
const FEED_FETCH_CONCURRENCY = 6;
const FEED_CHECKPOINT_FLUSH_INTERVAL = 50;
const DURATION_PROBE_CONCURRENCY = 20;
const DURATION_CACHE_FLUSH_INTERVAL = 500;
const DURATION_PROBE_SOURCE_KINDS = new Set([
  'gilbut_book',
  'darakwon_playlist',
  'pagoda_book',
  'nexus_zip',
  'zip_audio',
  'rss_audio',
]);

async function runPool(items, limit, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function next() {
    while (nextIndex < items.length) {
      const idx = nextIndex;
      nextIndex += 1;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const runners = Array.from(
    { length: Math.min(limit, items.length) },
    () => next()
  );
  await Promise.all(runners);
  return results;
}

function loadCachedTrackDurations() {
  const map = new Map();
  try {
    if (fs.existsSync(EPISODES_DIR_PATH)) {
      for (const file of fs.readdirSync(EPISODES_DIR_PATH)) {
        if (!file.endsWith('.json')) continue;
        const shard = JSON.parse(fs.readFileSync(path.join(EPISODES_DIR_PATH, file), 'utf8'));
        for (const packed of Object.values(shard || {})) {
          if (!Array.isArray(packed) || !Array.isArray(packed[1])) continue;
          const [baseUrl, tuples] = packed;
          for (const tuple of tuples) {
            const relUri = tuple?.[1];
            const sec = tuple?.[2];
            const audioUri = baseUrl ? `${baseUrl}${relUri}` : relUri;
            if (audioUri && typeof sec === 'number' && sec > 0 && sec !== 180) {
              map.set(audioUri, sec);
            }
          }
        }
      }
    } else if (fs.existsSync(OUTPUT_JSON_PATH)) {
      const prev = JSON.parse(fs.readFileSync(OUTPUT_JSON_PATH, 'utf8'));
      for (const ep of prev?.episodes || []) {
        if (
          ep?.audioUri &&
          typeof ep.durationSeconds === 'number' &&
          ep.durationSeconds > 0 &&
          ep.durationSeconds !== 180
        ) {
          map.set(ep.audioUri, ep.durationSeconds);
        }
      }
    }
  } catch {
    // Ignore unreadable prior catalog
  }
  try {
    if (fs.existsSync(DURATION_CACHE_PATH)) {
      const cached = JSON.parse(fs.readFileSync(DURATION_CACHE_PATH, 'utf8'));
      const entries = cached?.durations && typeof cached.durations === 'object' ? cached.durations : cached;
      if (entries && typeof entries === 'object') {
        for (const [uri, sec] of Object.entries(entries)) {
          if (typeof sec === 'number' && sec > 0 && sec !== 180 && !map.has(uri)) {
            map.set(uri, sec);
          }
        }
      }
    }
  } catch {
    // Ignore unreadable duration cache
  }
  return map;
}

function saveDurationCache(durationMap) {
  try {
    fs.mkdirSync(path.dirname(DURATION_CACHE_PATH), { recursive: true });
    const tmpPath = `${DURATION_CACHE_PATH}.tmp`;
    const payload = {
      version: 1,
      updatedAt: new Date().toISOString(),
      durations: Object.fromEntries(durationMap),
    };
    fs.writeFileSync(tmpPath, JSON.stringify(payload));
    fs.renameSync(tmpPath, DURATION_CACHE_PATH);
  } catch {
    // Ignore non-fatal cache persistence failure
  }
}

/**
 * Probes actual MP3 durations over HTTP Range for tracks whose durationSeconds is missing or 180.
 * Reuses previously probed non-180 durations from curatedCatalog.json and duration-cache.json unless `forceProbe` is true.
 * Persists probed durations incrementally so interrupted runs resume cleanly.
 * Mutates `track.durationSeconds` in place when probing succeeds (> 0); otherwise preserves fallback.
 *
 * @param {Array<{ showId: string, sourceKind: string }>} feeds
 * @param {Map<string, { tracks: Array<{ audioUri?: string, durationSeconds?: number }> }>} audioTracksByFeed
 * @param {{ concurrency?: number, skip?: boolean, forceProbe?: boolean }} [options]
 */
async function probeMissingTrackDurations(
  feeds,
  audioTracksByFeed,
  { concurrency = DURATION_PROBE_CONCURRENCY, skip = false, forceProbe = false } = {}
) {
  const cachedDurations = forceProbe ? new Map() : loadCachedTrackDurations();
  let reusedCount = 0;
  const targets = [];
  for (const feed of feeds) {
    if (!DURATION_PROBE_SOURCE_KINDS.has(feed.sourceKind)) continue;
    const audioData = audioTracksByFeed.get(feed.showId);
    if (!audioData || !Array.isArray(audioData.tracks)) continue;
    for (const track of audioData.tracks) {
      if (!track?.audioUri) continue;
      if (!track.durationSeconds || track.durationSeconds === 180) {
        const cached = cachedDurations.get(track.audioUri);
        if (cached) {
          track.durationSeconds = cached;
          reusedCount += 1;
        } else {
          targets.push({ showId: feed.showId, track });
        }
      }
    }
  }

  if (reusedCount > 0) {
    console.log(`Reused ${reusedCount} cached track durations from existing catalog/cache.`);
  }
  if (targets.length === 0) return;
  if (skip) {
    console.log(
      `Skipping MP3 duration probe (--skip-duration-probe); ${targets.length} tracks retain default duration.`
    );
    return;
  }

  console.log(`Probing MP3 durations for ${targets.length} tracks (concurrency=${concurrency})...`);
  let probedCount = 0;
  let completedCount = 0;
  let dirtySinceFlush = 0;
  let lastFlushMs = Date.now();
  const probedShows = new Set();

  await runPool(targets, concurrency, async ({ showId, track }) => {
    const probed = await probeRemoteMp3DurationSeconds(track.audioUri);
    completedCount += 1;
    if (probed > 0) {
      track.durationSeconds = probed;
      cachedDurations.set(track.audioUri, probed);
      probedCount += 1;
      dirtySinceFlush += 1;
      probedShows.add(showId);
    } else {
      track.durationSeconds = track.durationSeconds || 180;
    }

    if (
      completedCount % DURATION_CACHE_FLUSH_INTERVAL === 0 ||
      completedCount === targets.length
    ) {
      console.log(
        `  [Duration Probe] ${completedCount}/${targets.length} checked (${probedCount} updated)`
      );
      if (dirtySinceFlush > 0 && (Date.now() - lastFlushMs >= 10000 || completedCount === targets.length)) {
        saveDurationCache(cachedDurations);
        dirtySinceFlush = 0;
        lastFlushMs = Date.now();
      }
    }
  });

  if (dirtySinceFlush > 0) {
    saveDurationCache(cachedDurations);
  }

  console.log(
    `MP3 duration probe complete: ${probedCount}/${targets.length} tracks updated across ${probedShows.size} shows.`
  );
}

function compilePatterns(patterns) {
  if (!Array.isArray(patterns) || patterns.length === 0) return [];
  return patterns.map((p) => new RegExp(p, 'i'));
}

function filterTracksByFeed(tracks, feed) {
  const includeRes = compilePatterns(feed.includeTitlePatterns);
  const excludeRes = compilePatterns(feed.excludeTitlePatterns);
  if (includeRes.length === 0 && excludeRes.length === 0) return tracks;

  return tracks.filter((t) => {
    if (includeRes.length > 0 && !includeRes.some((re) => re.test(t.title))) {
      return false;
    }
    if (excludeRes.some((re) => re.test(t.title))) {
      return false;
    }
    return true;
  });
}

function validatePayload(payload) {
  if (typeof payload.version !== 'number' || payload.version <= 0) {
    throw new Error('Invalid catalog version');
  }
  if (!payload.publishers.length || !payload.shows.length || !payload.episodes.length) {
    throw new Error('Catalog must contain publishers, shows, and episodes');
  }

  const pubIds = new Set(payload.publishers.map((p) => p.publisherId));
  const showIds = new Set();
  for (const show of payload.shows) {
    if (!pubIds.has(show.publisherId)) {
      throw new Error(`Show ${show.showId} references missing publisher ${show.publisherId}`);
    }
    if (showIds.has(show.showId)) {
      throw new Error(`Duplicate showId ${show.showId}`);
    }
    showIds.add(show.showId);
  }

  const epIds = new Set();
  const countByShow = new Map();
  for (const ep of payload.episodes) {
    if (epIds.has(ep.episodeId)) {
      throw new Error(`Duplicate episodeId ${ep.episodeId}`);
    }
    epIds.add(ep.episodeId);
    if (!showIds.has(ep.showId)) {
      throw new Error(`Episode ${ep.episodeId} references missing show ${ep.showId}`);
    }
    if (ep.embeddable !== true) {
      throw new Error(`Episode ${ep.episodeId} must be embeddable`);
    }
    if (
      ep.sourceType === 'podcast_rss_mp3' &&
      (!ep.audioUri || !/^https?:\/\//i.test(ep.audioUri))
    ) {
      throw new Error(`Episode ${ep.episodeId} requires valid http(s) audioUri`);
    }
    if (
      'captionQuality' in ep ||
      'isManualCaption' in ep ||
      'hasPunctuation' in ep ||
      'qualityScore' in ep
    ) {
      throw new Error(`Episode ${ep.episodeId} contains prohibited caption/quality fields`);
    }
    countByShow.set(ep.showId, (countByShow.get(ep.showId) || 0) + 1);
  }

  for (const show of payload.shows) {
    const actual = countByShow.get(show.showId) || 0;
    if (actual === 0 || show.episodeCount !== actual) {
      throw new Error(
        `Show ${show.showId} episodeCount=${show.episodeCount} mismatch actual=${actual}`
      );
    }
  }
}

function loadFeedsFromRegistry() {
  if (!fs.existsSync(CHANNEL_FEEDS_JSON_PATH)) {
    return null;
  }
  const doc = JSON.parse(fs.readFileSync(CHANNEL_FEEDS_JSON_PATH, 'utf8'));
  const channels = Array.isArray(doc?.channels) ? doc.channels : [];
  return channels.flatMap((ch) =>
    (Array.isArray(ch.playlists) ? ch.playlists : [])
      .map((seed) => {
        const sourceKind =
          seed.sourceKind ||
          (seed.gilbutBookCode
            ? 'gilbut_book'
            : seed.pagodaBookId
              ? 'pagoda_book'
              : seed.darakwonBookId
                ? 'darakwon_playlist'
                : seed.nexusBookId || seed.nexusZipUrl
                  ? 'nexus_zip'
                  : seed.zipUrl
                    ? 'zip_audio'
                    : seed.rssUrl
                      ? 'rss_audio'
                      : null);
        if (!sourceKind || sourceKind === 'youtube') {
          return null;
        }
        const playlistUrl =
          sourceKind === 'gilbut_book' && seed.gilbutBookCode
            ? `https://www.gilbut.co.kr/book/view?bookcode=${encodeURIComponent(seed.gilbutBookCode)}#MP3`
            : sourceKind === 'pagoda_book' && seed.pagodaBookId
              ? `https://www.pagodabook.com/pc/book/view?book_seq=${encodeURIComponent(seed.pagodaBookId)}`
              : sourceKind === 'darakwon_playlist' && seed.darakwonBookId
                ? `https://pds.darakwon.co.kr/5/${encodeURIComponent(seed.darakwonBookId)}`
                : sourceKind === 'nexus_zip' && seed.nexusBookId
                ? `https://www.nexusbook.com/innerFile/book/book_details.asp?bookID=${encodeURIComponent(seed.nexusBookId)}`
                : sourceKind === 'nexus_zip' && seed.nexusZipUrl
                  ? seed.nexusZipUrl
                  : sourceKind === 'zip_audio' && (seed.zipUrl || seed.nexusZipUrl)
                    ? (seed.zipUrl || seed.nexusZipUrl)
                    : seed.rssUrl || '';

        return {
          showId: seed.showId,
          publisherId: ch.publisherId,
          publisherName: ch.publisherName,
          sourceKind,
          playlistId: seed.playlistId,
          playlistUrl,
          gilbutBookCode: seed.gilbutBookCode,
          gilbutTypeName: seed.gilbutTypeName,
          darakwonBookId: seed.darakwonBookId,
          pagodaBookId: seed.pagodaBookId,
          nexusBookId: seed.nexusBookId,
          nexusZipUrl: seed.nexusZipUrl,
          zipUrl: seed.zipUrl,
          rssUrl: seed.rssUrl,
          coverImageUrl: seed.coverImageUrl,
          publishedAt: seed.publishedAt,
          title: seed.title,
          description: seed.description || '',
          language: seed.language || 'en',
          countryCode: ch.countryCode || 'kr',
          primaryCategory: seed.primaryCategory || 'SPEAKING',
          subCategory: seed.subCategory || 'DAILY_CONVERSATION',
          secondarySubCategories: seed.secondarySubCategories,
          skills:
            Array.isArray(seed.skills) && seed.skills.length
              ? seed.skills
              : ['SPEAKING', 'LISTENING'],
          level: seed.level || 'LV2_BASIC',
          defaultWpm: seed.defaultWpm ?? (seed.language === 'ja' ? 115 : 120),
          showType: seed.showType ?? 'course',
          includeTitlePatterns: seed.includeTitlePatterns,
          excludeTitlePatterns: seed.excludeTitlePatterns,
        };
      })
      .filter(Boolean)
  );
}

function loadExistingCatalog() {
  const showsById = new Map();
  const episodesByShowId = new Map();
  try {
    if (fs.existsSync(CATALOG_SHOWS_PATH)) {
      const prev = JSON.parse(fs.readFileSync(CATALOG_SHOWS_PATH, 'utf8'));
      for (const show of prev?.shows || []) {
        if (show?.showId) {
          showsById.set(show.showId, show);
        }
      }
      if (fs.existsSync(EPISODES_DIR_PATH)) {
        for (const file of fs.readdirSync(EPISODES_DIR_PATH)) {
          if (!file.endsWith('.json')) continue;
          const shard = JSON.parse(fs.readFileSync(path.join(EPISODES_DIR_PATH, file), 'utf8'));
          for (const [showId, packed] of Object.entries(shard || {})) {
            if (!Array.isArray(packed) || !Array.isArray(packed[1])) continue;
            const [baseUrl, tuples] = packed;
            const show = showsById.get(showId);
            const list = tuples.map((tuple, idx) => {
              const [title, relUri, durationSeconds, publishedAt] = tuple;
              return {
                orderIndex: idx + 1,
                uploadOrder: idx + 1,
                title,
                audioUri: baseUrl ? `${baseUrl}${relUri}` : relUri,
                durationSeconds: durationSeconds || 180,
                thumbUrl: show?.coverImageUrl || '',
                ...(publishedAt ? { publishedAt } : {}),
                lastCheckedAt: show?.updatedAt || prev.updatedAt,
              };
            });
            episodesByShowId.set(showId, list);
          }
        }
      }
      return { showsById, episodesByShowId };
    }
    if (!fs.existsSync(OUTPUT_JSON_PATH)) {
      return { showsById, episodesByShowId };
    }
    const prev = JSON.parse(fs.readFileSync(OUTPUT_JSON_PATH, 'utf8'));
    for (const show of prev?.shows || []) {
      if (show?.showId) {
        showsById.set(show.showId, show);
      }
    }
    for (const ep of prev?.episodes || []) {
      if (!ep?.showId) continue;
      let list = episodesByShowId.get(ep.showId);
      if (!list) {
        list = [];
        episodesByShowId.set(ep.showId, list);
      }
      list.push(ep);
    }
    for (const list of episodesByShowId.values()) {
      list.sort((a, b) => (a.orderIndex ?? a.uploadOrder ?? 0) - (b.orderIndex ?? b.uploadOrder ?? 0));
    }
  } catch {
    // Ignore unreadable prior catalog
  }
  return { showsById, episodesByShowId };
}

function loadFeedCheckpoint() {
  const map = new Map();
  try {
    if (!fs.existsSync(FEED_CHECKPOINT_PATH)) return map;
    const doc = JSON.parse(fs.readFileSync(FEED_CHECKPOINT_PATH, 'utf8'));
    const entries = doc?.feeds && typeof doc.feeds === 'object' ? doc.feeds : {};
    for (const [showId, data] of Object.entries(entries)) {
      if (data && Array.isArray(data.tracks) && data.tracks.length > 0) {
        map.set(showId, data);
      }
    }
  } catch {
    // Ignore unreadable checkpoint
  }
  return map;
}

function saveFeedCheckpoint(checkpointMap) {
  try {
    fs.mkdirSync(path.dirname(FEED_CHECKPOINT_PATH), { recursive: true });
    const tmpPath = `${FEED_CHECKPOINT_PATH}.tmp`;
    const payload = {
      version: 1,
      updatedAt: new Date().toISOString(),
      feeds: Object.fromEntries(checkpointMap),
    };
    fs.writeFileSync(tmpPath, JSON.stringify(payload));
    fs.renameSync(tmpPath, FEED_CHECKPOINT_PATH);
  } catch {
    // Ignore non-fatal checkpoint persistence failure
  }
}

function clearFeedCheckpoint() {
  try {
    if (fs.existsSync(FEED_CHECKPOINT_PATH)) {
      fs.unlinkSync(FEED_CHECKPOINT_PATH);
    }
  } catch {
    // Ignore cleanup failure
  }
}

async function main() {
  let feeds = loadFeedsFromRegistry();
  if (!feeds) {
    const mod = await import(pathToFileURL(SOURCE_FEEDS_PATH).href);
    feeds = mod.SOURCE_PLAYLIST_FEEDS;
  }
  const nowIso = new Date().toISOString();
  const forceFull = process.argv.includes('--full');

  const audioTracksByFeed = new Map();
  const feedCheckpointMap = forceFull ? new Map() : loadFeedCheckpoint();
  const feedsToFetch = [];
  let reusedFeedsCount = 0;
  let resumedCheckpointCount = 0;

  if (!forceFull) {
    const { showsById, episodesByShowId } = loadExistingCatalog();
    for (const feed of feeds) {
      const existingShow = showsById.get(feed.showId);
      const existingEps = episodesByShowId.get(feed.showId) || [];
      if (feed.sourceKind !== 'rss_audio' && existingShow && existingEps.length > 0) {
        const tracks = filterTracksByFeed(
          existingEps.map((ep) => ({
            title: ep.title,
            audioUri: ep.audioUri,
            durationSeconds: ep.durationSeconds,
            thumbUrl: ep.thumbUrl,
            publishedAt: ep.publishedAt,
            lastCheckedAt: ep.lastCheckedAt,
          })),
          feed
        );
        if (tracks.length > 0) {
          audioTracksByFeed.set(feed.showId, {
            coverImageUrl: feed.coverImageUrl || existingShow.coverImageUrl || '',
            publishedDate: feed.publishedAt || existingShow.publishedAt || '',
            bookPurchaseUrl: existingShow.bookPurchaseUrl,
            bookMeta: {
              author: existingShow.author,
              price: existingShow.price,
              isbn: existingShow.isbn,
              publicationDate: existingShow.publicationDate,
              pageCount: existingShow.pageCount,
              bookLevelLabel: existingShow.bookLevelLabel,
              bookIntro: existingShow.bookIntro,
              tableOfContents: existingShow.tableOfContents,
            },
            tracks,
            reused: true,
            prevUpdatedAt: existingShow.updatedAt,
          });
          reusedFeedsCount += 1;
          continue;
        }
      }
      const checkpointData = feedCheckpointMap.get(feed.showId);
      if (feed.sourceKind !== 'rss_audio' && checkpointData && checkpointData.tracks.length > 0) {
        const tracks = filterTracksByFeed(checkpointData.tracks, feed);
        if (tracks.length > 0) {
          audioTracksByFeed.set(feed.showId, {
            ...checkpointData,
            coverImageUrl: feed.coverImageUrl || checkpointData.coverImageUrl || '',
            publishedDate: feed.publishedAt || checkpointData.publishedDate || '',
            tracks,
          });
          resumedCheckpointCount += 1;
          continue;
        }
      }
      feedsToFetch.push(feed);
    }
  } else {
    feedsToFetch.push(...feeds);
  }

  if (forceFull) {
    console.log(`Full sync (--full): fetching all ${feedsToFetch.length} publisher MP3/ZIP/RSS feeds (concurrency=${FEED_FETCH_CONCURRENCY})...`);
  } else {
    console.log(
      `Incremental sync: reusing ${reusedFeedsCount} synced shows` +
      (resumedCheckpointCount > 0 ? ` + ${resumedCheckpointCount} checkpointed shows` : '') +
      `, fetching ${feedsToFetch.length} new/unsynced feeds (concurrency=${FEED_FETCH_CONCURRENCY}; pass --full to re-fetch all)...`
    );
  }

  let fetchedFeedCount = 0;
  let dirtyCheckpointCount = 0;
  if (feedsToFetch.length > 0) {
  await runPool(feedsToFetch, FEED_FETCH_CONCURRENCY, async (feed) => {
    try {
      if (feed.sourceKind === 'gilbut_book' && feed.gilbutBookCode) {
        const parsed = await fetchGilbutBookPublicAudio(
          feed.gilbutBookCode,
          feed.gilbutTypeName || ''
        );
        if (parsed.gatedOrEmpty) {
          console.warn(
            `  ! Skipping ${feed.showId} (${feed.gilbutBookCode}): ${parsed.gateReason}`
          );
          return;
        }
        const filtered = filterTracksByFeed(parsed.tracks, feed);
        console.log(
          `  -> [Gilbut] ${feed.showId} (${feed.gilbutBookCode}): ${filtered.length} tracks`
        );
        audioTracksByFeed.set(feed.showId, {
          coverImageUrl: feed.coverImageUrl || parsed.coverImageUrl || '',
          publishedDate: feed.publishedAt || parsed.publishedDate || '',
          bookPurchaseUrl: parsed.bookUrl,
          bookMeta: parsed.bookMeta,
          tracks: filtered,
        });
      } else if (feed.sourceKind === 'darakwon_playlist' && feed.darakwonBookId) {
        const parsed = await fetchDarakwonBookPublicAudio(
          { p_id: feed.darakwonBookId, title: feed.title },
          { coverImageUrl: feed.coverImageUrl || '' }
        );
        if (parsed.gatedOrEmpty) {
          console.warn(
            `  ! Skipping ${feed.showId} (Darakwon ${feed.darakwonBookId}): ${parsed.gateReason}`
          );
          return;
        }
        const filtered = filterTracksByFeed(parsed.tracks, feed);
        console.log(
          `  -> [Darakwon] ${feed.showId} (${feed.darakwonBookId}): ${filtered.length} tracks`
        );
        audioTracksByFeed.set(feed.showId, {
          coverImageUrl: feed.coverImageUrl || parsed.coverImageUrl || '',
          publishedDate: feed.publishedAt || parsed.publishedDate || '',
          bookPurchaseUrl: parsed.productUrl || parsed.bookUrl,
          bookMeta: parsed.bookMeta,
          tracks: filtered,
          sourceLabel: '다락원',
        });
      } else if (feed.sourceKind === 'pagoda_book' && feed.pagodaBookId) {
        const parsed = await fetchPagodaBookPublicAudio(
          { bookSeq: feed.pagodaBookId, title: feed.title, author: '' },
          { coverImageUrl: feed.coverImageUrl || '', title: feed.title }
        );
        if (parsed.gatedOrEmpty) {
          console.warn(
            `  ! Skipping ${feed.showId} (Pagoda ${feed.pagodaBookId}): ${parsed.gateReason}`
          );
          return;
        }
        const filtered = filterTracksByFeed(parsed.tracks, feed);
        console.log(
          `  -> [Pagoda] ${feed.showId} (${feed.pagodaBookId}): ${filtered.length} tracks`
        );
        audioTracksByFeed.set(feed.showId, {
          coverImageUrl: feed.coverImageUrl || parsed.coverImageUrl || '',
          publishedDate: feed.publishedAt || parsed.publishedDate || '',
          bookPurchaseUrl: parsed.productUrl || parsed.bookUrl,
          bookMeta: parsed.bookMeta,
          tracks: filtered,
          sourceLabel: '파고다북스',
        });
      } else if (feed.sourceKind === 'nexus_zip' && (feed.nexusBookId || feed.nexusZipUrl)) {
        if (feed.nexusBookId) {
          const parsed = await fetchNexusbookBookPublicZipAudio(feed.nexusBookId);
          if (parsed.gatedOrEmpty) {
            console.warn(
              `  ! Skipping ${feed.showId} (NX${feed.nexusBookId}): ${parsed.gateReason}`
            );
            return;
          }
          const filtered = filterTracksByFeed(parsed.tracks, feed);
          console.log(
            `  -> [Nexus ZIP] ${feed.showId} (NX${feed.nexusBookId}): ${filtered.length} range tracks`
          );
          audioTracksByFeed.set(feed.showId, {
            coverImageUrl: feed.coverImageUrl || parsed.coverImageUrl || '',
            publishedDate: feed.publishedAt || parsed.publishedDate || '',
            bookPurchaseUrl: parsed.bookUrl,
            bookMeta: parsed.bookMeta,
            tracks: filtered,
          });
        } else if (feed.nexusZipUrl || feed.zipUrl) {
          const targetZipUrl = feed.nexusZipUrl || feed.zipUrl;
          let referer = '';
          try {
            referer = `${new URL(targetZipUrl).origin}/`;
          } catch {}
          const parsed = await parseZipCentralDirectoryOverHttp(targetZipUrl, { referer });
          const filtered = filterTracksByFeed(parsed.tracks, feed);
          console.log(
            `  -> [Nexus ZIP] ${feed.showId}: ${filtered.length} range tracks`
          );
          audioTracksByFeed.set(feed.showId, {
            coverImageUrl: feed.coverImageUrl || '',
            publishedDate: feed.publishedAt || parsed.lastModifiedDate || '',
            tracks: filtered,
          });
        }
      } else if (feed.sourceKind === 'zip_audio' && (feed.zipUrl || feed.nexusZipUrl)) {
        const targetZipUrl = feed.zipUrl || feed.nexusZipUrl;
        let referer = '';
        try {
          referer = `${new URL(targetZipUrl).origin}/`;
        } catch {}
        const parsed = await parseZipCentralDirectoryOverHttp(targetZipUrl, { referer });
        const filtered = filterTracksByFeed(parsed.tracks, feed);
        console.log(
          `  -> [Public ZIP] ${feed.showId}: ${filtered.length} range tracks`
        );
        audioTracksByFeed.set(feed.showId, {
          coverImageUrl: feed.coverImageUrl || '',
          publishedDate: feed.publishedAt || parsed.lastModifiedDate || '',
          tracks: filtered,
        });
      } else if (feed.sourceKind === 'rss_audio' && feed.rssUrl) {
        const parsed = await fetchRssAudioFeed(feed.rssUrl);
        const filtered = filterTracksByFeed(parsed.tracks, feed);
        console.log(
          `  -> [RSS] ${feed.showId}: ${filtered.length} MP3 tracks`
        );
        audioTracksByFeed.set(feed.showId, {
          coverImageUrl: feed.coverImageUrl || parsed.coverImageUrl || '',
          publishedDate: feed.publishedAt || parsed.publishedDate || '',
          tracks: filtered,
        });
      }
    } catch (err) {
      console.warn(`  ! Failed audio feed ${feed.showId}: ${err?.message || err}`);
    } finally {
      const fetchedData = audioTracksByFeed.get(feed.showId);
      if (fetchedData && !fetchedData.reused && Array.isArray(fetchedData.tracks) && fetchedData.tracks.length > 0) {
        feedCheckpointMap.set(feed.showId, fetchedData);
        dirtyCheckpointCount += 1;
      }
      fetchedFeedCount += 1;
      if (fetchedFeedCount % FEED_CHECKPOINT_FLUSH_INTERVAL === 0 || fetchedFeedCount === feedsToFetch.length) {
        console.log(`  [Feeds] ${fetchedFeedCount}/${feedsToFetch.length} processed`);
        if (dirtyCheckpointCount > 0) {
          saveFeedCheckpoint(feedCheckpointMap);
          dirtyCheckpointCount = 0;
        }
      }
    }
  });
  if (dirtyCheckpointCount > 0) {
    saveFeedCheckpoint(feedCheckpointMap);
  }
  }

  const skipDurationProbe = process.argv.includes('--skip-duration-probe');
  const forceDurationProbe = process.argv.includes('--force-duration-probe');
  await probeMissingTrackDurations(feeds, audioTracksByFeed, {
    concurrency: DURATION_PROBE_CONCURRENCY,
    skip: skipDurationProbe,
    forceProbe: forceDurationProbe,
  });

  const publishersMap = new Map();
  const showsMap = new Map();
  const episodesByShowMap = new Map();

  for (const feed of feeds) {
    if (!publishersMap.has(feed.publisherId)) {
      publishersMap.set(feed.publisherId, {
        publisherId: feed.publisherId,
        name: feed.publisherName,
        language: feed.language,
        countryCode: feed.countryCode,
        partnershipStatus: 'curated',
        isActive: true,
      });
    }

    const audioData = audioTracksByFeed.get(feed.showId);
    if (!audioData || audioData.tracks.length === 0) {
      console.warn(`  ! Skipping ${feed.showId}: 0 playable audio tracks`);
      continue;
    }

    const coverImageUrl = audioData.coverImageUrl || feed.coverImageUrl || '';
    const publishedAt = feed.publishedAt || audioData.publishedDate || undefined;
    const meta = audioData.bookMeta || {};
    showsMap.set(feed.showId, {
      showId: feed.showId,
      publisherId: feed.publisherId,
      title: feed.title,
      description: feed.description,
      coverImageUrl,
      showType: feed.showType ?? 'course',
      primaryCategory: feed.primaryCategory,
      subCategory: feed.subCategory,
      secondarySubCategories: feed.secondarySubCategories,
      skills: feed.skills,
      level: feed.level,
      language: feed.language,
      countryCode: feed.countryCode,
      ...(audioData.bookPurchaseUrl ? { bookPurchaseUrl: audioData.bookPurchaseUrl } : {}),
      ...(meta.author ? { author: meta.author } : {}),
      ...(meta.price ? { price: meta.price } : {}),
      ...(meta.isbn ? { isbn: meta.isbn } : {}),
      ...(meta.publicationDate ? { publicationDate: meta.publicationDate } : {}),
      ...(meta.pageCount ? { pageCount: meta.pageCount } : {}),
      ...(meta.bookLevelLabel ? { bookLevelLabel: meta.bookLevelLabel } : {}),
      ...(meta.bookIntro ? { bookIntro: meta.bookIntro } : {}),
      ...(meta.tableOfContents ? { tableOfContents: meta.tableOfContents } : {}),
      ...(publishedAt ? { publishedAt } : {}),
      episodeCount: 0,
      updatedAt: audioData.prevUpdatedAt || nowIso,
    });

    const list = [];
    audioData.tracks.forEach((track, idx) => {
      const orderIndex = idx + 1;
      list.push({
        episodeId: `ep_${feed.showId}_${String(orderIndex).padStart(3, '0')}`,
        showId: feed.showId,
        orderIndex,
        uploadOrder: orderIndex,
        title: track.title || `${feed.title} #${orderIndex}`,
        durationSeconds: track.durationSeconds || 180,
        sourceType: 'podcast_rss_mp3',
        audioUri: track.audioUri,
        ...(track.thumbUrl || coverImageUrl
          ? { thumbUrl: track.thumbUrl || coverImageUrl }
          : {}),
        embeddable: true,
        isShort: false,
        subCategory: feed.subCategory,
        skills: feed.skills,
        level: feed.level,
        wpm: feed.defaultWpm,
        ...(track.publishedAt ? { publishedAt: track.publishedAt } : {}),
        lastCheckedAt: track.lastCheckedAt || nowIso,
      });
    });
    episodesByShowMap.set(feed.showId, list);
  }

  const shows = [];
  const episodes = [];
  for (const show of showsMap.values()) {
    const showEps = episodesByShowMap.get(show.showId) || [];
    if (showEps.length === 0) continue;
    shows.push({ ...show, episodeCount: showEps.length });
    episodes.push(...showEps);
  }

  const payload = {
    version: 4,
    updatedAt: nowIso,
    publishers: Array.from(publishersMap.values()),
    shows,
    episodes,
  };

  validatePayload(payload);

  // Write compact split catalog: catalogShows.json + episodes/<publisherId>.json + episodes/index.ts
  const showsDoc = {
    version: 4,
    updatedAt: nowIso,
    publishers: payload.publishers,
    shows: payload.shows,
  };
  const showsText = JSON.stringify(showsDoc);
  const tmpShowsPath = `${CATALOG_SHOWS_PATH}.tmp`;
  fs.writeFileSync(tmpShowsPath, showsText);
  fs.renameSync(tmpShowsPath, CATALOG_SHOWS_PATH);

  fs.mkdirSync(EPISODES_DIR_PATH, { recursive: true });
  const showPubMap = new Map(payload.shows.map((s) => [s.showId, s.publisherId]));
  const episodesByPub = new Map();
  for (const ep of payload.episodes) {
    const pubId = showPubMap.get(ep.showId);
    if (!pubId) continue;
    let pubShows = episodesByPub.get(pubId);
    if (!pubShows) {
      pubShows = new Map();
      episodesByPub.set(pubId, pubShows);
    }
    let list = pubShows.get(ep.showId);
    if (!list) {
      list = [];
      pubShows.set(ep.showId, list);
    }
    list.push(ep);
  }

  const activePubIds = Array.from(episodesByPub.keys()).sort();
  const writtenShardFiles = new Set();
  for (const pubId of activePubIds) {
    const pubShows = episodesByPub.get(pubId);
    const compacted = {};
    for (const [showId, list] of pubShows.entries()) {
      list.sort((a, b) => (a.orderIndex ?? a.uploadOrder ?? 0) - (b.orderIndex ?? b.uploadOrder ?? 0));
      const firstUri = list[0]?.audioUri || '';
      const hashIdx = firstUri.indexOf('#zip=');
      let base =
        hashIdx >= 0
          ? firstUri.slice(0, hashIdx + 5)
          : firstUri.slice(0, firstUri.lastIndexOf('/') + 1);
      if (!base || !list.every((e) => (e.audioUri || '').startsWith(base))) {
        base = '';
      }
      compacted[showId] = [
        base,
        list.map((e) => {
          const rel = base ? e.audioUri.slice(base.length) : e.audioUri;
          return e.publishedAt
            ? [e.title, rel, e.durationSeconds || 180, e.publishedAt]
            : [e.title, rel, e.durationSeconds || 180];
        }),
      ];
    }
    const shardName = `${pubId}.json`;
    writtenShardFiles.add(shardName);
    const shardPath = path.join(EPISODES_DIR_PATH, shardName);
    const shardText = JSON.stringify(compacted);
    fs.writeFileSync(`${shardPath}.tmp`, shardText);
    fs.renameSync(`${shardPath}.tmp`, shardPath);
    const shardMb = (Buffer.byteLength(shardText, 'utf8') / (1024 * 1024)).toFixed(2);
    console.log(`  Wrote ${shardPath} (${shardMb} MiB)`);
  }

  // Remove stale publisher shard JSONs if a publisher was removed
  for (const file of fs.readdirSync(EPISODES_DIR_PATH)) {
    if (file.endsWith('.json') && !writtenShardFiles.has(file)) {
      fs.unlinkSync(path.join(EPISODES_DIR_PATH, file));
    }
  }

  const indexLines = [
    '// Auto-generated by scripts/sync-source-feeds.mjs. Do not edit manually.',
    'export type CompactEpisodeTuple = [title: string, relUri: string, durationSeconds: number, publishedAt?: string];',
    'export type CompactShowEpisodes = [baseUrl: string, tracks: CompactEpisodeTuple[]];',
    'export type CompactPublisherEpisodesMap = Record<string, CompactShowEpisodes>;',
    '',
    'const shardCache = new Map<string, CompactPublisherEpisodesMap>();',
    '',
    'export function loadPublisherEpisodesShard(publisherId: string): CompactPublisherEpisodesMap | null {',
    '  const cached = shardCache.get(publisherId);',
    '  if (cached) return cached;',
    '  let loaded: CompactPublisherEpisodesMap | null = null;',
    '  switch (publisherId) {',
    ...activePubIds.map(
      (id) =>
        `    case ${JSON.stringify(id)}:\n      // eslint-disable-next-line @typescript-eslint/no-require-imports\n      loaded = require(${JSON.stringify(`./${id}.json`)}) as CompactPublisherEpisodesMap;\n      break;`
    ),
    '    default:',
    '      return null;',
    '  }',
    '  shardCache.set(publisherId, loaded);',
    '  return loaded;',
    '}',
    '',
    'export async function ensurePublisherEpisodesShard(publisherId: string): Promise<CompactPublisherEpisodesMap | null> {',
    '  return loadPublisherEpisodesShard(publisherId);',
    '}',
    '',
  ];
  fs.writeFileSync(path.join(EPISODES_DIR_PATH, 'index.ts'), indexLines.join('\n'));
  clearFeedCheckpoint();

  const showsMb = (Buffer.byteLength(showsText, 'utf8') / (1024 * 1024)).toFixed(2);
  console.log(
    `Wrote ${CATALOG_SHOWS_PATH} (${showsMb} MiB) + ${activePubIds.length} episode shards: ${payload.publishers.length} publishers, ${payload.shows.length} shows, ${payload.episodes.length} episodes.`
  );
  for (const s of payload.shows) {
    console.log(`  - ${s.showId} [${s.showType}] (${s.language}/${s.subCategory}): ${s.episodeCount} eps`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
