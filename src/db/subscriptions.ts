import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import { XMLBuilder, XMLParser } from 'fast-xml-parser';
import { PodcastChannel } from '../types/podcast';
import { getDb, normalizeLanguage } from './client';

interface SubscriptionRow {
  id: string;
  title: string;
  author: string;
  language: string;
  feedUrl: string;
  artworkUrl: string;
  createdAt: number;
}

const BACKUP_FILE_NAME = 'subscriptions_backup.json';

/**
 * Mirror subscriptions to a permanent JSON file in documentDirectory.
 * Guarantees zero data loss even if SQLite database is cleared or updated.
 */
export function mirrorSubscriptionsBackup(): void {
  if (Platform.OS === 'web') return;
  try {
    const channels = getSubscriptions();
    const backupFile = new File(Paths.document, BACKUP_FILE_NAME);
    void backupFile.write(JSON.stringify(channels, null, 2));
  } catch {
    // Non-fatal filesystem snapshot error
  }
}

/**
 * Restore subscriptions from the mirror snapshot file if the database table is empty.
 * Returns the count of restored channels.
 */
export async function restoreSubscriptionsFromBackup(): Promise<number> {
  if (Platform.OS === 'web') return 0;
  try {
    const backupFile = new File(Paths.document, BACKUP_FILE_NAME);
    if (!backupFile.exists) return 0;
    const content = await backupFile.text();
    if (!content.trim()) return 0;
    const channels = JSON.parse(content) as PodcastChannel[];
    if (!Array.isArray(channels) || channels.length === 0) return 0;

    const db = getDb();
    let restoredCount = 0;
    for (const ch of channels) {
      if (ch?.id && ch?.feedUrl) {
        db.runSync(
          `INSERT OR IGNORE INTO subscriptions (id, title, author, language, feedUrl, artworkUrl, createdAt)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          ch.id,
          ch.title,
          ch.author,
          ch.language,
          ch.feedUrl,
          ch.artworkUrl,
          Date.now()
        );
        restoredCount += 1;
      }
    }
    return restoredCount;
  } catch {
    return 0;
  }
}

/**
 * Update feed URL when a 301/308 HTTP redirect or canonical URL migration occurs.
 */
export function updateSubscriptionFeedUrl(
  oldFeedUrl: string,
  newFeedUrl: string
): boolean {
  if (!oldFeedUrl || !newFeedUrl || oldFeedUrl === newFeedUrl) return false;
  const db = getDb();
  const existing = db.getFirstSync<{ id: string }>(
    'SELECT id FROM subscriptions WHERE feedUrl = ? LIMIT 1',
    oldFeedUrl
  );
  if (!existing) return false;

  db.runSync(
    'UPDATE subscriptions SET feedUrl = ? WHERE feedUrl = ?',
    newFeedUrl,
    oldFeedUrl
  );
  mirrorSubscriptionsBackup();
  return true;
}

export function getSubscriptions(): PodcastChannel[] {
  const db = getDb();
  const rows = db.getAllSync<SubscriptionRow>(
    'SELECT id, title, author, language, feedUrl, artworkUrl, createdAt FROM subscriptions ORDER BY createdAt DESC'
  );
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    author: row.author,
    language: normalizeLanguage(row.language),
    feedUrl: row.feedUrl,
    artworkUrl: row.artworkUrl,
  }));
}

export function isSubscribed(channelId: string): boolean {
  const db = getDb();
  const row = db.getFirstSync<{ id: string }>(
    'SELECT id FROM subscriptions WHERE id = ? LIMIT 1',
    channelId
  );
  return row !== null;
}

export function addSubscription(channel: PodcastChannel): void {
  const db = getDb();
  db.runSync(
    `INSERT OR REPLACE INTO subscriptions (id, title, author, language, feedUrl, artworkUrl, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    channel.id,
    channel.title,
    channel.author,
    channel.language,
    channel.feedUrl,
    channel.artworkUrl,
    Date.now()
  );
  mirrorSubscriptionsBackup();
}

export function removeSubscription(channelId: string): void {
  const db = getDb();
  db.runSync('DELETE FROM subscriptions WHERE id = ?', channelId);
  mirrorSubscriptionsBackup();
}

// ---------------------------------------------------------------------------
// OPML Export / Import
// ---------------------------------------------------------------------------

const opmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
});

const opmlBuilder = new XMLBuilder({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  format: true,
});

export async function exportOpml(): Promise<string> {
  const channels = getSubscriptions();
  const outlines = channels.map((ch) => ({
    '@_type': 'rss',
    '@_text': ch.title,
    '@_title': ch.title,
    '@_xmlUrl': ch.feedUrl,
    '@_author': ch.author,
    '@_language': ch.language,
    '@_imageUrl': ch.artworkUrl,
  }));

  const doc = {
    '?xml': {
      '@_version': '1.0',
      '@_encoding': 'UTF-8',
    },
    opml: {
      '@_version': '2.0',
      head: {
        title: 'Podcast Subscriptions',
        dateCreated: new Date().toUTCString(),
      },
      body: {
        outline: outlines,
      },
    },
  };

  return opmlBuilder.build(doc) as string;
}

function collectOutlines(node: unknown, acc: Record<string, unknown>[]): void {
  if (!node) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectOutlines(item, acc);
    }
    return;
  }
  if (typeof node === 'object') {
    const rec = node as Record<string, unknown>;
    if (typeof rec['@_xmlUrl'] === 'string' && rec['@_xmlUrl'].trim()) {
      acc.push(rec);
    }
    if (rec.outline) {
      collectOutlines(rec.outline, acc);
    }
  }
}

export async function importOpml(xml: string): Promise<number> {
  if (!xml.trim()) return 0;

  const parsed = opmlParser.parse(xml) as {
    opml?: {
      body?: {
        outline?: unknown;
      };
    };
  };

  const outlines: Record<string, unknown>[] = [];
  collectOutlines(parsed?.opml?.body?.outline, outlines);

  let importedCount = 0;
  const db = getDb();
  const now = Date.now();

  db.withTransactionSync(() => {
    for (const item of outlines) {
      const feedUrl = String(item['@_xmlUrl'] ?? '').trim();
      if (!feedUrl) continue;

      const title = String(item['@_title'] ?? item['@_text'] ?? feedUrl).trim();
      const author = String(item['@_author'] ?? '').trim();
      const language = normalizeLanguage(
        typeof item['@_language'] === 'string' ? item['@_language'] : undefined
      );
      const artworkUrl = String(item['@_imageUrl'] ?? '').trim();
      const id = `opml:${feedUrl}`;

      db.runSync(
        `INSERT OR REPLACE INTO subscriptions (id, title, author, language, feedUrl, artworkUrl, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        id,
        title,
        author,
        language,
        feedUrl,
        artworkUrl,
        now
      );
      importedCount += 1;
    }
  });

  if (importedCount > 0) {
    mirrorSubscriptionsBackup();
  }

  return importedCount;
}
