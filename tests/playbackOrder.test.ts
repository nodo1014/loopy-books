import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveManualStepIndex,
  resolveTrackFinishAction,
} from '../src/context/player/playbackOrder';

test('resolveTrackFinishAction forces repeat_one in Focus Mode regardless of queue or repeat mode', () => {
  const action = resolveTrackFinishAction({
    studyModeActive: true,
    playbackRepeatMode: 'all',
    queueLength: 10,
    queueIndex: 2,
    channelContinuousPlay: true,
    ignoreContinuousSetting: false,
  });
  assert.deepEqual(action, { type: 'repeat_one' });
});

test('resolveTrackFinishAction repeats current track when normal mode is repeat 1', () => {
  const action = resolveTrackFinishAction({
    studyModeActive: false,
    playbackRepeatMode: 'one',
    queueLength: 5,
    queueIndex: 1,
    channelContinuousPlay: true,
    ignoreContinuousSetting: false,
  });
  assert.deepEqual(action, { type: 'repeat_one' });
});

test('resolveTrackFinishAction advances sequentially and wraps to track 0 in repeat all mode', () => {
  const mid = resolveTrackFinishAction({
    studyModeActive: false,
    playbackRepeatMode: 'all',
    queueLength: 3,
    queueIndex: 1,
    channelContinuousPlay: true,
    ignoreContinuousSetting: false,
  });
  assert.deepEqual(mid, { type: 'advance', nextIndex: 2 });

  const wrap = resolveTrackFinishAction({
    studyModeActive: false,
    playbackRepeatMode: 'all',
    queueLength: 3,
    queueIndex: 2,
    channelContinuousPlay: true,
    ignoreContinuousSetting: false,
  });
  assert.deepEqual(wrap, { type: 'advance', nextIndex: 0 });

  const singleTrackAll = resolveTrackFinishAction({
    studyModeActive: false,
    playbackRepeatMode: 'all',
    queueLength: 1,
    queueIndex: 0,
    channelContinuousPlay: true,
    ignoreContinuousSetting: false,
  });
  assert.deepEqual(singleTrackAll, { type: 'repeat_one' });
});

test('resolveTrackFinishAction respects channelContinuousPlay=false when not overridden', () => {
  const stopped = resolveTrackFinishAction({
    studyModeActive: false,
    playbackRepeatMode: 'all',
    queueLength: 4,
    queueIndex: 0,
    channelContinuousPlay: false,
    ignoreContinuousSetting: false,
  });
  assert.deepEqual(stopped, { type: 'stop' });
});

test('resolveManualStepIndex wraps around queue in repeat all mode and stays null on single track', () => {
  assert.equal(
    resolveManualStepIndex({
      direction: 'next',
      queueLength: 1,
      queueIndex: 0,
      playbackRepeatMode: 'all',
    }),
    null
  );
  assert.equal(
    resolveManualStepIndex({
      direction: 'next',
      queueLength: 4,
      queueIndex: 3,
      playbackRepeatMode: 'all',
    }),
    0
  );
  assert.equal(
    resolveManualStepIndex({
      direction: 'prev',
      queueLength: 4,
      queueIndex: 0,
      playbackRepeatMode: 'all',
    }),
    3
  );
  assert.equal(
    resolveManualStepIndex({
      direction: 'next',
      queueLength: 4,
      queueIndex: 3,
      playbackRepeatMode: 'one',
    }),
    null
  );
});
