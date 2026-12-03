import test from 'node:test';
import assert from 'node:assert/strict';
import { matchTocLinesToEpisodes } from '../src/components/player/tocMatcher';
import {
  computeBookProgress,
  isEpisodeCompleted,
} from '../src/screens/show/utils/bookProgress';
import type { PlaybackPosition } from '../src/db/playback';
import type { PodcastEpisode } from '../src/types/podcast';

function makeEpisode(
  id: string,
  title: string,
  durationSec = 120
): PodcastEpisode {
  return {
    id,
    channelId: 'book_1',
    channelTitle: 'Test Book',
    title,
    description: '',
    audioUrl: `https://example.com/${id}.mp3`,
    artworkUrl: 'https://example.com/cover.jpg',
    durationSec,
    publishedAt: '2026-01-01',
  };
}

function makePos(
  episodeId: string,
  positionSec: number,
  durationSec: number,
  updatedAt = 1_700_000_000_000
): PlaybackPosition {
  return { episodeId, positionSec, durationSec, updatedAt };
}

test('matchTocLinesToEpisodes maps units to the first track of each unit', () => {
  const episodes = [
    makeEpisode('e1', 'Unit 01_1 Warm Up'),
    makeEpisode('e2', 'Unit 01_2 Practice'),
    makeEpisode('e3', 'Unit 02_1 Main Dialogue'),
    makeEpisode('e4', 'Unit 02_2 Review'),
    makeEpisode('e5', 'Unit03_01 Final Check'),
  ];

  const tocLines = [
    '머리말',
    'Part 1 기초 회화',
    'Unit 01 인사하기',
    'Unit 02 약속 잡기',
    'Unit 03 마무리 점검',
    '부록',
  ];

  assert.deepEqual(matchTocLinesToEpisodes(tocLines, episodes), [
    null,
    null,
    0,
    2,
    4,
    null,
  ]);
});

test('matchTocLinesToEpisodes handles MOMENT, Day INPUT/OUTPUT, Lesson, STEP, ROUND, and numeric prefixes', () => {
  const momentEpisodes = [
    makeEpisode('m1', 'M01'),
    makeEpisode('m2', 'M02'),
  ];
  assert.deepEqual(
    matchTocLinesToEpisodes(
      [
        '첫 번째 시간 · 존재를 말하다',
        'MOMENT 01 be동사는 확신의 말입니다',
        'MOMENT 02 be동사의 부정문',
      ],
      momentEpisodes
    ),
    [null, 0, 1]
  );

  const speakingEpisodes = [
    makeEpisode('s1', '[Input] IN01'),
    makeEpisode('s2', '[Input] IN02'),
    makeEpisode('s3', '[Output] OUT01-1'),
    makeEpisode('s4', '[Output] OUT01-2'),
    makeEpisode('s5', '[Output] OUT02-1'),
  ];
  assert.deepEqual(
    matchTocLinesToEpisodes(
      [
        '★ 차례 ★',
        'INPUT',
        'Day 01 My Take Is',
        'Day 02 Pros & Cons',
        'OUTPUT',
        'Day 01 Rest Is a Strategy',
        'Day 02 The Way We Work',
      ],
      speakingEpisodes
    ),
    [null, null, 0, 1, null, 2, 4]
  );

  const mixedEpisodes = [
    makeEpisode('x1', 'Lesson 1 Greetings'),
    makeEpisode('x2', 'STEP 2 Ordering Coffee'),
    makeEpisode('x3', 'ROUND 3 Airport Check-in'),
    makeEpisode('x4', '004 Shopping at the Mall'),
  ];
  assert.deepEqual(
    matchTocLinesToEpisodes(
      [
        'Lesson 1 인사',
        'STEP 2 커피 주문',
        'ROUND 3 공항 수속',
        '04. 쇼핑하기',
        'Unrelated Appendix Section',
      ],
      mixedEpisodes
    ),
    [0, 1, 2, 3, null]
  );
});

test('matchTocLinesToEpisodes supports Korean chapters and strong text overlap without false positives', () => {
  const episodes = [
    makeEpisode('c1', '제1장 기초 발음 (1)'),
    makeEpisode('c2', '제1장 기초 발음 (2)'),
    makeEpisode('c3', '제2장 억양과 강세'),
    makeEpisode('c4', 'Starbucks Coffee Ordering'),
  ];

  assert.deepEqual(
    matchTocLinesToEpisodes(
      [
        '제1장 기초 발음',
        '제2장 억양 훈련',
        'Ordering Coffee at Starbucks',
        'Completely Unmatched Topic',
      ],
      episodes
    ),
    [0, 2, 3, null]
  );
});

test('isEpisodeCompleted checks 10s tail and 90% duration thresholds accurately', () => {
  const ep = makeEpisode('ep1', 'Track 1', 200);

  assert.equal(isEpisodeCompleted(ep, null), false);
  assert.equal(isEpisodeCompleted(ep, undefined), false);

  // Within 10 seconds of tracked duration
  assert.equal(isEpisodeCompleted(ep, makePos('ep1', 190, 200)), true);
  assert.equal(isEpisodeCompleted(ep, makePos('ep1', 195, 200)), true);

  // At least 90% of episode duration even if pos.durationSec is 0
  assert.equal(isEpisodeCompleted(ep, makePos('ep1', 180, 0)), true);
  assert.equal(isEpisodeCompleted(ep, makePos('ep1', 179, 0)), false);

  // Not completed when under both thresholds
  assert.equal(isEpisodeCompleted(ep, makePos('ep1', 100, 200)), false);

  // Short 11-20s tracks should NOT falsely complete after only a few seconds
  const twelveSecEp = makeEpisode('ep_12s', '12s Track', 12);
  assert.equal(isEpisodeCompleted(twelveSecEp, makePos('ep_12s', 2, 12)), false);
  assert.equal(isEpisodeCompleted(twelveSecEp, makePos('ep_12s', 11, 12)), true);

  // Very short <= 10s tracks complete only when >= 85% listened
  const shortEp = makeEpisode('ep_short', 'Short Track', 8);
  assert.equal(isEpisodeCompleted(shortEp, makePos('ep_short', 4, 8)), false);
  assert.equal(isEpisodeCompleted(shortEp, makePos('ep_short', 8, 8)), true);
});

test('matchTocLinesToEpisodes supports > 500 episodes without truncation', () => {
  const manyEpisodes = Array.from({ length: 650 }, (_, idx) =>
    makeEpisode(`ep_${idx + 1}`, `Unit ${String(idx + 1).padStart(3, '0')} Drill`)
  );
  const matched = matchTocLinesToEpisodes(['Unit 001 Drill', 'Unit 620 Drill'], manyEpisodes);
  assert.deepEqual(matched, [0, 619]);
});

test('computeBookProgress aggregates completed, in-progress, percent, and durations', () => {
  assert.deepEqual(computeBookProgress([], new Map()), {
    totalCount: 0,
    completedCount: 0,
    inProgressCount: 0,
    percent: 0,
    totalDurationSec: 0,
    remainingDurationSec: 0,
  });

  const episodes = [
    makeEpisode('e1', 'Unit 01', 100), // completed (95/100)
    makeEpisode('e2', 'Unit 02', 200), // in progress (60/200)
    makeEpisode('e3', 'Unit 03', 150), // unstarted
    makeEpisode('e4', 'Unit 04', 100), // completed (90% = 90/100)
  ];

  const positions = new Map<string, PlaybackPosition>([
    ['e1', makePos('e1', 95, 100)],
    ['e2', makePos('e2', 60, 200)],
    ['e3', makePos('e3', 3, 150)], // <= 5s does not count as inProgress
    ['e4', makePos('e4', 90, 100)],
  ]);

  assert.deepEqual(computeBookProgress(episodes, positions), {
    totalCount: 4,
    completedCount: 2,
    inProgressCount: 1,
    percent: 50,
    totalDurationSec: 550,
    remainingDurationSec: 287, // (200 - 60) + (150 - 3)
  });
});
