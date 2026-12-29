#!/usr/bin/env node
/**
 * Podcast Books (podcast_books) - 출판사 MP3 · ZIP · RSS 교재 카탈로그 관리 툴
 *
 * 사용법:
 *   npm run admin:feeds
 *   PORT=4173 HOST=0.0.0.0 node tools/channel-admin.mjs
 *
 * 기능:
 * - `src/data/channelFeeds.json` 직접 조회·추가·수정·삭제·순서 변경
 * - 길벗 MP3 · 다락원 MP3 · 파고다북스 MP3 · 넥서스 ZIP · 공개 ZIP · RSS 조회 및 추가
 * - `npm run sync:catalog` (`scripts/sync-source-feeds.mjs`) 원클릭 실행 및 결과 확인
 * - `npm run web:build` 원클릭 실행
 */
import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import {
  fetchDarakwonBookPublicAudio,
  fetchDarakwonListAllPages,
  parseDarakwonInput,
} from '../scripts/darakwon-mp3.mjs';
import {
  fetchPagodaBookPublicAudio,
  fetchPagodaListAllPages,
  parsePagodaInput,
} from '../scripts/pagoda-mp3.mjs';
import {
  fetchGilbutBookPublicAudio,
  fetchGilbutSearchListAllPages,
  fetchNexusbookBookPublicZipAudio,
  fetchNexusbookListAllPages,
  fetchPublicZipAudio,
  fetchRssAudioFeed,
  isDirectZipUrl,
  parseGilbutInput,
  parseNexusbookInput,
} from '../scripts/source-parsers.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const CHANNEL_FEEDS_PATH = path.join(ROOT_DIR, 'src/data/channelFeeds.json');
const CATALOG_SHOWS_PATH = path.join(ROOT_DIR, 'src/data/catalogShows.json');
const CATALOG_JSON_PATH = path.join(ROOT_DIR, 'src/data/curatedCatalog.json');
const SYNC_SCRIPT_PATH = path.join(ROOT_DIR, 'scripts/sync-source-feeds.mjs');
const GILBUT_CACHE_PATH = path.join(ROOT_DIR, 'tools/.cache/gilbut-cache.json');
const NEXUS_CACHE_PATH = path.join(ROOT_DIR, 'tools/.cache/nexus-cache.json');
const DARAKWON_CACHE_PATH = path.join(ROOT_DIR, 'tools/.cache/darakwon-cache.json');
const PAGODA_CACHE_PATH = path.join(ROOT_DIR, 'tools/.cache/pagoda-cache.json');
const DEFAULT_DARAKWON_LIST_URL =
  'https://www.darakwon.co.kr/mp3/default.asp?pc_id_2=19&pc_id_3=136&ptype=2&p_sfield=1&p_stype=1';
const DEFAULT_PAGODA_KIND_CODE = '001000';
const PAGODA_KIND_LABELS = {
  '001000': '영어',
  '002000': '일본어',
  '003000': '중국어',
  '006000': '제2외국어',
  '004000': '초중고',
  '008000': '단행본',
  '009000': '대학교재',
  '007000': '교과서',
};
const DARAKWON_CHANNEL_INFO = {
  youtubeChannelId: 'darakwon_books',
  publisherName: '다락원 · 무료 MP3',
  suggestedPublisherId: 'pub_darakwon_books',
};
const PAGODA_CHANNEL_INFO = {
  youtubeChannelId: 'pagoda_books',
  publisherName: '파고다북스 · 무료 MP3',
  suggestedPublisherId: 'pub_pagoda_books',
};
const ALLOWED_ZIP_HOSTS = new Set([
  'www.nexusbook.com',
  'nexusbook.com',
  'www.gilbut.co.kr',
  'gfile.gilbut.co.kr',
  'pds.pagodatalkool.com',
]);

function isPrivateOrLocalZipHost(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  if (host === '::1' || host === '::' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) {
    return true;
  }
  if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  if (host.includes(':')) return true;
  return false;
}

function isAllowedAdminZipHost(parsedZip) {
  if (parsedZip.protocol !== 'https:' && parsedZip.protocol !== 'http:') return false;
  const host = parsedZip.hostname.toLowerCase();
  if (isPrivateOrLocalZipHost(host)) return false;
  if (ALLOWED_ZIP_HOSTS.has(host)) return true;
  try {
    const doc = readChannelFeedsDoc();
    for (const ch of doc?.channels || []) {
      for (const pl of ch?.playlists || []) {
        for (const field of ['zipUrl', 'nexusZipUrl']) {
          const raw = pl?.[field];
          if (typeof raw === 'string' && /^https?:\/\//i.test(raw)) {
            try {
              if (new URL(raw).hostname.toLowerCase() === host) return true;
            } catch {}
          }
        }
      }
    }
  } catch {}
  return false;
}

const GILBUT_CATEGORY_LABELS = {
  '012000000': '영어',
  '013000000': '토익·오픽 등',
  '014000000': '일본어',
  '015000000': '중국어',
  '016000000': '기타 외국어',
};
const GILBUT_CATEGORY_CODES = Object.keys(GILBUT_CATEGORY_LABELS);
const GILBUT_ALL_CODE = 'all';

const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '0.0.0.0';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const SUBCATEGORY_TO_PRIMARY = {
  STARTER_PHONICS: 'FOUNDATIONS',
  VOCAB_IDIOMS: 'FOUNDATIONS',
  GRAMMAR_SYNTAX: 'FOUNDATIONS',
  DAILY_CONVERSATION: 'SPEAKING',
  PATTERN_DRILL: 'SPEAKING',
  TRAVEL_SITUATIONAL: 'SPEAKING',
  BIZ_CONVERSATION: 'BUSINESS',
  EMAIL_PRESENTATION: 'BUSINESS',
  TOEIC: 'TEST_PREP',
  TEPS: 'TEST_PREP',
  OPIC_TOS: 'TEST_PREP',
  SUNEUNG: 'TEST_PREP',
  JLPT: 'TEST_PREP',
  SCREEN_ENGLISH: 'NEWS_CULTURE',
  TALKS_PODCAST: 'NEWS_CULTURE',
  ENTERTAINMENT: 'NEWS_CULTURE',
};

const VALID_LANGUAGES = new Set(['en', 'ja', 'de']);
const VALID_LEVELS = new Set(['LV1_STARTER', 'LV2_BASIC', 'LV3_INTERMEDIATE', 'LV4_ADVANCED']);
const VALID_SHOW_TYPES = new Set(['course', 'snack', 'podcast']);
const VALID_SOURCE_KINDS = new Set([
  'gilbut_book',
  'darakwon_playlist',
  'pagoda_book',
  'rss_audio',
  'nexus_zip',
  'zip_audio',
]);

const MAX_TASK_LOG_CHARS = 200_000;
let currentTask = null;
let activeChildProcess = null;

const PUBLISHER_DISPLAY_ORDER = [
  'pub_gilbut_books',
  'pub_nexus_books',
  'pub_darakwon_books',
  'pub_pagoda_books',
];

function sortChannelsByDisplayOrder(channels) {
  if (!Array.isArray(channels)) return [];
  return [...channels].sort((a, b) => {
    const ia = PUBLISHER_DISPLAY_ORDER.indexOf(a?.publisherId);
    const ib = PUBLISHER_DISPLAY_ORDER.indexOf(b?.publisherId);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  });
}

function readChannelFeedsDoc() {
  const raw = fs.readFileSync(CHANNEL_FEEDS_PATH, 'utf8');
  const doc = JSON.parse(raw);
  if (Array.isArray(doc?.channels)) {
    doc.channels = sortChannelsByDisplayOrder(doc.channels);
  }
  return doc;
}

function writeChannelFeedsDoc(channels) {
  const doc = {
    version: 1,
    updatedAt: new Date().toISOString(),
    channels: sortChannelsByDisplayOrder(channels),
  };
  const tmpPath = `${CHANNEL_FEEDS_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(doc, null, 2) + '\n');
  fs.renameSync(tmpPath, CHANNEL_FEEDS_PATH);
  return doc;
}

function readCatalogSummary() {
  if (fs.existsSync(CATALOG_SHOWS_PATH)) {
    const doc = JSON.parse(fs.readFileSync(CATALOG_SHOWS_PATH, 'utf8'));
    const showsById = {};
    let episodesCount = 0;
    for (const s of doc.shows || []) {
      const epCount = s.episodeCount || 0;
      episodesCount += epCount;
      showsById[s.showId] = {
        episodeCount: epCount,
        shortsCount: 0,
        updatedAt: s.updatedAt,
      };
    }
    return {
      updatedAt: doc.updatedAt || null,
      publishersCount: (doc.publishers || []).length,
      showsCount: (doc.shows || []).length,
      episodesCount,
      showsById,
    };
  }
  if (!fs.existsSync(CATALOG_JSON_PATH)) {
    return { updatedAt: null, publishersCount: 0, showsCount: 0, episodesCount: 0, showsById: {} };
  }
  const doc = JSON.parse(fs.readFileSync(CATALOG_JSON_PATH, 'utf8'));
  const showsById = {};
  const shortsCountByShow = {};
  for (const ep of doc.episodes || []) {
    if (ep.isShort) {
      shortsCountByShow[ep.showId] = (shortsCountByShow[ep.showId] || 0) + 1;
    }
  }
  for (const s of doc.shows || []) {
    showsById[s.showId] = {
      episodeCount: s.episodeCount || 0,
      shortsCount: shortsCountByShow[s.showId] || 0,
      updatedAt: s.updatedAt,
    };
  }
  return {
    updatedAt: doc.updatedAt || null,
    publishersCount: (doc.publishers || []).length,
    showsCount: (doc.shows || []).length,
    episodesCount: (doc.episodes || []).length,
    showsById,
  };
}

function inferPlaylistSuggestion(title, sampleTitles = []) {
  const combined = `${title} ${sampleTitles.join(' ')}`.toLowerCase();
  let language = 'en';
  if (/[\u3040-\u30ff]/.test(combined) || /일본어|jlpt|jpt|히라가나|가타카나/.test(combined)) {
    language = 'ja';
  } else if (/독일어|german|deutsch/.test(combined)) {
    language = 'de';
  }

  let subCategory = 'DAILY_CONVERSATION';
  let level = 'LV2_BASIC';
  let showType = /#?shorts|쇼츠|1분/.test(combined) ? 'snack' : 'course';

  if (language === 'ja' && /jlpt|jpt|\bn[1-5]\b/.test(combined)) {
    subCategory = 'JLPT';
    level = 'LV3_INTERMEDIATE';
  } else if (language === 'en' && /toeic|토익/.test(combined)) {
    subCategory = 'TOEIC';
    level = 'LV3_INTERMEDIATE';
  } else if (language === 'en' && /opic|오픽|토스/.test(combined)) {
    subCategory = 'OPIC_TOS';
    level = 'LV3_INTERMEDIATE';
  } else if (/첫걸음|왕초보|기초|입문|파닉스|발음|히라가나|가타카나/.test(combined)) {
    subCategory = 'STARTER_PHONICS';
    level = 'LV1_STARTER';
  } else if (/패턴|pattern/.test(combined)) {
    subCategory = 'PATTERN_DRILL';
  } else if (/단어|어휘|vocab|숙어|관용|구동사|한자/.test(combined)) {
    subCategory = 'VOCAB_IDIOMS';
  } else if (/문법|grammar/.test(combined)) {
    subCategory = 'GRAMMAR_SYNTAX';
  } else if (/여행|travel|공항|호텔/.test(combined)) {
    subCategory = 'TRAVEL_SITUATIONAL';
  } else if (/비즈니스|business|회의|면접/.test(combined)) {
    subCategory = 'BIZ_CONVERSATION';
    level = 'LV3_INTERMEDIATE';
  } else if (/이메일|email|프레젠테이션/.test(combined)) {
    subCategory = 'EMAIL_PRESENTATION';
    level = 'LV3_INTERMEDIATE';
  } else if (/스크린|영화|디즈니|픽사|미드|명대사|애니/.test(combined)) {
    subCategory = 'SCREEN_ENGLISH';
  } else if (/오디오북|낭독|철학|podcast|쇼펜하우어/.test(combined)) {
    subCategory = 'TALKS_PODCAST';
  } else if (/팝송|j-?pop|브이로그|vlog/.test(combined)) {
    subCategory = 'ENTERTAINMENT';
  }

  return {
    language,
    primaryCategory: SUBCATEGORY_TO_PRIMARY[subCategory] || 'SPEAKING',
    subCategory,
    skills:
      subCategory === 'PATTERN_DRILL'
        ? ['PATTERN', 'SPEAKING', 'LISTENING']
        : subCategory === 'VOCAB_IDIOMS'
        ? ['VOCAB', 'LISTENING']
        : ['SPEAKING', 'LISTENING'],
    level,
    showType,
  };
}

function makeSlugId(prefix, raw) {
  const cleaned = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
  return cleaned ? `${prefix}_${cleaned}` : `${prefix}_${Date.now().toString(36)}`;
}

function readDiskJsonCache(filePath, emptyDoc) {
  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      return { ...emptyDoc, ...parsed };
    }
  } catch {
    // Corrupted cache falls back cleanly
  }
  return { ...emptyDoc };
}

function writeDiskJsonCache(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const next = { ...data, version: 1, updatedAt: new Date().toISOString() };
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(next, null, 2) + '\n');
  fs.renameSync(tmpPath, filePath);
  return next;
}

function readGilbutCache() {
  return readDiskJsonCache(GILBUT_CACHE_PATH, {
    version: 1,
    updatedAt: null,
    categories: {},
    booksByCode: {},
  });
}

function readDarakwonCache() {
  return readDiskJsonCache(DARAKWON_CACHE_PATH, {
    version: 1,
    updatedAt: null,
    lists: {},
    booksById: {},
  });
}

function writeDarakwonCache(cache) {
  return writeDiskJsonCache(DARAKWON_CACHE_PATH, {
    lists: cache.lists || {},
    booksById: cache.booksById || {},
  });
}

function writeGilbutCache(cache) {
  return writeDiskJsonCache(GILBUT_CACHE_PATH, {
    categories: cache.categories || {},
    booksByCode: cache.booksByCode || {},
  });
}

function readPagodaCache() {
  return readDiskJsonCache(PAGODA_CACHE_PATH, {
    version: 1,
    updatedAt: null,
    lists: {},
    booksById: {},
  });
}

function writePagodaCache(cache) {
  return writeDiskJsonCache(PAGODA_CACHE_PATH, {
    lists: cache.lists || {},
    booksById: cache.booksById || {},
  });
}

function readNexusCache() {
  return readDiskJsonCache(NEXUS_CACHE_PATH, {
    version: 1,
    updatedAt: null,
    lists: {},
    booksById: {},
  });
}

function writeNexusCache(cache) {
  return writeDiskJsonCache(NEXUS_CACHE_PATH, {
    lists: cache.lists || {},
    booksById: cache.booksById || {},
  });
}

function buildDarakwonInspectPayload(parsed, fallbackCoverUrl = '') {
  const sampleTitles = parsed.tracks.slice(0, 6).map((track) => track.title);
  const suggestion = inferPlaylistSuggestion(parsed.title, sampleTitles);
  if ((parsed.categoryPath || '').startsWith('일본어')) {
    suggestion.language = 'ja';
  }
  const playlistId = `darakwon_${parsed.bookId}`;
  const coverImageUrl = parsed.coverImageUrl || fallbackCoverUrl || '';
  const playlist = {
    playlistId,
    sourceKind: 'darakwon_playlist',
    darakwonBookId: parsed.bookId,
    coverImageUrl,
    ...(parsed.publishedDate ? { publishedAt: parsed.publishedDate } : {}),
    description: `${parsed.title} 다락원 무료 MP3 전체 음원`,
    title: parsed.title,
    videoCount: parsed.trackCount,
    sampleTitles,
    groupSummary: `전체 MP3 ${parsed.trackCount}트랙${parsed.totalZipBytes ? ` (${Math.round(parsed.totalZipBytes / (1024 * 1024))}MB ZIP)` : ''}`,
    suggestedShowId: makeSlugId('show_darakwon', parsed.bookId),
    ...suggestion,
    showType: suggestion.showType === 'snack' ? 'course' : suggestion.showType,
  };

  return {
    kind: 'darakwon_book',
    gatedOrEmpty: parsed.gatedOrEmpty,
    gateReason: parsed.gateReason,
    book: {
      bookId: parsed.bookId,
      bookUrl: parsed.bookUrl,
      title: parsed.title,
      author: parsed.author,
      publishedDate: parsed.publishedDate || '',
      categoryPath: parsed.categoryPath || '',
      coverImageUrl,
      zipUrl: parsed.zipUrl,
      totalZipBytes: parsed.totalZipBytes || 0,
      trackCount: parsed.trackCount,
      reportedTrackCount: parsed.reportedTrackCount || parsed.trackCount,
      zipTrackCount: parsed.zipTrackCount || 0,
      bookMeta: parsed.bookMeta,
    },
    channel: DARAKWON_CHANNEL_INFO,
    playlists: parsed.gatedOrEmpty ? [] : [playlist],
  };
}

function findCachedDarakwonCover(cache, bookId) {
  const id = String(bookId || '').trim();
  for (const listDoc of Object.values(cache?.lists || {})) {
    const entries = listDoc?.entries || listDoc?.payload?.books || [];
    const hit = entries.find((entry) => String(entry?.p_id || '') === id && entry?.coverImageUrl);
    if (hit) return hit.coverImageUrl;
  }
  return '';
}

function makeDarakwonListCacheKey(parsedInput) {
  return `${parsedInput.pcId2}:${parsedInput.pcId3}:${parsedInput.ptype}`;
}

function buildDarakwonListResponse(cacheKey, parsedInput, cache, fromCache = true) {
  const cached = cache.lists?.[cacheKey];
  const entries = cached?.entries || cached?.payload?.books || [];
  const listUrl = cached?.listUrl || parsedInput.listUrl;
  const books = entries.map((book) => {
    const bookCache = cache.booksById?.[book.p_id];
    const rawPrimary = bookCache?.payload?.playlists?.[0] || null;
    const coverImageUrl = book.coverImageUrl || bookCache?.payload?.book?.coverImageUrl || '';
    const mergedDate = bookCache?.payload?.book?.publishedDate || rawPrimary?.publishedAt || '';
    const primaryItem = rawPrimary
      ? {
          ...rawPrimary,
          ...(coverImageUrl && !rawPrimary.coverImageUrl ? { coverImageUrl } : {}),
          ...(mergedDate ? { publishedAt: mergedDate } : {}),
        }
      : null;
    return {
      p_id: book.p_id,
      title: book.title,
      coverImageUrl,
      publishedDate: mergedDate,
      bookUrl: book.bookUrl || listUrl,
      checkedAt: bookCache?.checkedAt || null,
      trackCount: bookCache?.trackCount || 0,
      gatedOrEmpty: bookCache ? Boolean(bookCache.gatedOrEmpty) : null,
      gateReason: bookCache?.gateReason || '',
      primaryItem,
    };
  });

  return {
    kind: 'darakwon_list',
    category: parsedInput.categoryLabel || cached?.category || '',
    fetchedAt: cached?.fetchedAt || null,
    fromCache: Boolean(fromCache && cached),
    maxPage: cached?.maxPage || 1,
    listUrl,
    channel: DARAKWON_CHANNEL_INFO,
    books,
  };
}

async function inspectDarakwonBook(bookId, { forceRefresh = false, listUrl = '' } = {}) {
  const id = String(bookId || '').trim();
  const cache = readDarakwonCache();
  const cached = cache.booksById[id];
  if (!forceRefresh && cached?.payload) {
    return { ...cached.payload, fromCache: true, checkedAt: cached.checkedAt };
  }

  const fallbackCover = findCachedDarakwonCover(cache, id);
  const parsed = await fetchDarakwonBookPublicAudio(
    listUrl ? { p_id: id, listUrl } : id,
    { coverImageUrl: fallbackCover }
  );
  const payload = buildDarakwonInspectPayload(parsed, fallbackCover);
  const checkedAt = new Date().toISOString();
  cache.booksById[id] = {
    checkedAt,
    gatedOrEmpty: payload.gatedOrEmpty,
    gateReason: payload.gateReason,
    title: payload.book.title,
    trackCount: payload.book.trackCount,
    totalZipBytes: payload.book.totalZipBytes,
    payload,
  };
  writeDarakwonCache(cache);
  return { ...payload, fromCache: false, checkedAt };
}

async function inspectDarakwonList(input, { forceRefresh = false } = {}) {
  const parsedInput = parseDarakwonInput(input || DEFAULT_DARAKWON_LIST_URL);
  if (!parsedInput?.listUrl) {
    throw new Error('다락원 MP3 목록 URL이 필요합니다.');
  }
  const cache = readDarakwonCache();
  const cacheKey = makeDarakwonListCacheKey(parsedInput);
  const cached = cache.lists[cacheKey];
  const cachedEntries = cached?.entries || cached?.payload?.books || [];
  if (!forceRefresh && cached?.allPagesFetched && cachedEntries.length > 0) {
    return buildDarakwonListResponse(cacheKey, parsedInput, cache, true);
  }

  const allPages = await fetchDarakwonListAllPages(parsedInput.listUrl);
  cache.lists[cacheKey] = {
    fetchedAt: new Date().toISOString(),
    listUrl: parsedInput.listUrl,
    category: parsedInput.categoryLabel || '',
    maxPage: allPages.maxPage,
    allPagesFetched: true,
    entries: allPages.items,
  };
  const saved = writeDarakwonCache(cache);
  return buildDarakwonListResponse(cacheKey, parsedInput, saved, false);
}

async function batchScanDarakwonList(input, { force = false, bookIds = null } = {}) {
  const list = await inspectDarakwonList(input, { forceRefresh: false });
  const parsedInput = parseDarakwonInput(list.listUrl);
  const cacheKey = makeDarakwonListCacheKey(parsedInput);
  const cache = readDarakwonCache();
  const allowed = Array.isArray(bookIds) && bookIds.length ? new Set(bookIds.map(String)) : null;
  const targets = list.books.filter((book) =>
    (!allowed || allowed.has(book.p_id)) && (force || !cache.booksById[book.p_id]?.checkedAt)
  );
  let cursor = 0;
  let scannedCount = 0;
  const workers = Array.from({ length: Math.min(4, targets.length) }, async () => {
    while (cursor < targets.length) {
      const book = targets[cursor++];
      try {
        const parsed = await fetchDarakwonBookPublicAudio(
          { p_id: book.p_id, listUrl: list.listUrl },
          { coverImageUrl: book.coverImageUrl || '' }
        );
        const payload = buildDarakwonInspectPayload(parsed, book.coverImageUrl || '');
        cache.booksById[book.p_id] = {
          checkedAt: new Date().toISOString(),
          gatedOrEmpty: payload.gatedOrEmpty,
          gateReason: payload.gateReason,
          title: payload.book.title,
          trackCount: payload.book.trackCount,
          totalZipBytes: payload.book.totalZipBytes,
          payload,
        };
        scannedCount += 1;
      } catch (error) {
        console.warn(`  ! Darakwon ${book.p_id}: ${error.message}`);
      }
    }
  });
  await Promise.all(workers);
  const saved = writeDarakwonCache(cache);
  return {
    ...buildDarakwonListResponse(cacheKey, parsedInput, saved, true),
    scannedCount,
  };
}

function buildPagodaInspectPayload(parsed, fallbackCoverUrl = '') {
  const sampleTitles = parsed.tracks.slice(0, 6).map((track) => track.title);
  const suggestion = inferPlaylistSuggestion(parsed.title, sampleTitles);
  if ((parsed.categoryPath || '').startsWith('일본어')) {
    suggestion.language = 'ja';
  }
  const playlistId = `pagoda_${parsed.bookSeq}`;
  const coverImageUrl = parsed.coverImageUrl || fallbackCoverUrl || '';
  const playlist = {
    playlistId,
    sourceKind: 'pagoda_book',
    pagodaBookId: parsed.bookSeq,
    coverImageUrl,
    ...(parsed.publishedDate ? { publishedAt: parsed.publishedDate } : {}),
    description: `${parsed.title} 파고다북스 무료 MP3 전체 음원`,
    title: parsed.title,
    videoCount: parsed.trackCount,
    sampleTitles,
    groupSummary: `전체 MP3 ${parsed.trackCount}트랙${parsed.zipUrls?.length ? ` (ZIP ${parsed.zipUrls.length}개)` : ''}`,
    suggestedShowId: makeSlugId('show_pagoda', parsed.bookSeq),
    ...suggestion,
    showType: suggestion.showType === 'snack' ? 'course' : suggestion.showType,
  };

  return {
    kind: 'pagoda_book',
    gatedOrEmpty: parsed.gatedOrEmpty,
    gateReason: parsed.gateReason,
    book: {
      bookSeq: parsed.bookSeq,
      bookId: parsed.bookSeq,
      bookUrl: parsed.bookUrl,
      title: parsed.title,
      author: parsed.author,
      publishedDate: parsed.publishedDate || '',
      categoryPath: parsed.categoryPath || '',
      coverImageUrl,
      zipUrl: parsed.zipUrl,
      zipUrls: parsed.zipUrls || [],
      totalZipBytes: parsed.totalZipBytes || 0,
      trackCount: parsed.trackCount,
      reportedTrackCount: parsed.reportedTrackCount || parsed.trackCount,
      zipTrackCount: parsed.zipTrackCount || 0,
      bookMeta: parsed.bookMeta,
    },
    channel: PAGODA_CHANNEL_INFO,
    playlists: parsed.gatedOrEmpty ? [] : [playlist],
  };
}

function findCachedPagodaBook(cache, bookId) {
  const id = String(bookId || '').trim();
  for (const listDoc of Object.values(cache?.lists || {})) {
    const entries = listDoc?.entries || listDoc?.payload?.books || [];
    const hit = entries.find((entry) => String(entry?.bookSeq || '') === id);
    if (hit) return hit;
  }
  return null;
}

function makePagodaListCacheKey(params) {
  return `${params.kindCode || DEFAULT_PAGODA_KIND_CODE}:${params.searchKeyword || ''}`;
}

function buildPagodaListResponse(cacheKey, params, cache, fromCache = true) {
  const cached = cache.lists?.[cacheKey];
  const entries = cached?.entries || cached?.payload?.books || [];
  const books = entries.map((book) => {
    const bookCache = cache.booksById?.[book.bookSeq];
    const rawPrimary = bookCache?.payload?.playlists?.[0] || null;
    const coverImageUrl = book.coverImageUrl || bookCache?.payload?.book?.coverImageUrl || '';
    const mergedDate = bookCache?.payload?.book?.publishedDate || rawPrimary?.publishedAt || '';
    const primaryItem = rawPrimary
      ? {
          ...rawPrimary,
          ...(coverImageUrl && !rawPrimary.coverImageUrl ? { coverImageUrl } : {}),
          ...(mergedDate ? { publishedAt: mergedDate } : {}),
        }
      : null;
    const bookUrl = book.bookUrl || `https://www.pagodabook.com/pc/book/view?book_seq=${book.bookSeq}`;
    return {
      ...book,
      bookSeq: book.bookSeq,
      bookUrl,
      coverImageUrl,
      publishedDate: mergedDate,
      checkedAt: bookCache?.checkedAt || null,
      trackCount: bookCache?.trackCount || 0,
      gatedOrEmpty: bookCache ? Boolean(bookCache.gatedOrEmpty) : null,
      gateReason: bookCache?.gateReason || '',
      primaryItem,
    };
  });

  return {
    kind: 'pagoda_list',
    category: params.kindLabel || cached?.category || PAGODA_KIND_LABELS[params.kindCode] || '',
    kindCode: params.kindCode || DEFAULT_PAGODA_KIND_CODE,
    searchKeyword: params.searchKeyword || '',
    fetchedAt: cached?.fetchedAt || null,
    fromCache: Boolean(fromCache && cached),
    maxPage: cached?.maxPage || 1,
    listUrl: cached?.listUrl || '',
    channel: PAGODA_CHANNEL_INFO,
    books,
  };
}

async function inspectPagodaList(rawInput, { forceRefresh = false } = {}) {
  let params;
  if (rawInput && typeof rawInput === 'object') {
    params = {
      kindCode: String(rawInput.kindCode || DEFAULT_PAGODA_KIND_CODE),
      searchKeyword: String(rawInput.searchKeyword || ''),
      kindLabel: rawInput.categoryLabel || PAGODA_KIND_LABELS[rawInput.kindCode] || '',
    };
  } else {
    const parsedInput = parsePagodaInput(rawInput || DEFAULT_PAGODA_KIND_CODE);
    if (!parsedInput || parsedInput.mode !== 'pagoda_list') {
      throw new Error('파고다북스 목록 URL이 필요합니다.');
    }
    params = {
      kindCode: parsedInput.kindCode || DEFAULT_PAGODA_KIND_CODE,
      searchKeyword: parsedInput.searchKeyword || '',
      kindLabel: parsedInput.categoryLabel || PAGODA_KIND_LABELS[parsedInput.kindCode] || '',
    };
  }

  const cache = readPagodaCache();
  const cacheKey = makePagodaListCacheKey(params);
  const cached = cache.lists[cacheKey];
  const cachedEntries = cached?.entries || cached?.payload?.books || [];
  if (!forceRefresh && cached?.allPagesFetched && cachedEntries.length > 0) {
    return buildPagodaListResponse(cacheKey, params, cache, true);
  }

  const allPages = await fetchPagodaListAllPages({
    kindCode: params.kindCode,
    searchKeyword: params.searchKeyword,
  });
  cache.lists[cacheKey] = {
    fetchedAt: new Date().toISOString(),
    listUrl: allPages.listUrl,
    category: params.kindLabel || allPages.kindLabel || '',
    kindCode: params.kindCode,
    searchKeyword: params.searchKeyword,
    maxPage: allPages.maxPage,
    allPagesFetched: true,
    entries: allPages.items,
  };
  const saved = writePagodaCache(cache);
  return buildPagodaListResponse(cacheKey, { ...params, kindLabel: params.kindLabel || allPages.kindLabel }, saved, false);
}

async function inspectPagodaBook(bookSeq, { forceRefresh = false, forceCoverRefresh = false, kindCode = '' } = {}) {
  const id = String(bookSeq || '').replace(/^PG/i, '').trim();
  if (!/^\d{2,}$/.test(id)) {
    throw new Error(`유효하지 않은 파고다북스 도서 번호입니다: ${bookSeq || '(빈 값)'}`);
  }
  const cache = readPagodaCache();
  const cached = cache.booksById[id];
  if (!forceRefresh && !forceCoverRefresh && cached?.payload) {
    return { ...cached.payload, fromCache: true, checkedAt: cached.checkedAt };
  }

  const cachedListBook = findCachedPagodaBook(cache, id);
  const fallbackCover = cachedListBook?.coverImageUrl || '';
  const resolvedKindCode = kindCode || cachedListBook?.kindCode || '';
  const parsed = await fetchPagodaBookPublicAudio(
    { bookSeq: id },
    {
      coverImageUrl: fallbackCover,
      title: cachedListBook?.title || '',
      author: cachedListBook?.author || '',
      publishedAt: cachedListBook?.publishedDate || '',
      kindCode: resolvedKindCode,
      kindLabel: cachedListBook?.kindLabel || '',
    }
  );
  const payload = buildPagodaInspectPayload(parsed, fallbackCover);
  const checkedAt = new Date().toISOString();
  cache.booksById[id] = {
    checkedAt,
    gatedOrEmpty: payload.gatedOrEmpty,
    gateReason: payload.gateReason,
    title: payload.book.title,
    trackCount: payload.book.trackCount,
    totalZipBytes: payload.book.totalZipBytes,
    payload,
  };
  writePagodaCache(cache);
  return { ...payload, fromCache: false, checkedAt };
}

async function batchScanPagodaList(params, { force = false, bookIds = null, resultOverride = null } = {}) {
  const list = resultOverride || (await inspectPagodaList(params, { forceRefresh: false }));
  const cache = readPagodaCache();
  const allowed = Array.isArray(bookIds) && bookIds.length ? new Set(bookIds.map(String)) : null;
  const targets = list.books.filter((book) =>
    (!allowed || allowed.has(String(book.bookSeq))) &&
    (force || !cache.booksById[book.bookSeq]?.checkedAt)
  );
  let cursor = 0;
  let scannedCount = 0;
  const workers = Array.from({ length: Math.min(4, targets.length) }, async () => {
    while (cursor < targets.length) {
      const book = targets[cursor++];
      try {
        const parsed = await fetchPagodaBookPublicAudio(
          { bookSeq: book.bookSeq },
          {
            coverImageUrl: book.coverImageUrl || '',
            title: book.title || '',
            author: book.author || '',
            publishedAt: book.publishedDate || '',
            kindCode: book.kindCode || '',
            kindLabel: book.kindLabel || '',
          }
        );
        const payload = buildPagodaInspectPayload(parsed, book.coverImageUrl || '');
        cache.booksById[book.bookSeq] = {
          checkedAt: new Date().toISOString(),
          gatedOrEmpty: payload.gatedOrEmpty,
          gateReason: payload.gateReason,
          title: payload.book.title,
          trackCount: payload.book.trackCount,
          totalZipBytes: payload.book.totalZipBytes,
          payload,
        };
        scannedCount += 1;
      } catch (error) {
        console.warn(`  ! Pagoda ${book.bookSeq}: ${error.message}`);
      }
    }
  });
  await Promise.all(workers);
  const saved = writePagodaCache(cache);
  const cacheKey = makePagodaListCacheKey(params);
  const normalizedParams = {
    kindCode: params.kindCode || list.kindCode || DEFAULT_PAGODA_KIND_CODE,
    searchKeyword: params.searchKeyword || list.searchKeyword || '',
    kindLabel: params.kindLabel || list.category || '',
  };
  return {
    ...buildPagodaListResponse(cacheKey, normalizedParams, saved, true),
    scannedCount,
  };
}

function buildNexusBookInspectPayload(parsed) {
  const sampleTitles = parsed.tracks.slice(0, 6).map((t) => t.title);
  const suggestion = inferPlaylistSuggestion(parsed.title, sampleTitles);
  if (parsed.languageHint === 'ja' || parsed.languageHint === 'de') {
    suggestion.language = parsed.languageHint;
  }
  const playlistId = `nexus_${parsed.bookID}`;

  const playlists = parsed.gatedOrEmpty
    ? []
    : [
        {
          playlistId,
          sourceKind: 'nexus_zip',
          nexusBookId: parsed.bookID,
          nexusZipUrl: parsed.zipUrl,
          coverImageUrl: parsed.coverImageUrl,
          ...(parsed.publishedDate ? { publishedAt: parsed.publishedDate } : {}),
          description: parsed.description,
          title: parsed.title,
          videoCount: parsed.trackCount,
          sampleTitles,
          groupSummary: `ZIP Range ${parsed.trackCount}트랙 (${Math.round((parsed.totalZipBytes || 0) / (1024 * 1024))}MB)`,
          suggestedShowId: makeSlugId('show_nexus', parsed.bookID),
          ...suggestion,
          showType: suggestion.showType === 'snack' ? 'course' : suggestion.showType,
        },
      ];

  return {
    kind: 'nexus_book',
    gatedOrEmpty: parsed.gatedOrEmpty,
    gateReason: parsed.gateReason,
    book: {
      bookID: parsed.bookID,
      bookUrl: parsed.bookUrl,
      title: parsed.title,
      author: parsed.author,
      publishedDate: parsed.publishedDate || '',
      categoryPath: parsed.categoryPath || '',
      coverImageUrl: parsed.coverImageUrl,
      zipUrl: parsed.zipUrl,
      totalZipBytes: parsed.totalZipBytes || 0,
      trackCount: parsed.trackCount,
    },
    channel: {
      youtubeChannelId: 'nexus_books',
      publisherName: '넥서스북 · MP3 ZIP',
      suggestedPublisherId: 'pub_nexus_books',
    },
    playlists,
  };
}

async function inspectNexusbookBook(bookID, { forceRefresh = false } = {}) {
  const cleanId = String(bookID || '').replace(/^NX/i, '').trim();
  const cache = readNexusCache();
  const cached = cache.booksById[cleanId];
  if (!forceRefresh && cached?.payload) {
    return { ...cached.payload, fromCache: true, checkedAt: cached.checkedAt };
  }

  const parsed = await fetchNexusbookBookPublicZipAudio(cleanId);
  const payload = buildNexusBookInspectPayload(parsed);
  const checkedAt = new Date().toISOString();
  cache.booksById[cleanId] = {
    checkedAt,
    gatedOrEmpty: payload.gatedOrEmpty,
    gateReason: payload.gateReason,
    publishedDate: payload.book.publishedDate,
    zipUrl: payload.book.zipUrl,
    totalZipBytes: payload.book.totalZipBytes,
    trackCount: payload.book.trackCount,
    payload,
  };
  writeNexusCache(cache);
  return { ...payload, fromCache: false, checkedAt };
}

function buildNexusListResponse(listPrice, cache, fromCache = true) {
  const listDoc = cache.lists[listPrice];
  const rawBooks = listDoc?.books || [];
  const books = rawBooks.map((bk) => {
    const cached = cache.booksById[bk.bookID];
    const rawItem = cached?.payload?.playlists?.[0] || null;
    const mergedDate = cached?.publishedDate || rawItem?.publishedAt || '';
    const primaryItem = rawItem
      ? { ...rawItem, ...(mergedDate ? { publishedAt: mergedDate } : {}) }
      : null;
    return {
      ...bk,
      publishedDate: mergedDate,
      zipUrl: cached?.zipUrl || '',
      totalZipBytes: cached?.totalZipBytes || 0,
      mp3CheckedAt: cached?.checkedAt || null,
      gatedOrEmpty: cached ? Boolean(cached.gatedOrEmpty) : null,
      gateReason: cached?.gateReason || '',
      trackCount: cached?.trackCount || 0,
      primaryItem,
    };
  });

  return {
    kind: 'nexus_list',
    listPrice,
    fetchedAt: listDoc?.fetchedAt || null,
    fromCache: Boolean(fromCache && listDoc),
    totalCount: books.length,
    channel: {
      youtubeChannelId: 'nexus_books',
      publisherName: '넥서스북 · MP3 ZIP',
      suggestedPublisherId: 'pub_nexus_books',
    },
    books,
  };
}

async function getOrRefreshNexusCategory(listPrice = '2', { forceRefresh = false } = {}) {
  const cleanPrice = String(listPrice || '2').trim();
  const cache = readNexusCache();
  if (!forceRefresh && cache.lists[cleanPrice]?.books?.length > 0) {
    return buildNexusListResponse(cleanPrice, cache, true);
  }

  const listRes = await fetchNexusbookListAllPages({ listPrice: cleanPrice });
  cache.lists[cleanPrice] = {
    listPrice: cleanPrice,
    fetchedAt: new Date().toISOString(),
    books: listRes.items,
  };
  const saved = writeNexusCache(cache);
  return buildNexusListResponse(cleanPrice, saved, false);
}

async function batchScanNexusCategory(
  listPrice = '2',
  { bookIds = null, force = false } = {}
) {
  const cleanPrice = String(listPrice || '2').trim();
  await getOrRefreshNexusCategory(cleanPrice, { forceRefresh: false });
  const cache = readNexusCache();
  const books = cache.lists[cleanPrice]?.books || [];
  const allowedIdSet =
    Array.isArray(bookIds) && bookIds.length > 0 ? new Set(bookIds.map(String)) : null;

  const targets = books.filter(
    (bk) =>
      (!allowedIdSet || allowedIdSet.has(bk.bookID)) &&
      (force || !cache.booksById[bk.bookID]?.checkedAt)
  );

  let cursor = 0;
  let scannedCount = 0;
  const workerCount = Math.min(6, targets.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < targets.length) {
      const idx = cursor;
      cursor += 1;
      const bk = targets[idx];
      try {
        const parsed = await fetchNexusbookBookPublicZipAudio(bk.bookID);
        const payload = buildNexusBookInspectPayload(parsed);
        cache.booksById[bk.bookID] = {
          checkedAt: new Date().toISOString(),
          gatedOrEmpty: payload.gatedOrEmpty,
          gateReason: payload.gateReason,
          publishedDate: payload.book.publishedDate,
          zipUrl: payload.book.zipUrl,
          totalZipBytes: payload.book.totalZipBytes,
          trackCount: payload.book.trackCount,
          payload,
        };
        scannedCount += 1;
      } catch {
        // Ignore transient per-book failure
      }
    }
  });
  await Promise.all(workers);

  const saved = writeNexusCache(cache);
  return {
    ...buildNexusListResponse(cleanPrice, saved, true),
    scannedCount,
  };
}

function buildGilbutBookInspectPayload(parsed, categoryCodeHint = '') {
  const sampleTitles = parsed.tracks.slice(0, 6).map((t) => t.title);
  const suggestion = inferPlaylistSuggestion(parsed.title, sampleTitles);
  if (categoryCodeHint === '014000000') suggestion.language = 'ja';
  const basePlaylistId = `gilbut_${parsed.bookcode}`;

  const playlists = parsed.gatedOrEmpty
    ? []
    : [
        {
          playlistId: basePlaylistId,
          sourceKind: 'gilbut_book',
          gilbutBookCode: parsed.bookcode,
          gilbutTypeName: '',
          coverImageUrl: parsed.coverImageUrl,
          ...(parsed.publishedDate ? { publishedAt: parsed.publishedDate } : {}),
          description: parsed.description,
          title: parsed.title,
          videoCount: parsed.trackCount,
          sampleTitles,
          groupSummary: parsed.groups.map((g) => `${g.label} (${g.trackCount})`).join(', '),
          suggestedShowId: makeSlugId('show_gilbut', parsed.bookcode),
          ...suggestion,
          showType: suggestion.showType === 'snack' ? 'course' : suggestion.showType,
        },
        ...(parsed.groups.length > 1
          ? parsed.groups.map((grp) => ({
              playlistId: `${basePlaylistId}_${grp.typename}`,
              sourceKind: 'gilbut_book',
              gilbutBookCode: parsed.bookcode,
              gilbutTypeName: grp.typename,
              coverImageUrl: parsed.coverImageUrl,
              ...(parsed.publishedDate ? { publishedAt: parsed.publishedDate } : {}),
              description: `${parsed.title} - ${grp.label}`,
              title: `${parsed.title} (${grp.label})`,
              videoCount: grp.trackCount,
              sampleTitles,
              groupSummary: `${grp.label} 단독 (${grp.trackCount}트랙)`,
              suggestedShowId: makeSlugId('show_gilbut', `${parsed.bookcode}_${grp.typename.slice(-4)}`),
              ...suggestion,
              showType: suggestion.showType === 'snack' ? 'course' : suggestion.showType,
              defaultChecked: false,
            }))
          : []),
      ];

  return {
    kind: 'gilbut_book',
    gatedOrEmpty: parsed.gatedOrEmpty,
    gateReason: parsed.gateReason,
    book: {
      bookcode: parsed.bookcode,
      bookUrl: parsed.bookUrl,
      title: parsed.title,
      description: parsed.description,
      publishedDate: parsed.publishedDate || '',
      coverImageUrl: parsed.coverImageUrl,
      trackCount: parsed.trackCount,
      groups: parsed.groups,
    },
    channel: {
      youtubeChannelId: 'gilbut_books',
      publisherName: '길벗 이지톡 · 길벗 MP3',
      suggestedPublisherId: 'pub_gilbut_books',
    },
    playlists,
  };
}

async function inspectGilbutBook(bookcode, { forceRefresh = false, categoryCodeHint = '' } = {}) {
  const code = String(bookcode || '').trim().toUpperCase();
  const cache = readGilbutCache();
  const cached = cache.booksByCode[code];
  if (!forceRefresh && cached?.payload) {
    return { ...cached.payload, fromCache: true, checkedAt: cached.checkedAt };
  }

  const parsed = await fetchGilbutBookPublicAudio(code);
  const payload = buildGilbutBookInspectPayload(parsed, categoryCodeHint);
  const checkedAt = new Date().toISOString();
  cache.booksByCode[code] = {
    checkedAt,
    gatedOrEmpty: payload.gatedOrEmpty,
    gateReason: payload.gateReason,
    trackCount: payload.book.trackCount,
    groups: payload.book.groups,
    payload,
  };
  writeGilbutCache(cache);
  return { ...payload, fromCache: false, checkedAt };
}

function buildGilbutListResponse(code, cache, fromCache = true) {
  const isAll = code === GILBUT_ALL_CODE;
  const rawEntries = [];

  if (isAll) {
    const seen = new Set();
    for (const catCode of GILBUT_CATEGORY_CODES) {
      const cat = cache.categories[catCode];
      for (const bk of cat?.books || []) {
        if (seen.has(bk.bookcode)) continue;
        seen.add(bk.bookcode);
        rawEntries.push({ bk, catCode });
      }
    }
  } else {
    const cat = cache.categories[code];
    for (const bk of cat?.books || []) {
      rawEntries.push({ bk, catCode: code });
    }
  }

  const books = rawEntries.map(({ bk, catCode }) => {
    const cached = cache.booksByCode[bk.bookcode];
    const rawItem = cached?.payload?.playlists?.[0] || null;
    const mergedDate = bk.publishedDate || rawItem?.publishedAt || '';
    const primaryItem = rawItem
      ? { ...rawItem, ...(mergedDate ? { publishedAt: mergedDate } : {}) }
      : null;
    return {
      ...bk,
      categoryCode: catCode,
      categoryLabel: GILBUT_CATEGORY_LABELS[catCode] || catCode,
      publishedDate: mergedDate,
      mp3CheckedAt: cached?.checkedAt || null,
      gatedOrEmpty: cached ? Boolean(cached.gatedOrEmpty) : null,
      gateReason: cached?.gateReason || '',
      trackCount: cached?.trackCount || 0,
      groups: cached?.groups || [],
      primaryItem,
    };
  });

  const fetchedAt = isAll
    ? GILBUT_CATEGORY_CODES
        .map((c) => cache.categories[c]?.fetchedAt || '')
        .filter(Boolean)
        .sort()
        .pop() || null
    : (cache.categories[code]?.fetchedAt || null);

  const hasData = isAll
    ? GILBUT_CATEGORY_CODES.some((c) => (cache.categories[c]?.books?.length || 0) > 0)
    : Boolean(cache.categories[code]);

  return {
    kind: 'gilbut_list',
    code,
    categoryLabel: isAll ? '어학 전체' : (GILBUT_CATEGORY_LABELS[code] || code),
    fetchedAt,
    fromCache: Boolean(fromCache && hasData),
    totalCount: books.length,
    params: { code, page: 'all', list_size: '100' },
    channel: {
      youtubeChannelId: 'gilbut_books',
      publisherName: '길벗 이지톡 · 길벗 MP3',
      suggestedPublisherId: 'pub_gilbut_books',
    },
    books,
  };
}

async function getOrRefreshGilbutCategory(code = '012000000', { forceRefresh = false } = {}) {
  const cleanCode = String(code || '012000000').trim() || '012000000';
  const cache = readGilbutCache();

  if (cleanCode === GILBUT_ALL_CODE) {
    const codesToFetch = forceRefresh
      ? GILBUT_CATEGORY_CODES
      : GILBUT_CATEGORY_CODES.filter((c) => !(cache.categories[c]?.books?.length > 0));

    if (codesToFetch.length === 0) {
      return buildGilbutListResponse(GILBUT_ALL_CODE, cache, true);
    }

    for (const catCode of codesToFetch) {
      const listRes = await fetchGilbutSearchListAllPages({ code: catCode });
      cache.categories[catCode] = {
        code: catCode,
        label: GILBUT_CATEGORY_LABELS[catCode] || catCode,
        fetchedAt: new Date().toISOString(),
        books: listRes.items,
      };
    }
    const saved = writeGilbutCache(cache);
    return buildGilbutListResponse(GILBUT_ALL_CODE, saved, false);
  }

  if (!forceRefresh && cache.categories[cleanCode]?.books?.length > 0) {
    return buildGilbutListResponse(cleanCode, cache);
  }

  const listRes = await fetchGilbutSearchListAllPages({ code: cleanCode });
  cache.categories[cleanCode] = {
    code: cleanCode,
    label: GILBUT_CATEGORY_LABELS[cleanCode] || cleanCode,
    fetchedAt: new Date().toISOString(),
    books: listRes.items,
  };
  const saved = writeGilbutCache(cache);
  return buildGilbutListResponse(cleanCode, saved, false);
}

async function batchScanGilbutCategory(code = '012000000', { force = false, onlyMp3Badge = true } = {}) {
  const cleanCode = String(code || '012000000').trim() || '012000000';
  await getOrRefreshGilbutCategory(cleanCode, { forceRefresh: false });
  const cache = readGilbutCache();

  const targets = [];
  const seen = new Set();
  const targetCodes = cleanCode === GILBUT_ALL_CODE ? GILBUT_CATEGORY_CODES : [cleanCode];
  for (const catCode of targetCodes) {
    for (const bk of cache.categories[catCode]?.books || []) {
      if (seen.has(bk.bookcode)) continue;
      seen.add(bk.bookcode);
      if (
        (!onlyMp3Badge || bk.hasMp3Badge) &&
        (force || !cache.booksByCode[bk.bookcode]?.checkedAt)
      ) {
        targets.push({ bk, catCode });
      }
    }
  }

  let cursor = 0;
  let scannedCount = 0;
  const workerCount = Math.min(6, targets.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < targets.length) {
      const idx = cursor;
      cursor += 1;
      const { bk, catCode } = targets[idx];
      try {
        const parsed = await fetchGilbutBookPublicAudio(bk.bookcode);
        const payload = buildGilbutBookInspectPayload(parsed, catCode);
        cache.booksByCode[bk.bookcode] = {
          checkedAt: new Date().toISOString(),
          gatedOrEmpty: payload.gatedOrEmpty,
          gateReason: payload.gateReason,
          trackCount: payload.book.trackCount,
          groups: payload.book.groups,
          payload,
        };
        scannedCount += 1;
      } catch {
        // Skip transient book errors without failing batch
      }
    }
  });
  await Promise.all(workers);

  const saved = writeGilbutCache(cache);
  return {
    ...buildGilbutListResponse(cleanCode, saved),
    scannedCount,
  };
}

async function inspectRssAudio(rssUrl) {
  const parsed = await fetchRssAudioFeed(rssUrl);
  if (parsed.tracks.length === 0) {
    throw new Error('재생 가능한 오디오(MP3/M4A) enclosure 항목이 없는 RSS 피드입니다.');
  }
  const urlHash = createHash('sha1').update(parsed.rssUrl).digest('hex').slice(0, 10);
  const playlistId = `rss_${urlHash}`;
  const sampleTitles = parsed.tracks.slice(0, 6).map((t) => t.title);
  const suggestion = inferPlaylistSuggestion(parsed.title, sampleTitles);
  if (['en', 'ja', 'de'].includes(parsed.languageHint) && suggestion.language === 'en') {
    suggestion.language = parsed.languageHint;
  }

  return {
    kind: 'rss_audio',
    channel: {
      youtubeChannelId: 'podcast_rss',
      publisherName: parsed.title,
      suggestedPublisherId: makeSlugId('pub_rss', parsed.title || urlHash),
    },
    playlists: [
      {
        playlistId,
        sourceKind: 'rss_audio',
        rssUrl: parsed.rssUrl,
        coverImageUrl: parsed.coverImageUrl,
        ...(parsed.publishedDate ? { publishedAt: parsed.publishedDate } : {}),
        description: parsed.description,
        title: parsed.title,
        videoCount: parsed.trackCount,
        sampleTitles,
        suggestedShowId: makeSlugId('show_rss', urlHash),
        ...suggestion,
        showType: 'podcast',
      },
    ],
  };
}

async function inspectPublicZipAudio(rawZipUrl) {
  const parsed = await fetchPublicZipAudio(rawZipUrl);
  const parsedUrl = new URL(parsed.zipUrl);
  const host = parsedUrl.hostname.toLowerCase();
  const hostSlug = host.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'public';
  const urlHash = createHash('sha1').update(parsed.zipUrl).digest('hex').slice(0, 10);
  const playlistId = `zip_${urlHash}`;
  const sampleTitles = parsed.tracks.slice(0, 6).map((t) => t.title);
  const suggestion = inferPlaylistSuggestion(parsed.title, sampleTitles);

  return {
    kind: 'zip_audio',
    gatedOrEmpty: parsed.gatedOrEmpty,
    gateReason: parsed.gateReason,
    channel: {
      youtubeChannelId: `zip_${hostSlug}`,
      publisherName: `${host} · ZIP 오디오`,
      suggestedPublisherId: makeSlugId('pub_zip', host),
    },
    playlists: parsed.gatedOrEmpty
      ? []
      : [
          {
            playlistId,
            sourceKind: 'zip_audio',
            zipUrl: parsed.zipUrl,
            ...(parsed.publishedDate ? { publishedAt: parsed.publishedDate } : {}),
            description: parsed.description,
            title: parsed.title,
            videoCount: parsed.trackCount,
            sampleTitles,
            groupSummary: `ZIP Range ${parsed.trackCount}트랙 (${Math.round((parsed.totalZipBytes || 0) / (1024 * 1024))}MB)`,
            suggestedShowId: makeSlugId('show_zip', urlHash),
            ...suggestion,
            showType: suggestion.showType === 'snack' ? 'course' : suggestion.showType,
          },
        ],
  };
}

async function inspectSourceInput(rawInput, opts = {}) {
  const input = String(rawInput || '').trim();
  if (!input) {
    throw new Error('길벗 도서·목록 URL(또는 BN코드), 넥서스북(NX), 공개 .zip URL, 또는 RSS URL을 입력해 주세요.');
  }

  const gilbut = parseGilbutInput(input);
  if (gilbut?.mode === 'gilbut_book') {
    return inspectGilbutBook(gilbut.bookcode, {
      forceRefresh: Boolean(opts.forceRefresh),
      categoryCodeHint: opts.categoryCodeHint || '',
    });
  }
  if (gilbut?.mode === 'gilbut_list') {
    return getOrRefreshGilbutCategory(gilbut.params.code, {
      forceRefresh: Boolean(opts.forceRefresh),
    });
  }

  const darakwon = parseDarakwonInput(input);
  if (darakwon?.mode === 'mp3_list') {
    return inspectDarakwonList(input, { forceRefresh: Boolean(opts.forceRefresh) });
  }
  if (darakwon?.mode === 'p_id' || darakwon?.mode === 'book') {
    return inspectDarakwonBook(darakwon.p_id, {
      forceRefresh: Boolean(opts.forceRefresh),
      listUrl: darakwon.listUrl || '',
    });
  }

  const pagoda = parsePagodaInput(input);
  if (pagoda?.mode === 'pagoda_list') {
    return inspectPagodaList(pagoda, { forceRefresh: Boolean(opts.forceRefresh) });
  }
  if (pagoda?.mode === 'pagoda_book') {
    return inspectPagodaBook(pagoda.bookSeq, { forceRefresh: Boolean(opts.forceRefresh) });
  }

  const nexus = parseNexusbookInput(input);
  if (nexus?.mode === 'nexus_book') {
    return inspectNexusbookBook(nexus.bookID, { forceRefresh: Boolean(opts.forceRefresh) });
  }
  if (nexus?.mode === 'nexus_list') {
    return getOrRefreshNexusCategory(nexus.listPrice, { forceRefresh: Boolean(opts.forceRefresh) });
  }

  if (isDirectZipUrl(input)) {
    return inspectPublicZipAudio(input);
  }

  if (
    /^https?:\/\//i.test(input) &&
    !/gilbut\.co\.kr|nexusbook\.com|darakwon\.co\.kr|pagodabook\.com/i.test(input)
  ) {
    return inspectRssAudio(input);
  }

  throw new Error('지원하지 않는 입력입니다. 길벗(BN), 다락원 URL/ID, 파고다북스(PG/URL), 넥서스북(NX), 공개 .zip URL, 또는 오디오 RSS URL을 입력해 주세요.');
}

function validateAndNormalizeChannels(channels) {
  if (!Array.isArray(channels)) {
    throw new Error('channels는 배열이어야 합니다.');
  }
  const seenPublishers = new Set();
  const seenShows = new Set();
  const normalized = [];

  for (const ch of channels) {
    const publisherId = String(ch?.publisherId || '').trim();
    const publisherName = String(ch?.publisherName || '').trim();
    const youtubeChannelId = String(ch?.youtubeChannelId || '').trim();
    if (!publisherId || !publisherName || !youtubeChannelId) {
      throw new Error('모든 채널에는 publisherId, publisherName, youtubeChannelId가 필요합니다.');
    }
    if (seenPublishers.has(publisherId)) {
      throw new Error(`중복된 publisherId가 있습니다: ${publisherId}`);
    }
    seenPublishers.add(publisherId);

    const playlists = Array.isArray(ch.playlists) ? ch.playlists : [];
    const normalizedPlaylists = [];
    for (const pl of playlists) {
      const showId = String(pl?.showId || '').trim();
      const playlistId = String(pl?.playlistId || '').trim();
      const title = String(pl?.title || '').trim();
      if (!showId || !playlistId || !title) {
        throw new Error(`재생목록 필수 항목(showId, playlistId, title)이 비어 있습니다.`);
      }
      if (seenShows.has(showId)) {
        throw new Error(`중복된 showId가 있습니다: ${showId}`);
      }
      seenShows.add(showId);

      const language = VALID_LANGUAGES.has(pl.language) ? pl.language : 'en';
      const subCategory = SUBCATEGORY_TO_PRIMARY[pl.subCategory] ? pl.subCategory : 'DAILY_CONVERSATION';
      const primaryCategory = SUBCATEGORY_TO_PRIMARY[subCategory];
      const level = VALID_LEVELS.has(pl.level) ? pl.level : 'LV2_BASIC';
      const showType = VALID_SHOW_TYPES.has(pl.showType) ? pl.showType : 'course';
      const sourceKind = VALID_SOURCE_KINDS.has(pl.sourceKind)
        ? pl.sourceKind
        : pl.gilbutBookCode
          ? 'gilbut_book'
          : pl.pagodaBookId
            ? 'pagoda_book'
            : pl.darakwonBookId
              ? 'darakwon_playlist'
              : pl.nexusBookId || pl.nexusZipUrl
                ? 'nexus_zip'
                : pl.zipUrl
                  ? 'zip_audio'
                  : pl.rssUrl
                    ? 'rss_audio'
                    : '';
      if (!VALID_SOURCE_KINDS.has(sourceKind)) {
        throw new Error(`지원하지 않는 sourceKind입니다 (${showId}): ${sourceKind || 'none'}`);
      }

      const entry = {
        showId,
        sourceKind,
        playlistId,
        ...(pl.gilbutBookCode ? { gilbutBookCode: String(pl.gilbutBookCode).trim().toUpperCase() } : {}),
        ...(pl.gilbutTypeName ? { gilbutTypeName: String(pl.gilbutTypeName).trim() } : {}),
        ...(pl.darakwonBookId ? { darakwonBookId: String(pl.darakwonBookId).trim() } : {}),
        ...(pl.pagodaBookId ? { pagodaBookId: String(pl.pagodaBookId).replace(/^PG/i, '').trim() } : {}),
        ...(pl.nexusBookId ? { nexusBookId: String(pl.nexusBookId).trim() } : {}),
        ...(pl.nexusZipUrl ? { nexusZipUrl: String(pl.nexusZipUrl).trim() } : {}),
        ...(pl.zipUrl ? { zipUrl: String(pl.zipUrl).trim() } : {}),
        ...(pl.rssUrl ? { rssUrl: String(pl.rssUrl).trim() } : {}),
        ...(pl.coverImageUrl ? { coverImageUrl: String(pl.coverImageUrl).trim() } : {}),
        ...(pl.publishedAt ? { publishedAt: String(pl.publishedAt).trim() } : {}),
        title,
        description: String(pl.description || '').trim(),
        language,
        primaryCategory,
        subCategory,
        ...(Array.isArray(pl.secondarySubCategories) && pl.secondarySubCategories.length > 0
          ? { secondarySubCategories: pl.secondarySubCategories.filter((s) => Boolean(SUBCATEGORY_TO_PRIMARY[s])) }
          : {}),
        skills:
          Array.isArray(pl.skills) && pl.skills.length > 0
            ? pl.skills
            : ['SPEAKING', 'LISTENING'],
        level,
        defaultWpm: Number(pl.defaultWpm) > 0 ? Number(pl.defaultWpm) : language === 'ja' ? 115 : 120,
        showType,
      };
      if (sourceKind === 'gilbut_book' && !entry.gilbutBookCode) {
        throw new Error(`길벗 MP3 항목(${showId})에는 gilbutBookCode가 필요합니다.`);
      }
      if (sourceKind === 'darakwon_playlist' && !entry.darakwonBookId) {
        throw new Error(`다락원 MP3 항목(${showId})에는 darakwonBookId가 필요합니다.`);
      }
      if (sourceKind === 'pagoda_book' && !entry.pagodaBookId) {
        throw new Error(`파고다북스 MP3 항목(${showId})에는 pagodaBookId가 필요합니다.`);
      }
      if (sourceKind === 'nexus_zip' && !entry.nexusBookId && !entry.nexusZipUrl) {
        throw new Error(`넥서스 ZIP 항목(${showId})에는 nexusBookId 또는 nexusZipUrl이 필요합니다.`);
      }
      if (sourceKind === 'zip_audio' && !entry.zipUrl && !entry.nexusZipUrl) {
        throw new Error(`ZIP 오디오 항목(${showId})에는 zipUrl이 필요합니다.`);
      }
      if (sourceKind === 'rss_audio' && !entry.rssUrl) {
        throw new Error(`RSS MP3 항목(${showId})에는 rssUrl이 필요합니다.`);
      }
      if (Array.isArray(pl.excludeTitlePatterns) && pl.excludeTitlePatterns.length > 0) {
        entry.excludeTitlePatterns = pl.excludeTitlePatterns;
      }
      if (Array.isArray(pl.includeTitlePatterns) && pl.includeTitlePatterns.length > 0) {
        entry.includeTitlePatterns = pl.includeTitlePatterns;
      }
      if (pl.snackShowId) {
        entry.snackShowId = String(pl.snackShowId).trim();
        if (pl.snackShowTitle) entry.snackShowTitle = String(pl.snackShowTitle).trim();
        if (pl.snackShowDescription) entry.snackShowDescription = String(pl.snackShowDescription).trim();
      }
      normalizedPlaylists.push(entry);
    }

    normalized.push({
      publisherId,
      publisherName,
      youtubeChannelId,
      countryCode: ch.countryCode || 'kr',
      playlists: normalizedPlaylists,
    });
  }
  return normalized;
}

function appendTaskLog(chunk) {
  if (!currentTask) return;
  currentTask.output += chunk;
  if (currentTask.output.length > MAX_TASK_LOG_CHARS) {
    currentTask.output =
      '... (이전 로그 생략) ...\n' +
      currentTask.output.slice(-MAX_TASK_LOG_CHARS);
  }
}

function getTaskSnapshot() {
  if (!currentTask) return null;
  return {
    id: currentTask.id,
    label: currentTask.label,
    running: currentTask.running,
    cancelled: currentTask.cancelled,
    startedAt: currentTask.startedAt,
    finishedAt: currentTask.finishedAt,
    code: currentTask.code,
    output: currentTask.output,
  };
}

function startBackgroundTask(label, cmd, args) {
  if (currentTask && currentTask.running) {
    const err = new Error(`이미 '${currentTask.label}' 작업이 실행 중입니다.`);
    err.statusCode = 409;
    throw err;
  }
  currentTask = {
    id: String(Date.now()),
    label,
    running: true,
    cancelled: false,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    code: null,
    output: '',
  };
  const child = spawn(cmd, args, {
    cwd: ROOT_DIR,
    env: process.env,
  });
  activeChildProcess = child;
  child.stdout.on('data', (d) => appendTaskLog(d.toString()));
  child.stderr.on('data', (d) => appendTaskLog(d.toString()));
  child.on('close', (code) => {
    if (activeChildProcess === child) {
      activeChildProcess = null;
    }
    if (currentTask) {
      currentTask.running = false;
      currentTask.finishedAt = new Date().toISOString();
      currentTask.code = code ?? 1;
    }
  });
  child.on('error', (err) => {
    if (activeChildProcess === child) {
      activeChildProcess = null;
    }
    appendTaskLog(`\n${err.message}`);
    if (currentTask) {
      currentTask.running = false;
      currentTask.finishedAt = new Date().toISOString();
      currentTask.code = 1;
    }
  });
  return getTaskSnapshot();
}

function cancelActiveTask() {
  if (!activeChildProcess || !currentTask || !currentTask.running) {
    return getTaskSnapshot();
  }
  currentTask.cancelled = true;
  appendTaskLog('\n[사용자 요청으로 작업 중단 신호(SIGTERM)를 전송했습니다.]\n');
  const target = activeChildProcess;
  try {
    target.kill('SIGTERM');
  } catch {}
  setTimeout(() => {
    if (activeChildProcess === target && currentTask?.running) {
      try {
        target.kill('SIGKILL');
      } catch {}
    }
  }, 3000);
  return getTaskSnapshot();
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

async function readRequestJson(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
}

const ADMIN_HTML = `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Podcast Books — 채널 · 재생목록 주소록 관리</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #0b0e14;
      --surface: #141923;
      --surface-2: #1b2230;
      --border: #283246;
      --text: #eef2f7;
      --muted: #93a1b8;
      --accent: #38bdf8;
      --accent-bg: rgba(56, 189, 248, 0.14);
      --green: #34d399;
      --amber: #fbbf24;
      --red: #f87171;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Pretendard", "Segoe UI", sans-serif;
      background: var(--bg);
      color: var(--text);
      min-height: 100vh;
    }
    header {
      position: sticky;
      top: 0;
      z-index: 20;
      background: rgba(11, 14, 20, 0.92);
      backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--border);
      padding: 12px 20px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .brand { display: flex; flex-direction: column; gap: 2px; }
    .brand h1 { margin: 0; font-size: 18px; font-weight: 700; }
    .brand .meta { font-size: 12px; color: var(--muted); }
    .toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    button {
      border: 1px solid var(--border);
      background: var(--surface-2);
      color: var(--text);
      padding: 8px 13px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    button:hover { border-color: var(--accent); }
    button.primary { background: var(--accent); color: #05131f; border-color: var(--accent); }
    button.success { background: var(--green); color: #052014; border-color: var(--green); }
    button.danger { color: var(--red); border-color: rgba(248, 113, 113, 0.35); }
    button:disabled { opacity: 0.45; cursor: not-allowed; }
    input, select, textarea {
      background: var(--bg);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 7px 10px;
      font-size: 13px;
    }
    input:focus, select:focus { outline: none; border-color: var(--accent); }
    .layout {
      display: grid;
      grid-template-columns: 310px 1fr;
      min-height: calc(100vh - 64px);
    }
    @media (max-width: 900px) {
      .layout { grid-template-columns: 1fr; }
    }
    aside {
      border-right: 1px solid var(--border);
      background: var(--surface);
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    main {
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 16px;
      overflow-x: auto;
    }
    .panel {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 14px;
    }
    .channel-item {
      border: 1px solid var(--border);
      background: var(--surface-2);
      border-radius: 10px;
      padding: 11px 12px;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .channel-item.active {
      border-color: var(--accent);
      background: var(--accent-bg);
    }
    .channel-title { font-weight: 700; font-size: 14px; }
    .channel-sub { font-size: 12px; color: var(--muted); display: flex; justify-content: space-between; gap: 6px; }
    .row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .grow { flex: 1; min-width: 180px; }
    .badge {
      display: inline-block;
      font-size: 11px;
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--surface-2);
      border: 1px solid var(--border);
      color: var(--muted);
    }
    .badge.dirty { color: var(--amber); border-color: rgba(251, 191, 36, 0.5); }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td {
      border-bottom: 1px solid var(--border);
      padding: 9px 8px;
      text-align: left;
      vertical-align: top;
    }
    th { color: var(--muted); font-size: 12px; font-weight: 600; white-space: nowrap; }
    .pl-title-input { width: 100%; font-weight: 600; margin-bottom: 4px; }
    .pl-desc-input { width: 100%; font-size: 12px; color: var(--muted); }
    .pl-id-row { font-size: 11px; color: var(--muted); margin-top: 4px; display: flex; gap: 8px; align-items: center; }
    .pl-id-row a { color: var(--accent); text-decoration: none; }
    .modal-backdrop {
      position: fixed; inset: 0; background: rgba(0, 0, 0, 0.72);
      display: none; align-items: center; justify-content: center; z-index: 50; padding: 20px;
    }
    .modal-backdrop.open { display: flex; }
    .modal-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      max-width: 780px;
      width: 100%;
      max-height: 86vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .modal-head {
      padding: 14px 18px;
      border-bottom: 1px solid var(--border);
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-weight: 700;
    }
    .modal-body { padding: 16px 18px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; }
    .modal-foot {
      padding: 12px 18px;
      border-top: 1px solid var(--border);
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
    .scan-row {
      display: flex; align-items: center; gap: 10px;
      padding: 9px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface-2);
    }
    pre.log-box {
      margin: 0; padding: 12px; background: #070a0f; border: 1px solid var(--border);
      border-radius: 8px; font-size: 12px; line-height: 1.45; overflow: auto; max-height: 54vh; white-space: pre-wrap;
    }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <h1>Podcast Books 출판사 MP3 · 오디오북 관리</h1>
      <div class="meta" id="headerMeta">로딩 중...</div>
    </div>
    <div class="toolbar">
      <button id="activeTaskBadge" style="display:none;border-color:var(--amber);color:var(--amber)">작업 진행 중...</button>
      <span class="badge" id="dirtyBadge" style="display:none">저장 안 된 변경 있음</span>
      <button id="saveBtn" class="primary" disabled>저장 (channelFeeds.json)</button>
      <button id="syncBtn" class="success">카탈로그 동기화 실행</button>
      <button id="gitPushBtn">GitHub 푸시 (Actions 실행)</button>
      <button id="buildBtn">웹 빌드 (web:build)</button>
    </div>
  </header>

  <div class="layout">
    <aside>
      <div class="row" style="justify-content: space-between">
        <strong>출판사 · 채널 주소록</strong>
        <span class="badge" id="channelCountBadge">0개</span>
      </div>
      <div class="panel" style="padding:10px">
        <div style="font-size:12px;color:var(--muted);margin-bottom:6px">길벗 MP3 · 다락원 MP3 · 파고다북스 MP3 · 넥서스 ZIP · 공개 ZIP · RSS 조회</div>
        <div class="row">
          <input id="inspectInput" class="grow" placeholder="길벗(BN)/다락원/파고다북스(PG)/넥서스(NX), .zip, 또는 오디오 RSS URL" />
          <button id="inspectBtn" class="primary">조회</button>
        </div>
        <button id="gilbutQuickBtn" style="width:100%;margin-top:8px;font-size:12px">길벗 어학 도서 MP3 탐색 (전체)</button>
        <button id="nexusQuickBtn" style="width:100%;margin-top:6px;font-size:12px">넥서스북 무료 MP3 ZIP 탐색</button>
        <button id="darakwonQuickBtn" style="width:100%;margin-top:6px;font-size:12px">다락원 무료 MP3 캐시 탐색</button>
        <button id="pagodaQuickBtn" style="width:100%;margin-top:6px;font-size:12px">파고다북스 무료 MP3 캐시 탐색</button>
      </div>
      <div id="channelList" style="display:flex;flex-direction:column;gap:8px"></div>
    </aside>

    <main id="mainPane">
      <div class="panel">좌측에서 출판사/교재 그룹을 선택하거나 위 입력창에 길벗·넥서스·ZIP·RSS URL을 입력해 조회하세요.</div>
    </main>
  </div>

  <div class="modal-backdrop" id="scanModal">
    <div class="modal-card">
      <div class="modal-head">
        <span id="scanModalTitle">도서 · 오디오 조회 결과</span>
        <button onclick="closeModal('scanModal')">닫기</button>
      </div>
      <div class="modal-body" id="scanModalBody"></div>
      <div class="modal-foot" id="scanModalFoot"></div>
    </div>
  </div>

  <div class="modal-backdrop" id="logModal">
    <div class="modal-card">
      <div class="modal-head">
        <span id="logModalTitle">작업 로그</span>
        <div class="row">
          <button id="cancelTaskBtn" class="danger" style="display:none">작업 중단</button>
          <button onclick="closeModal('logModal')">닫기</button>
        </div>
      </div>
      <div class="modal-body">
        <pre class="log-box" id="logModalBody"></pre>
      </div>
    </div>
  </div>

  <script>
    const LANG_OPTIONS = [
      ['en', '🇺🇸 영어 (en)'],
      ['ja', '🇯🇵 일본어 (ja)'],
      ['de', '🇩🇪 독일어 (de)'],
    ];
    const SUB_OPTIONS = [
      ['STARTER_PHONICS', '기초 · 발음 · 입문'],
      ['VOCAB_IDIOMS', '단어 · 어휘 · 관용'],
      ['GRAMMAR_SYNTAX', '문법 · 구문'],
      ['PATTERN_DRILL', '패턴 훈련'],
      ['DAILY_CONVERSATION', '일상 회화'],
      ['TRAVEL_SITUATIONAL', '여행 · 상황 영어'],
      ['BIZ_CONVERSATION', '비즈니스 회화'],
      ['EMAIL_PRESENTATION', '이메일 · 발표'],
      ['TOEIC', 'TOEIC (영어)'],
      ['OPIC_TOS', 'OPIC · 토스 (영어)'],
      ['JLPT', 'JLPT · JPT (일본어)'],
      ['SCREEN_ENGLISH', '스크린 · 영화 · 드라마'],
      ['TALKS_PODCAST', '강연 · 팟캐스트 · 오디오북'],
      ['ENTERTAINMENT', '팝송 · 브이로그 · 엔터'],
    ];
    const LEVEL_OPTIONS = [
      ['LV1_STARTER', 'LV1 입문'],
      ['LV2_BASIC', 'LV2 초급'],
      ['LV3_INTERMEDIATE', 'LV3 중급'],
      ['LV4_ADVANCED', 'LV4 고급'],
    ];
    const TYPE_OPTIONS = [
      ['course', '정규 강좌 (course)'],
      ['snack', '쇼츠·스낵 (snack)'],
      ['podcast', '팟캐스트 (podcast)'],
    ];

    let state = { channels: [], catalogStats: { showsById: {} }, activeIdx: 0, dirty: false, searchQuery: '', langFilter: 'all' };

    function esc(str) {
      return String(str || '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    }
    function setDirty(v) {
      state.dirty = v;
      document.getElementById('dirtyBadge').style.display = v ? 'inline-block' : 'none';
      document.getElementById('saveBtn').disabled = !v;
    }
    function openModal(id) { document.getElementById(id).classList.add('open'); }
    function closeModal(id) { document.getElementById(id).classList.remove('open'); }
    function bindImeFilterInput(inputEl, onChange) {
      if (!inputEl) return;
      let rafId = 0;
      const schedule = (val) => {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          onChange(val);
        });
      };
      inputEl.addEventListener('input', (e) => {
        schedule(e.target.value);
      });
      inputEl.addEventListener('compositionend', (e) => {
        schedule(e.target.value);
      });
    }

    async function loadState() {
      const res = await fetch('/api/state');
      const data = await res.json();
      state.channels = data.channelFeeds?.channels || [];
      state.catalogStats = data.catalogStats || { showsById: {} };
      if (state.activeIdx >= state.channels.length) state.activeIdx = 0;
      setDirty(false);
      updateActiveTaskBadge(data.activeTask);
      render();
    }

    function render() {
      const totalPl = state.channels.reduce((s, c) => s + (c.playlists?.length || 0), 0);
      const stats = state.catalogStats;
      document.getElementById('headerMeta').textContent =
        '주소록: ' + state.channels.length + '개 채널 · ' + totalPl + '개 재생목록 | 카탈로그: ' +
        (stats.showsCount || 0) + '개 쇼 · ' + (stats.episodesCount || 0) + '개 에피소드' +
        (stats.updatedAt ? ' (동기화: ' + new Date(stats.updatedAt).toLocaleString('ko-KR') + ')' : '');
      document.getElementById('channelCountBadge').textContent = state.channels.length + '개';

      const listEl = document.getElementById('channelList');
      listEl.innerHTML = '';
      state.channels.forEach((ch, idx) => {
        const div = document.createElement('div');
        div.className = 'channel-item' + (idx === state.activeIdx ? ' active' : '');
        const langs = {};
        for (const p of ch.playlists || []) langs[p.language] = (langs[p.language] || 0) + 1;
        const langSummary = Object.entries(langs).map(([k, v]) => k + ' ' + v).join(' · ');
        div.innerHTML =
          '<div class="channel-title">' + esc(ch.publisherName) + '</div>' +
          '<div class="channel-sub"><span>' + esc(ch.youtubeChannelId) + '</span><span>' + (ch.playlists?.length || 0) + '개 (' + esc(langSummary) + ')</span></div>';
        div.onclick = () => { state.activeIdx = idx; render(); };
        listEl.appendChild(div);
      });

      const mainEl = document.getElementById('mainPane');
      const ch = state.channels[state.activeIdx];
      if (!ch) {
        mainEl.innerHTML = '<div class="panel">등록된 출판사/도서가 없습니다. 왼쪽에서 길벗·다락원·파고다북스·넥서스·ZIP·RSS를 조회해 추가해 주세요.</div>';
        return;
      }

      function buildPlaylistRowsHtml() {
        const q = (state.searchQuery || '').trim().toLowerCase();
        const langF = state.langFilter || 'all';
        const filteredPlaylists = (ch.playlists || [])
          .map((pl, pIdx) => ({ pl, pIdx }))
          .filter(({ pl }) => {
            if (langF !== 'all' && pl.language !== langF) return false;
            if (q) {
              const hay = (pl.title + ' ' + (pl.description || '') + ' ' + pl.showId + ' ' + pl.playlistId).toLowerCase();
              if (!hay.includes(q)) return false;
            }
            return true;
          });

        const rowsHtml = filteredPlaylists.map(({ pl, pIdx }) => {
          const cat = stats.showsById?.[pl.showId];
          const sourceKind = pl.sourceKind || (pl.gilbutBookCode ? 'gilbut_book' : (pl.pagodaBookId ? 'pagoda_book' : (pl.darakwonBookId ? 'darakwon_playlist' : (pl.nexusBookId || pl.nexusZipUrl) ? 'nexus_zip' : pl.zipUrl ? 'zip_audio' : 'rss_audio')));
          const sourceBadge =
            sourceKind === 'gilbut_book'
              ? '<span class="badge" style="border-color:var(--green);color:var(--green)">길벗 MP3</span>'
              : sourceKind === 'darakwon_playlist'
                ? '<span class="badge" style="border-color:var(--accent);color:var(--accent)">다락원 MP3</span>'
                : sourceKind === 'pagoda_book'
                  ? '<span class="badge" style="border-color:var(--green);color:var(--green)">파고다 MP3</span>'
                  : sourceKind === 'nexus_zip'
                ? '<span class="badge" style="border-color:var(--accent);color:var(--accent)">넥서스 ZIP</span>'
                : sourceKind === 'zip_audio'
                  ? '<span class="badge" style="border-color:var(--accent);color:var(--accent)">ZIP MP3</span>'
                  : '<span class="badge" style="border-color:var(--amber);color:var(--amber)">RSS MP3</span>';
          const epBadge = cat
            ? '<span class="badge">' + cat.episodeCount + '트랙</span>'
            : '<span class="badge">미동기화</span>';
          const sourceHref =
            sourceKind === 'pagoda_book' && pl.pagodaBookId
              ? 'https://www.pagodabook.com/pc/book/view?book_seq=' + encodeURIComponent(pl.pagodaBookId)
              : sourceKind === 'darakwon_playlist' && pl.darakwonBookId
              ? 'https://pds.darakwon.co.kr/5/' + encodeURIComponent(pl.darakwonBookId)
              : sourceKind === 'gilbut_book' && pl.gilbutBookCode
                ? 'https://www.gilbut.co.kr/book/view?bookcode=' + encodeURIComponent(pl.gilbutBookCode) + '#MP3'
                : sourceKind === 'nexus_zip' && pl.nexusBookId
                  ? 'https://www.nexusbook.com/innerFile/book/book_details.asp?bookID=' + encodeURIComponent(pl.nexusBookId)
                  : sourceKind === 'zip_audio' && (pl.zipUrl || pl.nexusZipUrl)
                    ? (pl.zipUrl || pl.nexusZipUrl)
                    : (pl.rssUrl || '#');
          const sourceLinkLabel =
            sourceKind === 'pagoda_book' && pl.pagodaBookId
              ? 'PG' + pl.pagodaBookId
              : sourceKind === 'darakwon_playlist' && pl.darakwonBookId
              ? 'D' + pl.darakwonBookId
              : sourceKind === 'gilbut_book' && pl.gilbutBookCode
              ? pl.gilbutBookCode + (pl.gilbutTypeName ? ':' + pl.gilbutTypeName : '')
              : sourceKind === 'nexus_zip' && pl.nexusBookId
                ? 'NX' + pl.nexusBookId
                : sourceKind === 'zip_audio'
                  ? 'ZIP 아카이브'
                  : 'RSS 피드';
          const makeOpts = (opts, cur) => opts.map(([val, lbl]) => '<option value="' + val + '"' + (val === cur ? ' selected' : '') + '>' + esc(lbl) + '</option>').join('');
          return '<tr>' +
            '<td style="width:44px;color:var(--muted)">' + (pIdx + 1) + '</td>' +
            '<td style="min-width:290px">' +
              '<input class="pl-title-input" data-pidx="' + pIdx + '" data-field="title" value="' + esc(pl.title) + '" />' +
              '<input class="pl-desc-input" data-pidx="' + pIdx + '" data-field="description" value="' + esc(pl.description || '') + '" placeholder="설명 입력" />' +
              '<div class="pl-id-row">' +
                sourceBadge +
                epBadge +
                (pl.publishedAt ? '<span class="badge">출간 ' + esc(pl.publishedAt) + '</span>' : '') +
                '<span>showId: <code>' + esc(pl.showId) + '</code></span>' +
                '<a href="' + esc(sourceHref) + '" target="_blank" rel="noreferrer">' + esc(sourceLinkLabel) + ' ↗</a>' +
              '</div>' +
            '</td>' +
            '<td><select data-pidx="' + pIdx + '" data-field="language">' + makeOpts(LANG_OPTIONS, pl.language) + '</select></td>' +
            '<td><select data-pidx="' + pIdx + '" data-field="subCategory">' + makeOpts(SUB_OPTIONS, pl.subCategory) + '</select></td>' +
            '<td><select data-pidx="' + pIdx + '" data-field="level">' + makeOpts(LEVEL_OPTIONS, pl.level) + '</select></td>' +
            '<td><select data-pidx="' + pIdx + '" data-field="showType">' + makeOpts(TYPE_OPTIONS, pl.showType || 'course') + '</select></td>' +
            '<td style="white-space:nowrap">' +
              '<button data-action="up" data-pidx="' + pIdx + '" ' + (pIdx === 0 ? 'disabled' : '') + '>↑</button> ' +
              '<button data-action="down" data-pidx="' + pIdx + '" ' + (pIdx === ch.playlists.length - 1 ? 'disabled' : '') + '>↓</button> ' +
              '<button class="danger" data-action="delete" data-pidx="' + pIdx + '">삭제</button>' +
            '</td>' +
          '</tr>';
        }).join('');
        return { rowsHtml, filteredCount: filteredPlaylists.length };
      }

      const langF = state.langFilter || 'all';
      const initialRows = buildPlaylistRowsHtml();
      const channelSourceChip = '<span class="badge">' + esc(ch.youtubeChannelId) + '</span>';

      mainEl.innerHTML =
        '<div class="panel">' +
          '<div class="row" style="justify-content:space-between;margin-bottom:10px">' +
            '<div class="row">' +
              '<input id="channelNameInput" value="' + esc(ch.publisherName) + '" style="font-size:16px;font-weight:700;min-width:260px" />' +
              '<span class="badge">' + esc(ch.publisherId) + '</span>' +
              channelSourceChip +
            '</div>' +
            '<div class="row">' +
              (ch.youtubeChannelId === 'gilbut_books'
                ? '<button id="scanChBtn" class="primary">길벗 도서 목록 열기</button>'
                : ch.youtubeChannelId === 'darakwon_books'
                  ? '<button id="scanChBtn" class="primary">다락원 도서 목록 열기</button>'
                  : ch.youtubeChannelId === 'pagoda_books'
                    ? '<button id="scanChBtn" class="primary">파고다북스 도서 목록 열기</button>'
                    : ch.youtubeChannelId === 'nexus_books'
                    ? '<button id="scanChBtn" class="primary">넥서스북 도서 목록 열기</button>'
                    : '') +
              '<button id="delChBtn" class="danger">그룹 삭제</button>' +
            '</div>' +
          '</div>' +
          '<div class="row" style="margin-bottom:8px">' +
            '<input id="quickPlInput" class="grow" placeholder="길벗(BN)/다락원/파고다북스(PG)/넥서스(NX), 공개 .zip URL, 또는 RSS URL 바로 추가" />' +
            '<button id="quickPlBtn">조회·추가</button>' +
          '</div>' +
          '<div class="row">' +
            '<input id="plFilterInput" class="grow" value="' + esc(state.searchQuery) + '" placeholder="기존 재생목록 검색 (제목 / showId / playlistId)" />' +
            '<select id="plLangFilter">' +
              '<option value="all"' + (langF === 'all' ? ' selected' : '') + '>모든 언어 (' + (ch.playlists || []).length + ')</option>' +
              LANG_OPTIONS.map(([val, lbl]) => '<option value="' + val + '"' + (langF === val ? ' selected' : '') + '>' + esc(lbl) + '</option>').join('') +
            '</select>' +
            '<span id="plCountBadge" class="badge">표시 중: ' + initialRows.filteredCount + ' / ' + (ch.playlists || []).length + '개</span>' +
          '</div>' +
        '</div>' +
        '<div class="panel" style="padding:0;overflow-x:auto">' +
          '<table>' +
            '<thead><tr><th>#</th><th>제목 / 설명 / ID</th><th>언어</th><th>주제 카테고리</th><th>난이도</th><th>형식</th><th>관리</th></tr></thead>' +
            '<tbody id="playlistTbody">' + (initialRows.rowsHtml || '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:24px">재생목록이 없습니다.</td></tr>') + '</tbody>' +
          '</table>' +
        '</div>';

      function updatePlaylistRowsOnly() {
        const next = buildPlaylistRowsHtml();
        const tbodyEl = document.getElementById('playlistTbody');
        const badgeEl = document.getElementById('plCountBadge');
        if (tbodyEl) {
          tbodyEl.innerHTML = next.rowsHtml || '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:24px">재생목록이 없습니다.</td></tr>';
        }
        if (badgeEl) {
          badgeEl.textContent = '표시 중: ' + next.filteredCount + ' / ' + (ch.playlists || []).length + '개';
        }
      }

      document.getElementById('channelNameInput').onchange = (e) => {
        state.channels[state.activeIdx].publisherName = e.target.value.trim();
        setDirty(true);
        render();
      };
      const scanBtn = document.getElementById('scanChBtn');
      if (scanBtn) scanBtn.onclick = () => window.scanChannelForNew();
      document.getElementById('delChBtn').onclick = () => window.deleteChannel();
      document.getElementById('quickPlBtn').onclick = () => window.quickAddPlaylist();
      bindImeFilterInput(document.getElementById('plFilterInput'), (val) => {
        state.searchQuery = val;
        updatePlaylistRowsOnly();
      });
      document.getElementById('plLangFilter').onchange = (e) => {
        state.langFilter = e.target.value;
        updatePlaylistRowsOnly();
      };
      const tbody = document.getElementById('playlistTbody');
      tbody.onchange = (e) => {
        const el = e.target;
        const pIdx = Number(el.dataset.pidx);
        const field = el.dataset.field;
        if (!Number.isInteger(pIdx) || !field) return;
        window.updatePl(pIdx, field, el.value);
      };
      tbody.onclick = (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        const pIdx = Number(btn.dataset.pidx);
        const action = btn.dataset.action;
        if (action === 'up') window.movePl(pIdx, -1);
        else if (action === 'down') window.movePl(pIdx, 1);
        else if (action === 'delete') window.deletePl(pIdx);
      };
    }

    window.updateCh = (key, val) => {
      state.channels[state.activeIdx][key] = val.trim();
      setDirty(true);
      render();
    };
    window.updatePl = (pIdx, key, val) => {
      state.channels[state.activeIdx].playlists[pIdx][key] = typeof val === 'string' ? val.trim() : val;
      setDirty(true);
    };
    window.movePl = (pIdx, delta) => {
      const list = state.channels[state.activeIdx].playlists;
      const target = pIdx + delta;
      if (target < 0 || target >= list.length) return;
      [list[pIdx], list[target]] = [list[target], list[pIdx]];
      setDirty(true);
      render();
    };
    window.deletePl = (pIdx) => {
      const list = state.channels[state.activeIdx].playlists;
      list.splice(pIdx, 1);
      setDirty(true);
      render();
    };
    window.deleteChannel = () => {
      state.channels.splice(state.activeIdx, 1);
      state.activeIdx = Math.max(0, state.activeIdx - 1);
      setDirty(true);
      render();
    };

    async function runInspect(input) {
      const res = await fetch('/api/inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '조회 실패');
      showInspectModal(data);
    }

    window.scanChannelForNew = async () => {
      const ch = state.channels[state.activeIdx];
      try {
        if (ch.youtubeChannelId === 'gilbut_books') {
          await openGilbutCachedBrowser('all');
          return;
        }
        if (ch.youtubeChannelId === 'darakwon_books') {
          await openDarakwonCachedBrowser(
            'https://www.darakwon.co.kr/mp3/default.asp?pc_id_2=19&pc_id_3=136&ptype=2&p_sfield=1&p_stype=1'
          );
          return;
        }
        if (ch.youtubeChannelId === 'pagoda_books') {
          await openPagodaCachedBrowser('001000', '');
          return;
        }
        if (ch.youtubeChannelId === 'nexus_books') {
          await openNexusCachedBrowser('2');
          return;
        }
        await runInspect(ch.youtubeChannelId);
      } catch (e) {
        alert(e.message);
      }
    };

    async function openGilbutCachedBrowser(code) {
      const res = await fetch('/api/gilbut/cache?code=' + encodeURIComponent(code || 'all'));
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '길벗 캐시 조회 실패');
      showGilbutListModal(data);
    }

    async function openNexusCachedBrowser(listPrice) {
      const res = await fetch('/api/nexus/cache?listPrice=' + encodeURIComponent(listPrice || '2'));
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '넥서스북 캐시 조회 실패');
      showNexusListModal(data);
    }
    window.quickAddPlaylist = async () => {
      const val = document.getElementById('quickPlInput').value.trim();
      if (!val) return;
      try {
        await runInspect(val);
      } catch (e) {
        alert(e.message);
      }
    };

    function appendPlaylistItemsToState(channelInfo, selectedItems) {
      if (!selectedItems.length) return;
      let targetIdx = state.channels.findIndex((c) => c.youtubeChannelId === channelInfo.youtubeChannelId);
      if (targetIdx < 0) {
        state.channels.push({
          publisherId: channelInfo.suggestedPublisherId,
          publisherName: channelInfo.publisherName,
          youtubeChannelId: channelInfo.youtubeChannelId,
          countryCode: 'kr',
          playlists: [],
        });
        targetIdx = state.channels.length - 1;
      }
      const ch = state.channels[targetIdx];
      const chPrefix = ch.publisherId.replace(/^pub_/, '');
      const usedShowIds = new Set(state.channels.flatMap((c) => c.playlists.map((p) => p.showId)));
      for (const item of selectedItems) {
        let showId = item.suggestedShowId || ('show_' + chPrefix + '_' + item.playlistId.slice(-8).toLowerCase().replace(/[^a-z0-9]/g, '_'));
        let n = 1;
        while (usedShowIds.has(showId)) {
          n += 1;
          showId = 'show_' + chPrefix + '_' + item.playlistId.slice(-6).toLowerCase().replace(/[^a-z0-9]/g, '_') + '_' + n;
        }
        usedShowIds.add(showId);
        const nextEntry = {
          showId,
          ...(item.sourceKind ? { sourceKind: item.sourceKind } : {}),
          playlistId: item.playlistId,
          ...(item.gilbutBookCode ? { gilbutBookCode: item.gilbutBookCode } : {}),
          ...(item.gilbutTypeName ? { gilbutTypeName: item.gilbutTypeName } : {}),
          ...(item.darakwonBookId ? { darakwonBookId: item.darakwonBookId } : {}),
          ...(item.pagodaBookId ? { pagodaBookId: String(item.pagodaBookId) } : {}),
          ...(item.nexusBookId ? { nexusBookId: item.nexusBookId } : {}),
          ...(item.nexusZipUrl ? { nexusZipUrl: item.nexusZipUrl } : {}),
          ...(item.zipUrl ? { zipUrl: item.zipUrl } : {}),
          ...(item.rssUrl ? { rssUrl: item.rssUrl } : {}),
          ...(item.coverImageUrl ? { coverImageUrl: item.coverImageUrl } : {}),
          ...(item.publishedAt ? { publishedAt: item.publishedAt } : {}),
          title: item.title,
          description: item.description || (item.title + ' 시리즈'),
          language: item.language,
          primaryCategory: item.primaryCategory,
          subCategory: item.subCategory,
          skills: item.skills,
          level: item.level,
          defaultWpm: item.language === 'ja' ? 115 : 120,
          showType: item.showType,
        };
        ch.playlists.push(nextEntry);
      }
      state.activeIdx = targetIdx;
      setDirty(true);
      render();
    }

    function showDarakwonListModal(initialResult) {
      let curData = initialResult;
      const selectedById = new Map();
      let filterMode = 'all';
      let searchText = '';
      const DW_CAT_OPTIONS = [
        ['https://www.darakwon.co.kr/mp3/default.asp?pc_id_2=19&pc_id_3=136&ptype=2&p_sfield=1&p_stype=1', '영어 · 교재무료MP3'],
        ['https://www.darakwon.co.kr/mp3/default.asp?pc_id_2=19&ptype=2&p_sfield=1&p_stype=1', '영어 · 전체'],
        ['https://www.darakwon.co.kr/mp3/default.asp?pc_id_2=20&ptype=2&p_sfield=1&p_stype=1', '일본어 · 전체'],
        ['https://www.darakwon.co.kr/mp3/default.asp?pc_id_2=21&ptype=2&p_sfield=1&p_stype=1', '중국어 · 전체'],
        ['https://www.darakwon.co.kr/mp3/default.asp?pc_id_2=22&ptype=2&p_sfield=1&p_stype=1', '한국어 · 전체'],
        ['https://www.darakwon.co.kr/mp3/default.asp?pc_id_2=219&ptype=2&p_sfield=1&p_stype=1', '기타일반 · 전체'],
        ['https://www.darakwon.co.kr/mp3/default.asp?pc_id_2=348&ptype=2&p_sfield=1&p_stype=1', '자격시험 수험서'],
      ];
      const body = document.getElementById('scanModalBody');
      const foot = document.getElementById('scanModalFoot');
      let listUrl = curData.listUrl;

      function getFilteredDarakwonBooks() {
        const existingIds = new Set(state.channels.flatMap((channel) => (channel.playlists || []).map((item) => item.playlistId)));
        const books = curData.books || [];
        const query = searchText.trim().toLowerCase();
        return books.filter((book) => {
          if (query && !(book.title + ' ' + book.p_id).toLowerCase().includes(query)) return false;
          const already = existingIds.has('darakwon_' + book.p_id);
          const isUnlocked = Boolean(book.checkedAt && !book.gatedOrEmpty && book.primaryItem);
          if (filterMode === 'unlocked') return isUnlocked;
          if (filterMode === 'unregistered') return isUnlocked && !already;
          if (filterMode === 'unchecked') return !book.checkedAt;
          if (filterMode === 'gated') return book.checkedAt && book.gatedOrEmpty;
          return true;
        });
      }

      function renderDarakwonModal() {
        const books = curData.books || [];
        const checkedCount = books.filter((book) => book.checkedAt).length;
        const unlockedCount = books.filter((book) => book.checkedAt && !book.gatedOrEmpty && book.primaryItem).length;
        const uncheckedCount = books.length - checkedCount;
        const fetchedLabel = curData.fetchedAt ? new Date(curData.fetchedAt).toLocaleString('ko-KR') : '미수집';
        const hasCurrentCatOption = DW_CAT_OPTIONS.some(([u]) => u === listUrl);

        document.getElementById('scanModalTitle').textContent =
          '다락원 무료 MP3 캐시 (' + books.length + '권 · ' + (curData.maxPage || 1) + '페이지 · 전체 음원)';
        body.innerHTML = '';

        const top = document.createElement('div');
        top.className = 'row';
        top.style.justifyContent = 'space-between';
        top.innerHTML =
          '<div class="row">' +
            '<select id="dwCatSelect">' +
              (hasCurrentCatOption ? '' : '<option value="' + esc(listUrl) + '" selected>' + esc(curData.category || '선택된 목록') + '</option>') +
              DW_CAT_OPTIONS.map(([u, lbl]) => '<option value="' + esc(u) + '"' + (u === listUrl ? ' selected' : '') + '>' + esc(lbl) + '</option>').join('') +
            '</select>' +
            '<select id="dwFilter">' +
              '<option value="all"' + (filterMode === 'all' ? ' selected' : '') + '>전체 (' + books.length + ')</option>' +
              '<option value="unchecked"' + (filterMode === 'unchecked' ? ' selected' : '') + '>미확인 (' + uncheckedCount + ')</option>' +
              '<option value="unlocked"' + (filterMode === 'unlocked' ? ' selected' : '') + '>전체 MP3 확인됨 (' + unlockedCount + ')</option>' +
              '<option value="unregistered"' + (filterMode === 'unregistered' ? ' selected' : '') + '>확인됨 · 미등록만</option>' +
              '<option value="gated"' + (filterMode === 'gated' ? ' selected' : '') + '>확인 필요/없음</option>' +
            '</select>' +
            '<input id="dwSearch" placeholder="책 제목 또는 ID 검색" value="' + esc(searchText) + '" />' +
            '<button id="dwRefresh">목록 새로고침</button>' +
            '<button id="dwBatch" class="primary"></button>' +
          '</div>' +
          '<span class="badge">' + (curData.fromCache ? '로컬 캐시' : '방금 수집') + ' · ' + esc(fetchedLabel) + '</span>';
        body.appendChild(top);

        const list = document.createElement('div');
        list.id = 'dwListWrap';
        list.style.cssText = 'display:flex;flex-direction:column;gap:8px;margin-top:10px';
        body.appendChild(list);

        function renderDarakwonRows() {
          const existingIds = new Set(state.channels.flatMap((channel) => (channel.playlists || []).map((item) => item.playlistId)));
          const filtered = getFilteredDarakwonBooks();
          const filteredUncheckedCount = filtered.filter((b) => !b.checkedAt).length;
          const batchBtn = document.getElementById('dwBatch');
          if (batchBtn) {
            batchBtn.disabled = filteredUncheckedCount === 0;
            batchBtn.textContent = '표시된 미확인 확인 (' + filteredUncheckedCount + '권)';
          }

          const frag = document.createDocumentFragment();
          for (const book of filtered) {
            const already = existingIds.has('darakwon_' + book.p_id);
            const isUnlocked = Boolean(book.checkedAt && !book.gatedOrEmpty && book.primaryItem);
            const canSelect = !already && isUnlocked;
            if (!canSelect) selectedById.delete(book.p_id);
            const row = document.createElement('div');
            row.className = 'scan-row';
            const sampleNote = isUnlocked && book.primaryItem?.sampleTitles?.length
              ? ' · 예: ' + book.primaryItem.sampleTitles.slice(0, 2).join(', ')
              : '';
            const status = already
              ? '이미 추가된 도서입니다.'
              : book.checkedAt
                ? book.gatedOrEmpty
                  ? (book.gateReason || '전곡 MP3 없음')
                  : '전곡 MP3 ' + book.trackCount + '트랙' + sampleNote
                : '미확인 (전체 MP3 확인 필요)';
            const statusColor = isUnlocked ? 'var(--green)' : (book.checkedAt && book.gatedOrEmpty ? 'var(--amber)' : 'var(--muted)');
            row.innerHTML =
              '<input type="checkbox" ' + (canSelect ? '' : 'disabled') + ' />' +
              (book.coverImageUrl ? '<img src="' + esc(book.coverImageUrl) + '" alt="" style="width:42px;height:58px;object-fit:cover;border-radius:4px;border:1px solid var(--border)" />' : '') +
              '<div style="flex:1;min-width:0">' +
                '<div style="font-weight:600">' + esc(book.title) + (already ? ' <span class="badge">이미 추가됨</span>' : '') + '</div>' +
                '<div style="font-size:12px;color:var(--muted)">D' + esc(book.p_id) + (book.publishedDate ? ' · 출간/등록 ' + esc(book.publishedDate) : '') + ' · ' + esc(curData.category || '') + '</div>' +
                '<div class="dw-status" style="font-size:12px;margin-top:2px;color:' + statusColor + '">' + esc(status) + '</div>' +
              '</div>' +
              '<button class="dw-check">' + (book.checkedAt ? (isUnlocked ? book.trackCount + '트랙 재확인' : '재확인') : '전체 MP3 확인') + '</button>';
            frag.appendChild(row);
            const checkButton = row.querySelector('.dw-check');
            const checkbox = row.querySelector('input');
            checkbox.checked = canSelect && selectedById.has(book.p_id);
            checkbox.onchange = () => {
              if (checkbox.checked && book.primaryItem) selectedById.set(book.p_id, book.primaryItem);
              else selectedById.delete(book.p_id);
              updateAddButton();
            };
            checkButton.onclick = async () => {
              checkButton.disabled = true;
              checkButton.textContent = '전곡 확인 중...';
              try {
                const res = await fetch('/api/darakwon/book', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ p_id: book.p_id, url: listUrl, forceRefresh: true }),
                });
                const detail = await res.json();
                if (!res.ok) throw new Error(detail.error || '다락원 MP3 확인 실패');
                if (!already && !detail.gatedOrEmpty && detail.playlists?.[0]) {
                  selectedById.set(book.p_id, detail.playlists[0]);
                }
                const next = await refreshDarakwonList(listUrl);
                curData = next;
                renderDarakwonModal();
              } catch (error) {
                alert(error.message);
                checkButton.disabled = false;
                checkButton.textContent = '재시도';
              }
            };
          }
          list.replaceChildren(frag);
          const selAllBtn = document.getElementById('dwSelectAllBtn');
          if (selAllBtn) {
            const selectableCount = filtered.filter(
              (b) => !existingIds.has('darakwon_' + b.p_id) && b.checkedAt && !b.gatedOrEmpty && b.primaryItem
            ).length;
            selAllBtn.textContent = '추가 가능 일괄 선택 (' + selectableCount + '권)';
            selAllBtn.disabled = selectableCount === 0;
          }
          updateAddButton();
        }

        document.getElementById('dwCatSelect').onchange = async (event) => {
          const nextUrl = event.target.value;
          const sel = event.target;
          sel.disabled = true;
          try {
            listUrl = nextUrl;
            curData = await refreshDarakwonList(nextUrl, false);
            renderDarakwonModal();
          } catch (error) {
            alert(error.message);
            sel.disabled = false;
          }
        };
        document.getElementById('dwFilter').onchange = (event) => {
          filterMode = event.target.value;
          renderDarakwonRows();
        };
        bindImeFilterInput(document.getElementById('dwSearch'), (val) => {
          searchText = val;
          renderDarakwonRows();
        });
        document.getElementById('dwRefresh').onclick = async (event) => {
          const button = event.currentTarget;
          button.disabled = true;
          button.textContent = '목록 새로고침 중...';
          try {
            curData = await refreshDarakwonList(listUrl, true);
            renderDarakwonModal();
          } catch (error) {
            alert(error.message);
            if (document.getElementById('dwRefresh')) {
              document.getElementById('dwRefresh').disabled = false;
              document.getElementById('dwRefresh').textContent = '목록 새로고침';
            }
          }
        };
        document.getElementById('dwBatch').onclick = async (event) => {
          const button = event.currentTarget;
          const targetIds = getFilteredDarakwonBooks().filter((b) => !b.checkedAt).map((b) => b.p_id);
          if (!targetIds.length) return;
          button.disabled = true;
          const CHUNK_SIZE = 8;
          let processed = 0;
          try {
            for (let i = 0; i < targetIds.length; i += CHUNK_SIZE) {
              if (!document.getElementById('scanModal').classList.contains('open')) break;
              const chunk = targetIds.slice(i, i + CHUNK_SIZE);
              button.textContent = '책별 전체 MP3 확인 중 (' + processed + '/' + targetIds.length + ')...';
              curData = await scanDarakwonBooks(listUrl, { bookIds: chunk });
              processed += chunk.length;
              renderDarakwonRows();
            }
            renderDarakwonModal();
          } catch (error) {
            alert(error.message);
            renderDarakwonRows();
          } finally {
            if (document.getElementById('dwBatch')) {
              const remaining = getFilteredDarakwonBooks().filter((b) => !b.checkedAt).length;
              document.getElementById('dwBatch').disabled = remaining === 0;
              document.getElementById('dwBatch').textContent = '표시된 미확인 확인 (' + remaining + '권)';
            }
          }
        };

        foot.innerHTML = '';
        const dwLeftBtns = document.createElement('div');
        dwLeftBtns.className = 'row';
        dwLeftBtns.style.marginRight = 'auto';
        const dwSelectAllBtn = document.createElement('button');
        dwSelectAllBtn.id = 'dwSelectAllBtn';
        dwSelectAllBtn.onclick = () => {
          const existingIdsNow = new Set(state.channels.flatMap((channel) => (channel.playlists || []).map((item) => item.playlistId)));
          getFilteredDarakwonBooks().forEach((book) => {
            const already = existingIdsNow.has('darakwon_' + book.p_id);
            const isUnlocked = Boolean(book.checkedAt && !book.gatedOrEmpty && book.primaryItem);
            if (!already && isUnlocked) {
              selectedById.set(book.p_id, book.primaryItem);
            }
          });
          renderDarakwonRows();
        };
        const dwClearSelBtn = document.createElement('button');
        dwClearSelBtn.id = 'dwClearSelBtn';
        dwClearSelBtn.textContent = '선택 해제';
        dwClearSelBtn.onclick = () => {
          selectedById.clear();
          renderDarakwonRows();
        };
        dwLeftBtns.appendChild(dwSelectAllBtn);
        dwLeftBtns.appendChild(dwClearSelBtn);
        foot.appendChild(dwLeftBtns);

        const closeButton = document.createElement('button');
        closeButton.textContent = '닫기';
        closeButton.onclick = () => closeModal('scanModal');
        foot.appendChild(closeButton);
        const addButton = document.createElement('button');
        addButton.className = 'primary';
        addButton.textContent = selectedById.size ? '선택한 ' + selectedById.size + '권 추가' : '확인된 전체 MP3 책 추가';
        addButton.disabled = selectedById.size === 0;
        addButton.onclick = () => {
          const selected = Array.from(selectedById.values());
          if (!selected.length) return;
          appendPlaylistItemsToState(curData.channel, selected);
          closeModal('scanModal');
        };
        foot.appendChild(addButton);
        renderDarakwonRows();
      }

      function updateAddButton() {
        const button = foot.querySelector('.primary');
        if (!button) return;
        button.textContent = selectedById.size ? '선택한 ' + selectedById.size + '권 추가' : '확인된 전체 MP3 책 추가';
        button.disabled = selectedById.size === 0;
      }
      renderDarakwonModal();
      openModal('scanModal');
    }

    function showPagodaListModal(initialResult) {
      let curData = initialResult;
      const selectedById = new Map();
      let filterMode = 'all';
      let searchText = '';
      let kindCode = curData.kindCode || '001000';
      let searchKeyword = curData.searchKeyword || '';
      const PG_KIND_OPTIONS = [
        ['001000', '영어'],
        ['002000', '일본어'],
        ['003000', '중국어'],
        ['006000', '제2외국어'],
        ['004000', '초중고'],
        ['008000', '단행본'],
        ['009000', '대학교재'],
        ['007000', '교과서'],
      ];
      const body = document.getElementById('scanModalBody');
      const foot = document.getElementById('scanModalFoot');

      function getExistingPagodaIds() {
        return new Set(state.channels.flatMap((channel) => (channel.playlists || []).map((item) => item.playlistId)));
      }

      function getFilteredPagodaBooks() {
        const existingIds = getExistingPagodaIds();
        const books = curData.books || [];
        const query = searchText.trim().toLowerCase();
        return books.filter((book) => {
          if (query && !(book.title + ' ' + book.bookSeq + ' ' + (book.author || '') + ' ' + (book.kindLabel || '')).toLowerCase().includes(query)) return false;
          const already = existingIds.has('pagoda_' + book.bookSeq);
          const isUnlocked = Boolean(book.checkedAt && !book.gatedOrEmpty && book.primaryItem);
          if (filterMode === 'unlocked') return isUnlocked;
          if (filterMode === 'unregistered') return isUnlocked && !already;
          if (filterMode === 'unchecked') return !book.checkedAt;
          if (filterMode === 'gated') return book.checkedAt && book.gatedOrEmpty;
          return true;
        });
      }

      function updatePagodaAddButton() {
        const button = foot.querySelector('.primary');
        if (!button) return;
        button.textContent = selectedById.size ? '선택한 ' + selectedById.size + '권 추가' : '확인된 전체 MP3 책 추가';
        button.disabled = selectedById.size === 0;
      }

      function renderPagodaRows() {
        const existingIds = getExistingPagodaIds();
        const filtered = getFilteredPagodaBooks();
        const filteredUncheckedCount = filtered.filter((b) => !b.checkedAt).length;
        const batchBtn = document.getElementById('pgBatch');
        if (batchBtn) {
          batchBtn.disabled = filteredUncheckedCount === 0;
          batchBtn.textContent = '표시된 미확인 확인 (' + filteredUncheckedCount + '권)';
        }
        const list = document.getElementById('pgListWrap');
        if (!list) return;
        const frag = document.createDocumentFragment();
        for (const book of filtered) {
          const already = existingIds.has('pagoda_' + book.bookSeq);
          const isUnlocked = Boolean(book.checkedAt && !book.gatedOrEmpty && book.primaryItem);
          const canSelect = !already && isUnlocked;
          if (!canSelect) selectedById.delete(book.bookSeq);
          const row = document.createElement('div');
          row.className = 'scan-row';
          const sampleNote = isUnlocked && book.primaryItem?.sampleTitles?.length
            ? ' · 예: ' + book.primaryItem.sampleTitles.slice(0, 2).join(', ')
            : '';
          const status = already
            ? '이미 추가된 도서입니다.'
            : book.checkedAt
              ? book.gatedOrEmpty
                ? (book.gateReason || '전곡 MP3 없음')
                : '전곡 MP3 ' + book.trackCount + '트랙' + sampleNote
              : '미확인 (전체 MP3 확인 필요)';
          const statusColor = isUnlocked ? 'var(--green)' : (book.checkedAt && book.gatedOrEmpty ? 'var(--amber)' : 'var(--muted)');
          row.innerHTML =
            '<input type="checkbox" ' + (canSelect ? '' : 'disabled') + ' />' +
            (book.coverImageUrl ? '<img src="' + esc(book.coverImageUrl) + '" alt="" style="width:42px;height:58px;object-fit:cover;border-radius:4px;border:1px solid var(--border)" />' : '') +
            '<div style="flex:1;min-width:0">' +
              '<div style="font-weight:600">' + esc(book.title) + (already ? ' <span class="badge">이미 추가됨</span>' : '') + '</div>' +
              '<div style="font-size:12px;color:var(--muted)">PG' + esc(book.bookSeq) + (book.publishedDate ? ' · 출간 ' + esc(book.publishedDate) : '') + (book.author ? ' · ' + esc(book.author) : '') + ' · ' + esc(book.kindLabel || '') + '</div>' +
              '<div class="pg-status" style="font-size:12px;margin-top:2px;color:' + statusColor + '">' + esc(status) + '</div>' +
            '</div>' +
            '<button class="pg-check">' + (book.checkedAt ? (isUnlocked ? book.trackCount + '트랙 재확인' : '재확인') : '전체 MP3 확인') + '</button>';
          frag.appendChild(row);
          const checkButton = row.querySelector('.pg-check');
          const checkbox = row.querySelector('input');
          checkbox.checked = canSelect && selectedById.has(book.bookSeq);
          checkbox.onchange = () => {
            if (checkbox.checked && book.primaryItem) selectedById.set(book.bookSeq, book.primaryItem);
            else selectedById.delete(book.bookSeq);
            updatePagodaAddButton();
          };
          checkButton.onclick = async () => {
            checkButton.disabled = true;
            checkButton.textContent = '전곡 확인 중...';
            try {
              const res = await fetch('/api/pagoda/book', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ bookSeq: book.bookSeq, forceRefresh: true, kindCode: kindCode }),
              });
              const detail = await res.json();
              if (!res.ok) throw new Error(detail.error || '파고다북스 MP3 확인 실패');
              if (!already && !detail.gatedOrEmpty && detail.playlists?.[0]) {
                selectedById.set(book.bookSeq, detail.playlists[0]);
              }
              curData = await refreshPagodaList(kindCode, searchKeyword, false);
              renderPagodaModal();
            } catch (error) {
              alert(error.message);
              checkButton.disabled = false;
              checkButton.textContent = '재시도';
            }
          };
        }
        list.replaceChildren(frag);
        const selAllBtn = document.getElementById('pgSelectAllBtn');
        if (selAllBtn) {
          const selectableCount = filtered.filter(
            (b) => !existingIds.has('pagoda_' + b.bookSeq) && b.checkedAt && !b.gatedOrEmpty && b.primaryItem
          ).length;
          selAllBtn.textContent = '추가 가능 일괄 선택 (' + selectableCount + '권)';
          selAllBtn.disabled = selectableCount === 0;
        }
        updatePagodaAddButton();
      }

      function renderPagodaModal() {
        const books = curData.books || [];
        const checkedCount = books.filter((book) => book.checkedAt).length;
        const unlockedCount = books.filter((book) => book.checkedAt && !book.gatedOrEmpty && book.primaryItem).length;
        const uncheckedCount = books.length - checkedCount;
        const fetchedLabel = curData.fetchedAt ? new Date(curData.fetchedAt).toLocaleString('ko-KR') : '미수집';

        document.getElementById('scanModalTitle').textContent =
          '파고다북스 무료 MP3 캐시 (' + books.length + '권 · ' + (curData.maxPage || 1) + '페이지 · ' + (curData.category || kindCode) + ')';
        body.innerHTML = '';

        const top = document.createElement('div');
        top.className = 'row';
        top.style.justifyContent = 'space-between';
        top.innerHTML =
          '<div class="row">' +
            '<select id="pgKindSelect">' +
              PG_KIND_OPTIONS.map(([val, lbl]) => '<option value="' + val + '"' + (val === kindCode ? ' selected' : '') + '>' + esc(lbl) + '</option>').join('') +
            '</select>' +
            '<select id="pgFilter">' +
              '<option value="all"' + (filterMode === 'all' ? ' selected' : '') + '>전체 (' + books.length + ')</option>' +
              '<option value="unchecked"' + (filterMode === 'unchecked' ? ' selected' : '') + '>미확인 (' + uncheckedCount + ')</option>' +
              '<option value="unlocked"' + (filterMode === 'unlocked' ? ' selected' : '') + '>전체 MP3 확인됨 (' + unlockedCount + ')</option>' +
              '<option value="unregistered"' + (filterMode === 'unregistered' ? ' selected' : '') + '>확인됨 · 미등록만</option>' +
              '<option value="gated"' + (filterMode === 'gated' ? ' selected' : '') + '>확인 필요/없음</option>' +
            '</select>' +
            '<input id="pgSearch" placeholder="책 제목 또는 PG번호 검색" value="' + esc(searchText) + '" />' +
            '<button id="pgRefresh">목록 새로고침</button>' +
            '<button id="pgBatch" class="primary"></button>' +
          '</div>' +
          '<span class="badge">' + (curData.fromCache ? '로컬 캐시' : '방금 수집') + ' · ' + esc(fetchedLabel) + '</span>';
        body.appendChild(top);

        const list = document.createElement('div');
        list.id = 'pgListWrap';
        list.style.cssText = 'display:flex;flex-direction:column;gap:8px;margin-top:10px';
        body.appendChild(list);

        document.getElementById('pgKindSelect').onchange = async (event) => {
          const sel = event.target;
          sel.disabled = true;
          try {
            kindCode = sel.value;
            searchKeyword = '';
            curData = await refreshPagodaList(kindCode, searchKeyword, false);
            renderPagodaModal();
          } catch (error) {
            alert(error.message);
            sel.disabled = false;
          }
        };
        document.getElementById('pgFilter').onchange = (event) => {
          filterMode = event.target.value;
          renderPagodaRows();
        };
        bindImeFilterInput(document.getElementById('pgSearch'), (val) => {
          searchText = val;
          renderPagodaRows();
        });
        document.getElementById('pgRefresh').onclick = async (event) => {
          const button = event.currentTarget;
          button.disabled = true;
          button.textContent = '목록 새로고침 중...';
          try {
            curData = await refreshPagodaList(kindCode, searchKeyword, true);
            renderPagodaModal();
          } catch (error) {
            alert(error.message);
            if (document.getElementById('pgRefresh')) {
              document.getElementById('pgRefresh').disabled = false;
              document.getElementById('pgRefresh').textContent = '목록 새로고침';
            }
          }
        };
        document.getElementById('pgBatch').onclick = async (event) => {
          const button = event.currentTarget;
          const targetIds = getFilteredPagodaBooks().filter((b) => !b.checkedAt).map((b) => b.bookSeq);
          if (!targetIds.length) return;
          button.disabled = true;
          const CHUNK_SIZE = 8;
          let processed = 0;
          try {
            for (let i = 0; i < targetIds.length; i += CHUNK_SIZE) {
              if (!document.getElementById('scanModal').classList.contains('open')) break;
              const chunk = targetIds.slice(i, i + CHUNK_SIZE);
              button.textContent = '책별 전체 MP3 확인 중 (' + processed + '/' + targetIds.length + ')...';
              curData = await scanPagodaBooks(kindCode, searchKeyword, { bookIds: chunk, categoryLabel: curData.category || '' });
              processed += chunk.length;
              renderPagodaRows();
            }
            renderPagodaModal();
          } catch (error) {
            alert(error.message);
            renderPagodaRows();
          } finally {
            if (document.getElementById('pgBatch')) {
              const remaining = getFilteredPagodaBooks().filter((b) => !b.checkedAt).length;
              document.getElementById('pgBatch').disabled = remaining === 0;
              document.getElementById('pgBatch').textContent = '표시된 미확인 확인 (' + remaining + '권)';
            }
          }
        };

        foot.innerHTML = '';
        const pgLeftBtns = document.createElement('div');
        pgLeftBtns.className = 'row';
        pgLeftBtns.style.marginRight = 'auto';
        const pgSelectAllBtn = document.createElement('button');
        pgSelectAllBtn.id = 'pgSelectAllBtn';
        pgSelectAllBtn.onclick = () => {
          const existingIdsNow = getExistingPagodaIds();
          getFilteredPagodaBooks().forEach((book) => {
            const already = existingIdsNow.has('pagoda_' + book.bookSeq);
            const isUnlocked = Boolean(book.checkedAt && !book.gatedOrEmpty && book.primaryItem);
            if (!already && isUnlocked) {
              selectedById.set(book.bookSeq, book.primaryItem);
            }
          });
          renderPagodaRows();
        };
        const pgClearSelBtn = document.createElement('button');
        pgClearSelBtn.id = 'pgClearSelBtn';
        pgClearSelBtn.textContent = '선택 해제';
        pgClearSelBtn.onclick = () => {
          selectedById.clear();
          renderPagodaRows();
        };
        pgLeftBtns.appendChild(pgSelectAllBtn);
        pgLeftBtns.appendChild(pgClearSelBtn);
        foot.appendChild(pgLeftBtns);

        const closeButton = document.createElement('button');
        closeButton.textContent = '닫기';
        closeButton.onclick = () => closeModal('scanModal');
        foot.appendChild(closeButton);
        const addButton = document.createElement('button');
        addButton.className = 'primary';
        addButton.textContent = '확인된 전체 MP3 책 추가';
        addButton.disabled = true;
        addButton.onclick = () => {
          const selected = Array.from(selectedById.values());
          if (!selected.length) return;
          appendPlaylistItemsToState(curData.channel, selected);
          closeModal('scanModal');
        };
        foot.appendChild(addButton);
        renderPagodaRows();
      }

      renderPagodaModal();
      openModal('scanModal');
    }

    function showGilbutListModal(initialResult) {
      let curData = initialResult;
      const selectedItemsByCode = new Map();
      const hasAnyUnlocked = (initialResult.books || []).some((b) => b.mp3CheckedAt && !b.gatedOrEmpty && b.primaryItem);
      let catFilter = curData.code === 'all' ? 'all' : (curData.code || '012000000');
      let filterMode = hasAnyUnlocked ? 'unlocked' : 'all';
      let sortMode = 'date_desc';
      let searchText = '';

      const CAT_OPTIONS = [
        ['all', '어학 전체 (5개 분류)'],
        ['012000000', '영어'],
        ['013000000', '토익·오픽 등'],
        ['014000000', '일본어'],
        ['015000000', '중국어'],
        ['016000000', '기타 외국어'],
      ];

      const body = document.getElementById('scanModalBody');
      const foot = document.getElementById('scanModalFoot');

      function updateAddButtonLabel() {
        const addBtn = document.getElementById('gbAddSelectedBtn');
        if (addBtn) {
          addBtn.textContent = selectedItemsByCode.size > 0
            ? ('선택한 ' + selectedItemsByCode.size + '권 추가')
            : '선택한 공개 MP3 도서 추가';
        }
      }

      function renderGilbutModal() {
        const books = curData.books || [];
        const isAllLoaded = curData.code === 'all';
        if (!isAllLoaded) catFilter = curData.code;

        function getCategoryScopedBooks() {
          if (!isAllLoaded || catFilter === 'all') return books;
          return books.filter((b) => b.categoryCode === catFilter);
        }

        function getCategoryStats(scoped) {
          return {
            total: scoped.length,
            unlocked: scoped.filter((b) => b.mp3CheckedAt && !b.gatedOrEmpty && b.primaryItem).length,
            gated: scoped.filter((b) => b.mp3CheckedAt && b.gatedOrEmpty).length,
            mp3Badge: scoped.filter((b) => b.hasMp3Badge).length,
            uncheckedMp3: scoped.filter((b) => b.hasMp3Badge && !b.mp3CheckedAt).length,
          };
        }

        const catCounts = new Map();
        if (isAllLoaded) {
          catCounts.set('all', books.length);
          for (const bk of books) {
            catCounts.set(bk.categoryCode, (catCounts.get(bk.categoryCode) || 0) + 1);
          }
        }

        const scopedBooks = getCategoryScopedBooks();
        const stats = getCategoryStats(scopedBooks);
        const fetchedLabel = curData.fetchedAt ? new Date(curData.fetchedAt).toLocaleString('ko-KR') : '미수집';

        document.getElementById('scanModalTitle').textContent =
          '길벗 도서 전체 캐시 · ' + esc(curData.categoryLabel || curData.code) + ' (' + books.length + '권)';

        body.innerHTML = '';

        const topBar = document.createElement('div');
        topBar.className = 'row';
        topBar.style.justifyContent = 'space-between';
        topBar.innerHTML =
          '<div class="row">' +
            '<select id="gbCatSelect">' +
              CAT_OPTIONS.map(([val, lbl]) => {
                const countSuffix = isAllLoaded && catCounts.has(val) ? (' (' + catCounts.get(val) + ')') : '';
                return '<option value="' + val + '"' + (val === catFilter ? ' selected' : '') + '>' + esc(lbl + countSuffix) + '</option>';
              }).join('') +
            '</select>' +
            '<button id="gbRefreshListBtn">목록 새로고침</button>' +
            '<button id="gbBatchScanBtn" class="primary"' + (stats.uncheckedMp3 === 0 ? ' disabled' : '') + '>미확인 MP3 일괄 스캔 (' + stats.uncheckedMp3 + '권)</button>' +
          '</div>' +
          '<span class="badge">' + (curData.fromCache ? '로컬 캐시' : '방금 수집') + ' · ' + esc(fetchedLabel) + '</span>';
        body.appendChild(topBar);

        const filterBar = document.createElement('div');
        filterBar.className = 'row';
        filterBar.innerHTML =
          '<input id="gbSearchInput" class="grow" value="' + esc(searchText) + '" placeholder="도서명, 도서코드(BN/BC...), 분야 검색 (전체 ' + books.length + '권 즉시 필터)" />' +
          '<select id="gbFilterSelect">' +
            '<option value="unlocked"' + (filterMode === 'unlocked' ? ' selected' : '') + '>공개 MP3 가능 (' + stats.unlocked + ')</option>' +
            '<option value="unregistered"' + (filterMode === 'unregistered' ? ' selected' : '') + '>공개 가능 · 미등록만</option>' +
            '<option value="gated"' + (filterMode === 'gated' ? ' selected' : '') + '>로그인 · 비공개 제외됨 (' + stats.gated + ')</option>' +
            '<option value="unchecked"' + (filterMode === 'unchecked' ? ' selected' : '') + '>미스캔 #MP3 (' + stats.uncheckedMp3 + ')</option>' +
            '<option value="mp3_badge"' + (filterMode === 'mp3_badge' ? ' selected' : '') + '>#MP3 표기 전체 (' + stats.mp3Badge + ')</option>' +
            '<option value="all"' + (filterMode === 'all' ? ' selected' : '') + '>전체 (' + stats.total + ')</option>' +
          '</select>' +
          '<select id="gbSortSelect">' +
            '<option value="date_desc"' + (sortMode === 'date_desc' ? ' selected' : '') + '>출간일 최신순</option>' +
            '<option value="date_asc"' + (sortMode === 'date_asc' ? ' selected' : '') + '>출간일 오래된순</option>' +
            '<option value="tracks_desc"' + (sortMode === 'tracks_desc' ? ' selected' : '') + '>트랙 많은순</option>' +
            '<option value="title_asc"' + (sortMode === 'title_asc' ? ' selected' : '') + '>도서명순</option>' +
          '</select>';
        body.appendChild(filterBar);

        const noteEl = document.createElement('div');
        noteEl.style.fontSize = '12px';
        noteEl.style.color = 'var(--muted)';
        noteEl.textContent = '※ 한 번 스캔한 결과는 로컬 캐시(tools/.cache/gilbut-cache.json)에 저장되어 다음부터 즉시 열립니다. 로그인·구매인증 자료는 우회하지 않습니다.';
        body.appendChild(noteEl);

        function syncGilbutFilterControls() {
          const curScoped = getCategoryScopedBooks();
          const curStats = getCategoryStats(curScoped);
          const batchBtn = document.getElementById('gbBatchScanBtn');
          if (batchBtn) {
            batchBtn.disabled = curStats.uncheckedMp3 === 0;
            batchBtn.textContent = '미확인 MP3 일괄 스캔 (' + curStats.uncheckedMp3 + '권)';
          }
          const filterSel = document.getElementById('gbFilterSelect');
          if (filterSel) {
            const labels = {
              unlocked: '공개 MP3 가능 (' + curStats.unlocked + ')',
              unregistered: '공개 가능 · 미등록만',
              gated: '로그인 · 비공개 제외됨 (' + curStats.gated + ')',
              unchecked: '미스캔 #MP3 (' + curStats.uncheckedMp3 + ')',
              mp3_badge: '#MP3 표기 전체 (' + curStats.mp3Badge + ')',
              all: '전체 (' + curStats.total + ')',
            };
            for (const opt of filterSel.options) {
              if (labels[opt.value]) opt.textContent = labels[opt.value];
            }
          }
        }

        function getFilteredGilbutBooks() {
          const existingIds = new Set(state.channels.flatMap((c) => (c.playlists || []).map((p) => p.playlistId)));
          const q = searchText.trim().toLowerCase();
          return getCategoryScopedBooks().filter((bk) => {
            const already = existingIds.has('gilbut_' + bk.bookcode);
            const isUnlocked = Boolean(bk.mp3CheckedAt && !bk.gatedOrEmpty && bk.primaryItem);
            const isGated = Boolean(bk.mp3CheckedAt && bk.gatedOrEmpty);
            if (filterMode === 'unlocked' && !isUnlocked) return false;
            if (filterMode === 'unregistered' && (!isUnlocked || already)) return false;
            if (filterMode === 'gated' && !isGated) return false;
            if (filterMode === 'mp3_badge' && !bk.hasMp3Badge) return false;
            if (filterMode === 'unchecked' && !(bk.hasMp3Badge && !bk.mp3CheckedAt)) return false;
            if (q) {
              const hay = (bk.title + ' ' + bk.bookcode + ' ' + (bk.categoryLabel || '') + ' ' + (bk.author || '') + ' ' + (bk.publishedDate || '') + ' ' + (bk.description || '')).toLowerCase();
              if (!hay.includes(q)) return false;
            }
            return true;
          }).sort((a, b) => {
            if (sortMode === 'date_desc') {
              return (b.publishedDate || '').localeCompare(a.publishedDate || '');
            }
            if (sortMode === 'date_asc') {
              return (a.publishedDate || '9999').localeCompare(b.publishedDate || '9999');
            }
            if (sortMode === 'tracks_desc') {
              return (b.trackCount || 0) - (a.trackCount || 0);
            }
            return (a.title || '').localeCompare(b.title || '', 'ko');
          });
        }

        const countInfo = document.createElement('div');
        countInfo.id = 'gbCountInfo';
        countInfo.style.fontSize = '12px';
        countInfo.style.color = 'var(--muted)';
        body.appendChild(countInfo);

        const listWrap = document.createElement('div');
        listWrap.id = 'gbListWrap';
        listWrap.style.display = 'flex';
        listWrap.style.flexDirection = 'column';
        listWrap.style.gap = '8px';
        body.appendChild(listWrap);

        const rowByBookCode = new Map();

        function syncGilbutCountInfo(filteredCount) {
          const el = document.getElementById('gbCountInfo');
          if (!el) return;
          const curScoped = getCategoryScopedBooks();
          const curUnlocked = curScoped.filter((b) => b.mp3CheckedAt && !b.gatedOrEmpty && b.primaryItem).length;
          const countVal = typeof filteredCount === 'number' ? filteredCount : getFilteredGilbutBooks().length;
          el.textContent = '표시 중: ' + countVal + ' / ' + curScoped.length + '권 (공개 MP3 확인 ' + curUnlocked + '권)';
        }

        function applyGilbutRowState(row, bk, already) {
          const cb = row.querySelector('input');
          const statusEl = row.querySelector('.gb-status');
          const checkBtn = row.querySelector('.gb-check-btn');
          const isCheckedInCache = Boolean(bk.mp3CheckedAt);
          const isUnlocked = isCheckedInCache && !bk.gatedOrEmpty && Boolean(bk.primaryItem);
          const selected = selectedItemsByCode.has(bk.bookcode);

          let statusColor = 'var(--muted)';
          let statusText = already ? '이미 추가된 도서입니다.' : '미확인 (개별 확인 또는 일괄 스캔 클릭)';
          if (isCheckedInCache) {
            if (isUnlocked) {
              statusColor = 'var(--green)';
              const sampleNote = bk.primaryItem.sampleTitles?.length
                ? ' · 예: ' + bk.primaryItem.sampleTitles.slice(0, 2).join(', ')
                : '';
              statusText = '공개 MP3 ' + bk.trackCount + '트랙 (' + (bk.primaryItem.groupSummary || '') + ')' + sampleNote;
            } else {
              statusColor = 'var(--amber)';
              statusText = bk.gateReason || '공개 MP3 없음';
            }
          }

          cb.disabled = already || !isUnlocked;
          cb.checked = !cb.disabled && selected;
          statusEl.style.color = statusColor;
          statusEl.textContent = statusText;
          checkBtn.disabled = false;
          checkBtn.textContent = isCheckedInCache ? (isUnlocked ? (bk.trackCount + '트랙 재확인') : '재확인') : 'MP3 확인';
        }

        function renderGilbutRows() {
          const existingIds = new Set(state.channels.flatMap((c) => (c.playlists || []).map((p) => p.playlistId)));
          const filteredBooks = getFilteredGilbutBooks();
          syncGilbutCountInfo(filteredBooks.length);
          const frag = document.createDocumentFragment();
          rowByBookCode.clear();

          filteredBooks.forEach((bk) => {
            const already = existingIds.has('gilbut_' + bk.bookcode);
            const row = document.createElement('div');
            row.className = 'scan-row';
            row.innerHTML =
              '<input type="checkbox" />' +
              (bk.coverImageUrl ? '<img src="' + esc(bk.coverImageUrl) + '" alt="" style="width:40px;height:56px;object-fit:cover;border-radius:4px;border:1px solid var(--border)" />' : '') +
              '<div style="flex:1;min-width:0">' +
                '<div style="font-weight:600">' + esc(bk.title) + (already ? ' <span class="badge">이미 등록됨</span>' : '') + '</div>' +
                '<div style="font-size:12px;color:var(--muted)">' + esc(bk.bookcode) + (curData.code === 'all' && bk.categoryLabel ? ' · ' + esc(bk.categoryLabel) : '') + (bk.publishedDate ? ' · 출간 ' + esc(bk.publishedDate) : ' · 출간일 미상') + (bk.author ? ' · ' + esc(bk.author) : '') + (bk.hasMp3Badge ? ' · #MP3' : '') + '</div>' +
                '<div class="gb-status" style="font-size:12px;margin-top:2px"></div>' +
              '</div>' +
              '<button class="gb-check-btn"></button>';

            applyGilbutRowState(row, bk, already);
            rowByBookCode.set(bk.bookcode, { row, bk, already });

            const cb = row.querySelector('input');
            const checkBtn = row.querySelector('.gb-check-btn');
            cb.onchange = () => {
              if (cb.checked && bk.primaryItem) selectedItemsByCode.set(bk.bookcode, bk.primaryItem);
              else selectedItemsByCode.delete(bk.bookcode);
              updateAddButtonLabel();
            };
            checkBtn.onclick = async () => {
              checkBtn.disabled = true;
              checkBtn.textContent = '확인 중...';
              try {
                const res = await fetch('/api/inspect', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ input: bk.bookcode, forceRefresh: true, categoryCode: bk.categoryCode || (curData.code === 'all' ? '' : curData.code) }),
                });
                const detail = await res.json();
                if (!res.ok) throw new Error(detail.error || '조회 실패');
                bk.mp3CheckedAt = detail.checkedAt || new Date().toISOString();
                bk.gatedOrEmpty = detail.gatedOrEmpty;
                bk.gateReason = detail.gateReason || '';
                bk.publishedDate = detail.book?.publishedDate || bk.publishedDate || '';
                bk.trackCount = detail.book?.trackCount || 0;
                bk.primaryItem = detail.playlists?.[0] || null;
                if (!already && !bk.gatedOrEmpty && bk.primaryItem) {
                  selectedItemsByCode.set(bk.bookcode, bk.primaryItem);
                }
                applyGilbutRowState(row, bk, already);
                rowByBookCode.set(bk.bookcode, { row, bk, already });
                syncGilbutCountInfo(filteredBooks.length);
                syncGilbutFilterControls();
                updateAddButtonLabel();
              } catch (err) {
                alert(err.message);
                checkBtn.disabled = false;
                checkBtn.textContent = '재시도';
              }
            };

            frag.appendChild(row);
          });
          listWrap.replaceChildren(frag);

          const selAllBtn = document.getElementById('gbSelectAllBtn');
          if (selAllBtn) {
            const selectableVisibleCount = filteredBooks.filter(
              (bk) => !existingIds.has('gilbut_' + bk.bookcode) && bk.mp3CheckedAt && !bk.gatedOrEmpty && bk.primaryItem
            ).length;
            selAllBtn.textContent = '추가 가능 일괄 선택 (' + selectableVisibleCount + '권)';
            selAllBtn.disabled = selectableVisibleCount === 0;
          }
          updateAddButtonLabel();
        }

        document.getElementById('gbCatSelect').onchange = async (e) => {
          const sel = e.target;
          const nextCode = sel.value;
          if (isAllLoaded) {
            catFilter = nextCode;
            syncGilbutFilterControls();
            renderGilbutRows();
            return;
          }
          sel.disabled = true;
          if (nextCode === 'all') {
            document.getElementById('scanModalTitle').textContent = '길벗 어학 전체 분류 캐시 불러오는 중...';
          }
          try {
            const res = await fetch('/api/gilbut/cache?code=' + encodeURIComponent(nextCode));
            const nextData = await res.json();
            if (!res.ok) throw new Error(nextData.error || '조회 실패');
            curData = nextData;
            catFilter = nextCode;
            renderGilbutModal();
          } catch (err) {
            alert(err.message);
            sel.disabled = false;
            sel.value = catFilter;
          }
        };

        document.getElementById('gbRefreshListBtn').onclick = async () => {
          const btn = document.getElementById('gbRefreshListBtn');
          btn.disabled = true;
          btn.textContent = '전체 페이지 수집 중...';
          try {
            const res = await fetch('/api/gilbut/refresh', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ code: isAllLoaded ? catFilter : curData.code, returnAll: isAllLoaded }),
            });
            const nextData = await res.json();
            if (!res.ok) throw new Error(nextData.error || '새로고침 실패');
            curData = nextData;
            renderGilbutModal();
          } catch (err) {
            alert(err.message);
            btn.disabled = false;
            btn.textContent = '목록 새로고침';
          }
        };

        document.getElementById('gbBatchScanBtn').onclick = async () => {
          const btn = document.getElementById('gbBatchScanBtn');
          btn.disabled = true;
          btn.textContent = '일괄 스캔 중 (잠시 대기)...';
          try {
            const res = await fetch('/api/gilbut/scan-all', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ code: isAllLoaded ? catFilter : curData.code, returnAll: isAllLoaded }),
            });
            const nextData = await res.json();
            if (!res.ok) throw new Error(nextData.error || '스캔 실패');
            curData = nextData;
            renderGilbutModal();
          } catch (err) {
            alert(err.message);
            btn.disabled = false;
            btn.textContent = '미확인 MP3 일괄 스캔';
          }
        };

        bindImeFilterInput(document.getElementById('gbSearchInput'), (val) => {
          searchText = val;
          renderGilbutRows();
        });
        document.getElementById('gbFilterSelect').onchange = (e) => {
          filterMode = e.target.value;
          renderGilbutRows();
        };
        document.getElementById('gbSortSelect').onchange = (e) => {
          sortMode = e.target.value;
          renderGilbutRows();
        };

        foot.innerHTML = '';
        const leftBtns = document.createElement('div');
        leftBtns.className = 'row';
        leftBtns.style.marginRight = 'auto';
        const selectAllBtn = document.createElement('button');
        selectAllBtn.id = 'gbSelectAllBtn';
        selectAllBtn.onclick = () => {
          const existingIdsNow = new Set(state.channels.flatMap((c) => (c.playlists || []).map((p) => p.playlistId)));
          getFilteredGilbutBooks().forEach((bk) => {
            const already = existingIdsNow.has('gilbut_' + bk.bookcode);
            const isUnlocked = Boolean(bk.mp3CheckedAt && !bk.gatedOrEmpty && bk.primaryItem);
            if (!already && isUnlocked) {
              selectedItemsByCode.set(bk.bookcode, bk.primaryItem);
              const entry = rowByBookCode.get(bk.bookcode);
              if (entry) applyGilbutRowState(entry.row, entry.bk, entry.already);
            }
          });
          updateAddButtonLabel();
        };
        const clearSelBtn = document.createElement('button');
        clearSelBtn.id = 'gbClearSelBtn';
        clearSelBtn.textContent = '선택 해제';
        clearSelBtn.onclick = () => {
          selectedItemsByCode.clear();
          rowByBookCode.forEach((entry) => applyGilbutRowState(entry.row, entry.bk, entry.already));
          updateAddButtonLabel();
        };
        leftBtns.appendChild(selectAllBtn);
        leftBtns.appendChild(clearSelBtn);

        const cancelBtn = document.createElement('button');
        cancelBtn.textContent = '닫기';
        cancelBtn.onclick = () => closeModal('scanModal');
        const addBtn = document.createElement('button');
        addBtn.id = 'gbAddSelectedBtn';
        addBtn.className = 'primary';
        addBtn.onclick = () => {
          const selected = Array.from(selectedItemsByCode.values());
          if (!selected.length) return closeModal('scanModal');
          appendPlaylistItemsToState(curData.channel, selected);
          closeModal('scanModal');
        };
        foot.appendChild(leftBtns);
        foot.appendChild(cancelBtn);
        foot.appendChild(addBtn);
        renderGilbutRows();
      }

      renderGilbutModal();
      openModal('scanModal');
    }

    function showNexusListModal(initialResult) {
      let curData = initialResult;
      const selectedItemsById = new Map();
      let langFilter = 'en';
      const hasAnyEnUnlocked = (initialResult.books || []).some(
        (b) => (b.languageHint || 'en') === 'en' && b.mp3CheckedAt && !b.gatedOrEmpty && b.primaryItem
      );
      let filterMode = hasAnyEnUnlocked ? 'unlocked' : 'all';
      let sortMode = 'date_desc';
      let searchText = '';

      const body = document.getElementById('scanModalBody');
      const foot = document.getElementById('scanModalFoot');

      function updateNexusAddBtn() {
        const btn = document.getElementById('nxAddSelectedBtn');
        if (btn) {
          btn.textContent = selectedItemsById.size > 0
            ? ('선택한 ' + selectedItemsById.size + '권 추가')
            : '선택한 ZIP MP3 도서 추가';
        }
      }

      function renderNexusModal() {
        const existingIds = new Set(state.channels.flatMap((c) => (c.playlists || []).map((p) => p.playlistId)));
        const books = curData.books || [];
        const langScoped = langFilter === 'all' ? books : books.filter((b) => (b.languageHint || 'en') === langFilter);
        const unlockedCount = langScoped.filter((b) => b.mp3CheckedAt && !b.gatedOrEmpty && b.primaryItem).length;
        const gatedCount = langScoped.filter((b) => b.mp3CheckedAt && b.gatedOrEmpty).length;
        const uncheckedCount = langScoped.filter((b) => !b.mp3CheckedAt).length;
        const fetchedLabel = curData.fetchedAt ? new Date(curData.fetchedAt).toLocaleString('ko-KR') : '미수집';

        document.getElementById('scanModalTitle').textContent =
          '넥서스북 무료 MP3 ZIP 캐시 (' + books.length + '권 · 64KB Range 트랙 스트리밍)';

        body.innerHTML = '';

        const topBar = document.createElement('div');
        topBar.className = 'row';
        topBar.style.justifyContent = 'space-between';
        topBar.innerHTML =
          '<div class="row">' +
            '<select id="nxLangSelect">' +
              '<option value="en"' + (langFilter === 'en' ? ' selected' : '') + '>🇺🇸 영어</option>' +
              '<option value="ja"' + (langFilter === 'ja' ? ' selected' : '') + '>🇯🇵 일본어</option>' +
              '<option value="de"' + (langFilter === 'de' ? ' selected' : '') + '>🇩🇪 독일어</option>' +
              '<option value="zh"' + (langFilter === 'zh' ? ' selected' : '') + '>중국어</option>' +
              '<option value="all"' + (langFilter === 'all' ? ' selected' : '') + '>전체 언어 (' + books.length + '권)</option>' +
            '</select>' +
            '<button id="nxRefreshListBtn">목록 새로고침</button>' +
            '<button id="nxBatchScanBtn" class="primary"' + (uncheckedCount === 0 ? ' disabled' : '') + '>현재 필터 미확인 스캔 (' + uncheckedCount + '권)</button>' +
          '</div>' +
          '<span class="badge">' + (curData.fromCache ? '로컬 캐시' : '방금 수집') + ' · ' + esc(fetchedLabel) + '</span>';
        body.appendChild(topBar);

        const filterBar = document.createElement('div');
        filterBar.className = 'row';
        filterBar.innerHTML =
          '<input id="nxSearchInput" class="grow" value="' + esc(searchText) + '" placeholder="도서명, 저자, 분야 또는 bookID 검색" />' +
          '<select id="nxFilterSelect">' +
            '<option value="unlocked"' + (filterMode === 'unlocked' ? ' selected' : '') + '>공개 ZIP 가능 (' + unlockedCount + ')</option>' +
            '<option value="unregistered"' + (filterMode === 'unregistered' ? ' selected' : '') + '>공개 가능 · 미등록만</option>' +
            '<option value="gated"' + (filterMode === 'gated' ? ' selected' : '') + '>로그인 · 비공개 제외됨 (' + gatedCount + ')</option>' +
            '<option value="unchecked"' + (filterMode === 'unchecked' ? ' selected' : '') + '>미스캔 (' + uncheckedCount + ')</option>' +
            '<option value="all"' + (filterMode === 'all' ? ' selected' : '') + '>전체 (' + langScoped.length + ')</option>' +
          '</select>' +
          '<select id="nxSortSelect">' +
            '<option value="date_desc"' + (sortMode === 'date_desc' ? ' selected' : '') + '>최신 발행/등록순</option>' +
            '<option value="tracks_desc"' + (sortMode === 'tracks_desc' ? ' selected' : '') + '>트랙 많은순</option>' +
            '<option value="title_asc"' + (sortMode === 'title_asc' ? ' selected' : '') + '>도서명순</option>' +
          '</select>';
        body.appendChild(filterBar);

        const noteEl = document.createElement('div');
        noteEl.style.fontSize = '12px';
        noteEl.style.color = 'var(--muted)';
        noteEl.textContent = '※ 300MB ZIP을 통째로 받지 않고 끝부분 64KB Range 요청으로 내부 트랙 오프셋만 캐시(tools/.cache/nexus-cache.json)합니다. 로그인 전용 도서는 제외됩니다.';
        body.appendChild(noteEl);

        function getFilteredNexusBooks() {
          const existingIds = new Set(state.channels.flatMap((c) => (c.playlists || []).map((p) => p.playlistId)));
          const q = searchText.trim().toLowerCase();
          return langScoped.filter((bk) => {
            const already = existingIds.has('nexus_' + bk.bookID);
            const isUnlocked = Boolean(bk.mp3CheckedAt && !bk.gatedOrEmpty && bk.primaryItem);
            const isGated = Boolean(bk.mp3CheckedAt && bk.gatedOrEmpty);
            if (filterMode === 'unlocked' && !isUnlocked) return false;
            if (filterMode === 'unregistered' && (!isUnlocked || already)) return false;
            if (filterMode === 'gated' && !isGated) return false;
            if (filterMode === 'unchecked' && bk.mp3CheckedAt) return false;
            if (q) {
              const hay = (bk.title + ' ' + bk.bookID + ' ' + (bk.author || '') + ' ' + (bk.categoryPath || '')).toLowerCase();
              if (!hay.includes(q)) return false;
            }
            return true;
          }).sort((a, b) => {
            if (sortMode === 'date_desc') {
              if (a.publishedDate && b.publishedDate && a.publishedDate !== b.publishedDate) {
                return b.publishedDate.localeCompare(a.publishedDate);
              }
              return Number(b.bookID) - Number(a.bookID);
            }
            if (sortMode === 'tracks_desc') return (b.trackCount || 0) - (a.trackCount || 0);
            return (a.title || '').localeCompare(b.title || '', 'ko');
          });
        }

        const countInfo = document.createElement('div');
        countInfo.id = 'nxCountInfo';
        countInfo.style.fontSize = '12px';
        countInfo.style.color = 'var(--muted)';
        body.appendChild(countInfo);

        const listWrap = document.createElement('div');
        listWrap.id = 'nxListWrap';
        listWrap.style.display = 'flex';
        listWrap.style.flexDirection = 'column';
        listWrap.style.gap = '8px';
        body.appendChild(listWrap);

        const rowByBookId = new Map();

        function syncNexusCountInfo(filteredCount) {
          const el = document.getElementById('nxCountInfo');
          if (!el) return;
          const curScoped = langFilter === 'all' ? books : books.filter((b) => (b.languageHint || 'en') === langFilter);
          const curUnlocked = curScoped.filter((b) => b.mp3CheckedAt && !b.gatedOrEmpty && b.primaryItem).length;
          const curUnchecked = curScoped.filter((b) => !b.mp3CheckedAt).length;
          const countVal = typeof filteredCount === 'number' ? filteredCount : getFilteredNexusBooks().length;
          el.textContent = '표시 중: ' + countVal + ' / ' + curScoped.length + '권 (공개 ZIP ' + curUnlocked + '권 · 미스캔 ' + curUnchecked + '권)';
        }

        function applyNexusRowState(row, bk, already) {
          const cb = row.querySelector('input');
          const metaEl = row.querySelector('.nx-meta');
          const statusEl = row.querySelector('.gb-status');
          const checkBtn = row.querySelector('.nx-check-btn');
          const isCheckedInCache = Boolean(bk.mp3CheckedAt);
          const isUnlocked = isCheckedInCache && !bk.gatedOrEmpty && Boolean(bk.primaryItem);
          const selected = selectedItemsById.has(bk.bookID);

          let statusColor = 'var(--muted)';
          let statusText = already ? '이미 추가된 도서입니다.' : '미확인 (개별 확인 또는 현재 필터 일괄 스캔)';
          if (isCheckedInCache) {
            if (isUnlocked) {
              statusColor = 'var(--green)';
              const sampleNote = bk.primaryItem.sampleTitles?.length
                ? ' · 예: ' + bk.primaryItem.sampleTitles.slice(0, 2).join(', ')
                : '';
              statusText = '공개 ZIP ' + bk.trackCount + '트랙 (' + Math.round((bk.totalZipBytes || 0) / (1024 * 1024)) + 'MB · Range 스트리밍)' + sampleNote;
            } else {
              statusColor = 'var(--amber)';
              statusText = bk.gateReason || '공개 ZIP 없음';
            }
          }

          cb.disabled = already || !isUnlocked;
          cb.checked = !cb.disabled && selected;
          metaEl.textContent = 'NX' + bk.bookID + (bk.publishedDate ? ' · 출간 ' + bk.publishedDate : '') + (bk.author ? ' · ' + bk.author : '') + (bk.categoryPath ? ' · ' + bk.categoryPath : '');
          statusEl.style.color = statusColor;
          statusEl.textContent = statusText;
          checkBtn.disabled = false;
          checkBtn.textContent = isCheckedInCache ? (isUnlocked ? (bk.trackCount + '트랙 재확인') : '재확인') : 'ZIP 목차 확인';
        }

        function renderNexusRows() {
          const existingIds = new Set(state.channels.flatMap((c) => (c.playlists || []).map((p) => p.playlistId)));
          const filteredBooks = getFilteredNexusBooks();
          syncNexusCountInfo(filteredBooks.length);
          const frag = document.createDocumentFragment();
          rowByBookId.clear();

          filteredBooks.forEach((bk) => {
            const already = existingIds.has('nexus_' + bk.bookID);
            const row = document.createElement('div');
            row.className = 'scan-row';
            row.innerHTML =
              '<input type="checkbox" />' +
              (bk.coverImageUrl ? '<img src="' + esc(bk.coverImageUrl) + '" alt="" style="width:40px;height:56px;object-fit:cover;border-radius:4px;border:1px solid var(--border)" />' : '') +
              '<div style="flex:1;min-width:0">' +
                '<div style="font-weight:600">' + esc(bk.title) + (already ? ' <span class="badge">이미 등록됨</span>' : '') + '</div>' +
                '<div class="nx-meta" style="font-size:12px;color:var(--muted)"></div>' +
                '<div class="gb-status" style="font-size:12px;margin-top:2px"></div>' +
              '</div>' +
              '<button class="nx-check-btn"></button>';

            applyNexusRowState(row, bk, already);
            rowByBookId.set(bk.bookID, { row, bk, already });

            const cb = row.querySelector('input');
            const checkBtn = row.querySelector('.nx-check-btn');
            cb.onchange = () => {
              if (cb.checked && bk.primaryItem) selectedItemsById.set(bk.bookID, bk.primaryItem);
              else selectedItemsById.delete(bk.bookID);
              updateNexusAddBtn();
            };
            checkBtn.onclick = async () => {
              checkBtn.disabled = true;
              checkBtn.textContent = '64KB 스캔 중...';
              try {
                const res = await fetch('/api/inspect', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ input: 'NX' + bk.bookID, forceRefresh: true }),
                });
                const detail = await res.json();
                if (!res.ok) throw new Error(detail.error || '조회 실패');
                bk.mp3CheckedAt = detail.checkedAt || new Date().toISOString();
                bk.gatedOrEmpty = detail.gatedOrEmpty;
                bk.gateReason = detail.gateReason || '';
                bk.publishedDate = detail.book?.publishedDate || bk.publishedDate || '';
                bk.totalZipBytes = detail.book?.totalZipBytes || 0;
                bk.trackCount = detail.book?.trackCount || 0;
                bk.primaryItem = detail.playlists?.[0] || null;
                if (!already && !bk.gatedOrEmpty && bk.primaryItem) {
                  selectedItemsById.set(bk.bookID, bk.primaryItem);
                }
                applyNexusRowState(row, bk, already);
                syncNexusCountInfo(filteredBooks.length);
                updateNexusAddBtn();
              } catch (err) {
                alert(err.message);
                checkBtn.disabled = false;
                checkBtn.textContent = '재시도';
              }
            };

            frag.appendChild(row);
          });
          listWrap.replaceChildren(frag);

          const selAllBtn = document.getElementById('nxSelectAllBtn');
          if (selAllBtn) {
            const selectableNxCount = filteredBooks.filter(
              (bk) => !existingIds.has('nexus_' + bk.bookID) && bk.mp3CheckedAt && !bk.gatedOrEmpty && bk.primaryItem
            ).length;
            selAllBtn.textContent = '추가 가능 일괄 선택 (' + selectableNxCount + '권)';
            selAllBtn.disabled = selectableNxCount === 0;
          }
          updateNexusAddBtn();
        }

        document.getElementById('nxLangSelect').onchange = (e) => {
          langFilter = e.target.value;
          renderNexusModal();
        };
        document.getElementById('nxRefreshListBtn').onclick = async () => {
          const btn = document.getElementById('nxRefreshListBtn');
          btn.disabled = true;
          btn.textContent = '전체 목록 수집 중...';
          try {
            const res = await fetch('/api/nexus/refresh', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ listPrice: curData.listPrice || '2' }),
            });
            const nextData = await res.json();
            if (!res.ok) throw new Error(nextData.error || '새로고침 실패');
            curData = nextData;
            renderNexusModal();
          } catch (err) {
            alert(err.message);
            btn.disabled = false;
            btn.textContent = '목록 새로고침';
          }
        };
        document.getElementById('nxBatchScanBtn').onclick = async () => {
          const btn = document.getElementById('nxBatchScanBtn');
          const q = searchText.trim().toLowerCase();
          const targetIds = langScoped
            .filter((b) => {
              if (b.mp3CheckedAt) return false;
              if (q) {
                const hay = (b.title + ' ' + b.bookID + ' ' + (b.author || '') + ' ' + (b.categoryPath || '')).toLowerCase();
                if (!hay.includes(q)) return false;
              }
              return true;
            })
            .map((b) => b.bookID);
          if (!targetIds.length) return;
          btn.disabled = true;
          const CHUNK_SIZE = 12;
          let processed = 0;
          try {
            for (let i = 0; i < targetIds.length; i += CHUNK_SIZE) {
              if (!document.getElementById('scanModal').classList.contains('open')) break;
              const chunk = targetIds.slice(i, i + CHUNK_SIZE);
              btn.textContent = 'ZIP 목차 스캔 중 (' + processed + '/' + targetIds.length + ')...';
              const res = await fetch('/api/nexus/scan-all', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ listPrice: curData.listPrice || '2', bookIds: chunk }),
              });
              const nextData = await res.json();
              if (!res.ok) throw new Error(nextData.error || '스캔 실패');
              const byId = new Map((nextData.books || []).map((b) => [b.bookID, b]));
              for (const id of chunk) {
                const updated = byId.get(id);
                const entry = rowByBookId.get(id);
                if (updated && entry) {
                  Object.assign(entry.bk, updated);
                  applyNexusRowState(entry.row, entry.bk, entry.already);
                }
              }
              curData = nextData;
              processed += chunk.length;
              syncNexusCountInfo(filteredBooksNow.length);
            }
            renderNexusModal();
          } catch (err) {
            alert(err.message);
            btn.disabled = false;
            btn.textContent = '현재 필터 미확인 스캔';
          }
        };

        bindImeFilterInput(document.getElementById('nxSearchInput'), (val) => {
          searchText = val;
          renderNexusRows();
        });
        document.getElementById('nxFilterSelect').onchange = (e) => {
          filterMode = e.target.value;
          renderNexusRows();
        };
        document.getElementById('nxSortSelect').onchange = (e) => {
          sortMode = e.target.value;
          renderNexusRows();
        };

        foot.innerHTML = '';
        const nxLeftBtns = document.createElement('div');
        nxLeftBtns.className = 'row';
        nxLeftBtns.style.marginRight = 'auto';
        const nxSelectAllBtn = document.createElement('button');
        nxSelectAllBtn.id = 'nxSelectAllBtn';
        nxSelectAllBtn.onclick = () => {
          const existingIdsNow = new Set(state.channels.flatMap((c) => (c.playlists || []).map((p) => p.playlistId)));
          getFilteredNexusBooks().forEach((bk) => {
            const already = existingIdsNow.has('nexus_' + bk.bookID);
            const isUnlocked = Boolean(bk.mp3CheckedAt && !bk.gatedOrEmpty && bk.primaryItem);
            if (!already && isUnlocked) {
              selectedItemsById.set(bk.bookID, bk.primaryItem);
              const entry = rowByBookId.get(bk.bookID);
              if (entry) applyNexusRowState(entry.row, entry.bk, entry.already);
            }
          });
          updateNexusAddBtn();
        };
        const nxClearSelBtn = document.createElement('button');
        nxClearSelBtn.id = 'nxClearSelBtn';
        nxClearSelBtn.textContent = '선택 해제';
        nxClearSelBtn.onclick = () => {
          selectedItemsById.clear();
          rowByBookId.forEach((entry) => applyNexusRowState(entry.row, entry.bk, entry.already));
          updateNexusAddBtn();
        };
        nxLeftBtns.appendChild(nxSelectAllBtn);
        nxLeftBtns.appendChild(nxClearSelBtn);

        const cancelBtn = document.createElement('button');
        cancelBtn.textContent = '닫기';
        cancelBtn.onclick = () => closeModal('scanModal');
        const addBtn = document.createElement('button');
        addBtn.id = 'nxAddSelectedBtn';
        addBtn.className = 'primary';
        addBtn.onclick = () => {
          const selected = Array.from(selectedItemsById.values());
          if (!selected.length) return closeModal('scanModal');
          appendPlaylistItemsToState(curData.channel, selected);
          closeModal('scanModal');
        };
        foot.appendChild(nxLeftBtns);
        foot.appendChild(cancelBtn);
        foot.appendChild(addBtn);
        renderNexusRows();
      }

      renderNexusModal();
      openModal('scanModal');
    }

    function showInspectModal(result) {
      if (result.kind === 'gilbut_list') {
        showGilbutListModal(result);
        return;
      }
      if (result.kind === 'darakwon_list') {
        showDarakwonListModal(result);
        return;
      }
      if (result.kind === 'pagoda_list') {
        showPagodaListModal(result);
        return;
      }
      if (result.kind === 'nexus_list') {
        showNexusListModal(result);
        return;
      }
      const existingIds = new Set(state.channels.flatMap((c) => (c.playlists || []).map((p) => p.playlistId)));
      const matchedChIdx = state.channels.findIndex((c) => c.youtubeChannelId === result.channel.youtubeChannelId);
      const countLabel = result.kind === 'gilbut_book'
        ? '길벗 도서 MP3'
        : result.kind === 'darakwon_book'
          ? '다락원 도서 MP3'
          : result.kind === 'pagoda_book'
            ? '파고다북스 도서 MP3'
            : (result.playlists.length + '개 항목');
      document.getElementById('scanModalTitle').textContent =
        result.channel.publisherName + ' (' + countLabel + ')';

      const body = document.getElementById('scanModalBody');
      body.innerHTML = '';
      const headerInfo = document.createElement('div');
      headerInfo.className = 'row';
      headerInfo.innerHTML =
        '<span class="badge">' + (matchedChIdx >= 0 ? '기존 등록 채널에 병합' : '신규 채널 생성: ' + esc(result.channel.publisherName)) + '</span>' +
        '<span class="badge">' + esc(result.channel.youtubeChannelId || '소스 ID 미상') + '</span>';
      body.appendChild(headerInfo);

      if (result.gatedOrEmpty) {
        const warn = document.createElement('div');
        warn.className = 'panel';
        warn.style.borderColor = 'var(--amber)';
        warn.innerHTML = '<strong style="color:var(--amber)">추가 불가</strong>: ' + esc(result.gateReason || '공개 MP3 트랙을 찾지 못했습니다.');
        body.appendChild(warn);
      }

      const checkboxes = [];
      (result.playlists || []).forEach((pl, i) => {
        const already = existingIds.has(pl.playlistId);
        const shouldCheck = !already && pl.defaultChecked !== false;
        const row = document.createElement('label');
        row.className = 'scan-row';
        const unitLabel = '트랙';
        row.innerHTML =
          '<input type="checkbox" ' + (already ? 'disabled' : (shouldCheck ? 'checked' : '')) + ' data-idx="' + i + '" />' +
          '<div style="flex:1">' +
            '<div style="font-weight:600">' + esc(pl.title) + (already ? ' <span class="badge">이미 등록됨</span>' : '') + '</div>' +
            '<div style="font-size:12px;color:var(--muted)">' + esc(pl.playlistId) + ' · ' + (pl.videoCount || '?') + unitLabel + (pl.groupSummary ? ' (' + esc(pl.groupSummary) + ')' : '') + ' · 추천: ' + esc(pl.language) + ' / ' + esc(pl.subCategory) + ' / ' + esc(pl.showType) + '</div>' +
          '</div>';
        checkboxes.push({ cb: row.querySelector('input'), pl });
        body.appendChild(row);
      });

      const foot = document.getElementById('scanModalFoot');
      foot.innerHTML = '';
      if (!result.gatedOrEmpty && checkboxes.length > 0) {
        const leftBox = document.createElement('div');
        leftBox.className = 'row';
        leftBox.style.marginRight = 'auto';
        const selAllBtn = document.createElement('button');
        selAllBtn.textContent = '전체 선택';
        selAllBtn.onclick = () => {
          checkboxes.forEach((x) => {
            if (!x.cb.disabled) x.cb.checked = true;
          });
        };
        const clrAllBtn = document.createElement('button');
        clrAllBtn.textContent = '선택 해제';
        clrAllBtn.onclick = () => {
          checkboxes.forEach((x) => {
            if (!x.cb.disabled) x.cb.checked = false;
          });
        };
        leftBox.appendChild(selAllBtn);
        leftBox.appendChild(clrAllBtn);
        foot.appendChild(leftBox);
      }
      const cancelBtn = document.createElement('button');
      cancelBtn.textContent = '닫기';
      cancelBtn.onclick = () => closeModal('scanModal');
      foot.appendChild(cancelBtn);

      if (!result.gatedOrEmpty && checkboxes.length > 0) {
        const addBtn = document.createElement('button');
        addBtn.className = 'primary';
        addBtn.textContent = '선택 항목 추가';
        addBtn.onclick = () => {
          const selected = checkboxes.filter((x) => x.cb.checked).map((x) => x.pl);
          if (!selected.length) return closeModal('scanModal');
          appendPlaylistItemsToState(result.channel, selected);
          closeModal('scanModal');
        };
        foot.appendChild(addBtn);
      }
      openModal('scanModal');
    }

    document.getElementById('gilbutQuickBtn').onclick = async () => {
      const btn = document.getElementById('gilbutQuickBtn');
      btn.disabled = true;
      btn.textContent = '길벗 어학 전체 캐시 불러오는 중...';
      try {
        await openGilbutCachedBrowser('all');
      } catch (e) {
        alert(e.message);
      } finally {
        btn.disabled = false;
        btn.textContent = '길벗 어학 도서 MP3 탐색 (전체)';
      }
    };

    document.getElementById('nexusQuickBtn').onclick = async () => {
      const btn = document.getElementById('nexusQuickBtn');
      btn.disabled = true;
      btn.textContent = '넥서스북 무료 MP3 캐시 불러오는 중...';
      try {
        await openNexusCachedBrowser('2');
      } catch (e) {
        alert(e.message);
      } finally {
        btn.disabled = false;
        btn.textContent = '넥서스북 무료 MP3 ZIP 탐색';
      }
    };

    document.getElementById('darakwonQuickBtn').onclick = async () => {
      const btn = document.getElementById('darakwonQuickBtn');
      btn.disabled = true;
      btn.textContent = '다락원 무료 MP3 캐시 불러오는 중...';
      try {
        await openDarakwonCachedBrowser(
          'https://www.darakwon.co.kr/mp3/default.asp?pc_id_2=19&pc_id_3=136&ptype=2&p_sfield=1&p_stype=1'
        );
      } catch (e) {
        alert(e.message);
      } finally {
        btn.disabled = false;
        btn.textContent = '다락원 무료 MP3 캐시 탐색';
      }
    };

    document.getElementById('pagodaQuickBtn').onclick = async () => {
      const btn = document.getElementById('pagodaQuickBtn');
      btn.disabled = true;
      btn.textContent = '파고다북스 무료 MP3 캐시 불러오는 중...';
      try {
        await openPagodaCachedBrowser('001000', '');
      } catch (e) {
        alert(e.message);
      } finally {
        btn.disabled = false;
        btn.textContent = '파고다북스 무료 MP3 캐시 탐색';
      }
    };

    async function openPagodaCachedBrowser(kindCode, searchKeyword) {
      const res = await fetch('/api/pagoda/cache?kindCode=' + encodeURIComponent(kindCode || '001000') + '&searchKeyword=' + encodeURIComponent(searchKeyword || ''));
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '파고다북스 MP3 캐시 조회 실패');
      showPagodaListModal(data);
    }

    async function refreshPagodaList(kindCode, searchKeyword, force = false) {
      const res = await fetch('/api/pagoda/cache', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kindCode, searchKeyword, force }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '파고다북스 MP3 캐시 갱신 실패');
      return data;
    }

    async function scanPagodaBooks(kindCode, searchKeyword, options = {}) {
      const res = await fetch('/api/pagoda/scan-all', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kindCode, searchKeyword, ...options }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '파고다북스 책 MP3 스캔 실패');
      return data;
    }

    async function openDarakwonCachedBrowser(listUrl) {
      const res = await fetch('/api/darakwon/cache?url=' + encodeURIComponent(listUrl));
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '다락원 MP3 캐시 조회 실패');
      showDarakwonListModal(data);
    }

    async function refreshDarakwonList(listUrl, force = false) {
      const res = await fetch('/api/darakwon/cache', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: listUrl, force }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '다락원 MP3 캐시 갱신 실패');
      return data;
    }

    async function scanDarakwonBooks(listUrl, options = {}) {
      const res = await fetch('/api/darakwon/scan-all', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: listUrl, ...options }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '다락원 책 MP3 스캔 실패');
      return data;
    }

    document.getElementById('inspectBtn').onclick = async () => {
      const btn = document.getElementById('inspectBtn');
      const val = document.getElementById('inspectInput').value.trim();
      if (!val) return;
      btn.disabled = true;
      btn.textContent = '조회 중...';
      try {
        await runInspect(val);
      } catch (e) {
        alert(e.message);
      } finally {
        btn.disabled = false;
        btn.textContent = '조회';
      }
    };

    async function saveFeeds() {
      const res = await fetch('/api/feeds', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channels: state.channels }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '저장 실패');
      setDirty(false);
      await loadState();
    }

    document.getElementById('saveBtn').onclick = async () => {
      try {
        await saveFeeds();
      } catch (e) {
        alert(e.message);
      }
    };

    let taskPollTimer = null;

    function updateActiveTaskBadge(task) {
      const badge = document.getElementById('activeTaskBadge');
      if (!badge) return;
      if (task && task.running) {
        const sec = task.startedAt ? Math.max(0, Math.floor((Date.now() - Date.parse(task.startedAt)) / 1000)) : 0;
        badge.style.display = 'inline-block';
        badge.textContent = task.label + ' 실행 중 (' + sec + '초) · 로그 보기';
      } else {
        badge.style.display = 'none';
      }
    }

    function renderTaskModalState(task) {
      const titleEl = document.getElementById('logModalTitle');
      const bodyEl = document.getElementById('logModalBody');
      const cancelBtn = document.getElementById('cancelTaskBtn');
      const wasNearBottom = bodyEl.scrollHeight - bodyEl.scrollTop - bodyEl.clientHeight < 60;
      const sec = task.startedAt ? Math.max(0, Math.floor((Date.now() - Date.parse(task.startedAt)) / 1000)) : 0;
      if (task.running) {
        titleEl.textContent = task.label + ' 실행 중 (' + sec + '초 경과)...';
        cancelBtn.style.display = 'inline-block';
        cancelBtn.disabled = Boolean(task.cancelled);
      } else {
        cancelBtn.style.display = 'none';
        if (task.cancelled) {
          titleEl.textContent = task.label + ' 중단됨';
        } else {
          titleEl.textContent = task.code === 0 ? task.label + ' 완료 (' + sec + '초)' : task.label + ' 오류 (코드 ' + task.code + ')';
        }
      }
      bodyEl.textContent = task.output || (task.running ? '작업 시작 중...' : '(출력 없음)');
      if (wasNearBottom) {
        bodyEl.scrollTop = bodyEl.scrollHeight;
      }
      updateActiveTaskBadge(task);
    }

    function stopTaskPolling() {
      if (taskPollTimer) {
        clearTimeout(taskPollTimer);
        taskPollTimer = null;
      }
    }

    async function pollTaskUntilDone() {
      stopTaskPolling();
      try {
        const res = await fetch('/api/task');
        const data = await res.json();
        const task = data.task;
        if (!task) {
          updateActiveTaskBadge(null);
          return;
        }
        renderTaskModalState(task);
        if (task.running) {
          taskPollTimer = setTimeout(pollTaskUntilDone, 800);
        } else {
          await loadState();
        }
      } catch (err) {
        document.getElementById('logModalTitle').textContent = '상태 조회 일시 오류 (재시도 중...)';
        taskPollTimer = setTimeout(pollTaskUntilDone, 2000);
      }
    }

    async function startTaskAndStream(endpoint, label, initialMsg) {
      document.getElementById('logModalTitle').textContent = label + ' 시작 중...';
      document.getElementById('logModalBody').textContent = initialMsg || '실행 준비 중...';
      document.getElementById('cancelTaskBtn').style.display = 'none';
      openModal('logModal');
      try {
        const res = await fetch(endpoint, { method: 'POST' });
        const data = await res.json();
        if (!res.ok) {
          if (res.status === 409 && data.task) {
            renderTaskModalState(data.task);
            pollTaskUntilDone();
            return;
          }
          throw new Error(data.error || label + ' 실행 실패');
        }
        if (data.task) renderTaskModalState(data.task);
        await pollTaskUntilDone();
      } catch (e) {
        document.getElementById('logModalTitle').textContent = label + ' 오류';
        document.getElementById('logModalBody').textContent = e.message || String(e);
      }
    }

    document.getElementById('activeTaskBadge').onclick = () => {
      openModal('logModal');
      pollTaskUntilDone();
    };

    document.getElementById('cancelTaskBtn').onclick = async () => {
      const btn = document.getElementById('cancelTaskBtn');
      btn.disabled = true;
      try {
        const res = await fetch('/api/task/cancel', { method: 'POST' });
        const data = await res.json();
        if (data.task) renderTaskModalState(data.task);
      } catch (e) {
        alert(e.message);
      }
    };

    document.getElementById('syncBtn').onclick = async () => {
      try {
        if (state.dirty) {
          if (!confirm('저장되지 않은 변경사항이 있습니다. 먼저 저장 후 카탈로그 동기화를 실행할까요?')) return;
          await saveFeeds();
        }
        await startTaskAndStream('/api/sync', '카탈로그 동기화', 'sync-source-feeds.mjs 실행 중...');
      } catch (e) {
        alert(e.message);
      }
    };

    document.getElementById('gitPushBtn').onclick = async () => {
      try {
        if (state.dirty) {
          if (!confirm('저장되지 않은 변경사항이 있습니다. 먼저 저장 후 GitHub에 푸시할까요?')) return;
          await saveFeeds();
        }
        await startTaskAndStream('/api/git-push', 'GitHub 푸시', 'src/data/channelFeeds.json 및 curatedCatalog.json 푸시 중...');
      } catch (e) {
        alert(e.message);
      }
    };

    document.getElementById('buildBtn').onclick = async () => {
      await startTaskAndStream('/api/web-build', '웹 빌드', 'npm run web:build 실행 중...');
    };

    loadState();
  </script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  try {
    if (req.method === 'GET' && urlPath === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(ADMIN_HTML);
      return;
    }

    if (req.method === 'GET' && urlPath === '/api/state') {
      sendJson(res, 200, {
        channelFeeds: readChannelFeedsDoc(),
        catalogStats: readCatalogSummary(),
        activeTask: getTaskSnapshot(),
      });
      return;
    }

    if (req.method === 'GET' && urlPath === '/api/task') {
      const task = getTaskSnapshot();
      sendJson(res, 200, {
        task,
        catalogStats: task && !task.running ? readCatalogSummary() : null,
      });
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/task/cancel') {
      const task = cancelActiveTask();
      sendJson(res, 200, { ok: true, task });
      return;
    }

    if (req.method === 'PUT' && urlPath === '/api/feeds') {
      const body = await readRequestJson(req);
      const normalized = validateAndNormalizeChannels(body.channels);
      const saved = writeChannelFeedsDoc(normalized);
      sendJson(res, 200, { ok: true, channelFeeds: saved });
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/inspect') {
      const body = await readRequestJson(req);
      const result = await inspectSourceInput(body.input, {
        forceRefresh: Boolean(body.forceRefresh),
        categoryCodeHint: body.categoryCode || '',
      });
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'GET' && urlPath === '/api/gilbut/cache') {
      const fullUrl = new URL(req.url || '/', 'http://localhost');
      const code = fullUrl.searchParams.get('code') || '012000000';
      const result = await getOrRefreshGilbutCategory(code, { forceRefresh: false });
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/gilbut/refresh') {
      const body = await readRequestJson(req);
      const result = await getOrRefreshGilbutCategory(body.code || '012000000', { forceRefresh: true });
      if (body.returnAll && (body.code || '') !== GILBUT_ALL_CODE) {
        const allResult = await getOrRefreshGilbutCategory(GILBUT_ALL_CODE, { forceRefresh: false });
        sendJson(res, 200, allResult);
        return;
      }
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/gilbut/scan-all') {
      const body = await readRequestJson(req);
      const result = await batchScanGilbutCategory(body.code || '012000000', {
        force: Boolean(body.force),
        onlyMp3Badge: body.onlyMp3Badge !== false,
      });
      if (body.returnAll && (body.code || '') !== GILBUT_ALL_CODE) {
        const allResult = await getOrRefreshGilbutCategory(GILBUT_ALL_CODE, { forceRefresh: false });
        sendJson(res, 200, { ...allResult, scannedCount: result.scannedCount });
        return;
      }
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'GET' && urlPath === '/api/nexus/cache') {
      const fullUrl = new URL(req.url || '/', 'http://localhost');
      const listPrice = fullUrl.searchParams.get('listPrice') || '2';
      const result = await getOrRefreshNexusCategory(listPrice, { forceRefresh: false });
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/nexus/refresh') {
      const body = await readRequestJson(req);
      const result = await getOrRefreshNexusCategory(body.listPrice || '2', { forceRefresh: true });
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/nexus/scan-all') {
      const body = await readRequestJson(req);
      const result = await batchScanNexusCategory(body.listPrice || '2', {
        bookIds: body.bookIds,
        force: Boolean(body.force),
      });
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'GET' && urlPath === '/api/darakwon/cache') {
      const fullUrl = new URL(req.url || '/', 'http://localhost');
      const listUrl = fullUrl.searchParams.get('url') || DEFAULT_DARAKWON_LIST_URL;
      const result = await inspectDarakwonList(listUrl, { forceRefresh: false });
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/darakwon/cache') {
      const body = await readRequestJson(req);
      const listUrl = body.url || DEFAULT_DARAKWON_LIST_URL;
      const result = await inspectDarakwonList(listUrl, { forceRefresh: Boolean(body.force) });
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/darakwon/book') {
      const body = await readRequestJson(req);
      const pId = String(body.p_id || body.bookId || '').trim();
      if (!pId) {
        sendJson(res, 400, { error: '다락원 도서 p_id가 필요합니다.' });
        return;
      }
      const result = await inspectDarakwonBook(pId, {
        forceRefresh: body.forceRefresh !== false,
        listUrl: body.url || '',
      });
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/darakwon/scan-all') {
      const body = await readRequestJson(req);
      const listUrl = body.url || DEFAULT_DARAKWON_LIST_URL;
      const result = await batchScanDarakwonList(listUrl, {
        force: Boolean(body.force),
        bookIds: body.bookIds,
      });
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'GET' && urlPath === '/api/pagoda/cache') {
      const fullUrl = new URL(req.url || '/', 'http://localhost');
      const kindCode = fullUrl.searchParams.get('kindCode') || DEFAULT_PAGODA_KIND_CODE;
      const searchKeyword = fullUrl.searchParams.get('searchKeyword') || '';
      const result = await inspectPagodaList({ kindCode, searchKeyword }, { forceRefresh: false });
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/pagoda/cache') {
      const body = await readRequestJson(req);
      const params = {
        kindCode: body.kindCode || DEFAULT_PAGODA_KIND_CODE,
        searchKeyword: body.searchKeyword || '',
        kindLabel: body.categoryLabel || '',
      };
      if (body.url) {
        const parsedInput = parsePagodaInput(body.url);
        if (parsedInput?.mode === 'pagoda_list') {
          params.kindCode = parsedInput.kindCode || DEFAULT_PAGODA_KIND_CODE;
          params.searchKeyword = parsedInput.searchKeyword || '';
          params.kindLabel = parsedInput.categoryLabel || '';
        }
      }
      const result = await inspectPagodaList(params, { forceRefresh: Boolean(body.force) });
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/pagoda/book') {
      const body = await readRequestJson(req);
      const bookSeq = String(body.bookSeq || body.book_id || body.bookId || body.pagodaBookId || '').trim();
      if (!bookSeq) {
        sendJson(res, 400, { error: '파고다북스 도서 번호(bookSeq)가 필요합니다.' });
        return;
      }
      const result = await inspectPagodaBook(bookSeq, {
        forceRefresh: body.forceRefresh !== false,
        kindCode: body.kindCode || '',
      });
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/pagoda/scan-all') {
      const body = await readRequestJson(req);
      const params = {
        kindCode: body.kindCode || DEFAULT_PAGODA_KIND_CODE,
        searchKeyword: body.searchKeyword || '',
        kindLabel: body.categoryLabel || '',
      };
      const list = await inspectPagodaList(params, { forceRefresh: false });
      const result = await batchScanPagodaList(params, {
        force: Boolean(body.force),
        bookIds: body.bookIds,
        resultOverride: list,
      });
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'GET' && urlPath === '/api/zip-track') {
      const fullUrl = new URL(req.url || '/', 'http://localhost');
      const rawZipUrl = (fullUrl.searchParams.get('url') || '').trim();
      const offset = Number(fullUrl.searchParams.get('offset'));
      const csize = Number(fullUrl.searchParams.get('csize'));
      const method = Number(fullUrl.searchParams.get('method') || '8');
      const parsedZip = new URL(rawZipUrl);
      if (!isAllowedAdminZipHost(parsedZip)) {
        sendJson(res, 403, { error: 'Unsupported host' });
        return;
      }
      if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(csize) || csize <= 0 || csize > 30_000_000) {
        sendJson(res, 400, { error: 'Invalid range parameters' });
        return;
      }
      const upstream = await fetch(parsedZip.toString(), {
        headers: {
          Range: `bytes=${offset}-${offset + 4096 + csize - 1}`,
          Referer: `${parsedZip.origin}/`,
          'User-Agent': USER_AGENT,
        },
      });
      if (upstream.status !== 206 && upstream.status !== 200) {
        sendJson(res, 502, { error: `Upstream HTTP ${upstream.status}` });
        return;
      }
      const sliceBuf = Buffer.from(await upstream.arrayBuffer());
      if (sliceBuf.length < 30 || sliceBuf.readUInt32LE(0) !== 0x04034b50) {
        sendJson(res, 502, { error: 'Invalid ZIP local file header' });
        return;
      }
      const fnLen = sliceBuf.readUInt16LE(26);
      const exLen = sliceBuf.readUInt16LE(28);
      const dataStart = 30 + fnLen + exLen;
      if (dataStart + csize > sliceBuf.length) {
        sendJson(res, 502, { error: 'Incomplete track slice' });
        return;
      }
      const payload = sliceBuf.subarray(dataStart, dataStart + csize);
      const mp3Buf = method === 8 ? inflateRawSync(payload) : payload;
      res.writeHead(200, {
        'Content-Type': 'audio/mpeg',
        'Content-Length': String(mp3Buf.length),
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=86400',
      });
      res.end(mp3Buf);
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/sync') {
      const task = startBackgroundTask('카탈로그 동기화', 'node', [SYNC_SCRIPT_PATH]);
      sendJson(res, 202, { started: true, task });
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/git-push') {
      const task = startBackgroundTask('GitHub 푸시', 'bash', [
        '-lc',
        'git add src/data/channelFeeds.json src/data/catalogShows.json src/data/episodes && (git diff --cached --quiet && echo "커밋할 변경사항이 없습니다." || (git commit -m "chore(feeds): update channel directory" && git push))',
      ]);
      sendJson(res, 202, { started: true, task });
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/web-build') {
      const task = startBackgroundTask('웹 빌드', 'npm', ['run', 'web:build']);
      sendJson(res, 202, { started: true, task });
      return;
    }

    sendJson(res, 404, { error: 'Not Found' });
  } catch (error) {
    const statusCode = Number(error?.statusCode) || 400;
    sendJson(res, statusCode, {
      error: error?.message || '요청 처리 중 오류가 발생했습니다.',
      ...(statusCode === 409 ? { task: getTaskSnapshot() } : {}),
    });
  }
});

server.requestTimeout = 0;
server.headersTimeout = 60_000;

server.listen(PORT, HOST, () => {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const list of Object.values(nets)) {
    for (const iface of list || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  console.log(`\nPodcast Books 채널 주소록 관리 툴 실행됨:`);
  console.log(`  - Local : http://localhost:${PORT}`);
  for (const ip of ips) {
    console.log(`  - LAN   : http://${ip}:${PORT}`);
  }
  console.log(`  - 대상 파일: ${CHANNEL_FEEDS_PATH}\n`);
});
