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
  buildBookCatalogIndex,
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

test('buildBookCatalogIndex never falls back to show.updatedAt for episode publishedAt', () => {
  const index = buildBookCatalogIndex({
    version: 3,
    updatedAt: '2026-12-03T04:00:00.000Z',
    publishers: [
      {
        publisherId: 'pub_test',
        name: 'Test Pub',
        language: 'en',
        countryCode: 'kr',
        partnershipStatus: 'curated',
        isActive: true,
      },
    ],
    shows: [
      {
        showId: 'show_no_date',
        publisherId: 'pub_test',
        title: 'Undated Book',
        description: 'desc',
        coverImageUrl: 'https://example.com/cover.jpg',
        showType: 'course',
        primaryCategory: 'SPEAKING',
        subCategory: 'DAILY_CONVERSATION',
        skills: ['SPEAKING'],
        level: 'LV2_BASIC',
        language: 'en',
        countryCode: 'kr',
        episodeCount: 1,
        updatedAt: '2026-12-03T04:00:00.000Z',
      },
      {
        showId: 'show_with_date',
        publisherId: 'pub_test',
        title: 'Dated Book',
        description: 'desc',
        coverImageUrl: 'https://example.com/cover2.jpg',
        showType: 'course',
        primaryCategory: 'SPEAKING',
        subCategory: 'DAILY_CONVERSATION',
        skills: ['SPEAKING'],
        level: 'LV2_BASIC',
        language: 'en',
        countryCode: 'kr',
        publishedAt: '2025-04-15',
        publicationDate: '2025-04-15',
        episodeCount: 1,
        updatedAt: '2026-12-03T04:00:00.000Z',
      },
    ],
    episodes: [
      {
        episodeId: 'ep_no_date_1',
        showId: 'show_no_date',
        orderIndex: 1,
        uploadOrder: 1,
        title: 'Track 1',
        durationSeconds: 120,
        sourceType: 'podcast_rss_mp3',
        audioUri: 'https://example.com/1.mp3',
        embeddable: true,
        isShort: false,
        subCategory: 'DAILY_CONVERSATION',
        skills: ['SPEAKING'],
        level: 'LV2_BASIC',
        wpm: 120,
        lastCheckedAt: '2026-12-03T04:00:00.000Z',
      },
      {
        episodeId: 'ep_with_date_1',
        showId: 'show_with_date',
        orderIndex: 1,
        uploadOrder: 1,
        title: 'Track 1',
        durationSeconds: 120,
        sourceType: 'podcast_rss_mp3',
        audioUri: 'https://example.com/2.mp3',
        embeddable: true,
        isShort: false,
        subCategory: 'DAILY_CONVERSATION',
        skills: ['SPEAKING'],
        level: 'LV2_BASIC',
        wpm: 120,
        lastCheckedAt: '2026-12-03T04:00:00.000Z',
      },
    ],
  });

  const undatedEps = index.episodesByShowId.get('show_no_date') ?? [];
  assert.equal(undatedEps.length, 1);
  assert.equal(undatedEps[0].publishedAt, '');

  const datedEps = index.episodesByShowId.get('show_with_date') ?? [];
  assert.equal(datedEps.length, 1);
  assert.equal(datedEps[0].publishedAt, '2025-04-15');
});

test('parseDarakwonBookSpecsHtml extracts exact 등록 date and book metadata', async () => {
  const path = require('node:path') as typeof import('node:path');
  const { pathToFileURL } = require('node:url') as typeof import('node:url');
  const darakwonModUrl = pathToFileURL(
    path.resolve(process.cwd(), 'scripts/darakwon-mp3.mjs')
  ).href;
  const dynamicImport = new Function('u', 'return import(u)') as (u: string) => Promise<any>;
  const { parseDarakwonBookSpecsHtml } = await dynamicImport(darakwonModUrl);

  const html = `
    <div class="info_box">
      <div class="detail_info_l">
        <ul>
          <li><span class="item_tit">저자</span> 이창수</li>
          <li><span class="item_tit">등록</span> 2026.07.03</li>
          <li><span class="item_tit">가격</span> <span class='preprice'>정가 25,000원</span> <span class='saleprice'>22,500원</span></li>
        </ul>
      </div>
      <div class="detail_info_r">
        <ul>
          <li><span class="item_tit">ISBN</span> 978-89-277-0250-4</li>
          <li><span class="item_tit">서지</span> 480쪽 | 170x240mm</li>
          <li><span class="item_tit">레벨</span> 중급</li>
        </ul>
      </div>
    </div>
    <div class="detail_cont">
      <div class="dcont_tit">책소개</div>
      <div class="dcont_txt"><p>어휘 확장 솔루션입니다.</p></div>
      <div class="dcont_tit">목차보기</div>
      <div class="dcont_txt mb40"><p>Unit 01 가다</p><p>Unit 02 먹다</p></div>
    </div>
  `;

  const specs = parseDarakwonBookSpecsHtml(html);
  assert.equal(specs.publishedDate, '2026-07-03');
  assert.equal(specs.author, '이창수');
  assert.equal(specs.price, '25,000원');
  assert.equal(specs.isbn, '9788927702504');
  assert.equal(specs.pageCount, '480쪽');
  assert.equal(specs.bookLevelLabel, '중급');
  assert.equal(specs.bookIntro, '어휘 확장 솔루션입니다.');
  assert.equal(specs.tableOfContents, 'Unit 01 가다\nUnit 02 먹다');
});

test('decodeHtmlEntities decodes &darr; and named entities in both cleanHtml and source-parsers', async () => {
  const path = require('node:path') as typeof import('node:path');
  const { pathToFileURL } = require('node:url') as typeof import('node:url');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { decodeHtmlEntities: decodeClientHtml } = require('../src/utils/cleanHtml') as typeof import('../src/utils/cleanHtml');
  const parsersUrl = pathToFileURL(
    path.resolve(process.cwd(), 'scripts/source-parsers.mjs')
  ).href;
  const dynamicImport = new Function('u', 'return import(u)') as (u: string) => Promise<any>;
  const { decodeHtmlEntities: decodeScraperHtml, htmlFragmentToPlainText } = await dynamicImport(parsersUrl);

  assert.equal(
    decodeClientHtml('[STEP1]<br>&darr;<br>&lsquo;생긴&rsquo; &amp;darr;'),
    '[STEP1]<br>↓<br>‘생긴’ ↓'
  );
  assert.equal(
    decodeScraperHtml('[STEP1] &darr; &lsquo;생긴&rsquo; &amp;darr;'),
    '[STEP1] ↓ ‘생긴’ ↓'
  );
  assert.equal(
    htmlFragmentToPlainText('<p>[STEP1]</p><p>&darr;</p><p>[STEP2]</p>'),
    '[STEP1]\n↓\n[STEP2]'
  );
});
