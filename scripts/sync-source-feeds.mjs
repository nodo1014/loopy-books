#!/usr/bin/env node
/**
 * src/data/channelFeeds.json에 등록된 출판사 MP3 · ZIP · RSS 피드를 수집하여
 * src/data/curatedCatalog.json을 생성합니다.
 *
 * 지원 소스:
 * - gilbut_book (길벗출판사 공개 MP3 + 도서 메타데이터·목차)
 * - darakwon_playlist (다락원 공개 MP3)
 * - nexus_zip (넥서스북 공개 ZIP Range + 도서 메타데이터·목차)
 * - zip_audio (일반 공개 .zip MP3 Range)
 * - rss_audio (공개 오디오 RSS 피드)
 *
 * 사용법:
 *   node scripts/sync-source-feeds.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fetchDarakwonBookPublicAudio } from './darakwon-mp3.mjs';
import { probeRemoteMp3DurationSeconds } from './mp3-duration.mjs';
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
const DURATION_PROBE_CONCURRENCY = 12;
const DURATION_PROBE_SOURCE_KINDS = new Set([
  'gilbut_book',
  'darakwon_playlist',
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
    if (!fs.existsSync(OUTPUT_JSON_PATH)) return map;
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
  } catch {
    // Ignore unreadable prior catalog
  }
  return map;
}

/**
 * Probes actual MP3 durations over HTTP Range for tracks whose durationSeconds is missing or 180.
 * Reuses previously probed non-180 durations from curatedCatalog.json unless `forceProbe` is true.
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
    console.log(`Reused ${reusedCount} cached track durations from existing catalog.`);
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
  const probedShows = new Set();

  await runPool(targets, concurrency, async ({ showId, track }) => {
    const probed = await probeRemoteMp3DurationSeconds(track.audioUri);
    if (probed > 0) {
      track.durationSeconds = probed;
      probedCount += 1;
      probedShows.add(showId);
    } else {
      track.durationSeconds = track.durationSeconds || 180;
    }
  });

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

async function main() {
  let feeds = loadFeedsFromRegistry();
  if (!feeds) {
    const mod = await import(pathToFileURL(SOURCE_FEEDS_PATH).href);
    feeds = mod.SOURCE_PLAYLIST_FEEDS;
  }
  const nowIso = new Date().toISOString();

  const audioTracksByFeed = new Map();
  console.log(`Fetching ${feeds.length} publisher MP3/ZIP/RSS feeds...`);
  await runPool(feeds, 4, async (feed) => {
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
    }
  });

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
      updatedAt: nowIso,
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
        lastCheckedAt: nowIso,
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
    version: 3,
    updatedAt: nowIso,
    publishers: Array.from(publishersMap.values()),
    shows,
    episodes,
  };

  validatePayload(payload);

  fs.writeFileSync(OUTPUT_JSON_PATH, JSON.stringify(payload, null, 2) + '\n');
  console.log(
    `Wrote ${OUTPUT_JSON_PATH}: ${payload.publishers.length} publishers, ${payload.shows.length} shows, ${payload.episodes.length} episodes.`
  );
  for (const s of payload.shows) {
    console.log(`  - ${s.showId} [${s.showType}] (${s.language}/${s.subCategory}): ${s.episodeCount} eps`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
