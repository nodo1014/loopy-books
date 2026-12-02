import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { DiskXmlResult } from './types';

export const EPISODE_CACHE_TTL_MS = 60 * 60 * 1000;

export const RSS_CACHE_DIR =
  Platform.OS === 'web' ? null : new Directory(Paths.cache, 'rss_feeds');
let rssCacheDirReady = false;

export function ensureRssCacheDir(): void {
  if (Platform.OS === 'web' || !RSS_CACHE_DIR || rssCacheDirReady) return;
  try {
    if (!RSS_CACHE_DIR.exists) {
      RSS_CACHE_DIR.create();
    }
    rssCacheDirReady = true;
  } catch {
    // Non-fatal: in-memory + SQLite cache continue working
  }
}

export function hashFeedKey(key: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < key.length; i += 1) {
    const c = key.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = (h2 * 31 + c) >>> 0;
  }
  return `feed_${h1.toString(36)}_${h2.toString(36)}.xml`;
}

export function getFeedXmlFile(key: string): File {
  return new File(RSS_CACHE_DIR!, hashFeedKey(key));
}

export function isDiskFeedXmlFresh(key: string): boolean {
  if (Platform.OS === 'web' || !RSS_CACHE_DIR) return false;
  try {
    const file = getFeedXmlFile(key);
    const mtime = file.lastModified ?? 0;
    return (
      file.exists &&
      mtime > 0 &&
      Date.now() - mtime < EPISODE_CACHE_TTL_MS
    );
  } catch {
    return false;
  }
}

export async function readDiskFeedXml(key: string): Promise<DiskXmlResult | null> {
  if (Platform.OS === 'web' || !RSS_CACHE_DIR) return null;
  try {
    const file = getFeedXmlFile(key);
    if (!file.exists) return null;
    const mtime = file.lastModified ?? 0;
    const xml = await file.text();
    if (
      !xml ||
      (!xml.includes('<rss') &&
        !xml.includes('<feed') &&
        !xml.includes('<item'))
    ) {
      return null;
    }
    const fetchedAt = mtime > 0 ? mtime : Date.now();
    return {
      xml,
      fetchedAt,
      isFresh: mtime > 0 && Date.now() - mtime < EPISODE_CACHE_TTL_MS,
    };
  } catch {
    return null;
  }
}

export function writeDiskFeedXml(key: string, xml: string): void {
  if (Platform.OS === 'web' || !RSS_CACHE_DIR) return;
  try {
    ensureRssCacheDir();
    const file = getFeedXmlFile(key);
    file.write(xml);
  } catch {
    // Ignore disk write errors (storage pressure, etc.)
  }
}
