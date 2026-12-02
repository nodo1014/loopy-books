import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';

const storageMap = new Map<string, string>();
const asyncStorageMock = {
  async getItem(key: string): Promise<string | null> {
    return storageMap.get(key) ?? null;
  },
  async setItem(key: string, value: string): Promise<void> {
    storageMap.set(key, value);
  },
  async removeItem(key: string): Promise<void> {
    storageMap.delete(key);
  },
};

type LoadFn = (request: string, parent: unknown, isMain: boolean) => unknown;
const mod = Module as unknown as { _load: LoadFn };
const originalLoad = mod._load;
mod._load = function patchedLoad(request: string, parent: unknown, isMain: boolean) {
  if (request === '@react-native-async-storage/async-storage') {
    return { __esModule: true, default: asyncStorageMock };
  }
  return originalLoad.call(this, request, parent, isMain);
};

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { RemoteConfigService } = require('../src/services/remoteConfigService') as typeof import('../src/services/remoteConfigService');

test('RemoteConfigService no-ops and never contacts nodo1014/xpeater when EXPO_PUBLIC_REMOTE_CONFIG_URL is unset', async () => {
  storageMap.clear();
  const prevUrl = process.env.EXPO_PUBLIC_REMOTE_CONFIG_URL;
  delete process.env.EXPO_PUBLIC_REMOTE_CONFIG_URL;

  const originalFetch = globalThis.fetch;
  const calledUrls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL): Promise<Response> => {
    calledUrls.push(String(input));
    throw new Error('fetch should not be called when EXPO_PUBLIC_REMOTE_CONFIG_URL is unset');
  }) as typeof fetch;

  try {
    await RemoteConfigService.syncRemoteConfigInBackground(true);
    const version = await RemoteConfigService.checkLatestVersion();
    assert.equal(version, null);
    assert.deepEqual(calledUrls, []);

    // Returns cached version if already stored under @loopy_books/remote_version_cache_v1
    storageMap.set(
      '@loopy_books/remote_version_cache_v1',
      JSON.stringify({ latestVersion: '2.1.0' })
    );
    const cachedVersion = await RemoteConfigService.checkLatestVersion();
    assert.equal(cachedVersion?.latestVersion, '2.1.0');
    assert.deepEqual(calledUrls, []);
  } finally {
    globalThis.fetch = originalFetch;
    if (prevUrl === undefined) {
      delete process.env.EXPO_PUBLIC_REMOTE_CONFIG_URL;
    } else {
      process.env.EXPO_PUBLIC_REMOTE_CONFIG_URL = prevUrl;
    }
  }
});

test('RemoteConfigService fetches from EXPO_PUBLIC_REMOTE_CONFIG_URL and stores under @loopy_books/*_v1 keys', async () => {
  storageMap.clear();
  const prevUrl = process.env.EXPO_PUBLIC_REMOTE_CONFIG_URL;
  process.env.EXPO_PUBLIC_REMOTE_CONFIG_URL = 'https://config.loopybooks.test/remote///';

  const originalFetch = globalThis.fetch;
  const calledUrls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    calledUrls.push(url);
    if (url === 'https://config.loopybooks.test/remote/notices.json') {
      return new Response(
        JSON.stringify({
          items: [
            {
              id: 'notice-1',
              type: 'tip',
              title: 'Hello',
              message: 'World',
              priority: 1,
              dismissible: true,
            },
          ],
        }),
        { status: 200 }
      );
    }
    if (url === 'https://config.loopybooks.test/remote/version.json') {
      return new Response(JSON.stringify({ latestVersion: '3.0.0' }), { status: 200 });
    }
    throw new Error(`Unexpected URL: ${url}`);
  }) as typeof fetch;

  try {
    await RemoteConfigService.syncRemoteConfigInBackground(true);
    assert.ok(calledUrls.includes('https://config.loopybooks.test/remote/notices.json'));
    assert.ok(calledUrls.includes('https://config.loopybooks.test/remote/version.json'));
    assert.ok(calledUrls.every((u) => !u.includes('nodo1014/xpeater')));

    assert.ok(storageMap.has('@loopy_books/remote_notices_cache_v1'));
    assert.ok(storageMap.has('@loopy_books/remote_version_cache_v1'));
    assert.ok(storageMap.has('@loopy_books/remote_last_fetch_time_v1'));

    const notices = await RemoteConfigService.getActiveNotices();
    assert.equal(notices.length, 1);
    assert.equal(notices[0].id, 'notice-1');
  } finally {
    globalThis.fetch = originalFetch;
    if (prevUrl === undefined) {
      delete process.env.EXPO_PUBLIC_REMOTE_CONFIG_URL;
    } else {
      process.env.EXPO_PUBLIC_REMOTE_CONFIG_URL = prevUrl;
    }
  }
});
