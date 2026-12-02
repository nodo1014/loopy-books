import { AbLoop, PodcastChannel, PodcastEpisode, RecentPlayItem, SavedAbLoop } from '../types/podcast';
import { getDb } from './client';
import { syncWidgetPlaybackData } from '../services/widgetBridge';

export interface PlaybackPosition {
  episodeId: string;
  positionSec: number;
  durationSec: number;
  updatedAt: number;
}

/**
 * Calculate smart resume position with context rewind.
 * - Stopped <= 5 seconds ago: 0s rewind (accidental pause/resume)
 * - Stopped 5s ~ 5 minutes ago: 2s rewind (re-anchor sentence context)
 * - Stopped >= 5 minutes ago: 5s rewind (re-orient conversation train of thought)
 */
export function calculateSmartResumePosition(
  positionSec: number,
  durationSec: number,
  updatedAt: number
): number {
  if (positionSec <= 3) return 0;
  if (durationSec > 10 && positionSec >= durationSec - 5) {
    return 0;
  }
  const elapsedMs = Date.now() - updatedAt;
  let rewindSec = 0;
  if (elapsedMs >= 300_000) {
    rewindSec = 5;
  } else if (elapsedMs >= 5_000) {
    rewindSec = 2;
  }
  return Math.max(0, positionSec - rewindSec);
}

interface AbLoopRow {
  episodeId: string;
  startSec: number;
  endSec: number;
}

// ---------------------------------------------------------------------------
// Playback Positions
// ---------------------------------------------------------------------------

export function getPlaybackPosition(episodeId: string): PlaybackPosition | null {
  const db = getDb();
  return db.getFirstSync<PlaybackPosition>(
    'SELECT episodeId, positionSec, durationSec, updatedAt FROM playback_positions WHERE episodeId = ? LIMIT 1',
    episodeId
  );
}

export function getAllPlaybackPositions(): PlaybackPosition[] {
  const db = getDb();
  return db.getAllSync<PlaybackPosition>(
    'SELECT episodeId, positionSec, durationSec, updatedAt FROM playback_positions ORDER BY updatedAt DESC'
  );
}

export function savePlaybackPosition(
  episodeId: string,
  positionSec: number,
  durationSec: number
): void {
  const db = getDb();
  const existing = durationSec <= 0 ? getPlaybackPosition(episodeId) : null;
  const finalDuration = durationSec > 0 ? durationSec : (existing?.durationSec ?? 0);
  db.runSync(
    `INSERT OR REPLACE INTO playback_positions (episodeId, positionSec, durationSec, updatedAt)
     VALUES (?, ?, ?, ?)`,
    episodeId,
    Math.max(0, positionSec),
    Math.max(0, finalDuration),
    Date.now()
  );
}

export function clearPlaybackPosition(episodeId: string): void {
  const db = getDb();
  db.runSync('DELETE FROM playback_positions WHERE episodeId = ?', episodeId);
}

// ---------------------------------------------------------------------------
// Recent Plays (Continue Listening)
// ---------------------------------------------------------------------------

type RecentPlaysListener = () => void;
const recentPlaysListeners = new Set<RecentPlaysListener>();

export function subscribeRecentPlaysChange(listener: RecentPlaysListener): () => void {
  recentPlaysListeners.add(listener);
  return () => {
    recentPlaysListeners.delete(listener);
  };
}

function notifyRecentPlaysChange(): void {
  recentPlaysListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Non-fatal listener failure
    }
  });
}

export function saveRecentPlay(
  episode: PodcastEpisode,
  channel?: PodcastChannel | null
): void {
  const db = getDb();
  let serializedChannel: string | null = channel ? JSON.stringify(channel) : null;
  if (!serializedChannel) {
    const existing = db.getFirstSync<{ channelJson: string | null }>(
      'SELECT channelJson FROM recent_plays WHERE episodeId = ? LIMIT 1',
      episode.id
    );
    serializedChannel = existing?.channelJson ?? null;
  }
  db.runSync(
    `INSERT OR REPLACE INTO recent_plays (episodeId, episodeJson, channelJson, updatedAt)
     VALUES (?, ?, ?, ?)`,
    episode.id,
    JSON.stringify(episode),
    serializedChannel,
    Date.now()
  );

  try {
    const pos = getPlaybackPosition(episode.id);
    const parsedChannel: PodcastChannel | null = serializedChannel ? JSON.parse(serializedChannel) : null;
    syncWidgetPlaybackData({
      episode,
      channel: parsedChannel,
      positionSec: pos?.positionSec ?? 0,
      durationSec: pos?.durationSec ?? episode.durationSec ?? 0,
      updatedAt: Date.now(),
    });
  } catch {
    // Non-fatal: widget sync failure should not throw
  }
  notifyRecentPlaysChange();
}

export function getRecentPlays(limit = 15): RecentPlayItem[] {
  const db = getDb();
  const rows = db.getAllSync<{
    episodeJson: string;
    channelJson: string | null;
    positionSec: number;
    durationSec: number;
    lastPlayedAt: number;
  }>(
    `SELECT r.episodeJson, r.channelJson,
            COALESCE(p.positionSec, 0) AS positionSec,
            COALESCE(p.durationSec, 0) AS durationSec,
            MAX(COALESCE(p.updatedAt, 0), r.updatedAt) AS lastPlayedAt
     FROM recent_plays r
     LEFT JOIN playback_positions p ON p.episodeId = r.episodeId
     ORDER BY lastPlayedAt DESC
     LIMIT ?`,
    limit
  );

  const items: RecentPlayItem[] = [];
  for (const row of rows) {
    try {
      const episode = JSON.parse(row.episodeJson) as PodcastEpisode;
      const channel = row.channelJson
        ? (JSON.parse(row.channelJson) as PodcastChannel)
        : null;
      items.push({
        episode,
        channel,
        positionSec: row.positionSec,
        durationSec: row.durationSec,
        updatedAt: row.lastPlayedAt,
      });
    } catch {
      // Skip malformed cached entries
    }
  }
  return items;
}

export function removeRecentPlay(episodeId: string): void {
  getDb().runSync('DELETE FROM recent_plays WHERE episodeId = ?', episodeId);
  notifyRecentPlaysChange();
}

export function removeRecentChannel(channel: PodcastChannel): void {
  const db = getDb();
  const rows = db.getAllSync<{
    episodeId: string;
    episodeJson: string;
    channelJson: string | null;
  }>('SELECT episodeId, episodeJson, channelJson FROM recent_plays');

  const targetId = channel.id;
  const targetTitle = channel.title;
  const idsToDelete: string[] = [];

  for (const row of rows) {
    try {
      const ep = JSON.parse(row.episodeJson) as PodcastEpisode;
      const ch = row.channelJson
        ? (JSON.parse(row.channelJson) as PodcastChannel)
        : null;
      const matchesId =
        Boolean(targetId) &&
        (ch?.id === targetId || ep.channelId === targetId);
      const matchesTitle =
        Boolean(targetTitle) &&
        (ch?.title === targetTitle || ep.channelTitle === targetTitle);
      if (matchesId || matchesTitle) {
        idsToDelete.push(row.episodeId);
      }
    } catch {
      // Skip malformed row
    }
  }

  if (idsToDelete.length === 0) return;
  for (const id of idsToDelete) {
    db.runSync('DELETE FROM recent_plays WHERE episodeId = ?', id);
  }
  notifyRecentPlaysChange();
}

// ---------------------------------------------------------------------------
// A-B Loops
// ---------------------------------------------------------------------------

export function getAbLoop(episodeId: string): AbLoop | null {
  const db = getDb();
  const row = db.getFirstSync<AbLoopRow>(
    'SELECT episodeId, startSec, endSec FROM ab_loops WHERE episodeId = ? LIMIT 1',
    episodeId
  );
  if (!row) return null;
  return {
    startSec: row.startSec,
    endSec: row.endSec,
    active: true,
  };
}

export function saveAbLoop(
  episodeId: string,
  startSec: number,
  endSec: number
): void {
  const db = getDb();
  db.runSync(
    `INSERT OR REPLACE INTO ab_loops (episodeId, startSec, endSec)
     VALUES (?, ?, ?)`,
    episodeId,
    Math.max(0, startSec),
    Math.max(0, endSec)
  );
}

export function clearAbLoop(episodeId: string): void {
  const db = getDb();
  db.runSync('DELETE FROM ab_loops WHERE episodeId = ?', episodeId);
}

export function getSavedAbLoops(episodeId: string): SavedAbLoop[] {
  const db = getDb();
  return db.getAllSync<SavedAbLoop>(
    'SELECT id, episodeId, startSec, endSec, createdAt FROM saved_ab_loops WHERE episodeId = ? ORDER BY startSec ASC, createdAt ASC',
    episodeId
  );
}

export function addSavedAbLoop(
  episodeId: string,
  startSec: number,
  endSec: number
): SavedAbLoop {
  const db = getDb();
  const safeStart = Math.max(0, startSec);
  const safeEnd = Math.max(safeStart + 0.2, endSec);
  const existing = getSavedAbLoops(episodeId).find(
    (item) => Math.abs(item.startSec - safeStart) < 0.3 && Math.abs(item.endSec - safeEnd) < 0.3
  );
  if (existing) return existing;

  const createdAt = Date.now();
  const id = `ab_${createdAt}_${Math.random().toString(36).slice(2, 8)}`;
  db.runSync(
    'INSERT INTO saved_ab_loops (id, episodeId, startSec, endSec, createdAt) VALUES (?, ?, ?, ?, ?)',
    id,
    episodeId,
    safeStart,
    safeEnd,
    createdAt
  );
  return { id, episodeId, startSec: safeStart, endSec: safeEnd, createdAt };
}

export function removeSavedAbLoop(id: string): void {
  const db = getDb();
  db.runSync('DELETE FROM saved_ab_loops WHERE id = ?', id);
}
