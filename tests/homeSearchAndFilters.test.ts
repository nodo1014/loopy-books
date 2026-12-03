import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import type { PodcastChannel } from '../src/types/podcast';
import type { BookCategoryOption } from '../src/services/bookCategories';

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
after(() => {
  mod._load = originalLoad;
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const {
  matchAndRankSearchChannels,
  computeStudyRegionCounts,
  getVisibleStudyRegions,
  filterNonEmptyBookCategoryOptions,
} = require('../src/screens/home/homeUtils') as typeof import('../src/screens/home/homeUtils');

// eslint-disable-next-line @typescript-eslint/no-require-imports
const {
  getBookPodcastChannels,
} = require('../src/services/bookCatalogAdapter') as typeof import('../src/services/bookCatalogAdapter');

// eslint-disable-next-line @typescript-eslint/no-require-imports
const {
  getAvailableBookCategories,
} = require('../src/services/bookCategories') as typeof import('../src/services/bookCategories');

function makeBook(overrides: Partial<PodcastChannel> & { id: string; title: string }): PodcastChannel {
  return {
    author: '저자',
    language: 'en',
    country: 'us',
    feedUrl: `loopybooks://show/${overrides.id}`,
    artworkUrl: '',
    isBooks: true,
    ...overrides,
  };
}

test('matchAndRankSearchChannels ranks title matches above author, publisher, ISBN, TOC, and bookIntro', () => {
  const titleMatch = makeBook({
    id: 'book-title',
    title: '현재완료 핵심 패턴',
    author: '김영희',
  });
  const authorMatch = makeBook({
    id: 'book-author',
    title: '기초 영어 문법',
    author: '현재완료 연구소',
  });
  const tocMatch = makeBook({
    id: 'book-toc',
    title: '실전 영문법 100',
    author: '박민수',
    tableOfContents: 'Unit 1. be동사\nUnit 2. 현재완료 시제',
    bookIntro: '기초부터 탄탄하게 배우는 문법',
  });
  const introMatch = makeBook({
    id: 'book-intro',
    title: '왕초보 영어 탈출',
    author: '이철수',
    tableOfContents: 'Unit 1. 알파벳\nUnit 2. 인사하기',
    bookIntro: '현재완료까지 한 번에 끝내는 입문서',
  });

  const ranked = matchAndRankSearchChannels(
    '현재완료',
    [introMatch, tocMatch, authorMatch, titleMatch],
    []
  );

  assert.deepEqual(
    ranked.map((ch) => ch.id),
    ['book-title', 'book-author', 'book-toc', 'book-intro']
  );
});

test('matchAndRankSearchChannels matches Korean author names and Hangul choseong queries', () => {
  const authorStart = makeBook({
    id: 'author-start',
    title: '영어 회화 스타터',
    author: '이보영',
  });
  const authorContains = makeBook({
    id: 'author-contains',
    title: '매일 10분 영어',
    author: '영어교육팀 (이보영 감수)',
  });
  const unrelated = makeBook({
    id: 'unrelated',
    title: '비즈니스 이메일',
    author: '홍길동',
  });

  const koreanResults = matchAndRankSearchChannels(
    '이보영',
    [unrelated, authorContains, authorStart],
    []
  );
  assert.deepEqual(
    koreanResults.map((ch) => ch.id),
    ['author-start', 'author-contains']
  );

  const choseongResults = matchAndRankSearchChannels(
    'ㅇㅂㅇ',
    [unrelated, authorContains, authorStart],
    []
  );
  assert.deepEqual(
    choseongResults.map((ch) => ch.id),
    ['author-start', 'author-contains']
  );
});

test('matchAndRankSearchChannels matches tableOfContents keywords and ranks TOC above bookIntro', () => {
  const introOnly = makeBook({
    id: 'intro-only',
    title: '생활 영어 회화',
    tableOfContents: 'Chapter 1. 공항\nChapter 2. 호텔',
    bookIntro: 'be동사와 일반동사의 차이를 쉽게 설명합니다.',
  });
  const tocOnly = makeBook({
    id: 'toc-only',
    title: '문법의 시작',
    tableOfContents: 'Lesson 1. be동사 익히기\nLesson 2. 의문문',
    bookIntro: '초보자를 위한 첫 걸음',
  });

  const results = matchAndRankSearchChannels('be동사', [introOnly, tocOnly], []);
  assert.deepEqual(
    results.map((ch) => ch.id),
    ['toc-only', 'intro-only']
  );
});

test('matchAndRankSearchChannels matches ISBN with or without hyphens', () => {
  const hyphenatedIsbn = makeBook({
    id: 'isbn-hyphen',
    title: '토익 실전서',
    isbn: '978-89-277-3342-3',
  });
  const plainIsbn = makeBook({
    id: 'isbn-plain',
    title: '영단어 마스터',
    isbn: '9788912345670',
  });

  const withoutHyphens = matchAndRankSearchChannels(
    '9788927733423',
    [plainIsbn, hyphenatedIsbn],
    []
  );
  assert.deepEqual(
    withoutHyphens.map((ch) => ch.id),
    ['isbn-hyphen']
  );

  const withHyphens = matchAndRankSearchChannels(
    '978-89-123-4567-0',
    [hyphenatedIsbn, plainIsbn],
    []
  );
  assert.deepEqual(
    withHyphens.map((ch) => ch.id),
    ['isbn-plain']
  );

  const partialIsbn = matchAndRankSearchChannels(
    '277-3342',
    [plainIsbn, hyphenatedIsbn],
    []
  );
  assert.deepEqual(
    partialIsbn.map((ch) => ch.id),
    ['isbn-hyphen']
  );
});

test('matchAndRankSearchChannels matches publisherName and ranks title above publisher', () => {
  const titleMatchesPublisher = makeBook({
    id: 'title-match',
    title: '다락원 기초 영문법',
    publisherName: '다른출판사',
  });
  const publisherMatch = makeBook({
    id: 'publisher-match',
    title: '입이 트이는 영어',
    publisherName: '다락원',
  });
  const introMention = makeBook({
    id: 'intro-mention',
    title: '영어 발음 교정',
    publisherName: '테스트북스',
    bookIntro: '다락원 오디오 학습 시리즈의 보충 교재',
  });

  const results = matchAndRankSearchChannels(
    '다락원',
    [introMention, publisherMatch, titleMatchesPublisher],
    []
  );
  assert.deepEqual(
    results.map((ch) => ch.id),
    ['title-match', 'publisher-match', 'intro-mention']
  );
});

test('getVisibleStudyRegions hides 0-book languages except all and activeRegion', () => {
  const channels = [
    makeBook({ id: 'en-1', title: 'English Book 1', language: 'en', country: 'us' }),
    makeBook({ id: 'en-2', title: 'English Book 2', language: 'en', country: 'us' }),
  ];

  const counts = computeStudyRegionCounts(channels);
  assert.equal(counts.all, 2);
  assert.equal(counts.en, 2);
  assert.equal(counts.ja, 0);
  assert.equal(counts.de, 0);

  const visibleFromAll = getVisibleStudyRegions('all', counts);
  assert.deepEqual(
    visibleFromAll.map((r) => r.code),
    ['all', 'en']
  );

  const visibleWithActiveEmpty = getVisibleStudyRegions('ja', counts);
  assert.deepEqual(
    visibleWithActiveEmpty.map((r) => r.code),
    ['all', 'en', 'ja']
  );

  const withJa = computeStudyRegionCounts([
    ...channels,
    makeBook({ id: 'ja-1', title: 'Japanese Book', language: 'ja', country: 'jp' }),
  ]);
  assert.deepEqual(
    getVisibleStudyRegions('all', withJa).map((r) => r.code),
    ['all', 'en', 'ja']
  );
});

test('filterNonEmptyBookCategoryOptions removes zero-count categories and catalog has no empty categories', () => {
  const sampleOptions: BookCategoryOption[] = [
    {
      id: 'FOUNDATIONS',
      label: '기초 · 어휘',
      emoji: '🔤',
      accent: '#2563EB',
      kind: 'primary',
      primaryCategory: 'FOUNDATIONS',
      count: 4,
    },
    {
      id: 'BUSINESS',
      label: '비즈니스',
      emoji: '💼',
      accent: '#0F766E',
      kind: 'primary',
      primaryCategory: 'BUSINESS',
      count: 0,
    },
  ];

  const filtered = filterNonEmptyBookCategoryOptions(sampleOptions);
  assert.deepEqual(
    filtered.map((o) => o.id),
    ['FOUNDATIONS']
  );

  const catalogBooks = getBookPodcastChannels('all');
  const available = getAvailableBookCategories(catalogBooks);
  assert.ok(available.primaryOptions.length > 0);
  assert.ok(available.subOptions.length > 0);
  for (const opt of [...available.primaryOptions, ...available.subOptions]) {
    assert.ok((opt.count ?? 0) > 0, `Expected positive count for ${opt.id}`);
  }
});
