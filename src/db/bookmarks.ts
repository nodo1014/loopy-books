import { BookmarkItem, PodcastEpisode } from '../types/podcast';
import { getDb } from './client';

const favoritesChangeListeners = new Set<() => void>();

/**
 * Subscribe to mutations on the `favorites` SQLite table.
 */
export function subscribeFavoritesChange(listener: () => void): () => void {
  favoritesChangeListeners.add(listener);
  return () => {
    favoritesChangeListeners.delete(listener);
  };
}

function notifyFavoritesChange(): void {
  for (const listener of favoritesChangeListeners) {
    try {
      listener();
    } catch (err) {
      console.warn('favoritesChange listener error:', err);
    }
  }
}

// ---------------------------------------------------------------------------
// Bookmarks
// ---------------------------------------------------------------------------

export function getBookmarks(episodeId?: string): BookmarkItem[] {
  const db = getDb();
  if (episodeId) {
    return db.getAllSync<BookmarkItem>(
      `SELECT id, episodeId, episodeTitle, channelTitle, audioUrl, artworkUrl, positionSec, title, createdAt
       FROM bookmarks WHERE episodeId = ? ORDER BY positionSec ASC`,
      episodeId
    );
  }
  return db.getAllSync<BookmarkItem>(
    `SELECT id, episodeId, episodeTitle, channelTitle, audioUrl, artworkUrl, positionSec, title, createdAt
     FROM bookmarks ORDER BY createdAt DESC`
  );
}

export function addBookmark(bookmark: BookmarkItem): void {
  const db = getDb();
  db.runSync(
    `INSERT OR REPLACE INTO bookmarks
     (id, episodeId, episodeTitle, channelTitle, audioUrl, artworkUrl, positionSec, title, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    bookmark.id,
    bookmark.episodeId,
    bookmark.episodeTitle,
    bookmark.channelTitle,
    bookmark.audioUrl,
    bookmark.artworkUrl,
    Math.max(0, bookmark.positionSec),
    bookmark.title ?? null,
    bookmark.createdAt
  );
}

export function removeBookmark(bookmarkId: string): void {
  const db = getDb();
  db.runSync('DELETE FROM bookmarks WHERE id = ?', bookmarkId);
}

export function removeBookmarksBatch(bookmarkIds: string[]): void {
  if (bookmarkIds.length === 0) return;
  const db = getDb();
  db.withTransactionSync(() => {
    for (const id of bookmarkIds) {
      db.runSync('DELETE FROM bookmarks WHERE id = ?', id);
    }
  });
}

export function getBookmarksCount(): number {
  const row = getDb().getFirstSync<{ count: number }>(
    'SELECT COUNT(*) as count FROM bookmarks'
  );
  return row?.count ?? 0;
}

// ---------------------------------------------------------------------------
// Favorites
// ---------------------------------------------------------------------------

export function getFavorites(): PodcastEpisode[] {
  const rows = getDb().getAllSync<PodcastEpisode & { createdAt: number }>(
    'SELECT episodeId AS id, channelId, channelTitle, title, description, audioUrl, artworkUrl, durationSec, publishedAt, transcriptUrl, transcriptType FROM favorites ORDER BY createdAt DESC'
  );
  return rows.map((r) => ({
    ...r,
    transcriptUrl: r.transcriptUrl ?? undefined,
    transcriptType: r.transcriptType ?? undefined,
  }));
}

export function isFavorite(episodeId: string): boolean {
  const row = getDb().getFirstSync<{ episodeId: string }>(
    'SELECT episodeId FROM favorites WHERE episodeId = ?',
    [episodeId]
  );
  return Boolean(row);
}

export function removeFavorite(episodeId: string): void {
  getDb().runSync('DELETE FROM favorites WHERE episodeId = ?', [episodeId]);
  notifyFavoritesChange();
}

export function removeFavoritesBatch(episodeIds: string[]): void {
  if (episodeIds.length === 0) return;
  const db = getDb();
  db.withTransactionSync(() => {
    for (const epId of episodeIds) {
      db.runSync('DELETE FROM favorites WHERE episodeId = ?', epId);
    }
  });
  notifyFavoritesChange();
}

export function getFavoritesCount(): number {
  const row = getDb().getFirstSync<{ count: number }>(
    'SELECT COUNT(*) as count FROM favorites'
  );
  return row?.count ?? 0;
}

export function toggleFavorite(episode: PodcastEpisode): boolean {
  if (isFavorite(episode.id)) {
    getDb().runSync('DELETE FROM favorites WHERE episodeId = ?', [episode.id]);
    notifyFavoritesChange();
    return false;
  }
  getDb().runSync(
    `INSERT OR REPLACE INTO favorites (episodeId, channelId, channelTitle, title, description, audioUrl, artworkUrl, durationSec, publishedAt, transcriptUrl, transcriptType, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      episode.id,
      episode.channelId,
      episode.channelTitle,
      episode.title,
      episode.description,
      episode.audioUrl,
      episode.artworkUrl,
      episode.durationSec,
      episode.publishedAt,
      episode.transcriptUrl ?? null,
      episode.transcriptType ?? null,
      Date.now(),
    ]
  );
  notifyFavoritesChange();
  return true;
}
