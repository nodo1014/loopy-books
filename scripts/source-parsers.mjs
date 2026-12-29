import { Buffer } from 'node:buffer';
import { TextDecoder } from 'node:util';

const DEFAULT_TIMEOUT_MS = 20000;
const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const NAMED_HTML_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  middot: '·',
  bull: '•',
  hellip: '…',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  lsaquo: '‹',
  rsaquo: '›',
  laquo: '«',
  raquo: '»',
  larr: '←',
  uarr: '↑',
  rarr: '→',
  darr: '↓',
  harr: '↔',
  lArr: '⇐',
  uArr: '⇑',
  rArr: '⇒',
  dArr: '⇓',
  hArr: '⇔',
  times: '×',
  divide: '÷',
  plusmn: '±',
  deg: '°',
  tilde: '~',
  circ: '^',
  copy: '©',
  reg: '®',
  trade: '™',
  check: '✓',
  star: '☆',
  starf: '★',
};

/**
 * Decode common XML/HTML character references and strip CDATA wrappers.
 */
export function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;(#\d+|#x[0-9a-f]+|[a-zA-Z]+);/gi, '&$1;')
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&([a-zA-Z]+);/g, (full, name) => {
      if (Object.prototype.hasOwnProperty.call(NAMED_HTML_ENTITIES, name)) {
        return NAMED_HTML_ENTITIES[name];
      }
      const lower = name.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(NAMED_HTML_ENTITIES, lower)) {
        return NAMED_HTML_ENTITIES[lower];
      }
      return full;
    });
}

/**
 * Strip HTML tags and collapse consecutive whitespace.
 */
export function stripHtmlTags(str = '') {
  return decodeHtmlEntities(String(str).replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Convert an HTML fragment into clean plain text, stripping tags, scripts, styles, and images
 * while preserving paragraph and line breaks for book descriptions and tables of contents.
 */
export function htmlFragmentToPlainText(fragment = '') {
  const raw = String(fragment || '');
  if (!raw) return '';
  const stripped = raw
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<img\b[^>]*>/gi, '\n')
    .replace(/<(?:br|hr)\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|tr|h[1-6]|dt|dd|blockquote|section|article)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  const decoded = decodeHtmlEntities(stripped);
  const lines = decoded
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t\f\v]+/g, ' ').trim());
  const compact = [];
  for (const line of lines) {
    if (line.length > 0) {
      compact.push(line);
    } else if (compact.length > 0 && compact[compact.length - 1] !== '') {
      compact.push('');
    }
  }
  while (compact[compact.length - 1] === '') {
    compact.pop();
  }
  return compact.join('\n').trim();
}

function extractGilbutSectionHtml(html, startId, stopIds) {
  const startMatch = new RegExp(`<[^>]+id=["']${startId}["'][^>]*>`, 'i').exec(html);
  if (!startMatch) return '';
  const bodyStart = startMatch.index + startMatch[0].length;
  let endIdx = html.length;
  for (const id of stopIds) {
    const stopRe = new RegExp(`<(?:div|section|aside|article)[^>]*\\bid=["']${id}["']`, 'i');
    const m = stopRe.exec(html.slice(bodyStart));
    if (m) {
      const candidateEnd = bodyStart + m.index;
      if (candidateEnd < endIdx) {
        endIdx = candidateEnd;
      }
    }
  }
  return html
    .slice(bodyStart, endIdx)
    .replace(/<a[^>]*class=["'][^"']*btn_more[^"']*["'][^>]*>[\s\S]*?<\/a>/gi, '');
}

function extractGilbutBookMetadata(html, fallbackDate = '') {
  const meta = {
    price: '',
    isbn: '',
    publicationDate: fallbackDate || '',
    pageCount: '',
    author: '',
    bookLevelLabel: '',
    bookIntro: '',
    tableOfContents: '',
  };

  const dtDdRe = /<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/gi;
  let match;
  while ((match = dtDdRe.exec(html)) !== null) {
    const key = stripHtmlTags(match[1]).replace(/\s+/g, '').toLowerCase();
    const val = stripHtmlTags(match[2]);
    if (!val) continue;
    if (!meta.price && (key === '정가' || key === '판매가')) {
      meta.price = val;
    } else if (!meta.isbn && key === 'isbn') {
      meta.isbn = val;
    } else if (
      !meta.publicationDate &&
      (key === '출간' || key === '출간일' || key === '발행일' || key === '등록일')
    ) {
      meta.publicationDate = normalizeIsoDate(val) || val;
    } else if (!meta.pageCount && key === '분량') {
      meta.pageCount = val;
    } else if (
      !meta.author &&
      (key === '지은이' || key === '저자' || key === '해설' || key === '엮은이')
    ) {
      meta.author = val;
    } else if (!meta.bookLevelLabel && key === '난이도') {
      meta.bookLevelLabel = val;
    }
  }

  if (!meta.author) {
    const authorHtml = extractGilbutSectionHtml(html, 'bookCont3', [
      'bookCont5',
      'bookData',
    ]);
    const contribMatches = [...authorHtml.matchAll(/<p[^>]*class=["'][^"']*import[^"']*["'][^>]*>([\s\S]*?)<\/p>/gi)];
    const parts = contribMatches
      .map((m) =>
        stripHtmlTags(m[1])
          .replace(/^[ㆍ·•]\s*/, '')
          .replace(/^(?:지은이|저자)\s+/, '')
          .replace(/^(해설|엮은이|옮긴이|감수)\s+/, '$1: ')
          .trim()
      )
      .filter(Boolean);
    if (parts.length > 0) {
      meta.author = parts.join(' / ');
    }
  }

  const introHtml = extractGilbutSectionHtml(html, 'bookCont1', [
    'bookCont2',
    'bookCont3',
    'bookCont5',
    'bookData',
  ]);
  if (introHtml) {
    meta.bookIntro = htmlFragmentToPlainText(introHtml)
      .replace(/\n*(?:더보기\s*접기|더보기|접기)\s*$/g, '')
      .trim();
  }

  const tocHtml = extractGilbutSectionHtml(html, 'bookCont2', [
    'bookCont3',
    'bookCont5',
    'bookData',
  ]).replace(/<h3[^>]*>\s*목차\s*<\/h3>/i, '');
  if (tocHtml) {
    meta.tableOfContents = htmlFragmentToPlainText(tocHtml)
      .replace(/\n*(?:더보기\s*접기|더보기|접기)\s*$/g, '')
      .trim();
  }

  return meta;
}

/**
 * Normalize protocol-relative URLs to https.
 */
export function normalizePublicUrl(url = '', fallbackBase = 'https://www.gilbut.co.kr') {
  const trimmed = String(url || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) return `${fallbackBase}${trimmed}`;
  return trimmed;
}

/**
 * Fetch text over HTTP/HTTPS with retry and timeout.
 */
export async function fetchPublicText(url, { retries = 2, timeoutMs = DEFAULT_TIMEOUT_MS, headers = {} } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'Accept-Language': 'ko-KR,ko;q=0.9,en;q=0.8',
          'User-Agent': DEFAULT_USER_AGENT,
          ...headers,
        },
      });
      clearTimeout(timer);
      if (res.status === 401 || res.status === 403 || res.status === 404) {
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

/**
 * POST form-urlencoded data over HTTP/HTTPS with retry and timeout.
 */
export async function postPublicForm(url, paramsObj, { retries = 1, timeoutMs = DEFAULT_TIMEOUT_MS, headers = {} } = {}) {
  const body = new URLSearchParams(paramsObj).toString();
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'Accept-Language': 'ko-KR,ko;q=0.9,en;q=0.8',
          'User-Agent': DEFAULT_USER_AGENT,
          ...headers,
        },
        body,
      });
      clearTimeout(timer);
      if (!res.ok) {
        lastError = new Error(`HTTP ${res.status}`);
        continue;
      }
      const text = await res.text();
      return { ok: true, status: res.status, text };
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
    }
  }
  return { ok: false, status: 0, text: '', error: lastError };
}

/**
 * Detect whether user input refers to a Gilbut book view URL, Gilbut search list URL, or bare bookcode.
 */
export function parseGilbutInput(rawInput) {
  const input = String(rawInput || '').trim();
  if (!input) return null;

  if (/^B[A-Z]?\d{4,}$/i.test(input)) {
    return { mode: 'gilbut_book', bookcode: input.toUpperCase() };
  }

  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!host.endsWith('gilbut.co.kr')) return null;

  const bookcode = parsed.searchParams.get('bookcode');
  if (parsed.pathname.includes('/book/view') && bookcode) {
    return { mode: 'gilbut_book', bookcode: bookcode.trim().toUpperCase() };
  }

  if (parsed.pathname.includes('/search/search_book_list')) {
    const merged = new URLSearchParams(parsed.searchParams);
    const rawHash = parsed.hash ? parsed.hash.replace(/^#/, '') : '';
    if (rawHash) {
      const hashParams = new URLSearchParams(rawHash);
      for (const [k, v] of hashParams.entries()) {
        merged.set(k, v);
      }
    }
    return {
      mode: 'gilbut_list',
      params: {
        code: merged.get('code') || '012000000',
        sub_code: merged.get('sub_code') || '',
        view_mode: merged.get('view_mode') || '',
        list_size: merged.get('list_size') || '15',
        order: merged.get('order') || 'date',
        descending: merged.get('descending') || 'true',
        page: merged.get('page') || '1',
      },
    };
  }

  return null;
}

function cleanGilbutBookTitle(rawTitle = '') {
  return decodeHtmlEntities(rawTitle)
    .replace(/\s*[|\-]\s*길벗.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeIsoDate(raw = '') {
  const s = String(raw || '');
  const ko = s.match(/(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (ko) {
    return `${ko[1]}-${ko[2].padStart(2, '0')}-${ko[3].padStart(2, '0')}`;
  }
  const m = s.match(/\b(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})\b/);
  if (!m) return '';
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}

function parseGilbutCardDetail(detailHtml = '') {
  const lines = String(detailHtml)
    .split(/<br\s*\/?>|\r?\n/i)
    .map((line) => stripHtmlTags(line))
    .filter(Boolean);
  let publishedDate = '';
  let author = '';
  for (const line of lines) {
    const dt = normalizeIsoDate(line);
    if (dt && !publishedDate) {
      publishedDate = dt;
    } else if (!/^￦|^[\d,]+\s*원$|^\d+\s*쪽$/.test(line) && !author) {
      author = line;
    }
  }
  return { publishedDate, author };
}

function extractMetaContent(html, attrName, attrValue) {
  const reA = new RegExp(
    `<meta[^>]+${attrName}=["']${attrValue}["'][^>]+content=["']([\\s\\S]*?)["']`,
    'i'
  );
  const reB = new RegExp(
    `<meta[^>]+content=["']([\\s\\S]*?)["'][^>]+${attrName}=["']${attrValue}["']`,
    'i'
  );
  const m = html.match(reA) || html.match(reB);
  return m ? decodeHtmlEntities(m[1]).trim() : '';
}

/**
 * Fetch Gilbut search_book_list_result cards without any auth bypass.
 */
export async function fetchGilbutSearchList(params = {}) {
  const query = new URLSearchParams({
    code: String(params.code || '012000000'),
    sub_code: String(params.sub_code || ''),
    view_mode: String(params.view_mode || ''),
    list_size: String(params.list_size || '15'),
    order: String(params.order || 'date'),
    descending: String(params.descending || 'true'),
    page: String(params.page || '1'),
  });
  const url = `https://www.gilbut.co.kr/search/search_book_list_result?${query.toString()}`;
  const res = await fetchPublicText(url, {
    retries: 2,
    headers: { Referer: 'https://www.gilbut.co.kr/search/search_book_list' },
  });
  if (!res.ok || !res.text) {
    throw new Error(`길벗 도서 목록을 불러오지 못했습니다 (HTTP ${res.status || 'network'}).`);
  }

  const html = res.text;
  const totalMatch = html.match(/전체\s*<strong[^>]*>([\d,]+)<\/strong>|total[_-]?cnt[^>]*>([\d,]+)/i);
  const totalCount = totalMatch
    ? Number((totalMatch[1] || totalMatch[2] || '0').replace(/,/g, ''))
    : undefined;

  const parts = html.split(/<li\b[^>]*class=["'][^"']*\blist_el\b[^"']*["'][^>]*>/i).slice(1);
  const items = [];
  const seen = new Set();

  for (const rawPart of parts) {
    const chunk = rawPart.split(/<\/li>/i)[0] || rawPart;
    const codeMatch = chunk.match(/bookcode=([A-Z0-9]{4,})/i);
    if (!codeMatch) continue;
    const bookcode = codeMatch[1].toUpperCase();
    if (seen.has(bookcode)) continue;
    seen.add(bookcode);

    const titleMatch = chunk.match(/<span[^>]*class=["'][^"']*\btitle\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
    const descMatch = chunk.match(/<span[^>]*class=["'][^"']*\bdesc\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
    const detailMatch = chunk.match(/<span[^>]*class=["'][^"']*\bdetail\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
    const imgMatch = chunk.match(/<img[^>]+src=["']([^"']+)["']/i);
    const hasMp3Badge =
      /<a[^>]+#MP3[^>]*class=["'][^"']*\bon\b/i.test(chunk) ||
      /<a[^>]+class=["'][^"']*\bon\b[^"']*["'][^>]+#MP3/i.test(chunk);
    const { publishedDate, author } = parseGilbutCardDetail(detailMatch ? detailMatch[1] : '');

    items.push({
      bookcode,
      title: titleMatch ? stripHtmlTags(titleMatch[1]) : bookcode,
      description: descMatch ? stripHtmlTags(descMatch[1]) : '',
      author,
      publishedDate,
      coverImageUrl: imgMatch
        ? normalizePublicUrl(imgMatch[1])
        : `https://gimg.gilbut.co.kr/book/${bookcode}/rn_view_${bookcode}.jpg`,
      hasMp3Badge,
      bookUrl: `https://www.gilbut.co.kr/book/view?bookcode=${bookcode}#MP3`,
    });
  }

  let maxPage = Number(query.get('page') || 1);
  const pageMatches = html.matchAll(/goPage\(\s*'book'\s*,\s*(\d+)\s*\)/g);
  for (const pm of pageMatches) {
    const n = Number(pm[1]);
    if (Number.isFinite(n) && n > maxPage) maxPage = n;
  }

  return {
    params: Object.fromEntries(query.entries()),
    totalCount,
    maxPage,
    items,
  };
}

/**
 * Fetch ALL pages of a Gilbut search category at once (list_size=100) for local admin caching.
 */
export async function fetchGilbutSearchListAllPages(params = {}) {
  const baseParams = {
    code: String(params.code || '012000000'),
    sub_code: String(params.sub_code || ''),
    view_mode: String(params.view_mode || ''),
    list_size: '100',
    order: String(params.order || 'date'),
    descending: String(params.descending || 'true'),
  };

  const allItems = [];
  const seenCodes = new Set();
  const appendUnique = (items) => {
    let added = 0;
    for (const item of items) {
      if (!seenCodes.has(item.bookcode)) {
        seenCodes.add(item.bookcode);
        allItems.push(item);
        added += 1;
      }
    }
    return added;
  };

  const first = await fetchGilbutSearchList({ ...baseParams, page: '1' });
  appendUnique(first.items);

  let highestPageKnown = Math.min(25, Math.max(1, first.maxPage || 1));
  let curPage = 2;
  while (curPage <= highestPageKnown) {
    const batchPages = [];
    for (let i = 0; i < 3 && curPage + i <= highestPageKnown; i += 1) {
      batchPages.push(curPage + i);
    }
    const results = await Promise.all(
      batchPages.map((p) => fetchGilbutSearchList({ ...baseParams, page: String(p) }))
    );
    let anyAdded = false;
    for (const res of results) {
      if (res.maxPage && res.maxPage > highestPageKnown) {
        highestPageKnown = Math.min(25, res.maxPage);
      }
      if (appendUnique(res.items) > 0) anyAdded = true;
    }
    if (!anyAdded) break;
    curPage += batchPages.length;
  }

  return {
    params: { ...baseParams, page: 'all' },
    totalCount: allItems.length,
    items: allItems,
  };
}

/**
 * Fetch publicly available HTML5 <audio> MP3 tracks for a Gilbut book.
 * Never bypasses login or purchase/quiz gates (`buybook_chk` / `prim_buybook_chk`).
 */
export async function fetchGilbutBookPublicAudio(rawBookcode, selectedTypeName = '') {
  const bookcode = String(rawBookcode || '').trim().toUpperCase();
  if (!/^[A-Z]{1,4}\d{4,}$/.test(bookcode)) {
    throw new Error(`유효하지 않은 길벗 bookcode입니다: ${rawBookcode}`);
  }

  const bookUrl = `https://www.gilbut.co.kr/book/view?bookcode=${encodeURIComponent(bookcode)}`;
  const [viewRes, pdsRes] = await Promise.all([
    fetchPublicText(bookUrl, { retries: 2 }),
    postPublicForm(
      'https://www.gilbut.co.kr/book/pds_list',
      { pds_type: 'PD01', bookcode },
      { retries: 1, headers: { Referer: bookUrl } }
    ),
  ]);

  if (!viewRes.ok || !viewRes.text) {
    throw new Error(`길벗 도서 페이지를 열 수 없습니다 (HTTP ${viewRes.status || 'network'}).`);
  }

  const html = viewRes.text;
  const ogTitle = extractMetaContent(html, 'property', 'og:title');
  const titleTag = (html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '';
  const heading = (html.match(/<h[12][^>]*class=["'][^"']*title[^"']*["'][^>]*>([\s\S]*?)<\/h[12]>/i) || [])[1] || '';
  const title =
    cleanGilbutBookTitle(ogTitle) ||
    stripHtmlTags(heading) ||
    cleanGilbutBookTitle(titleTag) ||
    bookcode;
  const description =
    extractMetaContent(html, 'property', 'og:description') ||
    extractMetaContent(html, 'name', 'description') ||
    `${title} 공식 오디오 MP3`;
  const coverImageUrl =
    normalizePublicUrl(extractMetaContent(html, 'property', 'og:image')) ||
    `https://gimg.gilbut.co.kr/book/${bookcode}/rn_view_${bookcode}.jpg`;
  const ddDateMatch =
    html.match(/<dt[^>]*>\s*(?:발행일|출간일|출간|등록일)\s*<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/i) ||
    html.match(/<dd[^>]*>\s*(\d{4}[-.]\d{2}[-.]\d{2})\s*<\/dd>/i);
  const publishedDate = normalizeIsoDate(ddDateMatch ? ddDateMatch[1] : '');
  const bookMeta = extractGilbutBookMetadata(html, publishedDate);

  const pdsHtml = pdsRes.ok ? pdsRes.text : '';
  const accLabels = [];
  const labelRe = /<(?:a|button)[^>]*class=["'][^"']*btn_accmenu[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|button)>/gi;
  let lm;
  while ((lm = labelRe.exec(pdsHtml)) !== null) {
    accLabels.push({ index: lm.index, label: stripHtmlTags(lm[1]) });
  }

  const groups = [];
  const seenType = new Set();
  const playRe = /handlePlayAll\(\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*'([^']*)'/g;
  let pm;
  while ((pm = playRe.exec(pdsHtml)) !== null) {
    const typename = pm[1].trim();
    if (!typename || seenType.has(typename)) continue;
    seenType.add(typename);

    let groupLabel = `MP3 (${typename})`;
    for (const lbl of accLabels) {
      if (lbl.index < pm.index && lbl.label) {
        groupLabel = lbl.label;
      }
    }
    groups.push({ typename, label: groupLabel });
  }

  const targetGroups =
    selectedTypeName && groups.some((g) => g.typename === selectedTypeName)
      ? groups.filter((g) => g.typename === selectedTypeName)
      : groups;

  const groupResults = [];
  const allTracks = [];
  const seenTrackUrls = new Set();

  for (const grp of targetGroups) {
    const listUrl =
      `https://www.gilbut.co.kr/book/get_mp3_list?bookcode=${encodeURIComponent(bookcode)}` +
      `&typename=${encodeURIComponent(grp.typename)}`;
    const listRes = await fetchPublicText(listUrl, {
      retries: 1,
      headers: { Referer: bookUrl },
    });
    if (!listRes.ok || !listRes.text) continue;

    let json;
    try {
      json = JSON.parse(listRes.text);
    } catch {
      continue;
    }

    const rawList = Array.isArray(json?.mp3_list) ? json.mp3_list : [];
    const tracks = [];
    for (const item of rawList) {
      const audioUri = normalizePublicUrl(item?.url || '');
      if (!audioUri || !/^https?:\/\//i.test(audioUri) || !/\.mp3(?:[?#].*)?$/i.test(audioUri)) {
        continue;
      }
      if (seenTrackUrls.has(audioUri)) continue;
      seenTrackUrls.add(audioUri);

      const rawName = String(item?.filename || audioUri.split('/').pop() || '').trim();
      const baseName = rawName.replace(/\.mp3$/i, '') || `Track ${allTracks.length + 1}`;
      const trackTitle =
        targetGroups.length > 1 && grp.label && !baseName.startsWith(grp.label)
          ? `[${grp.label}] ${baseName}`
          : baseName;

      const track = {
        idx: String(item?.idx || allTracks.length + 1),
        typename: grp.typename,
        groupLabel: grp.label,
        filename: rawName,
        title: trackTitle,
        audioUri,
        durationSeconds: 180,
      };
      tracks.push(track);
      allTracks.push(track);
    }

    if (tracks.length > 0) {
      groupResults.push({
        typename: grp.typename,
        label: grp.label,
        trackCount: tracks.length,
      });
    }
  }

  const gatedOrEmpty = allTracks.length === 0;
  let gateReason = '';
  if (gatedOrEmpty) {
    const hasAuthCheck = /buybook_chk|prim_buybook_chk|로그인\s*후/i.test(pdsHtml);
    gateReason = hasAuthCheck
      ? '공개 <audio> 스트림 없음 (로그인/도서인증 필요)'
      : '공개 <audio> MP3 트랙 없음';
  }

  return {
    bookcode,
    bookUrl: `${bookUrl}#MP3`,
    title,
    description,
    publishedDate: bookMeta.publicationDate || publishedDate,
    coverImageUrl,
    bookMeta,
    groups: groupResults,
    tracks: allTracks,
    trackCount: allTracks.length,
    gatedOrEmpty,
    gateReason,
  };
}

function extractXmlTag(block, tagNames) {
  for (const tag of tagNames) {
    const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i');
    const m = block.match(re);
    if (m) return decodeHtmlEntities(m[1]).trim();
  }
  return '';
}

function parseItunesDuration(raw) {
  const s = String(raw || '').trim();
  if (!s) return 0;
  if (/^\d+$/.test(s)) return Number(s);
  const parts = s.split(':').map((p) => Number(p.trim()));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

/**
 * Fetch and parse a public RSS 2.0 podcast audio feed into playable MP3 tracks.
 */
export async function fetchRssAudioFeed(rssUrl) {
  const cleanUrl = String(rssUrl || '').trim();
  if (!/^https?:\/\//i.test(cleanUrl)) {
    throw new Error('올바른 http(s) RSS URL을 입력해 주세요.');
  }

  const res = await fetchPublicText(cleanUrl, { retries: 2 });
  if (!res.ok || !res.text) {
    throw new Error(`RSS 피드를 불러오지 못했습니다 (HTTP ${res.status || 'network'}).`);
  }

  const xml = res.text;
  if (!/<rss\b|<channel\b/i.test(xml)) {
    throw new Error('유효한 RSS 2.0 XML 피드가 아닙니다.');
  }

  const channelHeader = xml.split(/<item\b/i)[0] || xml;
  const title = stripHtmlTags(extractXmlTag(channelHeader, ['title'])) || cleanUrl;
  const description = stripHtmlTags(
    extractXmlTag(channelHeader, ['itunes:summary', 'description'])
  );
  const rawLang = extractXmlTag(channelHeader, ['language']).toLowerCase();
  const itunesImg =
    (channelHeader.match(/<itunes:image[^>]+href=["']([^"']+)["']/i) || [])[1] || '';
  const channelImg = extractXmlTag(
    (channelHeader.match(/<image\b[^>]*>([\s\S]*?)<\/image>/i) || [])[1] || '',
    ['url']
  );
  const coverImageUrl = normalizePublicUrl(itunesImg || channelImg);
  const channelPubRaw = extractXmlTag(channelHeader, ['pubDate', 'lastBuildDate', 'dc:date']);
  const channelPubTs = channelPubRaw ? Date.parse(channelPubRaw) : NaN;
  const channelPublishedDate = Number.isFinite(channelPubTs)
    ? new Date(channelPubTs).toISOString().slice(0, 10)
    : '';

  const itemBlocks = xml.split(/<item\b[^>]*>/i).slice(1);
  const tracks = [];
  const seenUrls = new Set();

  for (const rawBlock of itemBlocks) {
    const block = rawBlock.split(/<\/item>/i)[0] || rawBlock;
    const encTag = (block.match(/<enclosure\b[^>]*>/i) || [])[0] || '';
    const encUrl =
      (encTag.match(/\burl=["']([^"']+)["']/i) || [])[1] || '';
    const encType =
      (encTag.match(/\btype=["']([^"']+)["']/i) || [])[1] || '';

    const audioUri = normalizePublicUrl(decodeHtmlEntities(encUrl));
    if (!audioUri || !/^https?:\/\//i.test(audioUri)) continue;
    const looksAudio =
      /^audio\//i.test(encType) ||
      /\.(?:mp3|m4a|aac|ogg)(?:[?#].*)?$/i.test(audioUri);
    if (!looksAudio) continue;
    if (seenUrls.has(audioUri)) continue;
    seenUrls.add(audioUri);

    const itemTitle = stripHtmlTags(extractXmlTag(block, ['title'])) || `Episode ${tracks.length + 1}`;
    const pubDateRaw = extractXmlTag(block, ['pubDate', 'dc:date', 'published', 'updated']);
    const parsedTs = pubDateRaw ? Date.parse(pubDateRaw) : NaN;
    const publishedAt = Number.isFinite(parsedTs) ? new Date(parsedTs).toISOString() : undefined;
    const durationSeconds = parseItunesDuration(extractXmlTag(block, ['itunes:duration'])) || 180;
    const itemImg =
      (block.match(/<itunes:image[^>]+href=["']([^"']+)["']/i) || [])[1] || '';

    tracks.push({
      title: itemTitle,
      audioUri,
      durationSeconds,
      publishedAt,
      thumbUrl: normalizePublicUrl(itemImg) || coverImageUrl,
    });
  }

  const latestTrackDate = tracks
    .map((t) => (t.publishedAt ? t.publishedAt.slice(0, 10) : ''))
    .filter(Boolean)
    .sort()
    .pop() || '';

  return {
    rssUrl: cleanUrl,
    title,
    description,
    publishedDate: channelPublishedDate || latestTrackDate,
    coverImageUrl,
    languageHint: rawLang.startsWith('ja')
      ? 'ja'
      : rawLang.startsWith('de')
        ? 'de'
        : rawLang.startsWith('zh')
          ? 'zh'
          : 'en',
    tracks,
    trackCount: tracks.length,
  };
}

function naturalCompareStrings(a, b) {
  const re = /(\d+|\D+)/g;
  const ta = a.toLowerCase().match(re) ?? [a.toLowerCase()];
  const tb = b.toLowerCase().match(re) ?? [b.toLowerCase()];
  const len = Math.min(ta.length, tb.length);
  for (let i = 0; i < len; i += 1) {
    if (ta[i] === tb[i]) continue;
    const na = Number(ta[i]);
    const nb = Number(tb[i]);
    if (!Number.isNaN(na) && /^\d+$/.test(ta[i]) && !Number.isNaN(nb) && /^\d+$/.test(tb[i])) {
      if (na !== nb) return na - nb;
      if (ta[i].length !== tb[i].length) return ta[i].length - tb[i].length;
      continue;
    }
    return ta[i] < tb[i] ? -1 : 1;
  }
  return ta.length - tb.length;
}

function decodeZipEntryName(nameBytes, isUtf8Flag) {
  if (isUtf8Flag) {
    return new TextDecoder('utf-8').decode(nameBytes);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(nameBytes);
  } catch {
    // Legacy Korean ZIPs store names as CP949/EUC-KR. WHATWG `euc-kr` decodes CP949,
    // and `windows-949` is tried as an explicit alias fallback.
    try {
      return new TextDecoder('euc-kr').decode(nameBytes);
    } catch {
      try {
        return new TextDecoder('windows-949').decode(nameBytes);
      } catch {
        return new TextDecoder('utf-8').decode(nameBytes);
      }
    }
  }
}

/**
 * Detect whether raw input is a direct HTTP(S) URL to a .zip archive.
 */
export function isDirectZipUrl(rawInput) {
  const input = String(rawInput || '').trim();
  if (!/^https?:\/\//i.test(input)) return false;
  try {
    const parsed = new URL(input);
    return /\.zip$/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

/**
 * Inspects a remote HTTP-Range ZIP archive's Central Directory (~64KB tail read)
 * and yields individual playable audio track URIs without downloading the full ZIP.
 */
export async function parseZipCentralDirectoryOverHttp(zipUrl, { referer = '' } = {}) {
  const cleanUrl = String(zipUrl || '').split('#')[0].trim();
  const baseHeaders = {
    'User-Agent': DEFAULT_USER_AGENT,
    ...(referer ? { Referer: referer } : {}),
  };

  let acceptRanges = '';
  let totalSize = 0;
  let lastModifiedRaw = '';

  try {
    const headRes = await fetch(cleanUrl, { method: 'HEAD', headers: baseHeaders });
    if (headRes.ok) {
      acceptRanges = (headRes.headers.get('accept-ranges') || '').toLowerCase();
      totalSize = Number(headRes.headers.get('content-length') || 0);
      lastModifiedRaw = headRes.headers.get('last-modified') || '';
    }
  } catch {
    // Some servers/CDNs reject HEAD; fall back to 1-byte Range GET below
  }

  if (!Number.isFinite(totalSize) || totalSize < 22) {
    const probeRes = await fetch(cleanUrl, {
      headers: { ...baseHeaders, Range: 'bytes=0-0' },
    });
    if (probeRes.status !== 206 && probeRes.status !== 200) {
      throw new Error(`ZIP 메타 조회 실패 (HTTP ${probeRes.status})`);
    }
    if (!lastModifiedRaw) {
      lastModifiedRaw = probeRes.headers.get('last-modified') || '';
    }
    const contentRange = probeRes.headers.get('content-range') || '';
    const crMatch = contentRange.match(/\/(\d+)\s*$/);
    if (crMatch) {
      totalSize = Number(crMatch[1]);
      acceptRanges = 'bytes';
    } else if (probeRes.status === 200) {
      acceptRanges = (probeRes.headers.get('accept-ranges') || '').toLowerCase();
      totalSize = Number(probeRes.headers.get('content-length') || 0);
    }
    try {
      await probeRes.body?.cancel();
    } catch {}
  }

  if (!Number.isFinite(totalSize) || totalSize < 22) {
    throw new Error('ZIP 파일 크기를 확인할 수 없습니다.');
  }
  if (acceptRanges === 'none') {
    throw new Error('서버가 HTTP Range 부분 요청을 지원하지 않습니다.');
  }

  const fetchRangeBuffer = async (start, end) => {
    const res = await fetch(cleanUrl, {
      headers: { ...baseHeaders, Range: `bytes=${start}-${end}` },
    });
    if (res.status !== 206 && res.status !== 200) {
      throw new Error(`ZIP Range 요청 실패 (HTTP ${res.status})`);
    }
    return Buffer.from(await res.arrayBuffer());
  };

  const tailStart = Math.max(0, totalSize - 65536);
  const tailBuf = await fetchRangeBuffer(tailStart, totalSize - 1);

  let eocdOffset = -1;
  for (let i = tailBuf.length - 22; i >= 0; i -= 1) {
    if (tailBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('ZIP Central Directory 끝(EOCD)을 찾을 수 없습니다.');
  }

  const entriesCount = tailBuf.readUInt16LE(eocdOffset + 10);
  const cdSize = tailBuf.readUInt32LE(eocdOffset + 12);
  const cdOffset = tailBuf.readUInt32LE(eocdOffset + 16);

  let cdBuf;
  if (cdOffset >= tailStart && cdOffset + cdSize <= totalSize) {
    const relStart = cdOffset - tailStart;
    cdBuf = tailBuf.subarray(relStart, relStart + cdSize);
  } else {
    cdBuf = await fetchRangeBuffer(cdOffset, cdOffset + cdSize - 1);
  }

  const tracks = [];
  let cursor = 0;
  for (let i = 0; i < entriesCount && cursor + 46 <= cdBuf.length; i += 1) {
    if (cdBuf.readUInt32LE(cursor) !== 0x02014b50) break;
    const flags = cdBuf.readUInt16LE(cursor + 8);
    const method = cdBuf.readUInt16LE(cursor + 10);
    const csize = cdBuf.readUInt32LE(cursor + 20);
    const usize = cdBuf.readUInt32LE(cursor + 24);
    const fnLen = cdBuf.readUInt16LE(cursor + 28);
    const exLen = cdBuf.readUInt16LE(cursor + 30);
    const cmLen = cdBuf.readUInt16LE(cursor + 32);
    const localOffset = cdBuf.readUInt32LE(cursor + 42);
    const nameEnd = cursor + 46 + fnLen;
    if (nameEnd > cdBuf.length) break;

    const entryPath = decodeZipEntryName(cdBuf.subarray(cursor + 46, nameEnd), Boolean(flags & 0x0800));
    cursor += 46 + fnLen + exLen + cmLen;

    if (!entryPath || entryPath.endsWith('/')) continue;
    if (entryPath.includes('__MACOSX/') || entryPath.split('/').pop()?.startsWith('.')) continue;
    if (!/\.(?:mp3|m4a|wav)$/i.test(entryPath)) continue;
    if ((method !== 0 && method !== 8) || csize <= 0) continue;

    const baseName = entryPath.split('/').pop() || entryPath;
    const title = baseName.replace(/\.(?:mp3|m4a|wav)$/i, '').replace(/[_]+/g, ' ').trim();
    const audioUri =
      `${cleanUrl}#zip=offset:${localOffset},csize:${csize},usize:${usize || csize},method:${method}`;

    tracks.push({
      zipPath: entryPath,
      filename: baseName,
      title: title || baseName,
      audioUri,
      offset: localOffset,
      csize,
      usize: usize || csize,
      method,
      durationSeconds: 180,
    });
  }

  tracks.sort((a, b) => naturalCompareStrings(a.zipPath, b.zipPath));
  const lmTs = lastModifiedRaw ? Date.parse(lastModifiedRaw) : NaN;
  const lastModifiedDate = Number.isFinite(lmTs) ? new Date(lmTs).toISOString().slice(0, 10) : '';
  return {
    zipUrl: cleanUrl,
    totalZipBytes: totalSize,
    lastModifiedDate,
    tracks,
  };
}

function deriveTitleFromZipUrl(zipUrl) {
  try {
    const parsed = new URL(zipUrl);
    const rawName = decodeURIComponent(parsed.pathname.split('/').pop() || 'audio.zip');
    const clean = rawName
      .replace(/\.zip$/i, '')
      .replace(/[_+]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return clean || parsed.hostname;
  } catch {
    return 'Public ZIP Audio';
  }
}

/**
 * Inspects any public HTTPS/HTTP ZIP archive supporting HTTP Range and returns
 * track byte-range entries without downloading the full ZIP archive.
 */
export async function fetchPublicZipAudio(rawZipUrl, { referer = '' } = {}) {
  const cleanUrl = String(rawZipUrl || '').split('#')[0].trim();
  if (!isDirectZipUrl(cleanUrl)) {
    throw new Error('올바른 http(s) .zip 파일 URL을 입력해 주세요.');
  }

  let effectiveReferer = referer;
  if (!effectiveReferer) {
    try {
      effectiveReferer = `${new URL(cleanUrl).origin}/`;
    } catch {
      effectiveReferer = '';
    }
  }

  const parsed = await parseZipCentralDirectoryOverHttp(cleanUrl, {
    referer: effectiveReferer,
  });
  const title = deriveTitleFromZipUrl(parsed.zipUrl);
  const gatedOrEmpty = parsed.tracks.length === 0;
  return {
    zipUrl: parsed.zipUrl,
    title,
    description: `${title} MP3 ZIP 오디오`,
    publishedDate: parsed.lastModifiedDate || '',
    totalZipBytes: parsed.totalZipBytes,
    tracks: parsed.tracks,
    trackCount: parsed.tracks.length,
    gatedOrEmpty,
    gateReason: gatedOrEmpty ? 'ZIP 내부에 재생 가능한 MP3/M4A/WAV 트랙이 없습니다.' : '',
  };
}

/**
 * Detect whether user input refers to a Nexusbook MP3 list URL, book details URL, or bare NX bookID.
 */
export function parseNexusbookInput(rawInput) {
  const input = String(rawInput || '').trim();
  if (!input) return null;

  const bareNx = input.match(/^NX(\d{2,})$/i);
  if (bareNx) {
    return { mode: 'nexus_book', bookID: bareNx[1] };
  }

  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!host.endsWith('nexusbook.com')) return null;

  const bookID = parsed.searchParams.get('bookID') || parsed.searchParams.get('pID');
  if (
    (parsed.pathname.includes('/book_details.asp') || parsed.pathname.includes('/stream/')) &&
    bookID
  ) {
    return { mode: 'nexus_book', bookID: bookID.trim() };
  }

  if (parsed.pathname.includes('/innerFile/mp3')) {
    return {
      mode: 'nexus_list',
      listPrice: parsed.searchParams.get('listPrice') || '2',
      listCate: parsed.searchParams.get('listCate') || '',
    };
  }

  return null;
}

function inferLanguageHintFromCategory(categoryPath = '', title = '') {
  const txt = `${categoryPath} ${title}`.toLowerCase();
  if (/일본어|jlpt|jpt|[\u3040-\u30ff]/.test(txt)) return 'ja';
  if (/독일어|german|deutsch/.test(txt)) return 'de';
  if (/중국어|hsk|한어|[\u4e00-\u9fff]/.test(categoryPath)) return 'zh';
  if (/스페인|프랑스|베트남|인도네시아|러시아|아랍|태국|기타언어/.test(categoryPath)) return 'other';
  return 'en';
}

function parseNexusbookListHtml(html) {
  let maxPage = 1;
  for (const m of html.matchAll(/pagecount_go_new\([^,]+,\s*(\d+)/gi)) {
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > maxPage) maxPage = n;
  }

  const parts = html.split(/<li\s+class=['"]object-list['"][^>]*>/i).slice(1);
  const items = [];
  for (const rawPart of parts) {
    const chunk = rawPart.split(/<\/li>/i)[0] || rawPart;
    const bookIdMatch =
      chunk.match(/bookID=['"](\d+)['"]/i) || rawPart.match(/bookID=['"](\d+)['"]/i);
    if (!bookIdMatch) continue;
    const bookID = bookIdMatch[1];

    const titleMatch = chunk.match(/<dd[^>]*class=['"]object-list-title['"][^>]*>([\s\S]*?)<\/dd>/i);
    const imgMatch = chunk.match(/<img[^>]+src=['"]([^'"]+)['"]/i);
    const subMatches = [...chunk.matchAll(/<dd[^>]*class=['"]object-list-sub['"][^>]*>([\s\S]*?)<\/dd>/gi)];
    let author = '';
    let categoryPath = '';
    let priceText = '';
    for (const sm of subMatches) {
      const line = stripHtmlTags(sm[1]).replace(/^[ㆍ·•]\s*/, '');
      if (line.startsWith('저자')) author = line.replace(/^저자\s*:\s*/, '').trim();
      else if (line.startsWith('분야')) categoryPath = line.replace(/^분야\s*:\s*/, '').trim();
      else if (line.startsWith('가격')) priceText = line.replace(/^가격\s*:\s*/, '').trim();
    }
    const sampleMatch = chunk.match(/class=['"]listenBtn['"][^>]*itemID=['"](\d+)['"]/i);

    const title = titleMatch ? stripHtmlTags(titleMatch[1]) : `Nexus Book ${bookID}`;
    items.push({
      bookID,
      title,
      author,
      categoryPath,
      languageHint: inferLanguageHintFromCategory(categoryPath, title),
      priceText,
      coverImageUrl: imgMatch
        ? normalizePublicUrl(imgMatch[1], 'https://www.nexusbook.com')
        : `https://www.nexusbook.com/fileData/thumbnail/books/thum_bookCover_${bookID}_100.jpg`,
      hasSampleBtn: Boolean(sampleMatch),
      sampleItemId: sampleMatch ? sampleMatch[1] : '',
      bookUrl: `https://www.nexusbook.com/innerFile/book/book_details.asp?bookID=${bookID}`,
    });
  }

  return { maxPage, items };
}

/**
 * Fetches ALL pages of Nexusbook's free MP3 directory for local admin caching.
 */
export async function fetchNexusbookListAllPages({ listPrice = '2', listCate = '' } = {}) {
  const buildPageUrl = (page) =>
    `https://www.nexusbook.com/innerFile/mp3/index.asp?menu_idx=&page=${page}&pagecnt=20&listID=&listCate=${encodeURIComponent(listCate)}&listBrand=&listPrice=${encodeURIComponent(listPrice)}&listWord=&searchWord=&searchMenu=&listOrder=&prePage=&viewType=&bookID=&mp3_tab=`;

  const firstRes = await fetchPublicText(buildPageUrl(1), { retries: 2 });
  if (!firstRes.ok || !firstRes.text) {
    throw new Error(`넥서스북 목록을 불러오지 못했습니다 (HTTP ${firstRes.status || 'network'}).`);
  }

  const first = parseNexusbookListHtml(firstRes.text);
  const maxPage = Math.min(120, Math.max(1, first.maxPage));
  const seenIds = new Set();
  const allItems = [];
  const pushItems = (list) => {
    for (const item of list) {
      if (!seenIds.has(item.bookID)) {
        seenIds.add(item.bookID);
        allItems.push(item);
      }
    }
  };
  pushItems(first.items);

  const remainingPages = Array.from({ length: maxPage - 1 }, (_, i) => i + 2);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(6, remainingPages.length) }, async () => {
    while (cursor < remainingPages.length) {
      const p = remainingPages[cursor];
      cursor += 1;
      try {
        const res = await fetchPublicText(buildPageUrl(p), { retries: 1 });
        if (res.ok && res.text) {
          const parsed = parseNexusbookListHtml(res.text);
          pushItems(parsed.items);
        }
      } catch {
        // Ignore single page transient failure
      }
    }
  });
  await Promise.all(workers);

  return {
    listPrice,
    maxPage,
    totalCount: allItems.length,
    items: allItems,
  };
}

/**
 * Fetches public unauthenticated MP3 ZIP archives from a Nexusbook book_details page
 * and parses internal track byte ranges via 64KB HTTP Range requests.
 * Never bypasses login-gated archives (`fileDownload_auth` / `loginFlag="0"`).
 */
export async function fetchNexusbookBookPublicZipAudio(rawBookID) {
  const bookID = String(rawBookID || '').replace(/^NX/i, '').trim();
  if (!/^\d{2,}$/.test(bookID)) {
    throw new Error(`유효하지 않은 넥서스북 bookID입니다: ${rawBookID}`);
  }

  const bookUrl = `https://www.nexusbook.com/innerFile/book/book_details.asp?bookID=${encodeURIComponent(bookID)}`;
  const res = await fetchPublicText(bookUrl, { retries: 2 });
  if (!res.ok || !res.text) {
    throw new Error(`넥서스북 도서 페이지를 열 수 없습니다 (HTTP ${res.status || 'network'}).`);
  }

  const html = res.text;
  const titleMatch = html.match(/<div[^>]*class=['"]dl_right['"][^>]*>[\s\S]*?<dt>([\s\S]*?)<\/dt>/i);
  const title = stripHtmlTags(titleMatch ? titleMatch[1] : '') || `Nexus Book ${bookID}`;
  const authorMatch = html.match(/저자[\s\S]*?<span[^>]*class=['"][^'"]*fill[^'"]*['"][^>]*>([\s\S]*?)<\/span>/i);
  const author = stripHtmlTags(authorMatch ? authorMatch[1] : '');
  const pubMatch =
    html.match(/발행일[\s\S]*?<span[^>]*class=['"]fill['"][^>]*>([\s\S]*?)<\/span>/i) ||
    html.match(/(?:출간일|출간|등록일|등록)[\s\S]*?<span[^>]*class=['"]fill['"][^>]*>([\s\S]*?)<\/span>/i);
  const publishedDate = normalizeIsoDate(stripHtmlTags(pubMatch ? pubMatch[1] : ''));
  const isbnMatch = html.match(/ISBN[\s\S]*?<span[^>]*class=['"][^'"]*fill[^'"]*['"][^>]*>([\s\S]*?)<\/span>/i);
  const pageMatch = html.match(/분량[\s\S]*?<span[^>]*class=['"][^'"]*fill[^'"]*['"][^>]*>([\s\S]*?)<\/span>/i);
  const priceMatch = html.match(/종이책\s*정가[\s\S]*?<span[^>]*class=['"][^'"]*fill[^'"]*['"][^>]*>([\s\S]*?)<\/span>/i);
  const introBlockMatch = html.match(/<div[^>]*class=['"][^'"]*bookIntro[^'"]*['"][^>]*>([\s\S]*?)<\/div>/i);
  const tocSectionMatch = html.match(
    /<div[^>]*class=['"][^'"]*contentTab3[^'"]*['"][^>]*>([\s\S]*?)<div[^>]*class=['"][^'"]*contentTab4/i
  );
  const tocBlockMatch =
    tocSectionMatch ??
    html.match(/<div[^>]*class=['"][^'"]*(?:bookContents|bookToc)[^'"]*['"][^>]*>([\s\S]*?)<\/div>/i);
  const bookMeta = {
    price: stripHtmlTags(priceMatch ? priceMatch[1] : ''),
    isbn: stripHtmlTags(isbnMatch ? isbnMatch[1] : ''),
    publicationDate: publishedDate,
    pageCount: stripHtmlTags(pageMatch ? pageMatch[1] : ''),
    author,
    bookLevelLabel: '',
    bookIntro: htmlFragmentToPlainText(introBlockMatch ? introBlockMatch[1] : ''),
    tableOfContents: htmlFragmentToPlainText(tocBlockMatch ? tocBlockMatch[1] : ''),
  };
  const cateMatch = html.match(/class=['"][^'"]*searchCate[^'"]*['"][^>]*>([\s\S]*?)<\/span>/i);
  const categoryPath = stripHtmlTags(cateMatch ? cateMatch[1] : '');
  const imgMatch = html.match(/<dd[^>]*class=['"]coverimg['"][^>]*>\s*<img[^>]+src=['"]([^'"]+)['"]/i);
  const coverImageUrl = imgMatch
    ? normalizePublicUrl(imgMatch[1], 'https://www.nexusbook.com')
    : `https://www.nexusbook.com/fileData/thumbnail/books/thum_bookCover_${bookID}_215.jpg`;

  const mp3Section = html.split(/class=["']article mp3["']/i)[1]?.split(/class=["']article /i)[0] || '';
  const hasLoginGate =
    /fileDownload_auth/i.test(mp3Section) ||
    /downBtn[^>]*loginFlag=['"]0['"]/i.test(mp3Section);
  const fileIds = [];
  const seenFileIds = new Set();
  for (const m of mp3Section.matchAll(/class=['"]fileDownload['"][^>]*fileID=['"](\d+)['"]/gi)) {
    if (!seenFileIds.has(m[1])) {
      seenFileIds.add(m[1]);
      fileIds.push(m[1]);
    }
  }

  const zipUrls = [];
  const tracks = [];
  let totalZipBytes = 0;

  if (!hasLoginGate && fileIds.length > 0) {
    for (const fileID of fileIds) {
      const ajaxUrl =
        `https://www.nexusbook.com/include/xmlhttp/down_ajax.asp?tbName=tb_book_file&fileID=${encodeURIComponent(fileID)}&fileOrder=`;
      const ajaxRes = await fetchPublicText(ajaxUrl, {
        retries: 1,
        headers: { Referer: bookUrl },
      });
      if (!ajaxRes.ok || !ajaxRes.text) continue;
      const rawPath = ajaxRes.text.replace(/<script[\s\S]*?<\/script>/gi, '').trim();
      if (!/\.zip$/i.test(rawPath)) continue;
      const zipUrl = normalizePublicUrl(rawPath, 'https://www.nexusbook.com');
      if (zipUrls.includes(zipUrl)) continue;
      zipUrls.push(zipUrl);

      try {
        const zipMeta = await parseZipCentralDirectoryOverHttp(zipUrl, { referer: bookUrl });
        totalZipBytes += zipMeta.totalZipBytes;
        for (const tr of zipMeta.tracks) {
          tracks.push(tr);
        }
      } catch {
        // Non-range or broken archive skipped cleanly
      }
    }
  }

  const gatedOrEmpty = tracks.length === 0;
  let gateReason = '';
  if (gatedOrEmpty) {
    gateReason = hasLoginGate
      ? '로그인/도서인증 필요'
      : zipUrls.length > 0
        ? 'ZIP 내 재생 가능한 MP3 없음 또는 Range 미지원'
        : '공개 ZIP 파일 없음';
  }

  return {
    bookID,
    bookUrl,
    title,
    description: `${title}${author ? ` (${author})` : ''} 공식 MP3`,
    author,
    publishedDate,
    bookMeta,
    categoryPath,
    languageHint: inferLanguageHintFromCategory(categoryPath, title),
    coverImageUrl,
    zipUrl: zipUrls[0] || '',
    zipUrls,
    totalZipBytes,
    tracks,
    trackCount: tracks.length,
    gatedOrEmpty,
    gateReason,
  };
}
