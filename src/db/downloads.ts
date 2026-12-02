import { PodcastEpisode } from '../types/podcast';
import { getDb } from './client';

export type DownloadSortOrder =
  | 'oldest'
  | 'newest'
  | 'downloaded_newest'
  | 'title';

export interface DownloadedEpisode {
  episodeId: string;
  channelTitle: string;
  title: string;
  audioUrl: string;
  artworkUrl: string;
  durationSec: number;
  localUri: string;
  folderName: string;
  archivedFromFeed: boolean;
  publishedAt: string;
  episodeNumber?: number;
  createdAt: number;
}

let localBackfillRan = false;
const downloadsChangeListeners = new Set<() => void>();

/**
 * Subscribe to mutations on the `downloads` SQLite table.
 */
export function subscribeDownloadsChange(listener: () => void): () => void {
  downloadsChangeListeners.add(listener);
  return () => {
    downloadsChangeListeners.delete(listener);
  };
}

function notifyDownloadsChange(): void {
  for (const listener of downloadsChangeListeners) {
    try {
      listener();
    } catch (err) {
      console.warn('downloadsChange listener error:', err);
    }
  }
}

function getPublishedMs(publishedAt?: string): number | null {
  if (!publishedAt) return null;
  const ms = Date.parse(publishedAt);
  return Number.isFinite(ms) ? ms : null;
}

function extractEpisodeNumberFromUri(localUri?: string): number | undefined {
  if (!localUri) return undefined;
  const fileName = localUri.split('/').pop() ?? '';
  const match = /^E(\d{4})_/.exec(fileName);
  if (!match) return undefined;
  const num = parseInt(match[1], 10);
  return Number.isFinite(num) && num > 0 ? num : undefined;
}

/**
 * Sort downloaded episodes by the chosen order.
 * Default ('oldest') orders sequentially from the oldest episode first.
 */
export function sortDownloadedEpisodes(
  items: DownloadedEpisode[],
  sortOrder: DownloadSortOrder = 'oldest'
): DownloadedEpisode[] {
  return [...items].sort((a, b) => {
    if (sortOrder === 'downloaded_newest') {
      if (b.createdAt !== a.createdAt) return b.createdAt - a.createdAt;
      const msA = getPublishedMs(a.publishedAt);
      const msB = getPublishedMs(b.publishedAt);
      if (msA !== null && msB !== null && msA !== msB) return msB - msA;
      return (a.title || '').localeCompare(b.title || '', 'ko', { numeric: true });
    }

    if (sortOrder === 'title') {
      const titleCmp = (a.title || '').localeCompare(b.title || '', 'ko', {
        numeric: true,
      });
      if (titleCmp !== 0) return titleCmp;
      const msA = getPublishedMs(a.publishedAt);
      const msB = getPublishedMs(b.publishedAt);
      if (msA !== null && msB !== null && msA !== msB) return msA - msB;
      return a.createdAt - b.createdAt;
    }

    const dir = sortOrder === 'newest' ? -1 : 1;
    const msA = getPublishedMs(a.publishedAt);
    const msB = getPublishedMs(b.publishedAt);

    if (msA !== null && msB !== null) {
      if (msA !== msB) return (msA - msB) * dir;
    } else if (msA !== null || msB !== null) {
      // Keep items with known publish date ahead of unknown legacy items
      return msA !== null ? -1 : 1;
    }

    if (a.episodeNumber != null && b.episodeNumber != null) {
      if (a.episodeNumber !== b.episodeNumber) {
        return (a.episodeNumber - b.episodeNumber) * dir;
      }
    }

    if (a.createdAt !== b.createdAt) {
      return (a.createdAt - b.createdAt) * dir;
    }

    return (
      (a.title || '').localeCompare(b.title || '', 'ko', { numeric: true }) * dir
    );
  });
}

function backfillMissingDownloadMetadata(items: DownloadedEpisode[]): void {
  if (localBackfillRan) return;
  const missing = items.filter((item) => !item.publishedAt);
  if (missing.length === 0) return;

  try {
    const db = getDb();
    const metaById = new Map<
      string,
      { publishedAt: string; episodeNumber?: number }
    >();
    const metaByAudioUrl = new Map<
      string,
      { publishedAt: string; episodeNumber?: number }
    >();

    // 1. Check favorites
    const favRows = db.getAllSync<{ episodeId: string; audioUrl: string; publishedAt: string }>(
      'SELECT episodeId, audioUrl, publishedAt FROM favorites'
    );
    for (const r of favRows) {
      if (r.publishedAt) {
        metaById.set(r.episodeId, { publishedAt: r.publishedAt });
        if (r.audioUrl) metaByAudioUrl.set(r.audioUrl, { publishedAt: r.publishedAt });
      }
    }

    // 2. Check recent_plays
    const recentRows = db.getAllSync<{ episodeId: string; episodeJson: string }>(
      'SELECT episodeId, episodeJson FROM recent_plays'
    );
    for (const r of recentRows) {
      try {
        const ep = JSON.parse(r.episodeJson) as PodcastEpisode;
        if (ep?.publishedAt) {
          const entry = {
            publishedAt: ep.publishedAt,
            episodeNumber: ep.episodeNumber,
          };
          metaById.set(r.episodeId, entry);
          if (ep.audioUrl) metaByAudioUrl.set(ep.audioUrl, entry);
        }
      } catch {
        // ignore malformed row
      }
    }

    // 3. Check feed_cache
    const feedRows = db.getAllSync<{ episodesJson: string }>(
      'SELECT episodesJson FROM feed_cache'
    );
    for (const r of feedRows) {
      try {
        const eps = JSON.parse(r.episodesJson) as PodcastEpisode[];
        if (!Array.isArray(eps)) continue;
        for (const ep of eps) {
          if (!ep?.publishedAt) continue;
          const entry = {
            publishedAt: ep.publishedAt,
            episodeNumber: ep.episodeNumber,
          };
          if (ep.id && !metaById.has(ep.id)) metaById.set(ep.id, entry);
          if (ep.audioUrl && !metaByAudioUrl.has(ep.audioUrl)) {
            metaByAudioUrl.set(ep.audioUrl, entry);
          }
        }
      } catch {
        // ignore malformed cache
      }
    }

    const updates: {
      episodeId: string;
      publishedAt: string;
      episodeNumber?: number;
    }[] = [];

    for (const item of missing) {
      const match =
        metaById.get(item.episodeId) ?? metaByAudioUrl.get(item.audioUrl);
      const epNum =
        item.episodeNumber ??
        match?.episodeNumber ??
        extractEpisodeNumberFromUri(item.localUri);
      const pub = match?.publishedAt ?? '';
      if (pub || (epNum != null && item.episodeNumber == null)) {
        item.publishedAt = pub || item.publishedAt;
        if (epNum != null) item.episodeNumber = epNum;
        updates.push({
          episodeId: item.episodeId,
          publishedAt: item.publishedAt,
          episodeNumber: item.episodeNumber,
        });
      }
    }

    if (updates.length > 0) {
      updateDownloadMetadataBatch(updates, { silent: true });
    }
    localBackfillRan = true;
  } catch {
    // Non-fatal: best-effort backfill
  }
}

export function updateDownloadMetadataBatch(
  updates: {
    episodeId: string;
    publishedAt: string;
    episodeNumber?: number;
  }[],
  options?: { silent?: boolean }
): void {
  if (updates.length === 0) return;
  const db = getDb();
  db.withTransactionSync(() => {
    for (const u of updates) {
      db.runSync(
        'UPDATE downloads SET publishedAt = ?, episodeNumber = COALESCE(?, episodeNumber) WHERE episodeId = ?',
        [u.publishedAt, u.episodeNumber ?? null, u.episodeId]
      );
    }
  });
  if (!options?.silent) {
    notifyDownloadsChange();
  }
}

export function getDownloads(
  sortOrder: DownloadSortOrder = 'oldest'
): DownloadedEpisode[] {
  const rows = getDb().getAllSync<
    Omit<DownloadedEpisode, 'archivedFromFeed' | 'episodeNumber' | 'folderName'> & {
      archivedFromFeed: number;
      episodeNumber: number | null;
      folderName?: string | null;
    }
  >(
    'SELECT episodeId, channelTitle, title, audioUrl, artworkUrl, durationSec, localUri, folderName, archivedFromFeed, publishedAt, episodeNumber, createdAt FROM downloads ORDER BY createdAt ASC'
  );
  const items: DownloadedEpisode[] = rows.map((r) => ({
    ...r,
    folderName: r.folderName ?? '',
    archivedFromFeed: Boolean(r.archivedFromFeed),
    publishedAt: r.publishedAt ?? '',
    episodeNumber: r.episodeNumber ?? undefined,
  }));
  backfillMissingDownloadMetadata(items);
  return sortDownloadedEpisodes(items, sortOrder);
}

export function getDownloadsCount(): number {
  const row = getDb().getFirstSync<{ count: number }>(
    'SELECT COUNT(*) as count FROM downloads'
  );
  return row?.count ?? 0;
}

export function markDownloadsArchived(episodeIds: string[]): void {
  if (episodeIds.length === 0) return;
  const db = getDb();
  db.withTransactionSync(() => {
    for (const id of episodeIds) {
      db.runSync(
        'UPDATE downloads SET archivedFromFeed = 1 WHERE episodeId = ?',
        [id]
      );
    }
  });
  notifyDownloadsChange();
}

export function getLocalAudioUri(episodeId: string): string | null {
  const row = getDb().getFirstSync<{ localUri: string }>(
    'SELECT localUri FROM downloads WHERE episodeId = ?',
    [episodeId]
  );
  return row?.localUri ?? null;
}

export function getDownloadRecord(
  episodeId: string
): { episodeId: string; channelTitle: string; folderName: string; localUri: string } | null {
  const row = getDb().getFirstSync<{
    episodeId: string;
    channelTitle: string;
    folderName: string | null;
    localUri: string;
  }>(
    'SELECT episodeId, channelTitle, folderName, localUri FROM downloads WHERE episodeId = ? LIMIT 1',
    [episodeId]
  );
  if (!row) return null;
  return {
    episodeId: row.episodeId,
    channelTitle: row.channelTitle,
    folderName: row.folderName ?? '',
    localUri: row.localUri,
  };
}

export function getDownloadsByChannel(
  channelTitle: string
): { episodeId: string; localUri: string; folderName: string }[] {
  const rows = getDb().getAllSync<{
    episodeId: string;
    localUri: string;
    folderName: string | null;
  }>(
    'SELECT episodeId, localUri, folderName FROM downloads WHERE channelTitle = ?',
    [channelTitle]
  );
  return rows.map((r) => ({
    episodeId: r.episodeId,
    localUri: r.localUri,
    folderName: r.folderName ?? '',
  }));
}

export function getDownloadsByFolder(
  folderName: string
): { episodeId: string; channelTitle: string; folderName: string; localUri: string }[] {
  if (!folderName || !folderName.trim()) return [];
  const rows = getDb().getAllSync<{
    episodeId: string;
    channelTitle: string;
    folderName: string | null;
    localUri: string;
  }>(
    "SELECT episodeId, channelTitle, folderName, localUri FROM downloads WHERE folderName = ? OR (folderName = '' AND channelTitle = ?)",
    [folderName, folderName]
  );
  return rows.map((r) => ({
    episodeId: r.episodeId,
    channelTitle: r.channelTitle,
    folderName: r.folderName ?? '',
    localUri: r.localUri,
  }));
}

export function getLegacyEmptyChannelDownloads(): {
  episodeId: string;
  channelTitle: string;
  folderName: string;
  localUri: string;
}[] {
  const rows = getDb().getAllSync<{
    episodeId: string;
    channelTitle: string;
    folderName: string | null;
    localUri: string;
  }>(
    "SELECT episodeId, channelTitle, folderName, localUri FROM downloads WHERE folderName = '' AND channelTitle = ''"
  );
  return rows.map((r) => ({
    episodeId: r.episodeId,
    channelTitle: r.channelTitle,
    folderName: r.folderName ?? '',
    localUri: r.localUri,
  }));
}

export function updateDownloadLocalUri(
  episodeId: string,
  localUri: string
): void {
  getDb().runSync(
    'UPDATE downloads SET localUri = ? WHERE episodeId = ?',
    [localUri, episodeId]
  );
  notifyDownloadsChange();
}

export function saveDownload(
  episode: PodcastEpisode,
  localUri: string,
  folderName = ''
): void {
  getDb().runSync(
    `INSERT INTO downloads (episodeId, channelTitle, title, audioUrl, artworkUrl, durationSec, localUri, folderName, publishedAt, episodeNumber, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(episodeId) DO UPDATE SET
       channelTitle = excluded.channelTitle,
       title = excluded.title,
       audioUrl = excluded.audioUrl,
       artworkUrl = excluded.artworkUrl,
       durationSec = excluded.durationSec,
       localUri = excluded.localUri,
       folderName = CASE WHEN excluded.folderName != '' THEN excluded.folderName ELSE downloads.folderName END,
       publishedAt = CASE WHEN excluded.publishedAt != '' THEN excluded.publishedAt ELSE downloads.publishedAt END,
       episodeNumber = COALESCE(excluded.episodeNumber, downloads.episodeNumber),
       createdAt = excluded.createdAt`,
    [
      episode.id,
      episode.channelTitle ?? '',
      episode.title ?? '',
      episode.audioUrl ?? '',
      episode.artworkUrl ?? '',
      episode.durationSec ?? 0,
      localUri,
      folderName ?? '',
      episode.publishedAt || '',
      episode.episodeNumber ?? null,
      Date.now(),
    ]
  );
  notifyDownloadsChange();
}

export function removeDownload(episodeId: string): void {
  getDb().runSync('DELETE FROM downloads WHERE episodeId = ?', [episodeId]);
  notifyDownloadsChange();
}

export function removeDownloadsBatch(episodeIds: string[]): void {
  if (episodeIds.length === 0) return;
  const db = getDb();
  db.withTransactionSync(() => {
    for (const id of episodeIds) {
      db.runSync('DELETE FROM downloads WHERE episodeId = ?', [id]);
    }
  });
  notifyDownloadsChange();
}

export function removeDownloadsByChannel(channelTitle: string): void {
  getDb().runSync('DELETE FROM downloads WHERE channelTitle = ?', [channelTitle]);
  notifyDownloadsChange();
}

export function removeDownloadsByFolder(folderName: string): void {
  if (!folderName || !folderName.trim()) return;
  getDb().runSync(
    "DELETE FROM downloads WHERE folderName = ? OR (folderName = '' AND channelTitle = ?)",
    [folderName, folderName]
  );
  notifyDownloadsChange();
}

export function removeLegacyEmptyChannelDownloads(): void {
  getDb().runSync(
    "DELETE FROM downloads WHERE folderName = '' AND channelTitle = ''"
  );
  notifyDownloadsChange();
}

const CUSTOM_DOWNLOAD_FOLDERS_KEY = 'custom_download_folders';

function sanitizeCustomFolderList(items: unknown): string[] {
  if (!Array.isArray(items)) return [];
  const deduped: string[] = [];
  for (const item of items) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (trimmed && !deduped.includes(trimmed)) {
      deduped.push(trimmed);
    }
  }
  return deduped;
}

export function getCustomDownloadFolders(): string[] {
  const row = getDb().getFirstSync<{ value: string }>(
    'SELECT value FROM settings WHERE key = ?',
    [CUSTOM_DOWNLOAD_FOLDERS_KEY]
  );
  if (!row?.value) return [];
  try {
    return sanitizeCustomFolderList(JSON.parse(row.value));
  } catch {
    return [];
  }
}

function writeCustomDownloadFolders(folders: string[]): string[] {
  const sanitized = sanitizeCustomFolderList(folders);
  getDb().runSync(
    'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
    [CUSTOM_DOWNLOAD_FOLDERS_KEY, JSON.stringify(sanitized)]
  );
  return sanitized;
}

export function addCustomDownloadFolder(name: string): string[] {
  const trimmed = name.trim();
  const current = getCustomDownloadFolders();
  if (!trimmed || current.includes(trimmed)) {
    return current;
  }
  const next = writeCustomDownloadFolders([...current, trimmed]);
  notifyDownloadsChange();
  return next;
}

export function removeCustomDownloadFolder(name: string): string[] {
  const trimmed = name.trim();
  const current = getCustomDownloadFolders();
  if (!trimmed || !current.includes(trimmed)) {
    return current;
  }
  const next = writeCustomDownloadFolders(current.filter((f) => f !== trimmed));
  notifyDownloadsChange();
  return next;
}

export function moveDownloadsToFolder(
  episodeIds: string[],
  targetFolderName: string
): void {
  if (episodeIds.length === 0) return;
  const cleanTarget = targetFolderName.trim();
  const db = getDb();
  db.withTransactionSync(() => {
    for (const id of episodeIds) {
      db.runSync(
        'UPDATE downloads SET folderName = ? WHERE episodeId = ?',
        [cleanTarget, id]
      );
    }
  });
  notifyDownloadsChange();
}

export function renameDownloadFolder(
  oldFolderName: string,
  newFolderName: string
): void {
  const oldName = oldFolderName.trim();
  const newName = newFolderName.trim();
  if (!oldName || !newName || oldName === newName) return;

  const db = getDb();
  db.withTransactionSync(() => {
    db.runSync(
      "UPDATE downloads SET folderName = ? WHERE folderName = ? OR (folderName = '' AND channelTitle = ?)",
      [newName, oldName, oldName]
    );
    const currentFolders = getCustomDownloadFolders();
    if (currentFolders.includes(oldName)) {
      const nextFolders = currentFolders.map((f) => (f === oldName ? newName : f));
      writeCustomDownloadFolders(nextFolders);
    }
  });
  notifyDownloadsChange();
}
