import { getChannelSettingsKey } from './channelSettings';
import { getDb } from './client';

// ---------------------------------------------------------------------------
// Episode Completion & Inbox Dismiss State
// ---------------------------------------------------------------------------

export interface EpisodeInboxState {
  completed: boolean;
  dismissed: boolean;
}

export function getEpisodeInboxStates(): Map<string, EpisodeInboxState> {
  const rows = getDb().getAllSync<{
    episodeId: string;
    completed: number;
    dismissed: number;
  }>('SELECT episodeId, completed, dismissed FROM episode_inbox_state');
  const map = new Map<string, EpisodeInboxState>();
  for (const row of rows) {
    map.set(row.episodeId, {
      completed: row.completed !== 0,
      dismissed: row.dismissed !== 0,
    });
  }
  return map;
}

export function markEpisodeCompleted(
  episodeId: string,
  completed = true
): void {
  if (!episodeId) return;
  const db = getDb();
  const existing = db.getFirstSync<{ completed: number; dismissed: number }>(
    'SELECT completed, dismissed FROM episode_inbox_state WHERE episodeId = ? LIMIT 1',
    [episodeId]
  );
  db.runSync(
    'INSERT OR REPLACE INTO episode_inbox_state (episodeId, completed, dismissed, updatedAt) VALUES (?, ?, ?, ?)',
    [episodeId, completed ? 1 : 0, existing?.dismissed ?? 0, Date.now()]
  );
}

export function markEpisodeDismissed(
  episodeId: string,
  dismissed = true
): void {
  if (!episodeId) return;
  const db = getDb();
  const existing = db.getFirstSync<{ completed: number; dismissed: number }>(
    'SELECT completed, dismissed FROM episode_inbox_state WHERE episodeId = ? LIMIT 1',
    [episodeId]
  );
  db.runSync(
    'INSERT OR REPLACE INTO episode_inbox_state (episodeId, completed, dismissed, updatedAt) VALUES (?, ?, ?, ?)',
    [episodeId, existing?.completed ?? 0, dismissed ? 1 : 0, Date.now()]
  );
}

// ---------------------------------------------------------------------------
// App Settings
// ---------------------------------------------------------------------------

export function getSettingNumber(key: string, fallback: number): number {
  const row = getDb().getFirstSync<{ value: string }>(
    'SELECT value FROM settings WHERE key = ?',
    [key]
  );
  if (!row) return fallback;
  const parsed = Number(row.value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function setSettingNumber(key: string, value: number): void {
  getDb().runSync(
    'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
    [key, String(value)]
  );
}

export function getSettingString(key: string, fallback: string): string {
  const db = getDb();
  const row = db.getFirstSync<{ value: string }>(
    'SELECT value FROM settings WHERE key = ?',
    [key]
  );
  return row ? row.value : fallback;
}

export function setSettingString(key: string, value: string): void {
  const db = getDb();
  db.runSync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [
    key,
    value,
  ]);
}

export function getSettingBool(key: string, fallback: boolean): boolean {
  const raw = getSettingString(key, fallback ? '1' : '0');
  return raw === '1' || raw === 'true';
}

export function setSettingBool(key: string, value: boolean): void {
  setSettingString(key, value ? '1' : '0');
}

export function getChannelStudyMode(
  target: { id: string; feedUrl?: string } | string
): boolean {
  const feedKey = getChannelSettingsKey(target);
  if (!feedKey) return false;
  return getSettingBool(`study_mode:${feedKey}`, false);
}

export function setChannelStudyMode(
  target: { id: string; feedUrl?: string } | string,
  enabled: boolean
): void {
  const feedKey = getChannelSettingsKey(target);
  if (!feedKey) return;
  setSettingBool(`study_mode:${feedKey}`, enabled);
}
