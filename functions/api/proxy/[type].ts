interface PagesEventContext {
  request: Request;
  params: Record<string, string | string[]>;
}

const PROXY_TIMEOUT_MS = 15000;
const MOBILE_USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 PodcastApp/1.0';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Range',
  'Access-Control-Expose-Headers':
    'X-Final-URL, Content-Length, Content-Type, Accept-Ranges, Content-Range',
};

function isAllowedRemoteUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith('.local')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function jsonError(status: number, error: string, details?: string): Response {
  return new Response(JSON.stringify({ error, ...(details ? { details } : {}) }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

async function handleTextProxy(
  targetUrl: string,
  acceptHeader: string,
  fallbackContentType: string
): Promise<Response> {
  if (!targetUrl || !isAllowedRemoteUrl(targetUrl)) {
    return jsonError(400, 'Invalid or disallowed url parameter');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROXY_TIMEOUT_MS);
  try {
    const upstream = await fetch(targetUrl, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': MOBILE_USER_AGENT,
        Accept: acceptHeader,
      },
    });
    const body = await upstream.text();
    return new Response(body, {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('content-type') || fallbackContentType,
        'X-Final-URL': upstream.url || targetUrl,
        'Cache-Control': 'public, max-age=300',
        ...CORS_HEADERS,
      },
    });
  } catch (err) {
    return jsonError(502, 'Upstream fetch failed', String(err));
  } finally {
    clearTimeout(timer);
  }
}

async function handleAudioProxy(request: Request, targetUrl: string): Promise<Response> {
  if (!targetUrl || !isAllowedRemoteUrl(targetUrl)) {
    return jsonError(400, 'Invalid or disallowed audio url');
  }

  try {
    const reqHeaders: Record<string, string> = {
      'User-Agent': MOBILE_USER_AGENT,
    };
    const range = request.headers.get('range');
    if (range) {
      reqHeaders.Range = range;
    }

    const upstream = await fetch(targetUrl, {
      redirect: 'follow',
      headers: reqHeaders,
    });

    const headers = new Headers(CORS_HEADERS);
    headers.set('Content-Type', upstream.headers.get('content-type') || 'audio/mpeg');
    const contentLength = upstream.headers.get('content-length');
    const contentRange = upstream.headers.get('content-range');
    const acceptRanges = upstream.headers.get('accept-ranges');
    if (contentLength) headers.set('Content-Length', contentLength);
    if (contentRange) headers.set('Content-Range', contentRange);
    if (acceptRanges) headers.set('Accept-Ranges', acceptRanges);

    return new Response(upstream.body, {
      status: upstream.status,
      headers,
    });
  } catch (err) {
    return jsonError(502, 'Audio stream proxy failed', String(err));
  }
}

export async function onRequest(context: PagesEventContext): Promise<Response> {
  const { request, params } = context;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (request.method !== 'GET') {
    return jsonError(405, 'Method not allowed');
  }

  const reqUrl = new URL(request.url);
  const targetUrl = reqUrl.searchParams.get('url') || '';
  const proxyType = Array.isArray(params.type) ? params.type[0] : params.type;

  if (proxyType === 'rss') {
    return handleTextProxy(
      targetUrl,
      'application/rss+xml, application/xml, text/xml, */*',
      'application/xml; charset=utf-8'
    );
  }

  if (proxyType === 'json') {
    return handleTextProxy(
      targetUrl,
      'application/json, text/plain, */*',
      'application/json; charset=utf-8'
    );
  }

  if (proxyType === 'audio') {
    return handleAudioProxy(request, targetUrl);
  }

  return jsonError(404, 'Unknown proxy route');
}
