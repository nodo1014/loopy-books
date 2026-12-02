import test from 'node:test';
import assert from 'node:assert/strict';
import { isOriginAllowed, onRequest } from '../functions/api/youtube-subtitles';
import {
  isPrivateOrLocalZipHost,
  isZipHostAllowed,
  onRequest as zipTrackOnRequest,
} from '../functions/api/zip-track';

function makeRequest(
  url: string,
  options: {
    method?: string;
    origin?: string;
    ip?: string;
    forwardedFor?: string;
  } = {}
): Request {
  const headers = new Headers();
  if (options.origin !== undefined) {
    headers.set('Origin', options.origin);
  }
  if (options.ip) {
    headers.set('CF-Connecting-IP', options.ip);
  }
  if (options.forwardedFor) {
    headers.set('X-Forwarded-For', options.forwardedFor);
  }
  return new Request(url, {
    method: options.method ?? 'GET',
    headers,
  });
}

test('isOriginAllowed validates Pages, localhost/127.0.0.1, env ALLOWED_ORIGINS, and rejects untrusted origins', () => {
  assert.equal(isOriginAllowed('https://loopy-books.pages.dev'), true);
  assert.equal(isOriginAllowed('https://preview-123.loopy-books.pages.dev'), true);
  assert.equal(isOriginAllowed('http://localhost:8081'), true);
  assert.equal(isOriginAllowed('https://localhost:3000'), true);
  assert.equal(isOriginAllowed('http://127.0.0.1:19006'), true);
  assert.equal(
    isOriginAllowed('https://app.loopybooks.com', 'https://app.loopybooks.com, https://staging.loopybooks.com'),
    true
  );

  assert.equal(isOriginAllowed('https://evil.com'), false);
  assert.equal(isOriginAllowed('https://loopy-books.pages.dev.evil.com'), false);
  assert.equal(isOriginAllowed('http://loopy-books.pages.dev'), false);
  assert.equal(isOriginAllowed('https://other-project.pages.dev'), false);
  assert.equal(isOriginAllowed('null'), false);
  assert.equal(isOriginAllowed(''), false);
  assert.equal(isOriginAllowed('https://loopy-books.pages.dev/path'), false);
});

test('onRequest returns 403 for disallowed Origin on GET and OPTIONS without wildcard CORS', async () => {
  const getRes = await onRequest({
    request: makeRequest('https://loopy-books.pages.dev/api/youtube-subtitles?v=dQw4w9WgXcQ', {
      origin: 'https://evil.example',
      ip: '198.51.100.1',
    }),
  });
  assert.equal(getRes.status, 403);
  assert.equal(getRes.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal(getRes.headers.get('Vary'), 'Origin');
  assert.deepEqual(await getRes.json(), { error: 'Origin not allowed' });

  const optRes = await onRequest({
    request: makeRequest('https://loopy-books.pages.dev/api/youtube-subtitles', {
      method: 'OPTIONS',
      origin: 'null',
      ip: '198.51.100.2',
    }),
  });
  assert.equal(optRes.status, 403);
  assert.equal(optRes.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal(optRes.headers.get('Vary'), 'Origin');
});

test('onRequest echoes validated Origin, omits wildcard for native requests, and validates method & videoId', async () => {
  const optOk = await onRequest({
    request: makeRequest('https://loopy-books.pages.dev/api/youtube-subtitles', {
      method: 'OPTIONS',
      origin: 'http://localhost:8081',
      ip: '198.51.100.3',
    }),
  });
  assert.equal(optOk.status, 204);
  assert.equal(optOk.headers.get('Access-Control-Allow-Origin'), 'http://localhost:8081');
  assert.equal(optOk.headers.get('Vary'), 'Origin');

  const postRes = await onRequest({
    request: makeRequest('https://loopy-books.pages.dev/api/youtube-subtitles?v=dQw4w9WgXcQ', {
      method: 'POST',
      origin: 'https://loopy-books.pages.dev',
      ip: '198.51.100.4',
    }),
  });
  assert.equal(postRes.status, 405);
  assert.equal(postRes.headers.get('Access-Control-Allow-Origin'), 'https://loopy-books.pages.dev');

  // Native non-browser request (no Origin header) must not receive wildcard '*'
  const invalidVideoRes = await onRequest({
    request: makeRequest('https://loopy-books.pages.dev/api/youtube-subtitles?v=bad', {
      ip: '198.51.100.5',
    }),
  });
  assert.equal(invalidVideoRes.status, 400);
  assert.equal(invalidVideoRes.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal(invalidVideoRes.headers.get('Vary'), 'Origin');
  assert.deepEqual(await invalidVideoRes.json(), { error: 'Invalid YouTube videoId' });

  const missingVideoRes = await onRequest({
    request: makeRequest('https://loopy-books.pages.dev/api/youtube-subtitles', {
      origin: 'https://preview-1.loopy-books.pages.dev',
      ip: '198.51.100.6',
    }),
  });
  assert.equal(missingVideoRes.status, 400);
  assert.equal(
    missingVideoRes.headers.get('Access-Control-Allow-Origin'),
    'https://preview-1.loopy-books.pages.dev'
  );
});

test('onRequest enforces per-IP sliding-window rate limit (30 req/60s -> 429 with Retry-After: 60)', async () => {
  const limitedIp = '198.51.100.99';

  for (let i = 0; i < 30; i++) {
    const res = await onRequest({
      request: makeRequest('https://loopy-books.pages.dev/api/youtube-subtitles?v=invalid', {
        origin: 'https://loopy-books.pages.dev',
        ip: limitedIp,
      }),
    });
    assert.equal(res.status, 400, `Request #${i + 1} should pass rate limiter and hit 400 validation`);
  }

  const blocked = await onRequest({
    request: makeRequest('https://loopy-books.pages.dev/api/youtube-subtitles?v=invalid', {
      origin: 'https://loopy-books.pages.dev',
      ip: limitedIp,
    }),
  });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get('Retry-After'), '60');
  assert.equal(blocked.headers.get('Access-Control-Allow-Origin'), 'https://loopy-books.pages.dev');
  assert.equal(blocked.headers.get('Vary'), 'Origin');

  // Different IP (via X-Forwarded-For) is not affected by the first IP's rate limit
  const otherIpRes = await onRequest({
    request: makeRequest('https://loopy-books.pages.dev/api/youtube-subtitles?v=invalid', {
      origin: 'https://loopy-books.pages.dev',
      forwardedFor: '203.0.113.77, 10.0.0.1',
    }),
  });
  assert.equal(otherIpRes.status, 400);
});

test('onRequest caches successful subtitle responses via caches.default keyed by v & lang and honors request Origin on hit', async () => {
  const originalFetch = globalThis.fetch;
  const globalAny = globalThis as { caches?: unknown };
  const originalCaches = globalAny.caches;

  const cacheStore = new Map<string, Response>();
  const mockCache = {
    async match(req: Request | string): Promise<Response | undefined> {
      const key = typeof req === 'string' ? req : req.url;
      const found = cacheStore.get(key);
      return found ? found.clone() : undefined;
    },
    async put(req: Request | string, res: Response): Promise<void> {
      const key = typeof req === 'string' ? req : req.url;
      cacheStore.set(key, res.clone());
    },
  };
  globalAny.caches = { default: mockCache };

  let fetchCalls: { url: string; hasSignal: boolean }[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    fetchCalls.push({ url, hasSignal: Boolean(init?.signal) });

    if (url.startsWith('https://www.youtube.com/watch?v=')) {
      const playerJson = JSON.stringify({
        videoDetails: {
          title: 'Mock Lesson',
          author: 'Loopy',
          lengthSeconds: '120',
        },
        captions: {
          playerCaptionsTracklistRenderer: {
            captionTracks: [
              {
                languageCode: 'en',
                baseUrl: 'https://www.youtube.com/api/timedtext?v=dQw4w9WgXcQ&lang=en',
              },
            ],
          },
        },
      });
      return new Response(`<html><script>var ytInitialPlayerResponse = ${playerJson};</script></html>`, {
        status: 200,
      });
    }

    if (url.startsWith('https://www.youtube.com/api/timedtext')) {
      return new Response(JSON.stringify({ events: [{ tStartMs: 0, segs: [{ utf8: 'Hello' }] }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  }) as typeof fetch;

  try {
    const res1 = await onRequest({
      request: makeRequest('https://loopy-books.pages.dev/api/youtube-subtitles?v=dQw4w9WgXcQ&lang=en&cb=1', {
        origin: 'http://localhost:8081',
        ip: '198.51.100.120',
      }),
    });
    assert.equal(res1.status, 200);
    assert.equal(res1.headers.get('Access-Control-Allow-Origin'), 'http://localhost:8081');
    assert.equal(res1.headers.get('Cache-Control'), 'public, max-age=1800');
    const body1 = (await res1.json()) as { ok: boolean; json3: { events: unknown[] } };
    assert.equal(body1.ok, true);
    assert.equal(body1.json3.events.length, 1);

    assert.equal(fetchCalls.length, 2);
    assert.ok(fetchCalls.every((c) => c.hasSignal), 'Every outbound fetch must include AbortSignal');
    assert.ok(cacheStore.has('https://loopy-books.pages.dev/api/youtube-subtitles?v=dQw4w9WgXcQ&lang=en'));

    // Second request from a DIFFERENT allowed origin must hit cache and receive its own Origin header
    const res2 = await onRequest({
      request: makeRequest('https://loopy-books.pages.dev/api/youtube-subtitles?v=dQw4w9WgXcQ&lang=en&cb=999', {
        origin: 'https://loopy-books.pages.dev',
        ip: '198.51.100.121',
      }),
    });
    assert.equal(res2.status, 200);
    assert.equal(res2.headers.get('Access-Control-Allow-Origin'), 'https://loopy-books.pages.dev');
    assert.equal(fetchCalls.length, 2, 'Cache hit should not trigger additional upstream fetch calls');
  } finally {
    globalThis.fetch = originalFetch;
    if (originalCaches === undefined) {
      delete globalAny.caches;
    } else {
      globalAny.caches = originalCaches;
    }
  }
});

test('isPrivateOrLocalZipHost and isZipHostAllowed enforce HTTPS and block SSRF / untrusted ZIP hosts', () => {
  assert.equal(isPrivateOrLocalZipHost('localhost'), true);
  assert.equal(isPrivateOrLocalZipHost('sub.localhost'), true);
  assert.equal(isPrivateOrLocalZipHost('nuc.local'), true);
  assert.equal(isPrivateOrLocalZipHost('metadata.internal'), true);
  assert.equal(isPrivateOrLocalZipHost('127.0.0.1'), true);
  assert.equal(isPrivateOrLocalZipHost('192.168.0.122'), true);
  assert.equal(isPrivateOrLocalZipHost('169.254.169.254'), true);
  assert.equal(isPrivateOrLocalZipHost('::1'), true);
  assert.equal(isPrivateOrLocalZipHost('[::1]'), true);
  assert.equal(isPrivateOrLocalZipHost('cdn.example.com'), false);

  assert.equal(isZipHostAllowed(new URL('https://www.nexusbook.com/fileData/a.zip')), true);
  assert.equal(isZipHostAllowed(new URL('https://gfile.gilbut.co.kr/a.zip')), true);
  assert.equal(isZipHostAllowed(new URL('http://www.nexusbook.com/fileData/a.zip')), false);
  assert.equal(isZipHostAllowed(new URL('https://127.0.0.1/a.zip'), '127.0.0.1'), false);
  assert.equal(isZipHostAllowed(new URL('https://localhost/a.zip'), 'localhost'), false);
  assert.equal(isZipHostAllowed(new URL('https://evil.example/a.zip')), false);
  assert.equal(
    isZipHostAllowed(new URL('https://books-cdn.example.com/a.zip'), 'books-cdn.example.com'),
    true
  );
});

test('zip-track onRequest enforces origin, host allowlist, and byte-range validation', async () => {
  const disallowedOrigin = await zipTrackOnRequest({
    request: makeRequest(
      'https://loopy-books.pages.dev/api/zip-track?url=https%3A%2F%2Fwww.nexusbook.com%2Fa.zip&offset=0&csize=100&method=8',
      { origin: 'https://evil.example' }
    ),
  });
  assert.equal(disallowedOrigin.status, 403);

  const disallowedHost = await zipTrackOnRequest({
    request: makeRequest(
      'https://loopy-books.pages.dev/api/zip-track?url=https%3A%2F%2Fevil.example%2Fa.zip&offset=0&csize=100&method=8',
      { origin: 'https://loopy-books.pages.dev' }
    ),
  });
  assert.equal(disallowedHost.status, 403);
  assert.deepEqual(await disallowedHost.json(), { error: 'Unsupported upstream host' });

  const invalidRange = await zipTrackOnRequest({
    request: makeRequest(
      'https://loopy-books.pages.dev/api/zip-track?url=https%3A%2F%2Fwww.nexusbook.com%2Fa.zip&offset=-1&csize=100&method=8',
      { origin: 'https://loopy-books.pages.dev' }
    ),
  });
  assert.equal(invalidRange.status, 400);
});
