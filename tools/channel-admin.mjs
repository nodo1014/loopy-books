#!/usr/bin/env node
/**
 * Loopy Books - 유튜브 주소록(채널 · 재생목록) 내부 관리 툴
 *
 * 사용법:
 *   npm run admin:feeds
 *   PORT=4173 HOST=0.0.0.0 node tools/channel-admin.mjs
 *
 * 기능:
 * - `src/data/channelFeeds.json` 직접 조회·추가·수정·삭제·순서 변경
 * - YouTube 채널 핸들(@채널명) / URL / 재생목록 URL 자동 스캔 및 미등록 재생목록 일괄 추가
 * - `npm run sync:catalog` (`scripts/sync-source-feeds.mjs`) 원클릭 실행 및 결과 확인
 * - `npm run web:build` 원클릭 실행
 */
import { Buffer } from 'node:buffer';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const CHANNEL_FEEDS_PATH = path.join(ROOT_DIR, 'src/data/channelFeeds.json');
const CATALOG_JSON_PATH = path.join(ROOT_DIR, 'src/data/curatedCatalog.json');
const SYNC_SCRIPT_PATH = path.join(ROOT_DIR, 'scripts/sync-source-feeds.mjs');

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

let activeTask = null;

function readChannelFeedsDoc() {
  const raw = fs.readFileSync(CHANNEL_FEEDS_PATH, 'utf8');
  return JSON.parse(raw);
}

function writeChannelFeedsDoc(channels) {
  const doc = {
    version: 1,
    updatedAt: new Date().toISOString(),
    channels,
  };
  const tmpPath = `${CHANNEL_FEEDS_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(doc, null, 2) + '\n');
  fs.renameSync(tmpPath, CHANNEL_FEEDS_PATH);
  return doc;
}

function readCatalogSummary() {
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

async function fetchText(url, extraHeaders = {}) {
  const args = [
    '-fsSL',
    '--max-time',
    '20',
    '-A',
    USER_AGENT,
    '-H',
    'Accept-Language: ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7',
  ];
  for (const [k, v] of Object.entries(extraHeaders)) {
    args.push('-H', `${k}: ${v}`);
  }
  args.push(url);
  const { stdout } = await execFileAsync('curl', args, { maxBuffer: 25 * 1024 * 1024 });
  return stdout;
}

async function postJson(url, body) {
  const { stdout } = await execFileAsync(
    'curl',
    [
      '-fsSL',
      '--max-time',
      '20',
      '-A',
      USER_AGENT,
      '-H',
      'Content-Type: application/json',
      '-X',
      'POST',
      '--data-raw',
      JSON.stringify(body),
      url,
    ],
    { maxBuffer: 25 * 1024 * 1024 }
  );
  return JSON.parse(stdout);
}

function extractBalancedJson(html, marker) {
  const idx = html.indexOf(marker);
  if (idx === -1) return null;
  const start = html.indexOf('{', idx + marker.length - 1);
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < html.length; i += 1) {
    const ch = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
    } else if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function parseVideoCountText(text) {
  const match = String(text || '').replace(/,/g, '').match(/(\d+)/);
  return match ? Number(match[1]) : 0;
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

function collectChannelPlaylistCards(obj, out = [], seen = new Set()) {
  if (!obj || typeof obj !== 'object') return out;
  if (obj.lockupViewModel && obj.lockupViewModel.contentType === 'LOCKUP_CONTENT_TYPE_PLAYLIST') {
    const lv = obj.lockupViewModel;
    const playlistId = lv.contentId;
    const title = lv.metadata?.lockupMetadataViewModel?.title?.content || '';
    let countText = '';
    const overlays = lv.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel?.overlays || [];
    for (const ov of overlays) {
      const badges = ov?.thumbnailOverlayBadgeViewModel?.thumbnailBadges || [];
      for (const b of badges) {
        if (b?.thumbnailBadgeViewModel?.text) {
          countText = b.thumbnailBadgeViewModel.text;
        }
      }
    }
    if (playlistId && !seen.has(playlistId)) {
      seen.add(playlistId);
      out.push({
        playlistId,
        title: title.trim(),
        videoCount: parseVideoCountText(countText),
      });
    }
    return out;
  }
  if (obj.gridPlaylistRenderer) {
    const gp = obj.gridPlaylistRenderer;
    const playlistId = gp.playlistId;
    const title = gp.title?.runs?.map((r) => r.text).join('') || gp.title?.simpleText || '';
    const countText = gp.videoCountText?.runs?.map((r) => r.text).join('') || '';
    if (playlistId && !seen.has(playlistId)) {
      seen.add(playlistId);
      out.push({
        playlistId,
        title: title.trim(),
        videoCount: parseVideoCountText(countText),
      });
    }
    return out;
  }
  for (const val of Object.values(obj)) {
    collectChannelPlaylistCards(val, out, seen);
  }
  return out;
}

function findContinuationToken(obj) {
  if (!obj || typeof obj !== 'object') return null;
  if (obj.continuationEndpoint?.continuationCommand?.token) {
    return obj.continuationEndpoint.continuationCommand.token;
  }
  for (const val of Object.values(obj)) {
    const found = findContinuationToken(val);
    if (found) return found;
  }
  return null;
}

function collectPlaylistVideoTitles(obj, out = [], seen = new Set()) {
  if (!obj || typeof obj !== 'object') return out;
  if (obj.playlistVideoRenderer) {
    const r = obj.playlistVideoRenderer;
    const id = r.videoId;
    const title = r.title?.runs?.map((x) => x.text).join('') || '';
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push({ id, title: title.trim() });
    }
    return out;
  }
  if (obj.lockupViewModel) {
    const lv = obj.lockupViewModel;
    const id = lv.contentId;
    const title = lv.metadata?.lockupMetadataViewModel?.title?.content || '';
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push({ id, title: title.trim() });
    }
    return out;
  }
  for (const val of Object.values(obj)) {
    collectPlaylistVideoTitles(val, out, seen);
  }
  return out;
}

async function inspectPlaylistById(playlistId) {
  const url = `https://www.youtube.com/playlist?list=${playlistId}`;
  const [html, rss] = await Promise.all([
    fetchText(url),
    fetchText(`https://www.youtube.com/feeds/videos.xml?playlist_id=${playlistId}`).catch(() => ''),
  ]);
  const initialData = extractBalancedJson(html, 'var ytInitialData = ');
  const metaTitle =
    initialData?.metadata?.playlistMetadataRenderer?.title ||
    (rss.match(/<title>([^<]+)<\/title>/) || [])[1] ||
    playlistId;
  const channelId =
    (rss.match(/<yt:channelId>([^<]+)<\/yt:channelId>/) || [])[1] ||
    (html.match(/"channelId":"(UC[\w-]+)"/) || [])[1] ||
    '';
  const channelName =
    (rss.match(/<author>\s*<name>([^<]+)<\/name>/) || [])[1] ||
    initialData?.header?.playlistHeaderRenderer?.ownerText?.runs?.[0]?.text ||
    '';
  const numVideosText =
    initialData?.header?.playlistHeaderRenderer?.numVideosText?.runs?.map((r) => r.text).join('') || '';

  const videos = collectPlaylistVideoTitles(initialData);
  const sampleTitles = videos.slice(0, 6).map((v) => v.title);
  const suggestion = inferPlaylistSuggestion(metaTitle, sampleTitles);

  return {
    kind: 'playlist',
    channel: {
      youtubeChannelId: channelId,
      publisherName: channelName || 'YouTube Channel',
      suggestedPublisherId: makeSlugId('pub', channelName || channelId),
    },
    playlists: [
      {
        playlistId,
        title: metaTitle.trim(),
        videoCount: parseVideoCountText(numVideosText) || videos.length,
        sampleTitles,
        suggestedShowId: makeSlugId('show', playlistId.slice(-10)),
        ...suggestion,
      },
    ],
  };
}

async function inspectChannelByInput(rawInput) {
  let targetUrl = rawInput.trim();
  if (/^@/.test(targetUrl)) {
    targetUrl = `https://www.youtube.com/${targetUrl}/playlists`;
  } else if (/^UC[\w-]{20,}$/.test(targetUrl)) {
    targetUrl = `https://www.youtube.com/channel/${targetUrl}/playlists`;
  } else if (!/^https?:\/\//i.test(targetUrl)) {
    targetUrl = `https://www.youtube.com/@${targetUrl}/playlists`;
  } else {
    targetUrl = targetUrl.replace(/\/?(?:featured|videos|shorts|streams|community|about)?\/?$/, '') + '/playlists';
    targetUrl = targetUrl.replace(/\/playlists\/playlists$/, '/playlists');
  }

  const html = await fetchText(targetUrl);
  const initialData = extractBalancedJson(html, 'var ytInitialData = ');
  if (!initialData) {
    throw new Error('유튜브 채널 페이지를 해석하지 못했습니다. URL 또는 핸들을 확인해 주세요.');
  }

  const apiKey = (html.match(/"INNERTUBE_API_KEY":"([^"]+)"/) || [])[1];
  const channelId =
    initialData?.metadata?.channelMetadataRenderer?.externalId ||
    (html.match(/"channelId":"(UC[\w-]+)"/) || [])[1] ||
    '';
  const channelName =
    initialData?.metadata?.channelMetadataRenderer?.title ||
    initialData?.header?.pageHeaderRenderer?.pageTitle ||
    initialData?.header?.c4TabbedHeaderRenderer?.title ||
    '';

  if (!channelId) {
    throw new Error('채널 ID(UC...)를 찾을 수 없습니다.');
  }

  const playlists = [];
  const seen = new Set();
  collectChannelPlaylistCards(initialData, playlists, seen);

  let continuation = findContinuationToken(initialData);
  let pages = 0;
  while (continuation && apiKey && pages < 12) {
    pages += 1;
    const nextJson = await postJson(
      `https://www.youtube.com/youtubei/v1/browse?key=${apiKey}`,
      {
        context: {
          client: {
            clientName: 'WEB',
            clientVersion: '2.20250101.00.00',
            hl: 'ko',
            gl: 'KR',
          },
        },
        continuation,
      }
    ).catch(() => null);
    if (!nextJson) break;
    const before = playlists.length;
    collectChannelPlaylistCards(nextJson, playlists, seen);
    continuation = playlists.length > before ? findContinuationToken(nextJson) : null;
  }

  const enriched = playlists.map((pl) => ({
    ...pl,
    sampleTitles: [],
    suggestedShowId: makeSlugId('show', pl.playlistId.slice(-10)),
    ...inferPlaylistSuggestion(pl.title),
  }));

  return {
    kind: 'channel',
    channel: {
      youtubeChannelId: channelId,
      publisherName: channelName || channelId,
      suggestedPublisherId: makeSlugId('pub', channelName || channelId),
    },
    playlists: enriched,
  };
}

async function inspectYoutubeInput(rawInput) {
  const input = String(rawInput || '').trim();
  if (!input) throw new Error('유튜브 URL, @핸들 또는 재생목록 ID를 입력해 주세요.');

  const listMatch = input.match(/[?&]list=([a-zA-Z0-9_-]+)/);
  if (listMatch) {
    return inspectPlaylistById(listMatch[1]);
  }
  if (/^PL[a-zA-Z0-9_-]{8,}$/.test(input)) {
    return inspectPlaylistById(input);
  }
  return inspectChannelByInput(input);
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

      const entry = {
        showId,
        playlistId,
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

function runSubprocess(label, cmd, args) {
  if (activeTask) {
    throw new Error(`이미 '${activeTask}' 작업이 실행 중입니다.`);
  }
  activeTask = label;
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd: ROOT_DIR,
      env: process.env,
    });
    let output = '';
    child.stdout.on('data', (d) => {
      output += d.toString();
    });
    child.stderr.on('data', (d) => {
      output += d.toString();
    });
    child.on('close', (code) => {
      activeTask = null;
      resolve({ code: code ?? 1, output });
    });
    child.on('error', (err) => {
      activeTask = null;
      resolve({ code: 1, output: `${output}\n${err.message}` });
    });
  });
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
  <title>Loopy Books — 채널 · 재생목록 주소록 관리</title>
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
      <h1>Loopy Books 채널 · 재생목록 주소록 관리</h1>
      <div class="meta" id="headerMeta">로딩 중...</div>
    </div>
    <div class="toolbar">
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
        <div style="font-size:12px;color:var(--muted);margin-bottom:6px">채널(@핸들/URL) 또는 재생목록 URL 스캔</div>
        <div class="row">
          <input id="inspectInput" class="grow" placeholder="예: @ilmutta 또는 playlist?list=..." />
          <button id="inspectBtn" class="primary">조회</button>
        </div>
      </div>
      <div id="channelList" style="display:flex;flex-direction:column;gap:8px"></div>
    </aside>

    <main id="mainPane">
      <div class="panel">좌측에서 채널을 선택하거나 위 입력창에 유튜브 URL / @핸들을 입력해 조회하세요.</div>
    </main>
  </div>

  <div class="modal-backdrop" id="scanModal">
    <div class="modal-card">
      <div class="modal-head">
        <span id="scanModalTitle">유튜브 조회 결과</span>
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
        <button onclick="closeModal('logModal')">닫기</button>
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

    async function loadState() {
      const res = await fetch('/api/state');
      const data = await res.json();
      state.channels = data.channelFeeds?.channels || [];
      state.catalogStats = data.catalogStats || { showsById: {} };
      if (state.activeIdx >= state.channels.length) state.activeIdx = 0;
      setDirty(false);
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
        mainEl.innerHTML = '<div class="panel">등록된 채널이 없습니다. 왼쪽에서 유튜브 URL이나 @핸들을 조회해 추가해 주세요.</div>';
        return;
      }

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
        const epBadge = cat ? '<span class="badge">' + cat.episodeCount + '편' + (cat.shortsCount ? ' (Shorts ' + cat.shortsCount + ')' : '') + '</span>' : '<span class="badge">미동기화</span>';
        const makeOpts = (opts, cur) => opts.map(([val, lbl]) => '<option value="' + val + '"' + (val === cur ? ' selected' : '') + '>' + esc(lbl) + '</option>').join('');
        return '<tr>' +
          '<td style="width:44px;color:var(--muted)">' + (pIdx + 1) + '</td>' +
          '<td style="min-width:290px">' +
            '<input class="pl-title-input" data-pidx="' + pIdx + '" data-field="title" value="' + esc(pl.title) + '" />' +
            '<input class="pl-desc-input" data-pidx="' + pIdx + '" data-field="description" value="' + esc(pl.description || '') + '" placeholder="설명 입력" />' +
            '<div class="pl-id-row">' +
              epBadge +
              '<span>showId: <code>' + esc(pl.showId) + '</code></span>' +
              '<a href="https://www.youtube.com/playlist?list=' + esc(pl.playlistId) + '" target="_blank" rel="noreferrer">' + esc(pl.playlistId) + ' ↗</a>' +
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

      mainEl.innerHTML =
        '<div class="panel">' +
          '<div class="row" style="justify-content:space-between;margin-bottom:10px">' +
            '<div class="row">' +
              '<input id="channelNameInput" value="' + esc(ch.publisherName) + '" style="font-size:16px;font-weight:700;min-width:260px" />' +
              '<span class="badge">' + esc(ch.publisherId) + '</span>' +
              '<a style="font-size:12px;color:var(--accent)" href="https://www.youtube.com/channel/' + esc(ch.youtubeChannelId) + '/playlists" target="_blank" rel="noreferrer">' + esc(ch.youtubeChannelId) + ' ↗</a>' +
            '</div>' +
            '<div class="row">' +
              '<button id="scanChBtn" class="primary">신규 재생목록 스캔</button>' +
              '<button id="delChBtn" class="danger">채널 삭제</button>' +
            '</div>' +
          '</div>' +
          '<div class="row" style="margin-bottom:8px">' +
            '<input id="quickPlInput" class="grow" placeholder="이 채널에 재생목록 URL 또는 ID (PL...) 바로 추가" />' +
            '<button id="quickPlBtn">재생목록 조회·추가</button>' +
          '</div>' +
          '<div class="row">' +
            '<input id="plFilterInput" class="grow" value="' + esc(state.searchQuery) + '" placeholder="기존 재생목록 검색 (제목 / showId / playlistId)" />' +
            '<select id="plLangFilter">' +
              '<option value="all"' + (langF === 'all' ? ' selected' : '') + '>모든 언어 (' + (ch.playlists || []).length + ')</option>' +
              LANG_OPTIONS.map(([val, lbl]) => '<option value="' + val + '"' + (langF === val ? ' selected' : '') + '>' + esc(lbl) + '</option>').join('') +
            '</select>' +
            '<span class="badge">표시 중: ' + filteredPlaylists.length + ' / ' + (ch.playlists || []).length + '개</span>' +
          '</div>' +
        '</div>' +
        '<div class="panel" style="padding:0;overflow-x:auto">' +
          '<table>' +
            '<thead><tr><th>#</th><th>제목 / 설명 / ID</th><th>언어</th><th>주제 카테고리</th><th>난이도</th><th>형식</th><th>관리</th></tr></thead>' +
            '<tbody id="playlistTbody">' + (rowsHtml || '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:24px">재생목록이 없습니다.</td></tr>') + '</tbody>' +
          '</table>' +
        '</div>';

      document.getElementById('channelNameInput').onchange = (e) => {
        state.channels[state.activeIdx].publisherName = e.target.value.trim();
        setDirty(true);
        render();
      };
      document.getElementById('scanChBtn').onclick = () => window.scanChannelForNew();
      document.getElementById('delChBtn').onclick = () => window.deleteChannel();
      document.getElementById('quickPlBtn').onclick = () => window.quickAddPlaylist();
      document.getElementById('plFilterInput').oninput = (e) => {
        const pos = e.target.selectionStart;
        state.searchQuery = e.target.value;
        render();
        const nextInput = document.getElementById('plFilterInput');
        if (nextInput) {
          nextInput.focus();
          if (typeof pos === 'number') nextInput.setSelectionRange(pos, pos);
        }
      };
      document.getElementById('plLangFilter').onchange = (e) => {
        state.langFilter = e.target.value;
        render();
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
      const res = await fetch('/api/youtube/inspect', {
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
        await runInspect(ch.youtubeChannelId);
      } catch (e) {
        alert(e.message);
      }
    };
    window.quickAddPlaylist = async () => {
      const val = document.getElementById('quickPlInput').value.trim();
      if (!val) return;
      try {
        await runInspect(val);
      } catch (e) {
        alert(e.message);
      }
    };

    function showInspectModal(result) {
      const existingIds = new Set(state.channels.flatMap((c) => (c.playlists || []).map((p) => p.playlistId)));
      const matchedChIdx = state.channels.findIndex((c) => c.youtubeChannelId === result.channel.youtubeChannelId);
      document.getElementById('scanModalTitle').textContent =
        result.channel.publisherName + ' (' + result.playlists.length + '개 재생목록)';

      const body = document.getElementById('scanModalBody');
      body.innerHTML = '';
      const headerInfo = document.createElement('div');
      headerInfo.className = 'row';
      headerInfo.innerHTML =
        '<span class="badge">' + (matchedChIdx >= 0 ? '기존 등록 채널에 병합' : '신규 채널 생성: ' + esc(result.channel.publisherName)) + '</span>' +
        '<span class="badge">' + esc(result.channel.youtubeChannelId || '채널 ID 미상') + '</span>';
      body.appendChild(headerInfo);

      const checkboxes = [];
      result.playlists.forEach((pl, i) => {
        const already = existingIds.has(pl.playlistId);
        const row = document.createElement('label');
        row.className = 'scan-row';
        row.innerHTML =
          '<input type="checkbox" ' + (already ? 'disabled' : 'checked') + ' data-idx="' + i + '" />' +
          '<div style="flex:1">' +
            '<div style="font-weight:600">' + esc(pl.title) + (already ? ' <span class="badge">이미 등록됨</span>' : '') + '</div>' +
            '<div style="font-size:12px;color:var(--muted)">' + esc(pl.playlistId) + ' · ' + (pl.videoCount || '?') + '편 · 추천: ' + esc(pl.language) + ' / ' + esc(pl.subCategory) + ' / ' + esc(pl.showType) + '</div>' +
          '</div>';
        checkboxes.push({ cb: row.querySelector('input'), pl });
        body.appendChild(row);
      });

      const foot = document.getElementById('scanModalFoot');
      foot.innerHTML = '';
      const cancelBtn = document.createElement('button');
      cancelBtn.textContent = '취소';
      cancelBtn.onclick = () => closeModal('scanModal');
      const addBtn = document.createElement('button');
      addBtn.className = 'primary';
      addBtn.textContent = '선택 항목 추가';
      addBtn.onclick = () => {
        const selected = checkboxes.filter((x) => x.cb.checked).map((x) => x.pl);
        if (!selected.length) return closeModal('scanModal');
        let targetIdx = matchedChIdx;
        if (targetIdx < 0) {
          state.channels.push({
            publisherId: result.channel.suggestedPublisherId,
            publisherName: result.channel.publisherName,
            youtubeChannelId: result.channel.youtubeChannelId,
            countryCode: 'kr',
            playlists: [],
          });
          targetIdx = state.channels.length - 1;
        }
        const ch = state.channels[targetIdx];
        const chPrefix = ch.publisherId.replace(/^pub_/, '');
        const usedShowIds = new Set(state.channels.flatMap((c) => c.playlists.map((p) => p.showId)));
        for (const item of selected) {
          let showId = 'show_' + chPrefix + '_' + item.playlistId.slice(-8).toLowerCase().replace(/[^a-z0-9]/g, '_');
          let n = 1;
          while (usedShowIds.has(showId)) {
            n += 1;
            showId = 'show_' + chPrefix + '_' + item.playlistId.slice(-6).toLowerCase() + '_' + n;
          }
          usedShowIds.add(showId);
          ch.playlists.push({
            showId,
            playlistId: item.playlistId,
            title: item.title,
            description: item.title + ' 시리즈',
            language: item.language,
            primaryCategory: item.primaryCategory,
            subCategory: item.subCategory,
            skills: item.skills,
            level: item.level,
            defaultWpm: item.language === 'ja' ? 115 : 120,
            showType: item.showType,
          });
        }
        state.activeIdx = targetIdx;
        setDirty(true);
        closeModal('scanModal');
        render();
      };
      foot.appendChild(cancelBtn);
      foot.appendChild(addBtn);
      openModal('scanModal');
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

    document.getElementById('syncBtn').onclick = async () => {
      if (state.dirty) {
        if (!confirm('저장되지 않은 변경사항이 있습니다. 먼저 저장 후 카탈로그 동기화를 실행할까요?')) return;
        await saveFeeds();
      }
      document.getElementById('logModalTitle').textContent = '카탈로그 동기화 실행 중 (10~40초 소요)...';
      document.getElementById('logModalBody').textContent = 'sync-source-feeds.mjs 실행 중...';
      openModal('logModal');
      const res = await fetch('/api/sync', { method: 'POST' });
      const data = await res.json();
      document.getElementById('logModalTitle').textContent = data.code === 0 ? '카탈로그 동기화 완료' : '동기화 오류';
      document.getElementById('logModalBody').textContent = data.output || data.error || '';
      await loadState();
    };

    document.getElementById('gitPushBtn').onclick = async () => {
      if (state.dirty) {
        if (!confirm('저장되지 않은 변경사항이 있습니다. 먼저 저장 후 GitHub에 푸시할까요?')) return;
        await saveFeeds();
      }
      document.getElementById('logModalTitle').textContent = 'GitHub 커밋 및 푸시 중...';
      document.getElementById('logModalBody').textContent = 'src/data/channelFeeds.json 및 curatedCatalog.json 푸시 중...';
      openModal('logModal');
      const res = await fetch('/api/git-push', { method: 'POST' });
      const data = await res.json();
      document.getElementById('logModalTitle').textContent = data.code === 0 ? 'GitHub 푸시 완료' : 'Git 푸시 오류';
      document.getElementById('logModalBody').textContent = data.output || data.error || '';
    };

    document.getElementById('buildBtn').onclick = async () => {
      document.getElementById('logModalTitle').textContent = '웹 번들 빌드 중...';
      document.getElementById('logModalBody').textContent = 'npm run web:build 실행 중...';
      openModal('logModal');
      const res = await fetch('/api/web-build', { method: 'POST' });
      const data = await res.json();
      document.getElementById('logModalTitle').textContent = data.code === 0 ? '웹 빌드 완료' : '빌드 오류';
      document.getElementById('logModalBody').textContent = data.output || data.error || '';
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
      });
      return;
    }

    if (req.method === 'PUT' && urlPath === '/api/feeds') {
      const body = await readRequestJson(req);
      const normalized = validateAndNormalizeChannels(body.channels);
      const saved = writeChannelFeedsDoc(normalized);
      sendJson(res, 200, { ok: true, channelFeeds: saved });
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/youtube/inspect') {
      const body = await readRequestJson(req);
      const result = await inspectYoutubeInput(body.input);
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/sync') {
      const result = await runSubprocess('카탈로그 동기화', 'node', [SYNC_SCRIPT_PATH]);
      sendJson(res, result.code === 0 ? 200 : 500, {
        ...result,
        catalogStats: readCatalogSummary(),
      });
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/git-push') {
      const result = await runSubprocess('GitHub 푸시', 'bash', [
        '-lc',
        'git add src/data/channelFeeds.json src/data/curatedCatalog.json && (git diff --cached --quiet && echo "커밋할 변경사항이 없습니다." || (git commit -m "chore(feeds): update channel directory" && git push))',
      ]);
      sendJson(res, result.code === 0 ? 200 : 500, result);
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/web-build') {
      const result = await runSubprocess('웹 빌드', 'npm', ['run', 'web:build']);
      sendJson(res, result.code === 0 ? 200 : 500, result);
      return;
    }

    sendJson(res, 404, { error: 'Not Found' });
  } catch (error) {
    sendJson(res, 400, { error: error?.message || '요청 처리 중 오류가 발생했습니다.' });
  }
});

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
  console.log(`\nLoopy Books 채널 주소록 관리 툴 실행됨:`);
  console.log(`  - Local : http://localhost:${PORT}`);
  for (const ip of ips) {
    console.log(`  - LAN   : http://${ip}:${PORT}`);
  }
  console.log(`  - 대상 파일: ${CHANNEL_FEEDS_PATH}\n`);
});
