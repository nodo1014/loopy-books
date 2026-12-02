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
const {
  getBookPodcastChannels,
  getBookEpisodesPage,
  isBookShowFeedUrl,
} = require('../src/services/bookCatalogAdapter') as typeof import('../src/services/bookCatalogAdapter');

// eslint-disable-next-line @typescript-eslint/no-require-imports
const {
  ALL_BOOK_CATEGORY_ID,
  getAvailableBookCategories,
  getBookChannelCategoryLabel,
  matchesBookCategory,
} = require('../src/services/bookCategories') as typeof import('../src/services/bookCategories');

test('bookCatalogAdapter exposes curated MP3 book channels without YouTube feeds or external transcriptUrl', () => {
  const allBooks = getBookPodcastChannels();
  assert.ok(allBooks.length > 0, 'Expected non-empty curated book channels');
  for (const ch of allBooks) {
    assert.equal(ch.isBooks, true);
    assert.equal(isBookShowFeedUrl(ch.feedUrl), true);
    assert.ok(ch.primaryCategory, `Expected primaryCategory on ${ch.id}`);
    assert.ok(ch.subCategory, `Expected subCategory on ${ch.id}`);
    assert.ok((ch.episodeCount ?? 0) > 0, `Expected episodeCount on ${ch.id}`);
  }

  const enBooks = getBookPodcastChannels('en');
  assert.ok(enBooks.length > 0, 'Expected English book channels under en region');

  const first = allBooks[0];
  assert.ok(first.price, 'Expected scraped price on book channel');
  assert.ok(first.isbn, 'Expected scraped ISBN on book channel');
  assert.ok(first.publicationDate, 'Expected scraped publicationDate on book channel');
  assert.ok(first.pageCount, 'Expected scraped pageCount on book channel');
  assert.ok(first.author, 'Expected scraped author on book channel');
  assert.ok(first.bookLevelLabel, 'Expected scraped bookLevelLabel on book channel');
  assert.ok(first.bookIntro && !/<[^>]+>/.test(first.bookIntro), 'Expected plain-text bookIntro');
  assert.ok(first.tableOfContents && !/<[^>]+>/.test(first.tableOfContents), 'Expected plain-text tableOfContents');
  const page = getBookEpisodesPage(first.feedUrl, { page: 0, pageSize: 10, sort: 'oldest' });
  assert.ok(page.episodes.length > 0, 'Expected episodes for first book channel');
  for (const ep of page.episodes) {
    assert.ok(ep.audioUrl && /^https?:\/\//i.test(ep.audioUrl));
    assert.equal(ep.transcriptUrl, undefined);
  }
});

test('bookCategories classifies catalog strictly using textbook taxonomy without podcast genres', () => {
  const allBooks = getBookPodcastChannels('all');
  const { primaryOptions, subOptions } = getAvailableBookCategories(allBooks);
  assert.ok(primaryOptions.length > 0);
  assert.ok(subOptions.length > 0);

  const forbidden = new Set(['honey', 'archival', 'ambient', '26', '1516', '1488']);
  for (const opt of [...primaryOptions, ...subOptions]) {
    assert.equal(forbidden.has(opt.id), false);
    assert.ok(!/꿀보이스|소장용|팟캐스트|실제 범죄/.test(opt.label));
  }

  const firstPrimary = primaryOptions[0];
  const matched = allBooks.filter((ch) => matchesBookCategory(ch, firstPrimary.id));
  assert.equal(matched.length, firstPrimary.count);
  assert.equal(
    allBooks.filter((ch) => matchesBookCategory(ch, ALL_BOOK_CATEGORY_ID)).length,
    allBooks.length
  );
  assert.ok(getBookChannelCategoryLabel(allBooks[0]).length > 0);
});
