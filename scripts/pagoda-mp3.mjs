/**
 * Pagoda Books (파고다북스) free-MP3 support.
 *
 * Verified against the live site (2026-12-23):
 *   1. List JSON:
 *      GET https://www.pagodabook.com/pc/download/download_list
 *          ?nowPage={p}&kind_code={kind}&kind_code_list=&searchKeyword={enc}
 *      → `[books[], meta]` (6 books per page). A book has MP3 when ZIP_CNT > 0.
 *   2. File list JSON:
 *      GET https://www.pagodabook.com/pc/download/download_layer
 *          ?nowPage={p}&book_seq={seq}&type=mp3&file_seq=
 *      → `[files[], meta]` (4 files per page, walk meta.totalPage).
 *   3. Per-file audio:
 *      - plain mp3 filename:
 *        https://www.pagodabook.com/resources/pupload/book_mp3/{encodeURIComponent(FILENAME)}
 *      - zip path (e.g. `7129/GANANOTE_mp3.zip`):
 *        https://pds.pagodatalkool.com/pagodabook/book_mp3/{segments encoded, / kept}
 *        Parsed via HTTP Range central directory into `#zip=offset:..` track URIs.
 *   4. Cover image:
 *      https://www.pagodabook.com/resources/pupload/book/{BOOK_SEQ}/{BOOK_IMAGE_C}
 *   5. No login or Referer is required for the public MP3/files endpoints.
 */

import {
  decodeHtmlEntities,
  fetchPublicText,
  htmlFragmentToPlainText,
  normalizePublicUrl,
  parseZipCentralDirectoryOverHttp,
  stripHtmlTags,
} from './source-parsers.mjs';

const PAGODA_HTTP_BASE = 'https://www.pagodabook.com';
const PAGODA_MP3_BASE = `${PAGODA_HTTP_BASE}/resources/pupload/book_mp3`;
const PAGODA_ZIP_BASE = 'https://pds.pagodatalkool.com/pagodabook/book_mp3';
const PAGODA_BOOK_PAGE_BASE = `${PAGODA_HTTP_BASE}/pc/book/view`;

export const PAGODA_KIND_LABELS = {
  '001000': '영어',
  '002000': '일본어',
  '003000': '중국어',
  '006000': '제2외국어',
  '004000': '초중고',
  '008000': '단행본',
  '009000': '대학교재',
  '007000': '교과서',
};

const VALID_KIND_CODES = new Set(Object.keys(PAGODA_KIND_LABELS));

function normalizeKindCode(raw = '') {
  const value = String(raw || '').trim();
  if (!value) return '001000';
  if (VALID_KIND_CODES.has(value)) return value;
  if (/^\d{3}\d{3}$/.test(value)) {
    const parent = `${value.slice(0, 3)}000`;
    if (VALID_KIND_CODES.has(parent)) return parent;
  }
  return value;
}

function normalizePagodaKindLabel(kindCode = '') {
  const raw = String(kindCode || '').trim();
  if (!raw) return '';
  if (PAGODA_KIND_LABELS[raw]) return PAGODA_KIND_LABELS[raw];
  const parent = `${raw.slice(0, 3)}000`;
  return PAGODA_KIND_LABELS[parent] || '';
}

function normalizePagodaDate(raw = '') {
  const value = String(raw || '').trim();
  if (!value) return '';
  const match = value.match(/(\d{4})\s*[-./년]\s*(\d{1,2})(?:\s*[-./월]\s*(\d{1,2})\s*일?)?/);
  if (!match) return '';
  const year = match[1];
  const month = String(Number(match[2])).padStart(2, '0');
  const day = match[3] ? String(Number(match[3])).padStart(2, '0') : '01';
  return `${year}-${month}-${day}`;
}

function toPositiveInt(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

function normalizePagodaBookSeq(raw = '') {
  return String(raw || '').replace(/^PG/i, '').trim();
}

/**
 * Recognize a Pagoda Books list URL, book view URL, `PG<seq>`, or `book_seq=<seq>`.
 */
export function parsePagodaInput(rawInput) {
  const input = String(rawInput || '').trim();
  if (!input) return null;

  const barePg = input.match(/^PG(\d{2,})$/i);
  if (barePg) {
    return { mode: 'pagoda_book', bookSeq: barePg[1] };
  }

  const bareQuery = input.match(/^[?&]?book_seq=(\d{2,})$/i);
  if (bareQuery) {
    return { mode: 'pagoda_book', bookSeq: bareQuery[1] };
  }

  let url;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (host !== 'pagodabook.com' && !host.endsWith('.pagodabook.com')) return null;

  const bookSeq = normalizePagodaBookSeq(url.searchParams.get('book_seq') || '');
  const path = url.pathname.toLowerCase();

  if (path.includes('/pc/download/download_list') || path.includes('/pc/download/download')) {
    if (bookSeq) {
      return { mode: 'pagoda_book', bookSeq };
    }
    const kindCode = normalizeKindCode(url.searchParams.get('kind_code') || '001000');
    return {
      mode: 'pagoda_list',
      kindCode,
      kindCodeList: url.searchParams.get('kind_code_list') || '',
      searchKeyword: url.searchParams.get('search_keyword') || url.searchParams.get('searchKeyword') || '',
      categoryLabel: normalizePagodaKindLabel(kindCode),
      nowPage: url.searchParams.get('nowPage') || '1',
    };
  }

  if (bookSeq) {
    return { mode: 'pagoda_book', bookSeq };
  }

  return null;
}

function buildPagodaListUrl({ kindCode = '001000', kindCodeList = '', searchKeyword = '', nowPage = 1 } = {}) {
  const params = new URLSearchParams({
    nowPage: String(nowPage),
    kind_code: normalizeKindCode(kindCode),
    kind_code_list: String(kindCodeList || ''),
    searchKeyword: String(searchKeyword || ''),
  });
  return `${PAGODA_HTTP_BASE}/pc/download/download_list?${params.toString()}`;
}

function buildPagodaFileListUrl({ bookSeq, nowPage = 1, fileSeq = '' } = {}) {
  const params = new URLSearchParams({
    nowPage: String(nowPage),
    book_seq: String(bookSeq),
    type: 'mp3',
    file_seq: String(fileSeq || ''),
  });
  return `${PAGODA_HTTP_BASE}/pc/download/download_layer?${params.toString()}`;
}

/**
 * Build the public cover URL from `BOOK_SEQ` and `BOOK_IMAGE_C`.
 */
export function buildPagodaCoverImageUrl(bookSeq, bookImageC = '') {
  const seq = String(bookSeq || '').trim();
  const image = String(bookImageC || '').trim();
  if (!seq || !image) return '';
  const encodedPath = image
    .replace(/\\/g, '/')
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `${PAGODA_HTTP_BASE}/resources/pupload/book/${encodeURIComponent(seq)}/${encodedPath}`;
}

/**
 * Build the public per-file MP3 URL for a plain filename.
 */
export function buildPagodaMp3Url(filename = '') {
  const clean = String(filename || '').trim().replace(/^\/+/, '');
  if (!clean) return '';
  return `${PAGODA_MP3_BASE}/${encodeURIComponent(clean)}`;
}

/**
 * Build the public ZIP URL under the PagodaTalk CDN, keeping `/` separators.
 */
export function buildPagodaZipUrl(filename = '') {
  const clean = String(filename || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  if (!clean) return '';
  const encodedPath = clean
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  // Path-style names live on the PagodaTalk CDN, while a bare `.zip` filename
  // (whole-book bundle) is served from the Pagoda Books static resource host.
  if (!clean.includes('/')) {
    return `${PAGODA_MP3_BASE}/${encodedPath}`;
  }
  return `${PAGODA_ZIP_BASE}/${encodedPath}`;
}

export function isPagodaZipFilename(filename = '') {
  const clean = String(filename || '').trim();
  return /\.zip$/i.test(clean) || clean.includes('/') || clean.includes('\\');
}

/**
 * Resolve a `download_layer` FILENAME into either an individual mp3 URL or a zip URL.
 */
export function resolvePagodaAudioUrl(filename = '') {
  const clean = String(filename || '').trim();
  if (!clean) return '';
  return isPagodaZipFilename(clean) ? buildPagodaZipUrl(clean) : buildPagodaMp3Url(clean);
}

function parsePagodaJsonArray(text, label) {
  let parsed;
  try {
    parsed = JSON.parse(String(text || '').trim());
  } catch {
    throw new Error(`${label} JSON을 해석하지 못했습니다.`);
  }
  if (!Array.isArray(parsed)) {
    throw new Error(`${label} 응답 형식이 올바르지 않습니다.`);
  }
  return parsed;
}

function normalizePagodaListBook(raw, { kindCode = '' } = {}) {
  const bookSeq = String(raw?.BOOK_SEQ ?? '').trim();
  if (!bookSeq) return null;
  const bookImageC = String(raw?.BOOK_IMAGE_C || '').trim();
  const rawKind = String(raw?.KIND_CODE || '').trim() || kindCode;
  const zipCount = toPositiveInt(raw?.ZIP_CNT, 0);
  const mp3Count = toPositiveInt(raw?.MP3_CNT, 0);
  return {
    bookSeq,
    bookId: bookSeq,
    title: stripHtmlTags(raw?.BOOK_NAME || '') || `파고다북스 ${bookSeq}`,
    author: decodeHtmlEntities(String(raw?.AUTHOR_STR || '')).trim(),
    publishedDate: normalizePagodaDate(raw?.PUBLISH_DATE),
    kindCode: rawKind,
    kindLabel: normalizePagodaKindLabel(rawKind || kindCode),
    zipCount,
    mp3Count,
    hasMp3: zipCount > 0,
    bookImageC,
    coverImageUrl: buildPagodaCoverImageUrl(bookSeq, bookImageC),
    bookUrl: `${PAGODA_BOOK_PAGE_BASE}?book_seq=${encodeURIComponent(bookSeq)}`,
  };
}

/**
 * Parse one `download_list` JSON response into normalized items and page meta.
 */
export function parsePagodaListJson(payload, { kindCode = '' } = {}) {
  const root = typeof payload === 'string' ? parsePagodaJsonArray(payload, '파고다북스 목록') : payload;
  if (!Array.isArray(root)) {
    throw new Error('파고다북스 목록 응답 형식이 올바르지 않습니다.');
  }
  const rawBooks = Array.isArray(root[0]) ? root[0] : [];
  const meta = root[1] && typeof root[1] === 'object' ? root[1] : {};
  const items = [];
  for (const raw of rawBooks) {
    const normalized = normalizePagodaListBook(raw, { kindCode });
    if (normalized) items.push(normalized);
  }
  const maxPage = Math.max(1, toPositiveInt(meta.totalPage, 1));
  return {
    items,
    totalCount: toPositiveInt(meta.totalCnt, items.length),
    maxPage,
    nowPage: Math.max(1, toPositiveInt(meta.nowPage, 1)),
    kindCode: normalizeKindCode(meta.kind_code || kindCode || '001000'),
    searchKeyword: String(meta.searchKeyword || ''),
  };
}

function normalizePagodaFileItem(raw) {
  const filename = String(raw?.FILENAME || '').trim();
  if (!filename) return null;
  const fileSeq = String(raw?.FILE_SEQ ?? '').trim();
  return {
    filename,
    subTitle: stripHtmlTags(raw?.SUB_TITLE || ''),
    saveFrom: String(raw?.SAVEFROM || '').trim(),
    fileSeq,
    bookSeq: String(raw?.BOOK_SEQ ?? '').trim(),
    rowNum: toPositiveInt(raw?.ROW_NUM, 0),
    type: String(raw?.TYPE || 'mp3').trim(),
    isZip: isPagodaZipFilename(filename),
  };
}

/**
 * Parse one `download_layer` JSON response into normalized files and page meta.
 */
export function parsePagodaFilesJson(payload) {
  const root = typeof payload === 'string' ? parsePagodaJsonArray(payload, '파고다북스 파일 목록') : payload;
  if (!Array.isArray(root)) {
    throw new Error('파고다북스 파일 목록 응답 형식이 올바르지 않습니다.');
  }
  const rawFiles = Array.isArray(root[0]) ? root[0] : [];
  const meta = root[1] && typeof root[1] === 'object' ? root[1] : {};
  const items = [];
  for (const raw of rawFiles) {
    const normalized = normalizePagodaFileItem(raw);
    if (normalized) items.push(normalized);
  }
  const maxPage = Math.max(1, toPositiveInt(meta.totalPage, 1));
  return {
    items,
    totalCount: toPositiveInt(meta.totalCnt, items.length),
    maxPage,
    nowPage: Math.max(1, toPositiveInt(meta.nowPage, 1)),
    bookSeq: String(meta.book_seq ?? '').trim(),
    fileSeq: String(meta.file_seq ?? '').trim(),
  };
}

function extractPagodaBookSectionHtml(html = '', startId = '', stopIds = []) {
  const startRe = new RegExp(`<div[^>]*id=["']${startId}["'][^>]*>`, 'i');
  const startMatch = startRe.exec(html);
  if (!startMatch) return '';
  const bodyStart = startMatch.index + startMatch[0].length;
  let endIdx = html.length;
  for (const stopId of stopIds) {
    const stopRe = new RegExp(`<div[^>]*id=["']${stopId}["'][^>]*>`, 'i');
    const m = stopRe.exec(html.slice(bodyStart));
    if (m) {
      const candidate = bodyStart + m.index;
      if (candidate < endIdx) endIdx = candidate;
    }
  }
  return html.slice(bodyStart, endIdx);
}

function stripTrailingPagodaHeading(plain = '', heading = '') {
  let text = String(plain || '').trim();
  if (heading && text.startsWith(heading)) {
    text = text.slice(heading.length).trim();
  }
  return text;
}

/**
 * Parse Pagoda Books book view HTML into normalized specs.
 */
export function parsePagodaBookHtml(html = '') {
  const specs = {
    title: '',
    author: '',
    publisher: '파고다북스',
    publishedDate: '',
    isbn: '',
    price: '',
    pageCount: '',
    bookLevelLabel: '',
    bookIntro: '',
    tableOfContents: '',
    coverImageUrl: '',
  };
  if (!html) return specs;
  const source = String(html);

  const titleMatch = source.match(/<h2[^>]*class=["'][^"']*book_tit[^"']*["'][^>]*>([\s\S]*?)<\/h2>/i);
  if (titleMatch) {
    specs.title = stripHtmlTags(titleMatch[1]);
  }

  const priceMatch = source.match(/<strong[^>]*class=["'][^"']*price[^"']*["'][^>]*>([\s\S]*?)<\/strong>/i);
  if (priceMatch) {
    specs.price = stripHtmlTags(priceMatch[1]).replace(/\s+/g, '');
  }

  const infoBlock = (source.match(/<ul[^>]*class=["'][^"']*book_info_list[^"']*["'][^>]*>([\s\S]*?)<\/ul>/i) || [])[1] || source;
  const infoRe = /<li[^>]*>[\s\S]*?<span[^>]*class=["'][^"']*tit[^"']*["'][^>]*>([\s\S]*?)<\/span>[\s\S]*?<p[^>]*class=["'][^"']*txt[^"']*["'][^>]*>([\s\S]*?)<\/p>[\s\S]*?<\/li>/gi;
  const info = {};
  let infoMatch;
  while ((infoMatch = infoRe.exec(infoBlock)) !== null) {
    const key = stripHtmlTags(infoMatch[1]).replace(/\s+/g, '').toLowerCase();
    const value = stripHtmlTags(infoMatch[2]);
    if (key && value && !info[key]) {
      info[key] = value;
    }
  }

  specs.author = info.저자 || info.지은이 || info.역자 || '';
  const rawDate = info.발행일 || info.출간일 || info.출간 || info.등록일 || '';
  specs.publishedDate = normalizePagodaDate(rawDate);
  if (info.isbn) {
    specs.isbn = info.isbn
      .replace(/\([^)]*\)/g, '')
      .replace(/[^0-9xX]/g, '')
      .trim();
  }
  if (info.페이지) {
    const pageMatch = info.페이지.match(/(\d[\d,]*)\s*페이지/);
    specs.pageCount = pageMatch ? `${pageMatch[1].replace(/,/g, '')}페이지` : info.페이지;
  } else if (info.분량) {
    specs.pageCount = info.분량;
  }
  if (info.난이도 && info.난이도 !== '없음') {
    specs.bookLevelLabel = info.난이도;
  }

  const coverMatch =
    source.match(/<div[^>]*class=["'][^"']*book_img_box[^"']*["'][^>]*>[\s\S]*?<img[^>]+src=["']([^"']+)["']/i) ||
    source.match(/<img[^>]+src=["']([^"']*\/resources\/pupload\/book\/[^"']+)["']/i);
  if (coverMatch) {
    specs.coverImageUrl = normalizePublicUrl(decodeHtmlEntities(coverMatch[1]), PAGODA_HTTP_BASE);
  }

  const panel1 = extractPagodaBookSectionHtml(source, 'panel1', ['panel2', 'panel3']);
  if (panel1) {
    specs.bookIntro = htmlFragmentToPlainText(panel1).trim();
  }

  const panel2 = extractPagodaBookSectionHtml(source, 'panel2', ['panel3', 'panel4']);
  if (panel2) {
    const tocHtml = panel2.replace(/<h[1-6][^>]*>\s*목차\s*<\/h[1-6]>/i, '');
    specs.tableOfContents = stripTrailingPagodaHeading(htmlFragmentToPlainText(tocHtml), '목차');
  }

  return specs;
}

async function fetchPagodaBookSpecs(bookSeq) {
  const bookUrl = `${PAGODA_BOOK_PAGE_BASE}?book_seq=${encodeURIComponent(bookSeq)}`;
  try {
    const res = await fetchPublicText(bookUrl, { retries: 1 });
    if (!res.ok || !res.text) return parsePagodaBookHtml('');
    return parsePagodaBookHtml(res.text);
  } catch {
    return parsePagodaBookHtml('');
  }
}

async function fetchPagodaListPage(params) {
  const url = buildPagodaListUrl(params);
  const res = await fetchPublicText(url, { retries: 2 });
  if (!res.ok || !res.text) {
    throw new Error(`파고다북스 목록 조회 실패 (HTTP ${res.status || 'network'}).`);
  }
  return parsePagodaListJson(res.text, { kindCode: params.kindCode });
}

/**
 * Fetch ALL pages of a Pagoda Books download list, deduplicated by `bookSeq`.
 * Accepts a Pagoda list URL / parsed input object / `{ kindCode, searchKeyword }`.
 */
export async function fetchPagodaListAllPages(rawInput, { maxPages = 200 } = {}) {
  let params;
  if (rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput)) {
    params = {
      kindCode: normalizeKindCode(rawInput.kindCode || rawInput.kind_code || '001000'),
      kindCodeList: rawInput.kindCodeList || rawInput.kind_code_list || '',
      searchKeyword: rawInput.searchKeyword || '',
    };
  } else if (typeof rawInput === 'string' && rawInput.trim()) {
    const parsed = parsePagodaInput(rawInput);
    if (!parsed) throw new Error(`유효하지 않은 파고다북스 목록 주소입니다: ${rawInput}`);
    if (parsed.mode === 'pagoda_book') {
      params = {
        kindCode: '001000',
        kindCodeList: '',
        searchKeyword: parsed.bookSeq,
      };
    } else {
      params = {
        kindCode: parsed.kindCode || '001000',
        kindCodeList: parsed.kindCodeList || '',
        searchKeyword: parsed.searchKeyword || '',
      };
    }
  } else {
    params = { kindCode: '001000', kindCodeList: '', searchKeyword: '' };
  }

  const first = await fetchPagodaListPage({ ...params, nowPage: 1 });
  const maxPage = Math.min(maxPages, Math.max(1, first.maxPage));
  const seenIds = new Set();
  const items = [];
  const pushItems = (list) => {
    for (const item of list) {
      if (!seenIds.has(item.bookSeq)) {
        seenIds.add(item.bookSeq);
        items.push(item);
      }
    }
  };
  pushItems(first.items);

  if (maxPage > 1) {
    const remainingPages = Array.from({ length: maxPage - 1 }, (_, i) => i + 2);
    let cursor = 0;
    const workers = Array.from({ length: Math.min(6, remainingPages.length) }, async () => {
      while (cursor < remainingPages.length) {
        const page = remainingPages[cursor];
        cursor += 1;
        try {
          const parsed = await fetchPagodaListPage({ ...params, nowPage: page });
          pushItems(parsed.items);
        } catch {
          // Ignore single-page transient failure
        }
      }
    });
    await Promise.all(workers);
  }

  return {
    listUrl: buildPagodaListUrl({ ...params, nowPage: 1 }),
    kindCode: params.kindCode,
    kindLabel: normalizePagodaKindLabel(params.kindCode),
    searchKeyword: params.searchKeyword,
    maxPage,
    totalCount: items.length,
    reportedTotalCount: first.totalCount,
    items,
  };
}

async function fetchPagodaFilesPage(bookSeq, nowPage = 1) {
  const url = buildPagodaFileListUrl({ bookSeq, nowPage });
  const res = await fetchPublicText(url, { retries: 2 });
  if (!res.ok || !res.text) {
    throw new Error(`파고다북스 파일 목록 조회 실패 (HTTP ${res.status || 'network'}).`);
  }
  return parsePagodaFilesJson(res.text);
}

async function fetchAllPagodaFiles(bookSeq, { maxPages = 200 } = {}) {
  const first = await fetchPagodaFilesPage(bookSeq, 1);
  const maxPage = Math.min(maxPages, Math.max(1, first.maxPage));
  const seen = new Set();
  const files = [];
  const pushFiles = (list) => {
    for (const file of list) {
      const key = `${file.fileSeq}:${file.rowNum}:${file.filename}`;
      if (seen.has(key)) continue;
      seen.add(key);
      files.push(file);
    }
  };
  pushFiles(first.items);

  if (maxPage > 1) {
    const pages = Array.from({ length: maxPage - 1 }, (_, i) => i + 2);
    let cursor = 0;
    const workers = Array.from({ length: Math.min(4, pages.length) }, async () => {
      while (cursor < pages.length) {
        const page = pages[cursor];
        cursor += 1;
        try {
          const parsed = await fetchPagodaFilesPage(bookSeq, page);
          pushFiles(parsed.items);
        } catch {
          // Ignore single-page transient failure
        }
      }
    });
    await Promise.all(workers);
  }

  return {
    files,
    totalCount: first.totalCount,
    maxPage,
  };
}

/**
 * Fetch one Pagoda Books book's complete public MP3 track set (individual mp3 + zip mixed).
 *
 * @param rawInput Book view URL, `PG<book_seq>`, `book_seq=<seq>`, or `{ bookSeq }`.
 * @param options.coverImageUrl Known cover URL (e.g. from channelFeeds.json).
 * @param options.title Fallback title when the official book page is unavailable.
 * @param options.author Fallback author.
 * @param options.publishedAt Fallback published date.
 * @param options.kindCode Optional kind code hint (for categoryPath).
 */
export async function fetchPagodaBookPublicAudio(rawInput, options = {}) {
  let parsed = null;
  if (rawInput && typeof rawInput === 'object') {
    const bookSeq = normalizePagodaBookSeq(
      rawInput.bookSeq || rawInput.bookId || rawInput.pagodaBookId || rawInput.url || rawInput.bookUrl || ''
    );
    if (bookSeq) {
      parsed = { mode: 'pagoda_book', bookSeq };
    } else if (rawInput.url || rawInput.bookUrl) {
      parsed = parsePagodaInput(rawInput.url || rawInput.bookUrl);
    }
  } else {
    parsed = parsePagodaInput(rawInput);
  }
  const bookSeq = normalizePagodaBookSeq(parsed?.bookSeq || (typeof rawInput === 'string' ? rawInput : ''));
  if (!parsed || parsed.mode !== 'pagoda_book' || !/^\d{2,}$/.test(bookSeq)) {
    throw new Error(`유효하지 않은 파고다북스 주소입니다: ${rawInput || '(빈 값)'}`);
  }

  const [fileList, specs] = await Promise.all([
    fetchAllPagodaFiles(bookSeq),
    fetchPagodaBookSpecs(bookSeq),
  ]);

  const tracks = [];
  const zipUrls = [];
  let totalZipBytes = 0;
  let zipTrackCount = 0;
  let zipErrorCount = 0;
  const hasIndividualMp3 = fileList.files.some(
    (file) => file.filename && !file.isZip
  );

  for (const file of fileList.files) {
    const filename = String(file.filename || '').trim();
    if (!filename) continue;
    const subTitle = file.subTitle || '';

    if (file.isZip) {
      // A bare `.zip` next to individual mp3 files is a whole-book bundle that
      // duplicates the same audio; skip it to avoid duplicate catalog tracks.
      if (hasIndividualMp3 && !/[/\\]/.test(filename)) continue;
      const zipUrl = buildPagodaZipUrl(filename);
      if (!zipUrl) continue;
      if (!zipUrls.includes(zipUrl)) zipUrls.push(zipUrl);
      try {
        const zipMeta = await parseZipCentralDirectoryOverHttp(zipUrl);
        totalZipBytes += zipMeta.totalZipBytes || 0;
        zipTrackCount += zipMeta.tracks.length;
        const groupLabel = subTitle || filename.split('/').pop().replace(/\.zip$/i, '');
        for (const tr of zipMeta.tracks) {
          tracks.push({
            idx: String(tracks.length + 1),
            filename: tr.filename,
            title: tr.title,
            audioUri: tr.audioUri,
            durationSeconds: tr.durationSeconds || 180,
            groupLabel,
          });
        }
      } catch {
        zipErrorCount += 1;
      }
      continue;
    }

    const audioUri = buildPagodaMp3Url(filename);
    if (!audioUri) continue;
    const baseName = filename
      .split('/')
      .pop()
      .replace(/\.mp3$/i, '')
      .replace(/_+/g, ' ')
      .trim();
    tracks.push({
      idx: String(tracks.length + 1),
      filename,
      title: subTitle || baseName || `Track ${tracks.length + 1}`,
      audioUri,
      durationSeconds: 180,
      groupLabel: '',
    });
  }

  const title = (specs.title || options.title || '').trim() || `파고다북스 ${bookSeq}`;
  const author = specs.author || options.author || '';
  const publishedDate = specs.publishedDate || options.publishedAt || '';
  const coverImageUrl = options.coverImageUrl || specs.coverImageUrl || '';
  const rawKindCode = String(options.kindCode || '').trim();
  const kindCode = rawKindCode ? normalizeKindCode(rawKindCode) : '';
  const categoryPath =
    options.kindLabel || (kindCode ? normalizePagodaKindLabel(kindCode) : '');
  const bookUrl = `${PAGODA_BOOK_PAGE_BASE}?book_seq=${encodeURIComponent(bookSeq)}`;
  const gatedOrEmpty = tracks.length === 0;
  let gateReason = '';
  if (gatedOrEmpty) {
    gateReason =
      fileList.files.length === 0
        ? '공개 MP3 파일 없음'
        : zipErrorCount > 0
          ? 'ZIP 아카이브를 읽지 못했거나 Range를 지원하지 않습니다.'
          : '공개 MP3 트랙 없음';
  }

  return {
    bookId: bookSeq,
    bookSeq,
    bookUrl,
    productUrl: bookUrl,
    title,
    author,
    publisher: specs.publisher || '파고다북스',
    publishedDate,
    description: `${title}${author ? ` (${author})` : ''} 파고다북스 무료 MP3`,
    bookMeta: {
      isbn: specs.isbn || '',
      price: specs.price || '',
      publicationDate: publishedDate,
      pageCount: specs.pageCount || '',
      author,
      bookLevelLabel: specs.bookLevelLabel || '',
      bookIntro: specs.bookIntro || '',
      tableOfContents: specs.tableOfContents || '',
    },
    categoryPath,
    kindCode,
    coverImageUrl,
    zipUrl: zipUrls[0] || '',
    zipUrls,
    totalZipBytes,
    tracks,
    trackCount: tracks.length,
    reportedTrackCount: fileList.totalCount || 0,
    zipTrackCount,
    gatedOrEmpty,
    gateReason,
  };
}
