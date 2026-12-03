/**
 * Darakwon (다락원) free-MP3 support.
 *
 * Verified against the live site (2026-12-02):
 *   1. Book cards on an MP3 list page carry `data-p_id` (playlist book id).
 *   2. POST /mp3/product_mp3.asp with `gubun=1&p_id=<id>&pf_id=1` returns the
 *      complete track table plus `m_count` — no session required.
 *   3. Per-track audio is a plain static file:
 *      https://pds.darakwon.co.kr/5/<p_id>/<encoded file_name>.mp3
 *      The whole-book bundle is https://pds.darakwon.co.kr/5/<p_id>.zip.
 *   4. The "전체 MP3 다운로드" button merely raises a client-side login modal;
 *      the files remain reachable without credentials.
 */

import {
  decodeHtmlEntities,
  fetchPublicText,
  htmlFragmentToPlainText,
  normalizePublicUrl,
  parseZipCentralDirectoryOverHttp,
  postPublicForm,
  stripHtmlTags,
} from './source-parsers.mjs';

const DARAKWON_HTTP_BASE = 'https://www.darakwon.co.kr';
const DARAKWON_PDS_BASE = 'https://pds.darakwon.co.kr/5';

const DARAKWON_PC_ID_2_LABELS = {
  19: '영어',
  20: '일본어',
  21: '중국어',
  22: '한국어',
  219: '기타일반',
  348: '자격시험 수험서',
};

/**
 * Recognize a Darakwon MP3 list URL, a book page URL, or a bare playlist book id.
 */
export function parseDarakwonInput(rawInput) {
  const input = String(rawInput || '').trim();
  if (!input) return null;

  const listUrlMatch = input.match(/^https?:\/\/(?:www\.|m\.)?darakwon\.co\.kr\/mp3\/default\.asp(?:\?[^#]*)?/i);
  if (listUrlMatch) {
    const url = new URL(input.split('#')[0]);
    const pcId2 = url.searchParams.get('pc_id_2') || '';
    const ptype = url.searchParams.get('ptype') || '';
    return {
      mode: 'mp3_list',
      listUrl: url.toString(),
      pcId2,
      pcId3: url.searchParams.get('pc_id_3') || '',
      ptype,
      pSfield: url.searchParams.get('p_sfield') || '',
      pStype: url.searchParams.get('p_stype') || '',
      pnum: url.searchParams.get('pnum') || '1',
      categoryLabel: DARAKWON_PC_ID_2_LABELS[pcId2] || '',
    };
  }

  const bookUrlMatch = input.match(
    /^https?:\/\/(?:www\.|m\.)?darakwon\.co\.kr\/(?:product\.asp|books(?:\/[^\s?#]*?)?)\?[^\n]*[?&]p_id=(\d+)/i
  );
  if (bookUrlMatch) {
    return { mode: 'book', bookUrl: input.split('#')[0], p_id: bookUrlMatch[1] };
  }

  const bare = input.match(/^#?(\d{2,})$/);
  if (bare) return { mode: 'p_id', p_id: bare[1] };

  return null;
}

function extractCardBlock(html, anchorHtml) {
  const anchorIndex = html.indexOf(anchorHtml);
  if (anchorIndex < 0) return '';
  const liStart = html.lastIndexOf('<li', anchorIndex);
  const liEnd = html.indexOf('</li>', anchorIndex);
  const from = liStart >= 0 ? liStart : anchorIndex;
  const to = liEnd >= 0 ? liEnd : anchorIndex + anchorHtml.length;
  return html.slice(from, to + 5);
}

/**
 * Parse the cards of one MP3 list page into `{p_id, title, coverImageUrl}` entries.
 */
export function parseDarakwonListHtml(html, listUrl = '') {
  const entries = [];
  const seen = new Set();
  const anchorRe = /<a[^>]*class=['"]mp3_download['"][^>]*>/gi;
  let match;
  while ((match = anchorRe.exec(html)) !== null) {
    const tag = match[0];
    const pIdMatch = tag.match(/\bdata-p_id=['"](\d+)['"]/i);
    if (!pIdMatch) continue;
    const pId = pIdMatch[1];
    if (seen.has(pId)) continue;
    seen.add(pId);

    const block = extractCardBlock(html, tag);
    const titleMatch =
      block.match(/<h[1-6][^>]*>[\s\S]*?<a[^>]*class=['"]mp3_download['"][^>]*>([\s\S]*?)<\/a>/i) ||
      block.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i);
    const imgMatch = block.match(/<img[^>]+src=['"]([^'"]+)['"]/i);
    entries.push({
      p_id: pId,
      title: titleMatch ? stripHtmlTags(titleMatch[1]) : `Darakwon ${pId}`,
      coverImageUrl: imgMatch ? normalizePublicUrl(imgMatch[1], DARAKWON_HTTP_BASE) : '',
      bookUrl: listUrl || `${DARAKWON_HTTP_BASE}/mp3/`,
    });
  }
  return entries;
}

/**
 * Extract the highest page number (`pnum`) from a Darakwon MP3 list page's pagination bar.
 */
export function parseDarakwonListMaxPage(html = '') {
  const pagingBlock =
    html.match(/<div[^>]*class=['"][^'"]*paging_break[^'"]*['"][^>]*>[\s\S]*?<\/div>/i)?.[0] || html;
  let maxPage = 1;
  const re = /[?&]pnum=(\d+)/gi;
  let match;
  while ((match = re.exec(pagingBlock)) !== null) {
    const n = Number(match[1]);
    if (Number.isInteger(n) && n > maxPage) {
      maxPage = n;
    }
  }
  return maxPage;
}

/**
 * Fetch ALL pages of a Darakwon MP3 list URL (`pnum=1..maxPage`), deduplicated by `p_id`.
 */
export async function fetchDarakwonListAllPages(rawListUrl, { maxPages = 100 } = {}) {
  const parsedInput = parseDarakwonInput(rawListUrl);
  if (!parsedInput?.listUrl) {
    throw new Error('다락원 MP3 목록 URL이 필요합니다.');
  }

  const buildPageUrl = (page) => {
    const u = new URL(parsedInput.listUrl);
    u.searchParams.set('pnum', String(page));
    return u.toString();
  };

  const firstUrl = buildPageUrl(1);
  const firstRes = await fetchPublicText(firstUrl, { retries: 2 });
  if (!firstRes.ok || !firstRes.text) {
    throw new Error(`다락원 MP3 목록 조회 실패 (HTTP ${firstRes.status || 'network'}).`);
  }

  const maxPage = Math.min(maxPages, Math.max(1, parseDarakwonListMaxPage(firstRes.text)));
  const seenIds = new Set();
  const items = [];
  const pushEntries = (list) => {
    for (const entry of list) {
      if (!seenIds.has(entry.p_id)) {
        seenIds.add(entry.p_id);
        items.push(entry);
      }
    }
  };
  pushEntries(parseDarakwonListHtml(firstRes.text, firstUrl));

  if (maxPage > 1) {
    const remainingPages = Array.from({ length: maxPage - 1 }, (_, i) => i + 2);
    let cursor = 0;
    const workers = Array.from({ length: Math.min(6, remainingPages.length) }, async () => {
      while (cursor < remainingPages.length) {
        const page = remainingPages[cursor];
        cursor += 1;
        const pageUrl = buildPageUrl(page);
        try {
          const res = await fetchPublicText(pageUrl, { retries: 1 });
          if (res.ok && res.text) {
            pushEntries(parseDarakwonListHtml(res.text, pageUrl));
          }
        } catch {
          // Ignore single-page transient failure
        }
      }
    });
    await Promise.all(workers);
  }

  return {
    listUrl: parsedInput.listUrl,
    maxPage,
    totalCount: items.length,
    items,
  };
}

function extractFirstMp3CardId(html) {
  const a = html.match(/data-p_id=['"](\d+)['"][^>]*class=['"][^'"]*mp3_download/i);
  const b = html.match(/class=['"][^'"]*mp3_download[^'"]*['"][^>]*data-p_id=['"](\d+)['"]/i);
  return (a && a[1]) || (b && b[1]) || '';
}

function extractMetaContent(html, attrName, attrValue) {
  const a = html.match(
    new RegExp(`<meta[^>]+${attrName}=['"]${attrValue}['"][^>]*content=['"]([^'"]*)['"]`, 'i')
  );
  const b = html.match(
    new RegExp(`<meta[^>]+content=['"]([^'"]*)['"][^>]*${attrName}=['"]${attrValue}['"]`, 'i')
  );
  const hit = a || b;
  return hit ? decodeHtmlEntities(hit[1]).trim() : '';
}

function normalizeIsoDateNative(raw = '') {
  const value = String(raw).trim();
  const match = value.match(/(\d{4})\s*[-./년]\s*(\d{1,2})(?:\s*[-./월]\s*(\d{1,2})\s*일?)?/);
  if (!match) return '';
  const year = match[1];
  const month = String(Number(match[2])).padStart(2, '0');
  const day = match[3] ? String(Number(match[3])).padStart(2, '0') : '01';
  return `${year}-${month}-${day}`;
}

function normalizeTitleForMatch(raw = '') {
  return decodeHtmlEntities(String(raw || ''))
    .replace(/[’‘`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, '')
    .toLowerCase();
}

function extractDarakwonSectionPlainText(html = '', heading = '') {
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const markerRe = new RegExp(`<div[^>]*class=['"][^'"]*dcont_tit[^'"]*['"][^>]*>\\s*${escaped}\\s*<\\/div>`, 'i');
  const markerMatch = markerRe.exec(html);
  if (!markerMatch) return '';
  const after = html.slice(markerMatch.index + markerMatch[0].length);
  const bodyStartMatch = /<div[^>]*class=['"][^'"]*dcont_txt[^'"]*['"][^>]*>/i.exec(after);
  if (!bodyStartMatch) return '';
  const bodyStart = bodyStartMatch.index + bodyStartMatch[0].length;
  const rest = after.slice(bodyStart);
  const stopMatch = /<div[^>]*class=['"][^'"]*(?:dcont_tit|cont\b|dcont_down)[^'"]*['"][^>]*>/i.exec(rest);
  const fragment = stopMatch ? rest.slice(0, stopMatch.index) : rest.slice(0, 20000);
  return htmlFragmentToPlainText(fragment);
}

/**
 * Parse Darakwon book detail HTML (`detailProduct.asp`) into normalized book specs.
 */
export function parseDarakwonBookSpecsHtml(html = '') {
  const specs = {
    title: '',
    author: '',
    publisher: '',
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

  const spec = {};
  const dtDdRe = /<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/gi;
  let match;
  while ((match = dtDdRe.exec(html)) !== null) {
    const key = stripHtmlTags(match[1]).replace(/\s+/g, '').toLowerCase();
    const value = stripHtmlTags(match[2]);
    if (!value || spec[key]) continue;
    spec[key] = value;
  }

  const itemTitRe = /<li[^>]*>\s*<span[^>]*class=['"][^'"]*item_tit[^'"]*['"][^>]*>([\s\S]*?)<\/span>([\s\S]*?)<\/li>/gi;
  while ((match = itemTitRe.exec(html)) !== null) {
    const key = stripHtmlTags(match[1]).replace(/\s+/g, '').toLowerCase();
    const value = stripHtmlTags(match[2]);
    if (!value || spec[key]) continue;
    spec[key] = value;
  }

  const author = spec.저자 || spec.역자 || spec.지은이 || '';
  if (author) specs.author = author;
  if (spec.출판사 || spec.발행처) specs.publisher = spec.출판사 || spec.발행처;

  const rawDate = spec.발행일 || spec.출간일 || spec.출간 || spec.등록일 || spec.등록 || '';
  if (rawDate) specs.publishedDate = normalizeIsoDateNative(rawDate);

  if (spec.isbn) specs.isbn = spec.isbn.replace(/[-\s]/g, '');
  if (spec.정가 || spec.판매가 || spec.가격) {
    const rawPrice = spec.정가 || spec.판매가 || spec.가격;
    const listPriceMatch = rawPrice.match(/정가\s*([\d,]+\s*원)/);
    specs.price = listPriceMatch ? listPriceMatch[1].replace(/\s+/g, '') : rawPrice;
  }
  if (spec.분량 || spec.페이지) {
    specs.pageCount = spec.분량 || spec.페이지;
  } else if (spec.서지) {
    const pagesMatch = spec.서지.match(/(\d+\s*쪽)/);
    specs.pageCount = pagesMatch ? pagesMatch[1].replace(/\s+/g, '') : spec.서지;
  }
  if (spec.레벨 && spec.레벨 !== '없음') {
    specs.bookLevelLabel = spec.레벨;
  }

  specs.bookIntro = extractDarakwonSectionPlainText(html, '책소개');
  specs.tableOfContents = extractDarakwonSectionPlainText(html, '목차보기');

  const ogTitle = extractMetaContent(html, 'property', 'og:title');
  const ogImage = extractMetaContent(html, 'property', 'og:image');
  if (ogTitle) specs.title = stripHtmlTags(ogTitle);
  if (ogImage) specs.coverImageUrl = normalizePublicUrl(ogImage, DARAKWON_HTTP_BASE);
  return specs;
}

/**
 * Best-effort official book metadata from a Darakwon product page.
 * Returns empty strings when the page is unavailable; never throws.
 */
async function fetchDarakwonBookSpecs(productUrl = '') {
  if (!productUrl) return parseDarakwonBookSpecsHtml('');
  const res = await fetchPublicText(productUrl, { retries: 1 });
  if (!res.ok || !res.text) return parseDarakwonBookSpecsHtml('');
  return parseDarakwonBookSpecsHtml(res.text);
}

async function resolveDarakwonSearchEntry(title = '', mp3PId = '') {
  const cleanTitle = decodeHtmlEntities(String(title || ''))
    .replace(/[’‘`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanTitle) return { productUrl: '', mp3PreviewUrl: '' };

  const candidates = [cleanTitle];
  const noPrefixParen = cleanTitle.replace(/^\([^)]+\)\s*/, '').trim();
  if (noPrefixParen && noPrefixParen !== cleanTitle) candidates.push(noPrefixParen);
  const beforeColon = noPrefixParen.split(/[:(\[]/)[0].trim();
  if (beforeColon && beforeColon.length >= 4 && !candidates.includes(beforeColon)) {
    candidates.push(beforeColon);
  }

  const targetNorm = normalizeTitleForMatch(cleanTitle);
  const mp3Num = Number(mp3PId);
  let matchedBook = null;
  let mp3PreviewUrl = '';

  for (const query of candidates) {
    const searchUrl =
      `${DARAKWON_HTTP_BASE}/searching/getSearch.asp?mode=jsonSearch&scate=&stext=${encodeURIComponent(query)}`;
    const res = await fetchPublicText(searchUrl, { retries: 1 });
    if (!res.ok || !res.text) continue;
    let items;
    try {
      items = JSON.parse(res.text.trim());
    } catch {
      continue;
    }
    if (!Array.isArray(items) || items.length === 0) continue;

    if (!mp3PreviewUrl && mp3PId) {
      const mp3Item = items.find((item) => String(item?.p_id || '') === String(mp3PId));
      if (mp3Item?.p_preview) {
        mp3PreviewUrl = normalizePublicUrl(mp3Item.p_preview, DARAKWON_HTTP_BASE);
      }
    }

    const books = items.filter((item) => String(item?.pc_id_1 || '') === '1' && item?.p_id);
    if (books.length === 0) continue;

    matchedBook =
      books.find((item) => normalizeTitleForMatch(item.p_title) === targetNorm) ||
      books.find(
        (item) =>
          Number.isFinite(mp3Num) &&
          Math.abs(Number(item.p_id) - mp3Num) <= 5 &&
          normalizeTitleForMatch(item.p_title).includes(normalizeTitleForMatch(beforeColon || cleanTitle))
      ) ||
      null;
    if (matchedBook) break;
  }

  if (!matchedBook) {
    return { productUrl: '', mp3PreviewUrl };
  }
  const q = new URLSearchParams({
    p_id: String(matchedBook.p_id),
    ...(matchedBook.pc_id_2 ? { pc_id_2: String(matchedBook.pc_id_2) } : {}),
    ...(matchedBook.pc_id_3 ? { pc_id_3: String(matchedBook.pc_id_3) } : {}),
  });
  return {
    productUrl: `${DARAKWON_HTTP_BASE}/books/detailProduct.asp?${q.toString()}`,
    mp3PreviewUrl,
  };
}

async function fetchRemoteLastModifiedIsoDate(url = '') {
  const trimmed = String(url || '').trim();
  if (!/^https?:\/\//i.test(trimmed)) return '';
  const safeUrl = /[^\x20-\x7E]|\s/.test(trimmed) ? encodeURI(decodeURI(trimmed)) : trimmed;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(safeUrl, {
      method: 'HEAD',
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return '';
    const lm = res.headers.get('last-modified');
    if (!lm) return '';
    const ms = Date.parse(lm);
    if (!Number.isFinite(ms)) return '';
    // Darakwon server operates in KST (+09:00)
    return new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
  } catch {
    clearTimeout(timer);
    return '';
  }
}

function buildCategoryPath(parsed) {
  const label = parsed.categoryLabel || '';
  if (!label) return '';
  const suffix =
    parsed.ptype === '2' ? '교재무료MP3' : parsed.ptype ? `ptype=${parsed.ptype}` : '';
  return suffix ? `${label} · ${suffix}` : label;
}

/**
 * Fetch one Darakwon playlist's complete MP3 set.
 *
 * @param rawInput MP3 list URL, product/book page URL, or bare playlist book id.
 * @param options.productUrl Optional official product page for author/ISBN/price.
 */
export async function fetchDarakwonBookPublicAudio(rawInput, options = {}) {
  const parsed =
    rawInput && typeof rawInput === 'object'
      ? {
          ...parseDarakwonInput(rawInput.listUrl || rawInput.bookUrl || rawInput.p_id || ''),
          ...(rawInput.p_id ? { p_id: rawInput.p_id } : {}),
          ...(rawInput.listUrl ? { listUrl: rawInput.listUrl } : {}),
        }
      : parseDarakwonInput(rawInput);
  if (!parsed) throw new Error(`유효하지 않은 다락원 주소입니다: ${rawInput || '(빈 값)'}`);

  let listUrl = parsed.listUrl || '';
  let pId = String(parsed.p_id || '').trim();
  let listCover = '';

  if (!pId && listUrl) {
    const listRes = await fetchPublicText(listUrl, { retries: 1 });
    if (!listRes.ok || !listRes.text) {
      throw new Error(`다락원 MP3 목록을 불러오지 못했습니다 (HTTP ${listRes.status}).`);
    }
    const entries = parseDarakwonListHtml(listRes.text, listUrl);
    if (entries.length === 0) throw new Error('MP3 카드(data-p_id)를 찾지 못했습니다.');
    pId = String(options.p_id || entries[0].p_id || '').trim();
    listCover = entries[0].coverImageUrl || '';
    listUrl = listRes.url || listUrl;
  }
  if (!pId && parsed.bookUrl) {
    const bookRes = await fetchPublicText(parsed.bookUrl, { retries: 1 });
    if (bookRes.ok && bookRes.text) pId = extractFirstMp3CardId(bookRes.text);
    if (!pId) throw new Error('책 페이지에서 MP3 식별자(data-p_id)를 찾지 못했습니다.');
  }
  if (!pId) throw new Error('MP3 식별자를 결정하지 못했습니다.');

  const referer = listUrl || `${DARAKWON_HTTP_BASE}/mp3/`;
  const listRes = await postPublicForm(`${DARAKWON_HTTP_BASE}/mp3/product_mp3.asp`, { gubun: 1, p_id: pId }, { retries: 1, headers: { Referer: referer } });

  let playlist = null;
  if (listRes.ok) {
    try {
      playlist = JSON.parse(String(listRes.text || '').trim());
    } catch {
      playlist = null;
    }
  }
  const files = Array.isArray(playlist?.files) ? playlist.files : [];
  if (files.length === 0) throw new Error(`MP3 목록 응답이 비어 있습니다 (p_id=${pId}).`);

  const tracks = files.map((file, index) => {
    const fileName = String(file?.file_name || '').trim() || `p${pId}_${index + 1}.mp3`;
    const title = fileName.replace(/\.mp3$/i, '').replace(/_+/g, ' ').trim();
    return {
      idx: String(file?.file_num || index + 1),
      filename: fileName,
      title: title || `Track ${index + 1}`,
      audioUri: `${DARAKWON_PDS_BASE}/${pId}/${encodeURIComponent(fileName)}`,
      durationSeconds: 180,
      groupLabel: '',
    };
  });
  tracks.sort((a, b) => a.idx.localeCompare(b.idx, undefined, { numeric: true }));

  const zipUrl = `${DARAKWON_PDS_BASE}/${pId}.zip`;
  let totalZipBytes = 0;
  let zipTrackCount = 0;
  try {
    const zipMeta = await parseZipCentralDirectoryOverHttp(zipUrl, { referer });
    totalZipBytes = zipMeta.totalZipBytes;
    zipTrackCount = zipMeta.tracks.length;
  } catch {
    // Whole-book bundle absent or not range-readable; per-track URLs still work.
  }

  const playlistTitle = stripHtmlTags(playlist?.p_title || '');
  let productUrl = options.productUrl || '';
  let searchPreviewUrl = '';
  if (!productUrl) {
    const searchHit = await resolveDarakwonSearchEntry(playlistTitle || rawInput?.title || '', pId);
    productUrl = searchHit.productUrl || '';
    searchPreviewUrl = searchHit.mp3PreviewUrl || '';
  }

  const specs = productUrl ? await fetchDarakwonBookSpecs(productUrl) : null;
  const coverImageUrl = specs?.coverImageUrl || listCover || options.coverImageUrl || searchPreviewUrl || '';
  let publishedDate = specs?.publishedDate || '';
  if (!publishedDate && coverImageUrl) {
    publishedDate = await fetchRemoteLastModifiedIsoDate(coverImageUrl);
  }
  if (!publishedDate && tracks[0]?.audioUri) {
    publishedDate = await fetchRemoteLastModifiedIsoDate(tracks[0].audioUri);
  }

  return {
    bookId: pId,
    bookUrl: productUrl || listUrl || `${DARAKWON_HTTP_BASE}/mp3/`,
    productUrl,
    title: (specs?.title || playlistTitle).trim() || `다락원 ${pId}`,
    author: specs?.author || '',
    publisher: specs?.publisher || '',
    publishedDate,
    bookMeta: {
      isbn: specs?.isbn || '',
      price: specs?.price || '',
      publicationDate: publishedDate,
      pageCount: specs?.pageCount || '',
      author: specs?.author || '',
      bookLevelLabel: specs?.bookLevelLabel || '',
      bookIntro: specs?.bookIntro || '',
      tableOfContents: specs?.tableOfContents || '',
    },
    categoryPath: buildCategoryPath(parsed),
    coverImageUrl,
    zipUrl,
    totalZipBytes,
    tracks,
    trackCount: tracks.length,
    reportedTrackCount: Number(playlist?.m_count) || 0,
    zipTrackCount,
    gatedOrEmpty: tracks.length === 0,
    gateReason: '',
  };
}
