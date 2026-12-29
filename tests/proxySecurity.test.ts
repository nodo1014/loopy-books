import test from 'node:test';
import assert from 'node:assert/strict';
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
  assert.equal(
    isZipHostAllowed(new URL('https://pds.pagodatalkool.com/pagodabook/book_mp3/7129/a.zip')),
    true
  );
  assert.equal(
    isZipHostAllowed(new URL('http://pds.pagodatalkool.com/pagodabook/book_mp3/7129/a.zip')),
    false
  );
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
