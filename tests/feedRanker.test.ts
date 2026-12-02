import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHomeFeedSections,
  computeBehaviorAffinityWeights,
  explainShowScore,
  inferSignalsFromTitle,
} from '../src/core/feedRanker';
import type {
  BookEpisode,
  BookShow,
  CuratedCatalogFeed,
  Publisher,
  StudyProgressRecord,
  UserFeedProfile,
} from '../src/types/feed';

function makeProfile(overrides: Partial<UserFeedProfile> = {}): UserFeedProfile {
  return {
    onboardingCompleted: true,
    selectedRegion: 'all',
    selectedGoalIds: ['goal_daily'],
    selectedPrimaryCategories: ['SPEAKING'],
    selectedSubCategories: ['DAILY_CONVERSATION'],
    level: 'LV2_BASIC',
    preferredDailyMinutes: 10,
    subCategoryAffinityWeights: {},
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeShow(overrides: Partial<BookShow> = {}): BookShow {
  return {
    showId: 'show_1',
    publisherId: 'pub_1',
    title: 'Daily English Conversation',
    coverImageUrl: 'https://example.com/cover.jpg',
    primaryCategory: 'SPEAKING',
    subCategory: 'DAILY_CONVERSATION',
    skills: ['SPEAKING', 'LISTENING'],
    level: 'LV2_BASIC',
    language: 'en',
    countryCode: 'kr',
    episodeCount: 2,
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeEpisode(overrides: Record<string, unknown> = {}): BookEpisode {
  return {
    episodeId: 'ep_1',
    showId: 'show_1',
    orderIndex: 1,
    title: 'Episode 1',
    durationSeconds: 300,
    sourceType: 'youtube',
    youtubeId: 'dQw4w9WgXcQ',
    embeddable: true,
    captionQuality: 'none',
    isManualCaption: false,
    hasPunctuation: false,
    qualityScore: 50,
    lastCheckedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  } as unknown as BookEpisode;
}

test('inferSignalsFromTitle infers categories, skills, level, and affinity boosts', () => {
  const empty = inferSignalsFromTitle('   ');
  assert.deepEqual(empty.subCategories, []);
  assert.deepEqual(empty.skills, []);
  assert.deepEqual(empty.matchedKeywords, []);

  const toeic = inferSignalsFromTitle('TOEIC Part 3 Listening Practice');
  assert.equal(toeic.primaryCategory, 'TEST_PREP');
  assert.ok(toeic.subCategories.includes('TOEIC'));
  assert.ok(toeic.skills.includes('LISTENING'));
  assert.equal(toeic.suggestedLevel, 'LV3_INTERMEDIATE');
  assert.ok((toeic.affinityBoosts.TOEIC ?? 0) > 0);
  assert.ok(toeic.matchedKeywords.includes('toeic'));
});

test('computeBehaviorAffinityWeights aggregates follows and study progress with cap at 50', () => {
  const shows: BookShow[] = [
    makeShow({ showId: 'show_daily', subCategory: 'DAILY_CONVERSATION' }),
    makeShow({ showId: 'show_biz', primaryCategory: 'BUSINESS', subCategory: 'BIZ_CONVERSATION' }),
  ];

  const progressMap: Record<string, StudyProgressRecord> = {};
  for (let i = 0; i < 10; i++) {
    progressMap[`ep_${i}`] = {
      episodeId: `ep_${i}`,
      showId: 'show_daily',
      lastPositionSec: 120,
      durationSec: 120,
      completed: true,
      playCount: 3,
      bookmarkedSentenceCount: 4,
      lastStudiedAt: '2026-12-01T00:00:00.000Z',
    };
  }
  progressMap['ep_biz'] = {
    episodeId: 'ep_biz',
    showId: 'show_biz',
    lastPositionSec: 30,
    durationSec: 300,
    completed: false,
    playCount: 1,
    lastStudiedAt: '2026-12-01T00:00:00.000Z',
  };

  const weights = computeBehaviorAffinityWeights(shows, progressMap, ['show_biz']);
  assert.equal(weights.DAILY_CONVERSATION, 50);
  assert.equal(weights.BIZ_CONVERSATION, 10);
});

test('explainShowScore prioritizes matching profile and ignores qualityScore/captionQuality', () => {
  const profile = makeProfile({
    selectedPrimaryCategories: ['SPEAKING'],
    selectedSubCategories: ['DAILY_CONVERSATION'],
    level: 'LV2_BASIC',
  });

  const matchingShow = makeShow({ showId: 'show_match' });
  const mismatchShow = makeShow({
    showId: 'show_mismatch',
    primaryCategory: 'TEST_PREP',
    subCategory: 'TEPS',
    level: 'LV4_ADVANCED',
  });

  const unembeddableEp = makeEpisode({
    episodeId: 'ep_blocked',
    showId: 'show_match',
    embeddable: false,
  });
  assert.equal(explainShowScore(matchingShow, [unembeddableEp], profile, {}).score, 0);

  const epHighQuality = makeEpisode({
    episodeId: 'ep_q_high',
    showId: 'show_match',
    qualityScore: 100,
    captionQuality: 'recommended',
    isManualCaption: true,
    hasPunctuation: true,
  });
  const epLowQuality = makeEpisode({
    episodeId: 'ep_q_low',
    showId: 'show_match',
    qualityScore: 0,
    captionQuality: 'none',
    isManualCaption: false,
    hasPunctuation: false,
  });

  const highBreakdown = explainShowScore(matchingShow, [epHighQuality], profile, {});
  const lowBreakdown = explainShowScore(matchingShow, [epLowQuality], profile, {});
  assert.equal(
    highBreakdown.score,
    lowBreakdown.score,
    'Changing qualityScore/captionQuality must not change explainShowScore'
  );

  const mismatchEp = makeEpisode({ episodeId: 'ep_mis', showId: 'show_mismatch' });
  const mismatchBreakdown = explainShowScore(mismatchShow, [mismatchEp], profile, {});
  assert.ok(highBreakdown.score > mismatchBreakdown.score);
});

test('buildHomeFeedSections produces personalized sections and keeps ranking invariant to qualityScore/captionQuality', () => {
  const publishers: Publisher[] = [
    {
      publisherId: 'pub_1',
      name: 'Test Publisher',
      partnershipStatus: 'curated',
      isActive: true,
    },
  ];

  const showA = makeShow({
    showId: 'show_a',
    title: 'Show A',
    subCategory: 'DAILY_CONVERSATION',
    level: 'LV2_BASIC',
    defaultPdf: { title: 'Workbook A', remoteUrl: 'https://example.com/a.pdf' },
  });
  const showB = makeShow({
    showId: 'show_b',
    title: 'Show B',
    subCategory: 'PATTERN_DRILL',
    level: 'LV2_BASIC',
  });
  const showJa = makeShow({
    showId: 'show_ja',
    title: 'Japanese Travel',
    primaryCategory: 'SPEAKING',
    subCategory: 'TRAVEL_SITUATIONAL',
    language: 'ja',
    countryCode: 'jp',
    level: 'LV2_BASIC',
  });

  const episodes: BookEpisode[] = [
    makeEpisode({
      episodeId: 'ep_a1',
      showId: 'show_a',
      durationSeconds: 240,
      qualityScore: 10,
      captionQuality: 'none',
    }),
    makeEpisode({
      episodeId: 'ep_b1',
      showId: 'show_b',
      durationSeconds: 300,
      qualityScore: 99,
      captionQuality: 'recommended',
      isManualCaption: true,
      hasPunctuation: true,
    }),
    makeEpisode({
      episodeId: 'ep_ja1',
      showId: 'show_ja',
      durationSeconds: 180,
      qualityScore: 80,
      captionQuality: 'recommended',
    }),
  ];

  const catalog: CuratedCatalogFeed = {
    version: 2,
    updatedAt: '2026-12-01T00:00:00.000Z',
    publishers,
    shows: [showA, showB, showJa],
    episodes,
  };

  const profile = makeProfile({
    selectedSubCategories: ['DAILY_CONVERSATION', 'PATTERN_DRILL'],
  });

  const progressMap: Record<string, StudyProgressRecord> = {
    ep_b1: {
      episodeId: 'ep_b1',
      showId: 'show_b',
      lastPositionSec: 45,
      durationSec: 300,
      completed: false,
      playCount: 1,
      lastStudiedAt: '2026-12-02T01:00:00.000Z',
    },
  };

  const sections = buildHomeFeedSections(catalog, profile, progressMap, [], { region: 'en' });
  const sectionIds = sections.map((s) => s.id);
  assert.ok(sectionIds.includes('continue_learning'));
  assert.ok(sectionIds.includes('goal_matches'));
  const showAItem = sections
    .flatMap((s) => s.items)
    .find((item) => item.show.showId === 'show_a');
  assert.equal(showAItem?.hasPdf, true);

  for (const section of sections) {
    assert.ok(
      section.items.every((item) => item.show.language !== 'ja'),
      'English region filter must exclude Japanese shows'
    );
  }

  const goalSection1 = sections.find((s) => s.id === 'goal_matches');
  assert.ok(goalSection1);
  if (!goalSection1) throw new Error('Expected goal_matches section');
  const order1 = goalSection1.items.map((item) => item.show.showId);

  // Flip qualityScore and captionQuality between showA and showB episodes; ranking order must not change
  const flippedCatalog: CuratedCatalogFeed = {
    ...catalog,
    episodes: [
      makeEpisode({
        episodeId: 'ep_a1',
        showId: 'show_a',
        durationSeconds: 240,
        qualityScore: 100,
        captionQuality: 'recommended',
        isManualCaption: true,
        hasPunctuation: true,
      }),
      makeEpisode({
        episodeId: 'ep_b1',
        showId: 'show_b',
        durationSeconds: 300,
        qualityScore: 0,
        captionQuality: 'none',
        isManualCaption: false,
        hasPunctuation: false,
      }),
      makeEpisode({
        episodeId: 'ep_ja1',
        showId: 'show_ja',
        durationSeconds: 180,
        qualityScore: 0,
        captionQuality: 'none',
      }),
    ],
  };

  const sections2 = buildHomeFeedSections(flippedCatalog, profile, progressMap, [], { region: 'en' });
  const goalSection2 = sections2.find((s) => s.id === 'goal_matches');
  assert.ok(goalSection2);
  if (!goalSection2) throw new Error('Expected goal_matches section');
  const order2 = goalSection2.items.map((item) => item.show.showId);
  assert.deepEqual(order2, order1, 'Changing qualityScore/captionQuality must not alter goal_matches ranking');

  const jaSections = buildHomeFeedSections(catalog, profile, {}, [], { region: 'ja' });
  const jaItems = jaSections.flatMap((s) => s.items);
  assert.ok(jaItems.length > 0 && jaItems.every((item) => item.show.language === 'ja'));
});
