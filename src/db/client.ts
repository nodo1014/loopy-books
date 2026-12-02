import * as SQLite from 'expo-sqlite';
import { PodcastLanguage } from '../types/podcast';

let dbInstance: SQLite.SQLiteDatabase | null = null;
let initialized = false;

export function getDb(): SQLite.SQLiteDatabase {
  if (!dbInstance) {
    dbInstance = SQLite.openDatabaseSync('podcast.db');
  }
  if (!initialized) {
    dbInstance.execSync(`
      PRAGMA journal_mode = WAL;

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
    try {
      dbInstance.execSync(
        'ALTER TABLE downloads ADD COLUMN archivedFromFeed INTEGER NOT NULL DEFAULT 0;'
      );
    } catch (e) {
      // Column already exists — expected on upgrades, safe to ignore
      if (__DEV__) console.debug('[DB migration] skipped (already applied): ALTER TABLE downloads ADD COLUMN archivedFromFeed');
    }
    for (const stmt of [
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
        dbInstance.execSync(stmt);
      } catch (e) {
        // Column already exists — expected on upgrades, safe to ignore
        if (__DEV__) console.debug('[DB migration] skipped (already applied):', stmt.slice(0, 60));
      }
    }
    initialized = true;
  }
  return dbInstance;
}

export function initDatabaseAsync(): Promise<void> {
  getDb();
  return Promise.resolve();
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
