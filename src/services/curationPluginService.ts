import { Platform } from 'react-native';
import {
  CURATION_PLUGIN_PACK_KEY,
  CurationPluginPack,
  getAllChannelTags,
  getCuratedArchiveChannels,
  getEffectiveCuratedFallbackChannels,
  getInstalledCurationPluginPack,
  invalidateBaseJsonTagsCache,
  normalizeCurationFeedKey,
  notifyCurationUpdated,
} from '../db/channelSettings';
import { getDb } from '../db/client';
import { getSettingBool, getSettingString, setSettingBool, setSettingString } from '../db/settings';
import { PodcastChannel } from '../types/podcast';

export const DEFAULT_CURATION_PLUGIN_URL =
  (process.env.EXPO_PUBLIC_CURATION_URL || '').trim() ||
  'https://raw.githubusercontent.com/nodo1014/podcast-config/main/curation/podcast-catalog.json';

export const CURATION_PLUGIN_META_KEY = 'curation_plugin_meta_json';
export const CURATION_PLUGIN_URL_KEY = 'curation_plugin_url';
export const CURATION_PLUGIN_AUTO_KEY = 'curation_plugin_auto_update';
export const AUTO_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10000;

interface StoredPluginMeta {
  version?: string;
  updatedAt?: number;
  lastCheckedAt?: number;
  etag?: string;
  contentHash?: string;
  lastError?: string | null;
}

export interface CurationPluginStatus {
  source: 'plugin' | 'bundled';
  sourceUrl: string;
  autoUpdateEnabled: boolean;
  version: string;
  updatedAt: number | null;
  lastCheckedAt: number | null;
  totalChannels: number;
  honeyCount: number;
  archivalCount: number;
  lastError: string | null;
}

export interface CurationUpdateResult {
  status: 'updated' | 'up-to-date' | 'skipped' | 'error';
  pluginStatus: CurationPluginStatus;
  errorMessage?: string;
}

let _inFlightCheck: Promise<CurationUpdateResult> | null = null;

function computePayloadHash(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = (h2 * 31 + c) >>> 0;
  }
  return `${h1.toString(36)}_${h2.toString(36)}_${text.length}`;
}

function readMeta(): StoredPluginMeta {
  try {
    const raw = getSettingString(CURATION_PLUGIN_META_KEY, '');
    if (!raw) return {};
    const parsed = JSON.parse(raw) as StoredPluginMeta;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeMeta(meta: StoredPluginMeta): void {
  try {
    setSettingString(CURATION_PLUGIN_META_KEY, JSON.stringify(meta));
  } catch {
    // Non-fatal
  }
}

function computeCatalogStats(): {
  totalChannels: number;
  honeyCount: number;
  archivalCount: number;
} {
  const allTags = getAllChannelTags();
  const seen = new Set<string>();
  let honeyCount = 0;
  let archivalCount = 0;

  const inspect = (ch: PodcastChannel) => {
    const feedKey = normalizeCurationFeedKey(ch.feedUrl || '') || ch.id;
    if (!feedKey || seen.has(feedKey)) return;
    seen.add(feedKey);
    const tag = allTags.get(feedKey);
    const isHoney = tag?.isHoneyVoice !== undefined ? tag.isHoneyVoice : Boolean(ch.isHoneyVoice);
    const isArchival = tag?.isArchival !== undefined ? tag.isArchival : Boolean(ch.isArchival);
    if (isHoney) honeyCount += 1;
    if (isArchival) archivalCount += 1;
  };

  for (const ch of getCuratedArchiveChannels()) inspect(ch);
  for (const ch of getEffectiveCuratedFallbackChannels()) inspect(ch);

  return {
    totalChannels: seen.size,
    honeyCount,
    archivalCount,
  };
}

export function getCurationPluginUrl(): string {
  const saved = getSettingString(CURATION_PLUGIN_URL_KEY, '').trim();
  return saved || DEFAULT_CURATION_PLUGIN_URL;
}

export function setCurationPluginUrl(nextUrl: string): string {
  const trimmed = nextUrl.trim();
  setSettingString(CURATION_PLUGIN_URL_KEY, trimmed);
  // Clear stored ETag when source URL changes so next check fetches cleanly
  const meta = readMeta();
  if (meta.etag || meta.contentHash) {
    writeMeta({ ...meta, etag: undefined, contentHash: undefined, lastError: null });
  }
  return trimmed || DEFAULT_CURATION_PLUGIN_URL;
}

export function isCurationAutoUpdateEnabled(): boolean {
  return getSettingBool(CURATION_PLUGIN_AUTO_KEY, true);
}

export function setCurationAutoUpdateEnabled(enabled: boolean): void {
  setSettingBool(CURATION_PLUGIN_AUTO_KEY, enabled);
}

export function getCurationPluginStatus(): CurationPluginStatus {
  const pack = getInstalledCurationPluginPack();
  const meta = readMeta();
  const stats = computeCatalogStats();

  return {
    source: pack ? 'plugin' : 'bundled',
    sourceUrl: getCurationPluginUrl(),
    autoUpdateEnabled: isCurationAutoUpdateEnabled(),
    version: pack?.version || meta.version || '내장 기본',
    updatedAt: pack?.updatedAt ?? meta.updatedAt ?? null,
    lastCheckedAt: meta.lastCheckedAt ?? null,
    totalChannels: stats.totalChannels,
    honeyCount: stats.honeyCount,
    archivalCount: stats.archivalCount,
    lastError: meta.lastError ?? null,
  };
}

function normalizeRemotePayload(raw: unknown): CurationPluginPack | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  // Format A: Unified plugin pack ({ schemaVersion, version, updatedAt, channels, tags })
  if (
    Array.isArray(obj.channels) ||
    (obj.tags && typeof obj.tags === 'object' && !Array.isArray(obj.tags))
  ) {
    const channels = Array.isArray(obj.channels)
      ? obj.channels.filter(
          (item): item is PodcastChannel =>
            Boolean(item) &&
            typeof item === 'object' &&
            typeof (item as PodcastChannel).title === 'string' &&
            typeof (item as PodcastChannel).feedUrl === 'string'
        )
      : undefined;
    const rawTags =
      obj.tags && typeof obj.tags === 'object' && !Array.isArray(obj.tags)
        ? (obj.tags as CurationPluginPack['tags'])
        : undefined;

    if ((!channels || channels.length === 0) && (!rawTags || Object.keys(rawTags).length === 0)) {
      return null;
    }

    const updatedAt =
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
        ? obj.updatedAt
        : Date.now();
    const version =
      typeof obj.version === 'string' && obj.version.trim()
        ? obj.version.trim()
        : new Date(updatedAt).toISOString().slice(0, 10);

    return {
      schemaVersion: typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 1,
      version,
      updatedAt,
      mode: obj.mode === 'patch' ? 'patch' : 'full',
      channels,
      tags: rawTags,
    };
  }

  // Format B: Direct channelTags.json dictionary ({ "https://...": { feedUrl, title, ... } })
  const entries = Object.entries(obj).filter(
    ([key, val]) =>
      Boolean(key) &&
      Boolean(val) &&
      typeof val === 'object' &&
      !Array.isArray(val) &&
      ('feedUrl' in (val as object) || key.startsWith('http'))
  );
  if (entries.length === 0) return null;

  const now = Date.now();
  return {
    schemaVersion: 1,
    version: new Date(now).toISOString().slice(0, 10),
    updatedAt: now,
    mode: 'full',
    tags: obj as CurationPluginPack['tags'],
  };
}

function appendCacheBuster(url: string): string {
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}_ts=${Date.now()}`;
}

async function fetchRemoteCatalogResponse(
  sourceUrl: string,
  headers: Record<string, string>,
  force: boolean,
  signal: AbortSignal
): Promise<Response> {
  const isWeb = Platform.OS === 'web' && typeof window !== 'undefined';
  if (!isWeb) {
    return fetch(sourceUrl, {
      method: 'GET',
      headers,
      signal,
    });
  }

  // On web browsers, non-CORS-safelisted headers like Cache-Control / If-None-Match
  // trigger an OPTIONS preflight that raw.githubusercontent.com rejects with HTTP 403.
  // Use a simple GET (with cache-busting query when forced) and fall back to /api/proxy/json.
  const targetUrl = force ? appendCacheBuster(sourceUrl) : sourceUrl;
  const proxyUrl = `/api/proxy/json?url=${encodeURIComponent(targetUrl)}`;

  try {
    const directRes = await fetch(targetUrl, {
      method: 'GET',
      signal,
    });
    if (directRes.ok || directRes.status === 304) {
      return directRes;
    }
    const proxyRes = await fetch(proxyUrl, { method: 'GET', signal });
    return proxyRes.ok ? proxyRes : directRes;
  } catch (directErr) {
    if (signal.aborted) throw directErr;
    return fetch(proxyUrl, { method: 'GET', signal });
  }
}

async function runPluginCheck(force: boolean): Promise<CurationUpdateResult> {
  const sourceUrl = getCurationPluginUrl();
  if (!sourceUrl.startsWith('http://') && !sourceUrl.startsWith('https://')) {
    const msg = '유효한 http/https URL이 필요합니다.';
    return {
      status: 'error',
      pluginStatus: getCurationPluginStatus(),
      errorMessage: msg,
    };
  }

  const meta = readMeta();
  const hasPack = Boolean(getInstalledCurationPluginPack());
  if (!force) {
    if (!isCurationAutoUpdateEnabled()) {
      return { status: 'skipped', pluginStatus: getCurationPluginStatus() };
    }
    if (meta.lastCheckedAt && Date.now() - meta.lastCheckedAt < AUTO_CHECK_INTERVAL_MS) {
      return { status: 'skipped', pluginStatus: getCurationPluginStatus() };
    }
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Cache-Control': 'no-cache',
    };
    if (hasPack && meta.etag) {
      headers['If-None-Match'] = meta.etag;
    }

    const response = await fetchRemoteCatalogResponse(
      sourceUrl,
      headers,
      force,
      controller.signal
    );

    const checkedAt = Date.now();

    if (response.status === 304 && hasPack) {
      writeMeta({ ...meta, lastCheckedAt: checkedAt, lastError: null });
      return { status: 'up-to-date', pluginStatus: getCurationPluginStatus() };
    }

    if (!response.ok) {
      const msg = `HTTP ${response.status} 응답 오류`;
      writeMeta({ ...meta, lastCheckedAt: checkedAt, lastError: msg });
      return {
        status: 'error',
        pluginStatus: getCurationPluginStatus(),
        errorMessage: msg,
      };
    }

    const text = await response.text();
    const contentHash = computePayloadHash(text);
    const etag = response.headers.get('etag') || undefined;

    if (hasPack && meta.contentHash && meta.contentHash === contentHash) {
      writeMeta({
        ...meta,
        etag: etag ?? meta.etag,
        lastCheckedAt: checkedAt,
        lastError: null,
      });
      return { status: 'up-to-date', pluginStatus: getCurationPluginStatus() };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(text);
    } catch {
      const msg = '유효한 JSON 형식이 아닙니다.';
      writeMeta({ ...meta, lastCheckedAt: checkedAt, lastError: msg });
      return {
        status: 'error',
        pluginStatus: getCurationPluginStatus(),
        errorMessage: msg,
      };
    }

    const normalizedPack = normalizeRemotePayload(parsedJson);
    if (!normalizedPack) {
      const msg = '카탈로그 채널/태그 데이터가 비어 있거나 형식이 올바르지 않습니다.';
      writeMeta({ ...meta, lastCheckedAt: checkedAt, lastError: msg });
      return {
        status: 'error',
        pluginStatus: getCurationPluginStatus(),
        errorMessage: msg,
      };
    }

    const serializedPack = JSON.stringify(normalizedPack);
    const nextMeta: StoredPluginMeta = {
      version: normalizedPack.version,
      updatedAt: normalizedPack.updatedAt,
      lastCheckedAt: checkedAt,
      etag,
      contentHash,
      lastError: null,
    };

    const db = getDb();
    db.withTransactionSync(() => {
      db.runSync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [
        CURATION_PLUGIN_PACK_KEY,
        serializedPack,
      ]);
      db.runSync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [
        CURATION_PLUGIN_META_KEY,
        JSON.stringify(nextMeta),
      ]);
    });

    invalidateBaseJsonTagsCache();
    notifyCurationUpdated();

    return {
      status: 'updated',
      pluginStatus: getCurationPluginStatus(),
    };
  } catch (err: any) {
    const msg =
      err?.name === 'AbortError'
        ? '요청 시간 초과 (10초)'
        : String(err?.message || '네트워크 연결에 실패했습니다.');
    writeMeta({ ...meta, lastCheckedAt: Date.now(), lastError: msg });
    return {
      status: 'error',
      pluginStatus: getCurationPluginStatus(),
      errorMessage: msg,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Check the remote Git catalog pack and apply it immediately without rebuilding the app.
 */
export async function checkAndUpdateCurationPlugin(options?: {
  force?: boolean;
}): Promise<CurationUpdateResult> {
  if (_inFlightCheck) return _inFlightCheck;
  const force = Boolean(options?.force);
  _inFlightCheck = runPluginCheck(force).finally(() => {
    _inFlightCheck = null;
  });
  return _inFlightCheck;
}

/**
 * Silent startup helper that respects auto-update toggle and 6-hour interval.
 */
export function maybeAutoUpdateCurationPlugin(): Promise<CurationUpdateResult> {
  return checkAndUpdateCurationPlugin({ force: false });
}

/**
 * Remove downloaded plugin pack and revert to the app's bundled baseline catalog.
 */
export function resetCurationPlugin(): CurationPluginStatus {
  try {
    const db = getDb();
    db.withTransactionSync(() => {
      db.runSync('DELETE FROM settings WHERE key IN (?, ?)', [
        CURATION_PLUGIN_PACK_KEY,
        CURATION_PLUGIN_META_KEY,
      ]);
    });
  } catch {
    // Non-fatal
  }
  invalidateBaseJsonTagsCache();
  notifyCurationUpdated();
  return getCurationPluginStatus();
}
