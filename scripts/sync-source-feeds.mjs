#!/usr/bin/env node
/**
 * src/data/sourceFeeds.ts에 등록된 유튜브 플레이리스트를 수집하여
 * src/data/curatedCatalog.json을 생성합니다.
 *
 * - Atom RSS + 플레이리스트 HTML + YouTube oEmbed 검증 + watch 메타데이터 보강
 * - 자막/품질 자동 점수(captionQuality, qualityScore 등)를 생성하지 않음
 * - 1분 미만 쇼츠(<60s)는 `isShort: true` 태깅 및 스낵 쇼(`showType: 'snack'`)로 분리
 *
 * 사용법:
 *   node scripts/sync-source-feeds.mjs           # 기존 캐시 활용 + 누락분/oEmbed 검증
 *   node scripts/sync-source-feeds.mjs --refresh # 전체 oEmbed/메타데이터 강제 재수집
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import {
  fetchGilbutBookPublicAudio,
  fetchNexusbookBookPublicZipAudio,
  fetchRssAudioFeed,
  parseZipCentralDirectoryOverHttp,
} from './source-parsers.mjs';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const CHANNEL_FEEDS_JSON_PATH = path.join(ROOT_DIR, 'src/data/channelFeeds.json');
const SOURCE_FEEDS_PATH = path.join(ROOT_DIR, 'src/data/sourceFeeds.ts');
const OUTPUT_JSON_PATH = path.join(ROOT_DIR, 'src/data/curatedCatalog.json');

const REQUEST_TIMEOUT_MS = 15000;
const CONCURRENCY_LIMIT = 24;
const SHORT_MAX_SECONDS = 59;
const FORCE_REFRESH = process.argv.includes('--refresh');

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const EN_ONLY_SUBCATEGORIES = new Set([
  'TOEIC',
  'TEPS',
  'SUNEUNG',
  'OPIC_TOS',
]);

const JA_ONLY_SUBCATEGORIES = new Set(['JLPT']);

const EPISODE_KEYWORD_RULES = [
  {
    subCategory: 'STARTER_PHONICS',
    skills: ['SPEAKING', 'LISTENING', 'PATTERN'],
    keywords: [
      '일본어 무작정',
      '일본어 기초',
      '일본어 입문',
      '왕초보',
      '기초',
      '입문',
      '파닉스',
      '발음',
      '히라가나',
      '가타카나',
      '반말',
      '존댓말',
    ],
    suggestedLevel: 'LV1_STARTER',
    tag: 'starter-foundations',
  },
  {
    subCategory: 'TOEIC',
    skills: ['LISTENING', 'VOCAB', 'GRAMMAR'],
    keywords: ['toeic', '토익', 'part 1', 'part 2', 'part 3', 'part 4', 'part 5', '파트 5', '파트5'],
    suggestedLevel: 'LV3_INTERMEDIATE',
    tag: 'toeic',
  },
  {
    subCategory: 'OPIC_TOS',
    skills: ['SPEAKING', 'LISTENING'],
    keywords: ['opic', '오픽', '토스', '토익스피킹', 'a2 key', 'b1 preliminary', 'b2 first', 'c1 advanced'],
    suggestedLevel: 'LV3_INTERMEDIATE',
    tag: 'speaking-test',
  },
  {
    subCategory: 'JLPT',
    skills: ['LISTENING', 'VOCAB', 'GRAMMAR'],
    keywords: ['jlpt', 'jpt', '한끝', 'n1', 'n2', 'n3', 'n4', 'n5'],
    suggestedLevel: 'LV3_INTERMEDIATE',
    tag: 'jlpt',
  },
  {
    subCategory: 'GRAMMAR_SYNTAX',
    skills: ['GRAMMAR', 'PATTERN'],
    keywords: ['영문법', '영순법', '문법', 'grammar', '구문', '시제', '전치사', 'oxymoron'],
    suggestedLevel: 'LV2_BASIC',
    tag: 'grammar',
  },
  {
    subCategory: 'SCREEN_ENGLISH',
    skills: ['LISTENING', 'SPEAKING', 'VOCAB'],
    keywords: ['스크린', '영화', '올리브그린', '겨울왕국', '몬스터 대학교', '미드', '명대사', 'movie', 'film'],
    suggestedLevel: 'LV2_BASIC',
    tag: 'screen-english',
  },
  {
    subCategory: 'BIZ_CONVERSATION',
    skills: ['SPEAKING', 'PATTERN'],
    keywords: ['business', '비즈니스', '회의', '미팅', 'meeting', 'workplace', '오피스', '면접', '직업과 경력'],
    suggestedLevel: 'LV3_INTERMEDIATE',
    tag: 'business',
  },
  {
    subCategory: 'TRAVEL_SITUATIONAL',
    skills: ['SPEAKING', 'LISTENING'],
    keywords: ['여행', 'travel', '공항', '체크인', '입국심사', '좌석', '기내', '호텔', '이동 수단'],
    suggestedLevel: 'LV1_STARTER',
    tag: 'travel',
  },
  {
    subCategory: 'VOCAB_IDIOMS',
    skills: ['VOCAB', 'LISTENING'],
    keywords: ['단어', '어휘', 'vocab', 'vocabulary', 'idiom', 'slang', 'phrases', 'antonyms', '표현', '무슨 뜻'],
    suggestedLevel: 'LV2_BASIC',
    tag: 'vocab',
  },
  {
    subCategory: 'PATTERN_DRILL',
    skills: ['PATTERN', 'SPEAKING'],
    keywords: ['패턴', 'pattern', '쉐도잉', 'shadowing', '스피킹 매트릭스', '30일', '자동암기'],
    suggestedLevel: 'LV2_BASIC',
    tag: 'pattern',
  },
  {
    subCategory: 'DAILY_CONVERSATION',
    skills: ['SPEAKING', 'LISTENING'],
    keywords: ['일상', '생활영어', '생활필수', '회화', '프리토킹', 'conversation', 'daily', '영어회화'],
    suggestedLevel: 'LV2_BASIC',
    tag: 'conversation',
  },
  {
    subCategory: 'ENTERTAINMENT',
    skills: ['LISTENING', 'VOCAB'],
    keywords: ['shakespeare', '셰익스피어', 'alice', 'norwood', 'mysterious card', 'charades', 'vlog'],
    suggestedLevel: 'LV3_INTERMEDIATE',
    tag: 'literature-culture',
  },
];

function parseDuration(str) {
  if (!str) return 0;
  const parts = str.trim().split(':').map(Number);
  if (parts.some(Number.isNaN)) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function extractLockupDuration(lv) {
  const overlays = lv?.contentImage?.thumbnailViewModel?.overlays || [];
  for (const ov of overlays) {
    const badges =
      ov?.thumbnailBottomOverlayViewModel?.badges ||
      ov?.thumbnailOverlayBadgeViewModel?.thumbnailBadges ||
      [];
    for (const b of badges) {
      const text = b?.thumbnailBadgeViewModel?.text;
      if (text && /\d+:\d+/.test(text)) {
        return parseDuration(text);
      }
    }
  }
  return 0;
}

function extractLockupPublishedText(lv) {
  const rows =
    lv?.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel
      ?.metadataRows || [];
  for (const row of rows) {
    for (const part of row?.metadataParts || []) {
      const txt = part?.text?.content || part?.accessibilityLabel || '';
      if (
        /(?:초|분|시간|일|주|개월|년)\s*전|\b(?:second|minute|hour|day|week|month|year)s?\s*ago\b/i.test(
          txt
        )
      ) {
        return txt.trim();
      }
    }
  }
  return undefined;
}

function parseRelativeDateToIso(text, baseMs = Date.now()) {
  if (!text) return undefined;
  const cleaned = text.replace(/^(최초\s*공개|스트리밍\s*시간|예정)[:\s]*/i, '').trim();
  const ko = cleaned.match(/(\d+)\s*(초|분|시간|일|주|개월|년)\s*전/);
  let deltaMs = 0;
  if (ko) {
    const n = Number(ko[1]);
    switch (ko[2]) {
      case '초': deltaMs = n * 1000; break;
      case '분': deltaMs = n * 60 * 1000; break;
      case '시간': deltaMs = n * 3600 * 1000; break;
      case '일': deltaMs = n * 86400 * 1000; break;
      case '주': deltaMs = n * 7 * 86400 * 1000; break;
      case '개월': deltaMs = n * 30 * 86400 * 1000; break;
      case '년': deltaMs = n * 365 * 86400 * 1000; break;
      default: break;
    }
  } else {
    const en = cleaned.match(/(\d+)\s*(second|minute|hour|day|week|month|year)s?\s*ago/i);
    if (!en) return undefined;
    const n = Number(en[1]);
    switch (en[2].toLowerCase()) {
      case 'second': deltaMs = n * 1000; break;
      case 'minute': deltaMs = n * 60 * 1000; break;
      case 'hour': deltaMs = n * 3600 * 1000; break;
      case 'day': deltaMs = n * 86400 * 1000; break;
      case 'week': deltaMs = n * 7 * 86400 * 1000; break;
      case 'month': deltaMs = n * 30 * 86400 * 1000; break;
      case 'year': deltaMs = n * 365 * 86400 * 1000; break;
      default: break;
    }
  }
  return deltaMs > 0 ? new Date(baseMs - deltaMs).toISOString() : undefined;
}

function collectVideos(obj, out = [], seen = new Set()) {
  if (!obj || typeof obj !== 'object') return out;

  if (obj.lockupViewModel) {
    const lv = obj.lockupViewModel;
    const id =
      lv.contentId ||
      lv.rendererContext?.commandContext?.onTap?.innertubeCommand?.watchEndpoint
        ?.videoId;
    const title = lv.metadata?.lockupMetadataViewModel?.title?.content || '';
    const dur = extractLockupDuration(lv);
    const publishedText = extractLockupPublishedText(lv);
    if (id && /^[\w-]{11}$/.test(id) && !seen.has(id)) {
      seen.add(id);
      out.push({
        id,
        title: title.trim(),
        dur: dur || 0,
        publishedText,
        isShortsHint: false,
      });
    }
    return out;
  }

  if (obj.shortsLockupViewModel) {
    const sv = obj.shortsLockupViewModel;
    const id = sv.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId;
    const rawA11y = sv.accessibilityText || '';
    const title = (
      sv.overlayMetadata?.primaryText?.content ||
      rawA11y
        .replace(/,\s*조회수.*$/, '')
        .replace(/ - Shorts 동영상 재생$/, '')
    ).trim();
    if (id && /^[\w-]{11}$/.test(id) && !seen.has(id)) {
      seen.add(id);
      out.push({
        id,
        title: title || `Short ${out.length + 1}`,
        dur: 0,
        publishedText: undefined,
        isShortsHint: true,
      });
    }
    return out;
  }

  if (obj.playlistVideoRenderer) {
    const v = obj.playlistVideoRenderer;
    const id = v.videoId;
    const title = (v.title?.runs?.map((r) => r.text).join('') || '').trim();
    const infoText = (v.videoInfo?.runs?.map((r) => r.text).join('') || '').trim();
    if (id && /^[\w-]{11}$/.test(id) && !seen.has(id)) {
      seen.add(id);
      out.push({
        id,
        title,
        dur: Number(v.lengthSeconds || 0) || 0,
        publishedText:
          /(?:초|분|시간|일|주|개월|년)\s*전|\b(?:second|minute|hour|day|week|month|year)s?\s*ago\b/i.test(
            infoText
          )
            ? infoText
            : undefined,
        isShortsHint: false,
      });
    }
    return out;
  }

  if (obj.videoRenderer) {
    const v = obj.videoRenderer;
    const id = v.videoId;
    const title = (v.title?.runs?.map((r) => r.text).join('') || '').trim();
    const durText = v.lengthText?.simpleText || '';
    const pubText = v.publishedTimeText?.simpleText || '';
    if (id && /^[\w-]{11}$/.test(id) && !seen.has(id)) {
      seen.add(id);
      out.push({
        id,
        title,
        dur: parseDuration(durText),
        publishedText: pubText || undefined,
        isShortsHint: false,
      });
    }
    return out;
  }

  if (Array.isArray(obj)) {
    for (const item of obj) collectVideos(item, out, seen);
  } else {
    for (const key of Object.keys(obj)) collectVideos(obj[key], out, seen);
  }
  return out;
}

async function fetchTextWithRetry(url, retries = 2) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'Accept-Language': 'ko-KR,ko;q=0.9,en;q=0.8',
          'User-Agent': USER_AGENT,
        },
      });
      clearTimeout(timer);
      if (res.status === 404 || res.status === 401 || res.status === 403) {
        return { ok: false, status: res.status, text: '' };
      }
      if (!res.ok) {
        lastError = new Error(`HTTP ${res.status}`);
        continue;
      }
      const text = await res.text();
      return { ok: true, status: res.status, text };
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
      }
    }
  }
  return { ok: false, status: 0, text: '', error: lastError };
}

async function fetchAtomPublishedMap(feedUrl) {
  const res = await fetchTextWithRetry(feedUrl, 1);
  const map = new Map();
  if (!res.ok || !res.text) return map;

  const entryRegex = /<entry>([\s\S]*?)<\/entry>/g;
  let match;
  while ((match = entryRegex.exec(res.text)) !== null) {
    const block = match[1];
    const idMatch = block.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/);
    const pubMatch = block.match(/<published>([^<]+)<\/published>/);
    if (idMatch && pubMatch) {
      const iso = new Date(pubMatch[1].trim());
      if (!Number.isNaN(iso.getTime())) {
        map.set(idMatch[1], iso.toISOString());
      }
    }
  }
  return map;
}

async function fetchPlaylistAtomPublishedMap(playlistId) {
  return fetchAtomPublishedMap(
    `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(playlistId)}`
  );
}

async function fetchChannelAtomPublishedMap(channelId) {
  return fetchAtomPublishedMap(
    `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`
  );
}

async function fetchChannelTabVideos(channelId, tab) {
  const url = `https://www.youtube.com/channel/${encodeURIComponent(channelId)}/${tab}`;
  let html = '';
  let data = null;

  for (let attempt = 0; attempt <= 2; attempt += 1) {
    const res = await fetchTextWithRetry(url, 1);
    if (res.ok && res.text) {
      html = res.text;
      data =
        extractBalancedJson(html, 'ytInitialData = ') ||
        extractBalancedJson(html, 'ytInitialData=');
      if (data) break;
    }
    await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
  }
  if (!data) return [];

  const seen = new Set();
  const out = collectVideos(data, [], seen);
  const apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1];
  let token = findPlaylistContinuation(data);
  let pages = 0;

  while (token && apiKey && pages < 45) {
    pages += 1;
    try {
      const browseRes = await fetch(
        `https://www.youtube.com/youtubei/v1/browse?key=${apiKey}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': USER_AGENT,
          },
          body: JSON.stringify({
            context: {
              client: {
                clientName: 'WEB',
                clientVersion: '2.20241120.01.00',
                hl: 'ko',
                gl: 'KR',
              },
            },
            continuation: token,
          }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        }
      );
      if (!browseRes.ok) break;
      const nextData = await browseRes.json();
      const before = out.length;
      collectVideos(nextData, out, seen);
      token = findPlaylistContinuation(nextData);
      if (out.length === before) break;
    } catch {
      break;
    }
  }
  return out;
}

function findPlaylistContinuation(obj) {
  if (!obj || typeof obj !== 'object') return null;
  if (obj.continuationCommand?.token) return obj.continuationCommand.token;
  if (Array.isArray(obj)) {
    for (const item of obj) {
      const token = findPlaylistContinuation(item);
      if (token) return token;
    }
  } else {
    for (const val of Object.values(obj)) {
      const token = findPlaylistContinuation(val);
      if (token) return token;
    }
  }
  return null;
}

function extractBalancedJson(src, marker) {
  const idx = src.indexOf(marker);
  if (idx < 0) return null;
  const start = src.indexOf('{', idx + marker.length);
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < src.length; i += 1) {
    const ch = src[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(src.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

async function fetchPlaylistVideos(playlistId) {
  const url = `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`;
  let html = '';
  let data = null;

  for (let attempt = 0; attempt <= 3; attempt += 1) {
    const res = await fetchTextWithRetry(url, 1);
    if (res.ok && res.text) {
      html = res.text;
      const m = html.match(/var ytInitialData = (\{.*?\});<\/script>/);
      if (m) {
        try {
          data = JSON.parse(m[1]);
        } catch {
          data = null;
        }
      }
      if (!data) {
        data =
          extractBalancedJson(html, 'ytInitialData = ') ||
          extractBalancedJson(html, 'ytInitialData=');
      }
      if (data) break;
    }
    await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
  }

  if (!data) {
    throw new Error(`ytInitialData missing for playlist ${playlistId}`);
  }

  const seen = new Set();
  const out = collectVideos(data, [], seen);

  const apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1];
  let token = findPlaylistContinuation(data);
  let pages = 0;
  while (token && apiKey && pages < 10) {
    pages += 1;
    try {
      const browseRes = await fetch(`https://www.youtube.com/youtubei/v1/browse?key=${apiKey}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': USER_AGENT,
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: 'WEB',
              clientVersion: '2.20241120.01.00',
              hl: 'ko',
              gl: 'KR',
            },
          },
          continuation: token,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!browseRes.ok) break;
      const nextData = await browseRes.json();
      const before = out.length;
      collectVideos(nextData, out, seen);
      token = findPlaylistContinuation(nextData);
      if (out.length === before) break;
    } catch {
      break;
    }
  }
  return out;
}

async function verifyVideoOEmbed(videoId) {
  const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`;
  const res = await fetchTextWithRetry(oembedUrl, 1);
  if (!res.ok) {
    return { embeddable: false, title: undefined, width: undefined, height: undefined };
  }
  try {
    const json = JSON.parse(res.text);
    return {
      embeddable: true,
      title: typeof json.title === 'string' ? json.title.trim() : undefined,
      width: typeof json.width === 'number' ? json.width : undefined,
      height: typeof json.height === 'number' ? json.height : undefined,
    };
  } catch {
    return { embeddable: false, title: undefined, width: undefined, height: undefined };
  }
}

async function verifyVideoIsShorts(videoId, oembedWidth, oembedHeight) {
  if (
    typeof oembedWidth === 'number' &&
    typeof oembedHeight === 'number' &&
    oembedHeight > oembedWidth
  ) {
    return true;
  }
  const shortsUrl = `https://www.youtube.com/shorts/${encodeURIComponent(videoId)}`;
  try {
    const { stdout } = await execFileAsync(
      'curl',
      ['-s', '-o', '/dev/null', '-w', '%{http_code}', '--max-time', '8', shortsUrl],
      { timeout: 10000 }
    );
    return String(stdout).trim() === '200';
  } catch {
    return false;
  }
}

// /watch scraping removed intentionally to avoid anti-bot CAPTCHA; channel /videos + /shorts + Atom RSS provide upload order.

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

function loadExistingCatalogCache() {
  const byVideoId = new Map();
  if (FORCE_REFRESH || !fs.existsSync(OUTPUT_JSON_PATH)) {
    return byVideoId;
  }
  try {
    const existing = JSON.parse(fs.readFileSync(OUTPUT_JSON_PATH, 'utf8'));
    for (const ep of existing.episodes || []) {
      if (ep.youtubeId && !byVideoId.has(ep.youtubeId)) {
        byVideoId.set(ep.youtubeId, {
          durationSeconds: ep.durationSeconds,
          publishedAt: ep.publishedAt,
          embeddable: ep.embeddable,
          isShort: typeof ep.isShort === 'boolean' ? ep.isShort : undefined,
        });
      }
    }
  } catch {
    // ignore corrupt cache
  }
  return byVideoId;
}

function compilePatterns(patterns) {
  if (!Array.isArray(patterns) || patterns.length === 0) return [];
  return patterns.map((p) => new RegExp(p, 'i'));
}

function matchesFeedFilters(title, feed) {
  const includeRes = compilePatterns(feed.includeTitlePatterns);
  const excludeRes = compilePatterns(feed.excludeTitlePatterns);

  if (includeRes.length > 0 && !includeRes.some((re) => re.test(title))) {
    return false;
  }
  if (excludeRes.some((re) => re.test(title))) {
    return false;
  }
  return true;
}

function classifyEpisode(title, durationSeconds, isTrueShorts, feed) {
  const normalized = title.toLowerCase();
  const isShort = Boolean(isTrueShorts);
  const isSnackClip = Boolean(
    isShort || (durationSeconds > 0 && durationSeconds <= SHORT_MAX_SECONDS)
  );

  let matchedSub;
  const skillSet = new Set();
  let matchedLevel;
  const tags = new Set();

  if (isShort) tags.add('shorts');
  if (feed.language === 'ja') tags.add('japanese');
  if (feed.language === 'de') tags.add('german');

  for (const rule of EPISODE_KEYWORD_RULES) {
    if (
      (feed.language === 'ja' || feed.language === 'de') &&
      EN_ONLY_SUBCATEGORIES.has(rule.subCategory)
    ) {
      continue;
    }
    if (feed.language !== 'ja' && JA_ONLY_SUBCATEGORIES.has(rule.subCategory)) {
      continue;
    }
    const hit = rule.keywords.some((kw) => normalized.includes(kw));
    if (!hit) continue;

    if (!matchedSub) matchedSub = rule.subCategory;
    if (!matchedLevel && rule.suggestedLevel) matchedLevel = rule.suggestedLevel;
    for (const sk of rule.skills) skillSet.add(sk);
    if (rule.tag) tags.add(rule.tag);
  }

  return {
    isShort,
    isSnackClip,
    subCategory: matchedSub ?? feed.subCategory,
    skills: skillSet.size > 0 ? Array.from(skillSet) : feed.skills,
    level: matchedLevel ?? feed.level,
    tags: tags.size > 0 ? Array.from(tags) : undefined,
  };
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
    if (!ep.embeddable) {
      throw new Error(`Episode ${ep.episodeId} must be embeddable`);
    }
    if (ep.sourceType === 'youtube' && !ep.youtubeId) {
      throw new Error(`Episode ${ep.episodeId} missing youtubeId`);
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
  if (fs.existsSync(CHANNEL_FEEDS_JSON_PATH)) {
    const doc = JSON.parse(fs.readFileSync(CHANNEL_FEEDS_JSON_PATH, 'utf8'));
    const channels = Array.isArray(doc?.channels) ? doc.channels : [];
    return channels.flatMap((ch) =>
      (Array.isArray(ch.playlists) ? ch.playlists : []).map((seed) => {
        const sourceKind =
          seed.sourceKind ||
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
                  ? (seed.zipUrl || seed.nexusZipUrl)
                  : sourceKind === 'rss_audio' && seed.rssUrl
                    ? seed.rssUrl
                    : `https://www.youtube.com/playlist?list=${seed.playlistId}`;

        return {
          showId: seed.showId,
          publisherId: ch.publisherId,
          publisherName: ch.publisherName,
          youtubeChannelId: ch.youtubeChannelId,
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
          description: seed.description || '',
          language: seed.language || 'en',
          countryCode: ch.countryCode || 'kr',
          primaryCategory: seed.primaryCategory || 'SPEAKING',
          subCategory: seed.subCategory || 'DAILY_CONVERSATION',
          secondarySubCategories: seed.secondarySubCategories,
          skills: Array.isArray(seed.skills) && seed.skills.length ? seed.skills : ['SPEAKING', 'LISTENING'],
          level: seed.level || 'LV2_BASIC',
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
  }
  return null;
}

async function main() {
  let feeds = loadFeedsFromRegistry();
  if (!feeds) {
    const mod = await import(pathToFileURL(SOURCE_FEEDS_PATH).href);
    feeds = mod.SOURCE_PLAYLIST_FEEDS;
  }
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const cachedByVideoId = loadExistingCatalogCache();

  const youtubeFeeds = feeds.filter((f) => (f.sourceKind || 'youtube') === 'youtube');
  const audioFeeds = feeds.filter((f) => (f.sourceKind || 'youtube') !== 'youtube');

  // 0. 채널별 /videos + /shorts + 채널 Atom RSS로 실제 유튜브 업로드(등록) 순서 & 쇼츠 목록 수집
  const uniqueChannelIds = Array.from(
    new Set(
      youtubeFeeds
        .map((f) => f.youtubeChannelId)
        .filter((id) => Boolean(id) && /^UC[\w-]+$/.test(id))
    )
  );
  const channelVideoMetaMap = new Map();

  await runPool(uniqueChannelIds, 4, async (channelId) => {
    console.log(`Fetching channel ${channelId} (/videos + /shorts + Atom RSS)...`);
    const [tabVideos, tabShorts, channelAtom] = await Promise.all([
      fetchChannelTabVideos(channelId, 'videos'),
      fetchChannelTabVideos(channelId, 'shorts'),
      fetchChannelAtomPublishedMap(channelId),
    ]);

    const combined = [
      ...tabVideos.map((v, idx) => ({ ...v, tab: 'videos', tabIdx: idx })),
      ...tabShorts.map((v, idx) => ({ ...v, tab: 'shorts', tabIdx: idx, isShortsHint: true })),
    ];

    combined.sort((a, b) => {
      const atomA = channelAtom.get(a.id);
      const atomB = channelAtom.get(b.id);
      if (atomA && atomB && atomA !== atomB) return atomA.localeCompare(atomB);
      const isoA = atomA || parseRelativeDateToIso(a.publishedText, nowMs);
      const isoB = atomB || parseRelativeDateToIso(b.publishedText, nowMs);
      if (isoA && isoB && isoA !== isoB) return isoA.localeCompare(isoB);
      if (isoA && !isoB) return -1;
      if (!isoA && isoB) return 1;
      return b.tabIdx - a.tabIdx;
    });

    combined.forEach((item, rankIdx) => {
      const prev = channelVideoMetaMap.get(item.id);
      channelVideoMetaMap.set(item.id, {
        isChannelShort: Boolean(prev?.isChannelShort || item.tab === 'shorts'),
        dur: item.dur > 0 ? item.dur : prev?.dur || 0,
        publishedText: item.publishedText || prev?.publishedText,
        atomPublishedAt: channelAtom.get(item.id) || prev?.atomPublishedAt,
        channelOldestRank: rankIdx + 1,
      });
    });

    console.log(
      `  -> ${tabVideos.length} videos, ${tabShorts.length} shorts, ${channelAtom.size} Atom timestamps`
    );
  });

  // 1. 고유 유튜브 플레이리스트별로 HTML + Atom RSS 수집
  const playlistCache = new Map();
  const uniquePlaylistIds = Array.from(
    new Set(youtubeFeeds.map((f) => f.youtubePlaylistId).filter(Boolean))
  );

  for (const playlistId of uniquePlaylistIds) {
    console.log(`Fetching playlist ${playlistId} (HTML + Atom RSS)...`);
    const [videos, atomPublished] = await Promise.all([
      fetchPlaylistVideos(playlistId),
      fetchPlaylistAtomPublishedMap(playlistId),
    ]);
    if (videos.length === 0) {
      throw new Error(`No videos found for playlist ${playlistId}`);
    }
    playlistCache.set(playlistId, { videos, atomPublished });
    console.log(
      `  -> ${videos.length} playlist items, ${atomPublished.size} Atom timestamps`
    );
  }

  // 2. 피드 필터링으로 실제 포함할 영상 ID 집합 구성
  const matchedVideosByFeed = new Map();
  const neededVideoIds = new Set();

  for (const feed of youtubeFeeds) {
    const { videos } = playlistCache.get(feed.youtubePlaylistId);
    const matched = videos.filter((v) => matchesFeedFilters(v.title, feed));
    matchedVideosByFeed.set(feed.showId, matched);
    for (const v of matched) neededVideoIds.add(v.id);
  }

  // 3. oEmbed 검증 + watch 메타데이터 보강 (동시성 풀)
  const videoIdList = Array.from(neededVideoIds);
  console.log(
    `Verifying oEmbed & metadata for ${videoIdList.length} unique videos...`
  );

  const rawById = new Map();
  for (const { videos, atomPublished } of playlistCache.values()) {
    for (const v of videos) {
      if (!rawById.has(v.id)) {
        rawById.set(v.id, {
          ...v,
          atomPublishedAt: atomPublished.get(v.id),
        });
      }
    }
  }

  const videoMetaMap = new Map();
  await runPool(videoIdList, CONCURRENCY_LIMIT, async (videoId) => {
    const raw = rawById.get(videoId);
    const cached = cachedByVideoId.get(videoId);
    const chMeta = channelVideoMetaMap.get(videoId);

    const oembed = await verifyVideoOEmbed(videoId);
    if (!oembed.embeddable) {
      videoMetaMap.set(videoId, { embeddable: false });
      return;
    }

    let durationSeconds = raw?.dur || chMeta?.dur || 0;
    if (
      durationSeconds <= 0 &&
      cached?.durationSeconds &&
      cached.durationSeconds > 0 &&
      !(raw?.isShortsHint && cached.durationSeconds === 45)
    ) {
      durationSeconds = cached.durationSeconds;
    }

    let publishedAt =
      raw?.atomPublishedAt ||
      chMeta?.atomPublishedAt ||
      cached?.publishedAt ||
      parseRelativeDateToIso(raw?.publishedText || chMeta?.publishedText, nowMs);

    if (durationSeconds <= 0) {
      durationSeconds = raw?.isShortsHint || chMeta?.isChannelShort ? 45 : 180;
    }

    let isTrueShorts = Boolean(raw?.isShortsHint || chMeta?.isChannelShort);
    if (!isTrueShorts) {
      if (!FORCE_REFRESH && cached?.isShort !== undefined) {
        isTrueShorts = cached.isShort;
      } else if (
        typeof oembed.width === 'number' &&
        typeof oembed.height === 'number' &&
        oembed.height > oembed.width
      ) {
        isTrueShorts = true;
      } else if (durationSeconds <= 185) {
        isTrueShorts = await verifyVideoIsShorts(videoId, oembed.width, oembed.height);
      }
    }

    videoMetaMap.set(videoId, {
      embeddable: true,
      title: oembed.title || raw?.title || '',
      durationSeconds,
      publishedAt,
      channelOldestRank: chMeta?.channelOldestRank,
      isShortsHint: isTrueShorts,
    });
  });

  // 3B. 길벗 공개 MP3 & Podcast RSS 피드 수집
  const audioTracksByFeed = new Map();
  if (audioFeeds.length > 0) {
    console.log(`Fetching ${audioFeeds.length} external MP3/RSS audio feeds...`);
    await runPool(audioFeeds, 4, async (feed) => {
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
          const filtered = parsed.tracks.filter((t) => matchesFeedFilters(t.title, feed));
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
        } else if (feed.sourceKind === 'nexus_zip' && (feed.nexusBookId || feed.nexusZipUrl)) {
          if (feed.nexusBookId) {
            const parsed = await fetchNexusbookBookPublicZipAudio(feed.nexusBookId);
            if (parsed.gatedOrEmpty) {
              console.warn(
                `  ! Skipping ${feed.showId} (NX${feed.nexusBookId}): ${parsed.gateReason}`
              );
              return;
            }
            const filtered = parsed.tracks.filter((t) => matchesFeedFilters(t.title, feed));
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
            const filtered = parsed.tracks.filter((t) => matchesFeedFilters(t.title, feed));
            console.log(
              `  -> [Nexus ZIP] ${feed.showId}: ${filtered.length} range tracks`
            );
            audioTracksByFeed.set(feed.showId, {
              coverImageUrl: feed.coverImageUrl || '',
              publishedDate: feed.publishedAt || '',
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
          const filtered = parsed.tracks.filter((t) => matchesFeedFilters(t.title, feed));
          console.log(
            `  -> [Public ZIP] ${feed.showId}: ${filtered.length} range tracks`
          );
          audioTracksByFeed.set(feed.showId, {
            coverImageUrl: feed.coverImageUrl || '',
            publishedDate: feed.publishedAt || '',
            tracks: filtered,
          });
        } else if (feed.sourceKind === 'rss_audio' && feed.rssUrl) {
          const parsed = await fetchRssAudioFeed(feed.rssUrl);
          const filtered = parsed.tracks.filter((t) => matchesFeedFilters(t.title, feed));
          console.log(
            `  -> [RSS] ${feed.showId}: ${filtered.length} MP3 tracks`
          );
          audioTracksByFeed.set(feed.showId, {
            coverImageUrl: feed.coverImageUrl || parsed.coverImageUrl || '',
            tracks: filtered,
          });
        }
      } catch (err) {
        console.warn(`  ! Failed external audio feed ${feed.showId}: ${err?.message || err}`);
      }
    });
  }

  // 4. Publishers, Shows, Episodes 조립 (1분 미만 쇼츠 스낵 쇼 분리 포함)
  const publishersMap = new Map();
  const showsMap = new Map();
  const episodesByShowMap = new Map();
  const seenSnackVideosByShow = new Map();

  function ensurePublisher(feed) {
    if (!publishersMap.has(feed.publisherId)) {
      publishersMap.set(feed.publisherId, {
        publisherId: feed.publisherId,
        name: feed.publisherName,
        youtubeChannelId: feed.youtubeChannelId,
        language: feed.language,
        countryCode: feed.countryCode,
        partnershipStatus: 'curated',
        isActive: true,
      });
    }
  }

  function appendEpisode(targetShowId, episodeDraft) {
    const list = episodesByShowMap.get(targetShowId) || [];
    const orderIndex = list.length + 1;
    list.push({
      episodeId: `ep_${targetShowId}_${String(orderIndex).padStart(3, '0')}`,
      showId: targetShowId,
      orderIndex,
      ...episodeDraft,
    });
    episodesByShowMap.set(targetShowId, list);
  }

  for (const feed of feeds) {
    ensurePublisher(feed);

    if ((feed.sourceKind || 'youtube') !== 'youtube') {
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

      audioData.tracks.forEach((track, idx) => {
        appendEpisode(feed.showId, {
          title: track.title || `${feed.title} #${idx + 1}`,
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
          channelOldestRank: idx + 1,
          lastCheckedAt: nowIso,
        });
      });
      continue;
    }

    const matched = matchedVideosByFeed.get(feed.showId) || [];
    const embeddableEntries = matched
      .map((v) => ({ id: v.id, meta: videoMetaMap.get(v.id), fallbackTitle: v.title }))
      .filter((item) => item.meta?.embeddable);

    if (embeddableEntries.length === 0) {
      console.warn(`  ! Skipping ${feed.showId}: 0 embeddable episodes`);
      continue;
    }

    const regularEntries = [];
    const shortEntries = [];

    for (const entry of embeddableEntries) {
      const title = entry.meta.title || entry.fallbackTitle;
      const classification = classifyEpisode(
        title,
        entry.meta.durationSeconds,
        entry.meta.isShortsHint,
        feed
      );
      const enriched = { ...entry, title, classification };
      if (classification.isSnackClip && feed.snackShowId && feed.showType !== 'snack') {
        shortEntries.push(enriched);
      } else {
        regularEntries.push(enriched);
      }
    }

    if (regularEntries.length > 0) {
      showsMap.set(feed.showId, {
        showId: feed.showId,
        publisherId: feed.publisherId,
        title: feed.title,
        description: feed.description,
        coverImageUrl: `https://i.ytimg.com/vi/${regularEntries[0].id}/hqdefault.jpg`,
        showType: feed.showType ?? 'course',
        primaryCategory: feed.primaryCategory,
        subCategory: feed.subCategory,
        secondarySubCategories: feed.secondarySubCategories,
        skills: feed.skills,
        level: feed.level,
        language: feed.language,
        countryCode: feed.countryCode,
        youtubePlaylistId: feed.youtubePlaylistId,
        episodeCount: 0,
        updatedAt: nowIso,
      });

      for (const item of regularEntries) {
        appendEpisode(feed.showId, {
          title: item.title || `${feed.title}`,
          durationSeconds: item.meta.durationSeconds,
          sourceType: 'youtube',
          youtubeId: item.id,
          thumbUrl: `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`,
          embeddable: true,
          isShort: item.classification.isShort,
          subCategory: item.classification.subCategory,
          skills: item.classification.skills,
          level: item.classification.level,
          tags: item.classification.tags,
          wpm: feed.defaultWpm,
          publishedAt: item.meta.publishedAt,
          channelOldestRank: item.meta.channelOldestRank,
          lastCheckedAt: nowIso,
        });
      }
    }

    if (shortEntries.length > 0 && feed.snackShowId) {
      if (!showsMap.has(feed.snackShowId)) {
        showsMap.set(feed.snackShowId, {
          showId: feed.snackShowId,
          publisherId: feed.publisherId,
          title: feed.snackShowTitle || `${feed.title} 쇼츠`,
          description: feed.snackShowDescription || feed.description,
          coverImageUrl: `https://i.ytimg.com/vi/${shortEntries[0].id}/hqdefault.jpg`,
          showType: 'snack',
          primaryCategory: feed.primaryCategory,
          subCategory: feed.subCategory,
          secondarySubCategories: feed.secondarySubCategories,
          skills: feed.skills,
          level: feed.level,
          language: feed.language,
          countryCode: feed.countryCode,
          youtubePlaylistId: feed.youtubePlaylistId,
          episodeCount: 0,
          updatedAt: nowIso,
        });
      }

      if (!seenSnackVideosByShow.has(feed.snackShowId)) {
        seenSnackVideosByShow.set(feed.snackShowId, new Set());
      }
      const seenSet = seenSnackVideosByShow.get(feed.snackShowId);

      for (const item of shortEntries) {
        if (seenSet.has(item.id)) continue;
        seenSet.add(item.id);
        appendEpisode(feed.snackShowId, {
          title: item.title || `${feed.snackShowTitle || feed.title}`,
          durationSeconds: item.meta.durationSeconds,
          sourceType: 'youtube',
          youtubeId: item.id,
          thumbUrl: `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`,
          embeddable: true,
          isShort: item.classification.isShort,
          subCategory: item.classification.subCategory,
          skills: item.classification.skills,
          level: item.classification.level,
          tags: item.classification.tags,
          wpm: feed.defaultWpm,
          publishedAt: item.meta.publishedAt,
          channelOldestRank: item.meta.channelOldestRank,
          lastCheckedAt: nowIso,
        });
      }
    }
  }

  // Assign uploadOrder (1 = oldest YouTube upload -> N = newest) per show
  for (const showEps of episodesByShowMap.values()) {
    const uploadSorted = [...showEps].sort((a, b) => {
      if (
        typeof a.channelOldestRank === 'number' &&
        typeof b.channelOldestRank === 'number' &&
        a.channelOldestRank !== b.channelOldestRank
      ) {
        return a.channelOldestRank - b.channelOldestRank;
      }
      const tsA = a.publishedAt ? Date.parse(a.publishedAt) : NaN;
      const tsB = b.publishedAt ? Date.parse(b.publishedAt) : NaN;
      if (Number.isFinite(tsA) && Number.isFinite(tsB) && tsA !== tsB) {
        return tsA - tsB;
      }
      if (Number.isFinite(tsA) && !Number.isFinite(tsB)) return -1;
      if (!Number.isFinite(tsA) && Number.isFinite(tsB)) return 1;
      return a.orderIndex - b.orderIndex;
    });
    const orderByEpId = new Map();
    uploadSorted.forEach((ep, idx) => orderByEpId.set(ep.episodeId, idx + 1));
    for (const ep of showEps) {
      ep.uploadOrder = orderByEpId.get(ep.episodeId);
      delete ep.channelOldestRank;
    }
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
