import initSqlJs, { type SqlJsDatabase } from 'sql.js/dist/sql-wasm-browser.js';
import type { PodcastLanguage } from '../types/podcast';

const IDB_NAME = 'podnyangi_web_db';
const IDB_STORE = 'sqlite_files';
const IDB_KEY = 'podcast.db';

export interface WebSqliteCompat {
  execSync: (sql: string) => void;
  runSync: (sql: string, ...params: unknown[]) => { changes: number };
  getAllSync: <T = Record<string, unknown>>(sql: string, ...params: unknown[]) => T[];
  getFirstSync: <T = Record<string, unknown>>(sql: string, ...params: unknown[]) => T | null;
  withTransactionSync: (fn: () => void) => void;
}

let rawDb: SqlJsDatabase | null = null;
let compatInstance: WebSqliteCompat | null = null;
let initialized = false;
let initPromise: Promise<void> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let inTransaction = false;
let persistDirty = false;
let idbConnection: IDBDatabase | null = null;
let idbOpenPromise: Promise<IDBDatabase | null> | null = null;

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (idbConnection) return Promise.resolve(idbConnection);
  if (idbOpenPromise) return idbOpenPromise;

  idbOpenPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          try {
            db.close();
          } catch {}
          if (idbConnection === db) idbConnection = null;
        };
        db.onclose = () => {
          if (idbConnection === db) idbConnection = null;
        };
        idbConnection = db;
        idbOpenPromise = null;
        resolve(db);
      };
      req.onerror = () => {
        idbOpenPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        idbOpenPromise = null;
        resolve(null);
      };
    } catch {
      idbOpenPromise = null;
      resolve(null);
    }
  });
  return idbOpenPromise;
}

async function loadSavedBytes(): Promise<Uint8Array | null> {
  const idb = await openIdb();
  if (!idb) return null;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => {
        const res = req.result;
        resolve(res instanceof Uint8Array ? res : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function flushPersist(): void {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (!rawDb || !persistDirty) return;
  persistDirty = false;
  const bytes = rawDb.export();

  if (idbConnection) {
    try {
      const tx = idbConnection.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(bytes, IDB_KEY);
      return;
    } catch {
      idbConnection = null;
    }
  }

  void openIdb().then((idb) => {
    if (!idb) return;
    try {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(bytes, IDB_KEY);
    } catch {
      // Non-fatal
    }
  });
}

function schedulePersist(): void {
  persistDirty = true;
  if (inTransaction) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    flushPersist();
  }, 250);
}

function normalizeParams(args: unknown[]): unknown[] {
  const flat = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
  return flat.map((v) => (v === undefined ? null : v));
}

function createCompat(db: SqlJsDatabase): WebSqliteCompat {
  return {
    execSync(sql: string) {
      db.exec(sql);
      schedulePersist();
    },
    runSync(sql: string, ...args: unknown[]) {
      const params = normalizeParams(args);
      db.run(sql, params);
      schedulePersist();
      return { changes: db.getRowsModified() };
    },
    getAllSync<T = Record<string, unknown>>(sql: string, ...args: unknown[]): T[] {
      const params = normalizeParams(args);
      const stmt = db.prepare(sql);
      try {
        if (params.length > 0) stmt.bind(params);
        const rows: T[] = [];
        while (stmt.step()) {
          rows.push(stmt.getAsObject() as T);
        }
        return rows;
      } finally {
        stmt.free();
      }
    },
    getFirstSync<T = Record<string, unknown>>(sql: string, ...args: unknown[]): T | null {
      const params = normalizeParams(args);
      const stmt = db.prepare(sql);
      try {
        if (params.length > 0) stmt.bind(params);
        if (stmt.step()) {
          return stmt.getAsObject() as T;
        }
        return null;
      } finally {
        stmt.free();
      }
    },
    withTransactionSync(fn: () => void) {
      if (inTransaction) {
        fn();
        return;
      }
      inTransaction = true;
      db.exec('BEGIN TRANSACTION');
      try {
        fn();
        db.exec('COMMIT');
        inTransaction = false;
        schedulePersist();
      } catch (err) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        inTransaction = false;
        throw err;
      }
    },
  };
}

function applySchema(db: WebSqliteCompat): void {
  if (initialized) return;
  db.execSync(`
    CREATE TABLE IF NOT EXISTS subscriptions (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      author TEXT NOT NULL,
      language TEXT NOT NULL,
      feedUrl TEXT NOT NULL,
      artworkUrl TEXT NOT NULL,
      createdAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS playback_positions (
      episodeId TEXT PRIMARY KEY NOT NULL,
      positionSec REAL NOT NULL,
      durationSec REAL NOT NULL,
      updatedAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bookmarks (
      id TEXT PRIMARY KEY NOT NULL,
      episodeId TEXT NOT NULL,
      episodeTitle TEXT NOT NULL,
      channelTitle TEXT NOT NULL,
      audioUrl TEXT NOT NULL,
      artworkUrl TEXT NOT NULL,
      positionSec REAL NOT NULL,
      title TEXT,
      createdAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ab_loops (
      episodeId TEXT PRIMARY KEY NOT NULL,
      startSec REAL NOT NULL,
      endSec REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS saved_ab_loops (
      id TEXT PRIMARY KEY NOT NULL,
      episodeId TEXT NOT NULL,
      startSec REAL NOT NULL,
      endSec REAL NOT NULL,
      createdAt INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_saved_ab_loops_ep ON saved_ab_loops(episodeId, startSec);

    CREATE TABLE IF NOT EXISTS favorites (
      episodeId TEXT PRIMARY KEY NOT NULL,
      channelId TEXT NOT NULL,
      channelTitle TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      audioUrl TEXT NOT NULL,
      artworkUrl TEXT NOT NULL,
      durationSec REAL NOT NULL,
      publishedAt TEXT NOT NULL,
      transcriptUrl TEXT,
      transcriptType TEXT,
      createdAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS downloads (
      episodeId TEXT PRIMARY KEY NOT NULL,
      channelTitle TEXT NOT NULL,
      title TEXT NOT NULL,
      audioUrl TEXT NOT NULL,
      artworkUrl TEXT NOT NULL,
      durationSec REAL NOT NULL,
      localUri TEXT NOT NULL,
      folderName TEXT NOT NULL DEFAULT '',
      archivedFromFeed INTEGER NOT NULL DEFAULT 0,
      publishedAt TEXT NOT NULL DEFAULT '',
      episodeNumber INTEGER,
      createdAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recent_plays (
      episodeId TEXT PRIMARY KEY NOT NULL,
      episodeJson TEXT NOT NULL,
      channelJson TEXT,
      updatedAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transcript_cache (
      episodeId TEXT PRIMARY KEY NOT NULL,
      transcriptUrl TEXT NOT NULL,
      cuesJson TEXT NOT NULL,
      translatedJson TEXT NOT NULL DEFAULT '[]',
      translatedLang TEXT NOT NULL DEFAULT 'ko',
      audioDurationSec REAL NOT NULL DEFAULT 0,
      updatedAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chart_cache (
      lang TEXT PRIMARY KEY NOT NULL,
      channelsJson TEXT NOT NULL,
      updatedAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transcript_feeds (
      feedUrl TEXT PRIMARY KEY NOT NULL,
      updatedAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS dead_feeds (
      feedUrl TEXT PRIMARY KEY NOT NULL,
      reason TEXT,
      updatedAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS feed_cache (
      feedUrl TEXT PRIMARY KEY NOT NULL,
      episodesJson TEXT NOT NULL,
      yearsJson TEXT NOT NULL,
      totalCount INTEGER NOT NULL,
      updatedAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS channel_settings (
      feedKey TEXT PRIMARY KEY NOT NULL,
      sortOrder TEXT NOT NULL DEFAULT 'newest',
      continuousPlay INTEGER NOT NULL DEFAULT 1,
      playbackRate REAL,
      skipIntroSec INTEGER DEFAULT 0,
      skipEndingSec INTEGER DEFAULT 0,
      updatedAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS episode_inbox_state (
      episodeId TEXT PRIMARY KEY NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0,
      dismissed INTEGER NOT NULL DEFAULT 0,
      updatedAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS channel_tags (
      feedKey TEXT PRIMARY KEY NOT NULL,
      language TEXT,
      country TEXT,
      voiceGender TEXT,
      voiceAge TEXT,
      hostFormat TEXT,
      toneCategory TEXT,
      voiceTone TEXT,
      voiceDescription TEXT,
      mood TEXT,
      isKids INTEGER NOT NULL DEFAULT 0,
      isLegend INTEGER NOT NULL DEFAULT 0,
      isEnded INTEGER NOT NULL DEFAULT 0,
      isBooks INTEGER NOT NULL DEFAULT 0,
      is19 INTEGER NOT NULL DEFAULT 0,
      isHoneyVoice INTEGER,
      isArchival INTEGER,
      isTheater INTEGER,
      hasTranscript INTEGER,
      hasDai INTEGER,
      updatedAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS channel_catalog (
      feedKey TEXT PRIMARY KEY NOT NULL,
      id TEXT NOT NULL,
      title TEXT NOT NULL,
      author TEXT NOT NULL,
      language TEXT NOT NULL,
      country TEXT,
      feedUrl TEXT NOT NULL,
      artworkUrl TEXT NOT NULL,
      mood TEXT,
      genreIdsJson TEXT NOT NULL DEFAULT '[]',
      isKids INTEGER NOT NULL DEFAULT 0,
      isLegend INTEGER NOT NULL DEFAULT 0,
      isEnded INTEGER NOT NULL DEFAULT 0,
      updatedAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS title_translations (
      sourceText TEXT PRIMARY KEY NOT NULL,
      translatedText TEXT NOT NULL,
      updatedAt INTEGER NOT NULL
    );
  `);

  for (const stmt of [
    'ALTER TABLE downloads ADD COLUMN archivedFromFeed INTEGER NOT NULL DEFAULT 0;',
    'ALTER TABLE bookmarks ADD COLUMN title TEXT;',
    'ALTER TABLE channel_settings ADD COLUMN skipIntroSec INTEGER DEFAULT 0;',
    'ALTER TABLE channel_settings ADD COLUMN skipEndingSec INTEGER DEFAULT 0;',
    'ALTER TABLE channel_tags ADD COLUMN isEnded INTEGER NOT NULL DEFAULT 0;',
    'ALTER TABLE channel_tags ADD COLUMN language TEXT;',
    'ALTER TABLE channel_tags ADD COLUMN country TEXT;',
    'ALTER TABLE channel_tags ADD COLUMN toneCategory TEXT;',
    'ALTER TABLE channel_tags ADD COLUMN voiceDescription TEXT;',
    'ALTER TABLE channel_tags ADD COLUMN isBooks INTEGER NOT NULL DEFAULT 0;',
    'ALTER TABLE channel_tags ADD COLUMN is19 INTEGER NOT NULL DEFAULT 0;',
    'ALTER TABLE channel_tags ADD COLUMN isHoneyVoice INTEGER;',
    'ALTER TABLE channel_tags ADD COLUMN isArchival INTEGER;',
    'ALTER TABLE channel_tags ADD COLUMN isTheater INTEGER;',
    'ALTER TABLE channel_tags ADD COLUMN hasTranscript INTEGER;',
    'ALTER TABLE channel_tags ADD COLUMN hasDai INTEGER;',
    'ALTER TABLE channel_catalog ADD COLUMN isEnded INTEGER NOT NULL DEFAULT 0;',
    'ALTER TABLE channel_catalog ADD COLUMN country TEXT;',
    "ALTER TABLE transcript_cache ADD COLUMN translatedLang TEXT NOT NULL DEFAULT 'ko';",
    'ALTER TABLE transcript_cache ADD COLUMN audioDurationSec REAL NOT NULL DEFAULT 0;',
    "ALTER TABLE downloads ADD COLUMN publishedAt TEXT NOT NULL DEFAULT '';",
    'ALTER TABLE downloads ADD COLUMN episodeNumber INTEGER;',
    "ALTER TABLE downloads ADD COLUMN folderName TEXT NOT NULL DEFAULT '';",
  ]) {
    try {
      db.execSync(stmt);
    } catch {
      // Column already exists
    }
  }
  initialized = true;
}

export async function initDatabaseAsync(): Promise<void> {
  if (compatInstance && initialized) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const [SQL, savedBytes] = await Promise.all([
      initSqlJs({
        locateFile: (file: string) => `/vendor/${file}`,
      }),
      loadSavedBytes(),
    ]);
    rawDb = savedBytes ? new SQL.Database(savedBytes) : new SQL.Database();
    compatInstance = createCompat(rawDb);
    applySchema(compatInstance);

    try {
      const mod = await import('../services/webDownloadStorage');
      if (typeof mod.initWebDownloadIndex === 'function') {
        await Promise.race([
          mod.initWebDownloadIndex(),
          new Promise<void>((resolve) => setTimeout(resolve, 3000)),
        ]);
      }
    } catch {
      // Non-fatal: web download storage index init failed
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', flushPersist);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
          flushPersist();
        }
      });
    }
  })();

  return initPromise;
}

export function getDb(): WebSqliteCompat {
  if (!compatInstance) {
    throw new Error('Web database not initialized. Call initDatabaseAsync() before rendering.');
  }
  return compatInstance;
}

export function normalizeLanguage(lang: string | undefined): PodcastLanguage {
  const clean = (lang || '').trim().toLowerCase();
  if (!clean) return 'ko';
  if (clean.startsWith('ko')) return 'ko';
  if (clean.startsWith('ja')) return 'ja';
  if (clean.startsWith('en')) return 'en';
  if (clean.includes('ambient')) return 'ambient';
  return clean as PodcastLanguage;
}

export function normalizeFeedKey(url: string): string {
  return url.trim().replace(/\/+$/, '');
}
