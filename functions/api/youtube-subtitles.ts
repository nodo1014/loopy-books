export interface PagesEnv {
  YOUTUBE_INNERTUBE_API_KEY?: string;
  ALLOWED_ORIGINS?: string;
}

export interface PagesEventContext {
  request: Request;
  env?: PagesEnv;
  waitUntil?: (promise: Promise<unknown>) => void;
}

const SAFARI_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const ANDROID_UA =
  'com.google.android.youtube/19.45.38 (Linux; U; Android 14; en_US) gzip';

const OUTBOUND_FETCH_TIMEOUT_MS = 8000;
const SUBTITLE_CACHE_SECONDS = 1800;

const RATE_LIMIT_MAX_REQUESTS = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_RETRY_AFTER_SECONDS = 60;
const RATE_LIMIT_PRUNE_THRESHOLD = 1000;

const ipRequestTimestamps = new Map<string, number[]>();

function parseAllowedOriginsEnv(raw?: string): Set<string> {
  const result = new Set<string>();
  if (!raw) return result;
  for (const part of raw.split(',')) {
    const trimmed = part.trim().replace(/\/+$/, '');
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.origin && parsed.origin !== 'null') {
        result.add(parsed.origin.toLowerCase());
      }
    } catch {
      // Ignore malformed origin entries in env config
    }
  }
  return result;
}

export function isOriginAllowed(origin: string, envAllowedOrigins?: string): boolean {
  const trimmed = origin.trim();
  if (!trimmed || trimmed === 'null') return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  // Ensure the Origin header represents an exact origin (no path, query, fragment, or trailing slash)
  if (parsed.origin !== trimmed) {
    return false;
  }

  const protocol = parsed.protocol.toLowerCase();
  const hostname = parsed.hostname.toLowerCase();

  if (protocol !== 'http:' && protocol !== 'https:') {
    return false;
  }

  // Local development origins
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return true;
  }

  // Official production and Cloudflare Pages preview deployments
  if (
    protocol === 'https:' &&
    parsed.port === '' &&
    (hostname === 'loopy-books.pages.dev' ||
      (hostname.endsWith('.loopy-books.pages.dev') &&
        hostname.length > '.loopy-books.pages.dev'.length))
  ) {
    return true;
  }

  // Explicitly configured origins via environment variable
  const extraOrigins = parseAllowedOriginsEnv(envAllowedOrigins);
  return extraOrigins.has(parsed.origin.toLowerCase());
}

function buildCorsHeaders(allowedOrigin: string | null): Record<string, string> {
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

function jsonResponse(
  payload: unknown,
  status = 200,
  cacheSeconds = 0,
  allowedOrigin: string | null = null,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheSeconds > 0 ? `public, max-age=${cacheSeconds}` : 'no-store',
      ...buildCorsHeaders(allowedOrigin),
      ...extraHeaders,
    },
  });
}

function getClientIp(request: Request): string {
  const cfIp = request.headers.get('CF-Connecting-IP')?.trim();
  if (cfIp) return cfIp;

  const forwardedFor = request.headers.get('X-Forwarded-For');
  if (forwardedFor) {
    const firstIp = forwardedFor.split(',')[0]?.trim();
    if (firstIp) return firstIp;
  }

  return 'unknown';
}

function checkRateLimit(clientIp: string, now = Date.now()): boolean {
  const cutoff = now - RATE_LIMIT_WINDOW_MS;

  if (ipRequestTimestamps.size > RATE_LIMIT_PRUNE_THRESHOLD) {
    for (const [ip, timestamps] of ipRequestTimestamps.entries()) {
      const latest = timestamps[timestamps.length - 1] ?? 0;
      if (latest <= cutoff) {
        ipRequestTimestamps.delete(ip);
      }
    }
  }

  const existing = ipRequestTimestamps.get(clientIp) ?? [];
  const recent = existing.filter((ts) => ts > cutoff);

  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    ipRequestTimestamps.set(clientIp, recent);
    return false;
  }

  recent.push(now);
  ipRequestTimestamps.set(clientIp, recent);
  return true;
}

function getDefaultCache(): Cache | null {
  const globalCaches = (globalThis as { caches?: { default?: Cache } }).caches;
  return globalCaches?.default ?? null;
}

function buildSubtitleCacheKey(reqUrl: URL, videoId: string, preferredLang?: string): Request {
  const cacheUrl = new URL(`${reqUrl.origin}${reqUrl.pathname}`);
  cacheUrl.searchParams.set('v', videoId);
  if (preferredLang) {
    cacheUrl.searchParams.set('lang', preferredLang);
  }
  return new Request(cacheUrl.toString(), { method: 'GET' });
}

function normalizeLang(raw?: string): string | undefined {
  if (!raw) return undefined;
  let cleaned = raw.trim().toLowerCase();
  if (cleaned.startsWith('a.') || cleaned.startsWith('v.')) {
    cleaned = cleaned.slice(2);
  }
  const base = cleaned.split(/[-_]/)[0];
  return base || undefined;
}

function chooseTrack(tracks: any[], preferredLang?: string): any | null {
  if (!Array.isArray(tracks) || tracks.length === 0) return null;
  const matches = (t: any, lang: string) =>
    normalizeLang(t?.languageCode) === lang || normalizeLang(t?.vssId) === lang;

  if (preferredLang) {
    const manualPref = tracks.find((t) => matches(t, preferredLang) && t.kind !== 'asr' && t.baseUrl);
    if (manualPref) return manualPref;
    const asrPref = tracks.find((t) => matches(t, preferredLang) && t.baseUrl);
    if (asrPref) return asrPref;
  }

  const manualEn = tracks.find((t) => matches(t, 'en') && t.kind !== 'asr' && t.baseUrl);
  if (manualEn) return manualEn;

  const asrEn = tracks.find((t) => matches(t, 'en') && t.baseUrl);
  if (asrEn) return asrEn;

  return tracks.find((t) => t.kind !== 'asr' && t.baseUrl) || tracks.find((t) => t.baseUrl) || null;
}

function withJson3Format(baseUrl: string): string {
  const withoutFormat = baseUrl.replace(/([?&])fmt=[^&]*/g, '$1').replace(/[?&]$/, '');
  return `${withoutFormat}${withoutFormat.includes('?') ? '&' : '?'}fmt=json3`;
}

function extractBalancedJson(source: string, marker: string): any | null {
  const idx = source.indexOf(marker);
  if (idx === -1) return null;
  const start = source.indexOf('{', idx + marker.length);
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(source.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

async function fetchWatchPagePlayer(videoId: string): Promise<{
  visitorData: string;
  watchPlayer: any | null;
}> {
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${videoId}&hl=en&gl=US`, {
      headers: { 'User-Agent': SAFARI_UA, 'Accept-Language': 'en-US,en;q=0.9' },
      signal: AbortSignal.timeout(OUTBOUND_FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return { visitorData: '', watchPlayer: null };
    const html = await res.text();
    const m = html.match(/"visitorData":"([^"]+)"/);
    const visitorData = m ? m[1] : '';
    const watchPlayer =
      extractBalancedJson(html, 'var ytInitialPlayerResponse = ') ||
      extractBalancedJson(html, 'ytInitialPlayerResponse = ');
    return { visitorData, watchPlayer };
  } catch {
    return { visitorData: '', watchPlayer: null };
  }
}

async function fetchInnerTubeClient(
  videoId: string,
  visitorData: string,
  mode: 'ANDROID' | 'IOS' | 'VISIONOS',
  apiKey: string
): Promise<any | null> {
  if (!apiKey) return null;

  const innerTubeUrl = `https://www.youtube.com/youtubei/v1/player?key=${encodeURIComponent(apiKey)}&prettyPrint=false`;
  const clientMap = {
    ANDROID: {
      clientName: 'ANDROID',
      clientVersion: '19.45.38',
      androidSdkVersion: 35,
      hl: 'en',
      gl: 'US',
      visitorData,
    },
    IOS: {
      clientName: 'IOS',
      clientVersion: '19.45.4',
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      osName: 'iPhone',
      osVersion: '18.1.0.22B83',
      hl: 'en',
      gl: 'US',
      visitorData,
    },
    VISIONOS: {
      clientName: 'VISIONOS',
      clientVersion: '1.02',
      deviceMake: 'Apple',
      deviceModel: 'RealityDevice14,1',
      osName: 'visionOS',
      osVersion: '2.0',
      hl: 'en',
      gl: 'US',
      visitorData,
    },
  };

  try {
    const res = await fetch(innerTubeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': mode === 'ANDROID' ? ANDROID_UA : SAFARI_UA,
        ...(visitorData ? { 'X-Goog-Visitor-Id': visitorData } : {}),
      },
      body: JSON.stringify({
        context: { client: clientMap[mode] },
        videoId,
      }),
      signal: AbortSignal.timeout(OUTBOUND_FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function onRequest(context: PagesEventContext): Promise<Response> {
  const rawOrigin = context.request.headers.get('Origin');
  let validatedOrigin: string | null = null;

  if (rawOrigin !== null) {
    if (!isOriginAllowed(rawOrigin, context.env?.ALLOWED_ORIGINS)) {
      return jsonResponse({ error: 'Origin not allowed' }, 403, 0, null);
    }
    validatedOrigin = rawOrigin.trim();
  }

  if (context.request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: buildCorsHeaders(validatedOrigin),
    });
  }

  if (context.request.method !== 'GET') {
    return jsonResponse({ error: 'Method not allowed' }, 405, 0, validatedOrigin);
  }

  const clientIp = getClientIp(context.request);
  if (!checkRateLimit(clientIp)) {
    return jsonResponse(
      { error: 'Rate limit exceeded' },
      429,
      0,
      validatedOrigin,
      { 'Retry-After': String(RATE_LIMIT_RETRY_AFTER_SECONDS) }
    );
  }

  const reqUrl = new URL(context.request.url);
  const videoId = (reqUrl.searchParams.get('v') || '').trim();
  const preferredLang = normalizeLang(reqUrl.searchParams.get('lang') || undefined);

  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    return jsonResponse({ error: 'Invalid YouTube videoId' }, 400, 0, validatedOrigin);
  }

  const cache = getDefaultCache();
  const cacheKey = cache ? buildSubtitleCacheKey(reqUrl, videoId, preferredLang) : null;

  if (cache && cacheKey) {
    try {
      const cached = await cache.match(cacheKey);
      if (cached) {
        const cachedBody = await cached.text();
        return new Response(cachedBody, {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': `public, max-age=${SUBTITLE_CACHE_SECONDS}`,
            ...buildCorsHeaders(validatedOrigin),
          },
        });
      }
    } catch {
      // Ignore cache lookup failure and proceed to upstream fetch
    }
  }

  try {
    const { visitorData, watchPlayer } = await fetchWatchPagePlayer(videoId);
    let player = watchPlayer;
    let tracks = player?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];

    const innerTubeKey = (context.env?.YOUTUBE_INNERTUBE_API_KEY || '').trim();
    if ((!Array.isArray(tracks) || tracks.length === 0) && innerTubeKey) {
      for (const mode of ['ANDROID', 'IOS', 'VISIONOS'] as const) {
        const candidate = await fetchInnerTubeClient(videoId, visitorData, mode, innerTubeKey);
        const candTracks = candidate?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
        if (Array.isArray(candTracks) && candTracks.length > 0) {
          player = candidate;
          tracks = candTracks;
          break;
        }
        if (!player?.videoDetails?.title && candidate?.videoDetails?.title) {
          player = candidate;
        }
      }
    }

    const details = player?.videoDetails ?? {};
    const chosen = chooseTrack(tracks, preferredLang);

    if (!chosen?.baseUrl) {
      return jsonResponse(
        {
          ok: true,
          videoDetails: {
            title: details.title,
            author: details.author,
            lengthSeconds: details.lengthSeconds,
          },
          tracks,
          selectedTrack: null,
          json3: null,
        },
        200,
        0,
        validatedOrigin
      );
    }

    const capRes = await fetch(withJson3Format(chosen.baseUrl), {
      headers: { 'User-Agent': SAFARI_UA },
      signal: AbortSignal.timeout(OUTBOUND_FETCH_TIMEOUT_MS),
    });
    const json3 = capRes.ok ? await capRes.json() : null;

    const payload = {
      ok: true,
      videoDetails: {
        title: details.title,
        author: details.author,
        lengthSeconds: details.lengthSeconds,
        defaultAudioLanguage: details.defaultAudioLanguage,
        defaultLanguage: details.defaultLanguage,
        thumbnail: details.thumbnail,
      },
      tracks,
      selectedTrack: chosen,
      json3,
    };

    const cacheSeconds = json3 ? SUBTITLE_CACHE_SECONDS : 0;

    if (json3 && cache && cacheKey) {
      // Cache response without origin-specific CORS headers so each caller receives its own validated origin
      const cacheable = new Response(JSON.stringify(payload), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': `public, max-age=${SUBTITLE_CACHE_SECONDS}`,
        },
      });
      const putPromise = cache.put(cacheKey, cacheable).catch(() => {});
      if (context.waitUntil) {
        context.waitUntil(putPromise);
      } else {
        await putPromise;
      }
    }

    return jsonResponse(payload, 200, cacheSeconds, validatedOrigin);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Subtitle proxy failed';
    return jsonResponse({ error: message }, 500, 0, validatedOrigin);
  }
}
