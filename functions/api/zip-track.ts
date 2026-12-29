import channelFeedsJson from '../../src/data/channelFeeds.json';

export interface PagesEventContext {
  request: Request;
  env?: {
    ALLOWED_ORIGINS?: string;
    ALLOWED_ZIP_HOSTS?: string;
  };
  waitUntil?: (promise: Promise<unknown>) => void;
}

const ALLOWED_HOST_SUFFIXES = ['.podcast-books.pages.dev', '.loopy-books.pages.dev'];

/**
 * Validates that an incoming Origin header belongs to this Pages app, local dev, or configured allowlist.
 */
export function isOriginAllowed(origin: string, envAllowedOrigins?: string): boolean {
  if (!origin || origin === 'null') return false;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.origin !== origin) return false;

  if (envAllowedOrigins) {
    const customOrigins = envAllowedOrigins
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    if (customOrigins.includes(origin)) return true;
  }

  if (parsed.protocol === 'https:') {
    if (
      parsed.hostname === 'podcast-books.pages.dev' ||
      parsed.hostname === 'loopy-books.pages.dev' ||
      ALLOWED_HOST_SUFFIXES.some((suffix) => parsed.hostname.endsWith(suffix))
    ) {
      return true;
    }
  }

  if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return true;
    }
  }

  return false;
}

const DEFAULT_ALLOWED_ZIP_HOSTS = new Set([
  'www.nexusbook.com',
  'nexusbook.com',
  'www.gilbut.co.kr',
  'gfile.gilbut.co.kr',
  'pds.pagodatalkool.com',
]);

function extractCatalogZipHosts(): string[] {
  const hosts: string[] = [];
  const channels = Array.isArray((channelFeedsJson as { channels?: unknown[] })?.channels)
    ? (channelFeedsJson as { channels: { playlists?: Record<string, unknown>[] }[] }).channels
    : [];
  for (const ch of channels) {
    for (const pl of ch.playlists || []) {
      for (const field of ['zipUrl', 'nexusZipUrl']) {
        const raw = pl[field];
        if (typeof raw === 'string' && /^https:\/\//i.test(raw)) {
          try {
            hosts.push(new URL(raw).hostname.toLowerCase());
          } catch {}
        }
      }
      // Pagoda Books MP3 bundles derive their ZIP URL from `pagodaBookId`, so the
      // shared CDN host is allowed via DEFAULT_ALLOWED_ZIP_HOSTS above.
    }
  }
  return hosts;
}

const CATALOG_ZIP_HOSTS = new Set(extractCatalogZipHosts());

export function isPrivateOrLocalZipHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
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
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    return true; // Reject all raw IPv4 literals for upstream ZIP hosts
  }
  if (host.includes(':')) {
    return true; // Reject raw IPv6 literals
  }
  return false;
}

export function isZipHostAllowed(parsedZipUrl: URL, envAllowedHosts?: string): boolean {
  if (parsedZipUrl.protocol !== 'https:') return false;
  const host = parsedZipUrl.hostname.toLowerCase();
  if (isPrivateOrLocalZipHost(host)) return false;
  if (DEFAULT_ALLOWED_ZIP_HOSTS.has(host) || CATALOG_ZIP_HOSTS.has(host)) {
    return true;
  }
  if (envAllowedHosts) {
    const extra = envAllowedHosts
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (extra.includes(host)) return true;
  }
  return false;
}

const MAX_TRACK_COMPRESSED_BYTES = 30_000_000;
const LOCAL_HEADER_LOOKAHEAD = 4096;
const OUTBOUND_TIMEOUT_MS = 12_000;
const TRACK_CACHE_SECONDS = 86_400;

function corsHeaders(allowedOrigin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
  }
  return headers;
}

function errorJson(
  message: string,
  status: number,
  allowedOrigin: string | null
): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders(allowedOrigin),
    },
  });
}

function getCachesDefault(): Cache | null {
  try {
    const cacheStorage = (globalThis as { caches?: { default?: Cache } }).caches;
    return cacheStorage?.default ?? null;
  } catch {
    return null;
  }
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  void writer.write(copy).then(() => writer.close());
  const buf = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(buf);
}

/**
 * Extracts a single MP3 entry from a remote HTTP-Range ZIP archive without downloading the full ZIP.
 */
export async function onRequest(context: PagesEventContext): Promise<Response> {
  const { request, env } = context as PagesEventContext & {
    env?: { ALLOWED_ORIGINS?: string; ALLOWED_ZIP_HOSTS?: string };
  };
  const origin = request.headers.get('Origin');
  let allowedOrigin: string | null = null;

  if (origin !== null) {
    if (!isOriginAllowed(origin, env?.ALLOWED_ORIGINS)) {
      return errorJson('Origin not allowed', 403, null);
    }
    allowedOrigin = origin;
  }

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(allowedOrigin) });
  }
  if (request.method !== 'GET') {
    return errorJson('Method not allowed', 405, allowedOrigin);
  }

  const reqUrl = new URL(request.url);
  const rawZipUrl = (reqUrl.searchParams.get('url') || '').trim();
  const offset = Number(reqUrl.searchParams.get('offset'));
  const csize = Number(reqUrl.searchParams.get('csize'));
  const method = Number(reqUrl.searchParams.get('method') || '8');

  let parsedZipUrl: URL;
  try {
    parsedZipUrl = new URL(rawZipUrl);
  } catch {
    return errorJson('Invalid ZIP URL', 400, allowedOrigin);
  }

  if (!isZipHostAllowed(parsedZipUrl, env?.ALLOWED_ZIP_HOSTS)) {
    return errorJson('Unsupported upstream host', 403, allowedOrigin);
  }

  if (
    !Number.isInteger(offset) ||
    offset < 0 ||
    !Number.isInteger(csize) ||
    csize <= 0 ||
    csize > MAX_TRACK_COMPRESSED_BYTES ||
    (method !== 0 && method !== 8)
  ) {
    return errorJson('Invalid byte range parameters', 400, allowedOrigin);
  }

  const cache = getCachesDefault();
  const cacheKey = new Request(
    `${reqUrl.origin}${reqUrl.pathname}?url=${encodeURIComponent(rawZipUrl)}&offset=${offset}&csize=${csize}&method=${method}`,
    { method: 'GET' }
  );
  if (cache) {
    const cached = await cache.match(cacheKey);
    if (cached) {
      const headers = new Headers(cached.headers);
      Object.entries(corsHeaders(allowedOrigin)).forEach(([k, v]) => headers.set(k, v));
      return new Response(cached.body, { status: cached.status, headers });
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OUTBOUND_TIMEOUT_MS);
  try {
    const rangeEnd = offset + LOCAL_HEADER_LOOKAHEAD + csize - 1;
    const upstream = await fetch(parsedZipUrl.toString(), {
      signal: controller.signal,
      headers: {
        Range: `bytes=${offset}-${rangeEnd}`,
        Referer: `${parsedZipUrl.origin}/`,
      },
    });
    clearTimeout(timer);

    if (upstream.status !== 206 && upstream.status !== 200) {
      return errorJson(`Upstream HTTP ${upstream.status}`, 502, allowedOrigin);
    }

    const sliceBuf = new Uint8Array(await upstream.arrayBuffer());
    if (sliceBuf.byteLength < 30) {
      return errorJson('Truncated ZIP header', 502, allowedOrigin);
    }

    const view = new DataView(sliceBuf.buffer, sliceBuf.byteOffset, sliceBuf.byteLength);
    if (view.getUint32(0, true) !== 0x04034b50) {
      return errorJson('Invalid ZIP local file header', 502, allowedOrigin);
    }

    const fnLen = view.getUint16(26, true);
    const exLen = view.getUint16(28, true);
    const dataStart = 30 + fnLen + exLen;
    if (dataStart + csize > sliceBuf.byteLength) {
      return errorJson('Incomplete track payload from upstream', 502, allowedOrigin);
    }

    const compressedSlice = sliceBuf.subarray(dataStart, dataStart + csize);
    const mp3Bytes =
      method === 8 ? await inflateRawBytes(compressedSlice) : compressedSlice;
    const bodyCopy = new Uint8Array(mp3Bytes.byteLength);
    bodyCopy.set(mp3Bytes);

    const responseHeaders: Record<string, string> = {
      'Content-Type': 'audio/mpeg',
      'Content-Length': String(bodyCopy.byteLength),
      'Cache-Control': `public, max-age=${TRACK_CACHE_SECONDS}`,
      ...corsHeaders(allowedOrigin),
    };

    if (cache) {
      const cacheRes = new Response(bodyCopy, { status: 200, headers: responseHeaders });
      context.waitUntil?.(cache.put(cacheKey, cacheRes.clone()));
    }

    return new Response(bodyCopy, { status: 200, headers: responseHeaders });
  } catch (err) {
    clearTimeout(timer);
    return errorJson(
      err instanceof Error ? err.message : 'ZIP track extraction failed',
      502,
      allowedOrigin
    );
  }
}
