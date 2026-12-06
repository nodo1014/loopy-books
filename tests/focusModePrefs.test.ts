import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyOriginalSubtitleToggle,
  applySubtitlesEnabledToggle,
  applyTranslationSubtitleToggle,
  DEFAULT_FOCUS_SUBTITLE_PREFS,
  resolveEffectiveSubtitleFlags,
} from '../src/components/player/focusPrefsLogic';
import { FOCUS_DARK_COLORS } from '../src/theme/tokens';

test('Focus Mode subtitle toggles handle independent original/translation states cleanly', () => {
  // Default: both on
  assert.deepEqual(resolveEffectiveSubtitleFlags(DEFAULT_FOCUS_SUBTITLE_PREFS), {
    showOriginal: true,
    showTranslation: true,
    showAny: true,
  });

  // Turn off translation only -> original stays on
  const originalOnly = applyTranslationSubtitleToggle(
    DEFAULT_FOCUS_SUBTITLE_PREFS,
    false
  );
  assert.deepEqual(resolveEffectiveSubtitleFlags(originalOnly), {
    showOriginal: true,
    showTranslation: false,
    showAny: true,
  });

  // Turn off original while translation is off -> master turns off too
  const bothOff = applyOriginalSubtitleToggle(originalOnly, false);
  assert.equal(bothOff.subtitlesEnabled, false);
  assert.deepEqual(resolveEffectiveSubtitleFlags(bothOff), {
    showOriginal: false,
    showTranslation: false,
    showAny: false,
  });

  // Turn on translation when both were off -> master turns on, translation only
  const translationOnly = applyTranslationSubtitleToggle(bothOff, true);
  assert.deepEqual(resolveEffectiveSubtitleFlags(translationOnly), {
    showOriginal: false,
    showTranslation: true,
    showAny: true,
  });

  // Toggle master off -> remembers translationOnly sub-preferences, hides all
  const masterOff = applySubtitlesEnabledToggle(translationOnly, false);
  assert.deepEqual(resolveEffectiveSubtitleFlags(masterOff), {
    showOriginal: false,
    showTranslation: false,
    showAny: false,
  });

  // Toggle master back on -> restores translationOnly
  const masterRestored = applySubtitlesEnabledToggle(masterOff, true);
  assert.deepEqual(resolveEffectiveSubtitleFlags(masterRestored), {
    showOriginal: false,
    showTranslation: true,
    showAny: true,
  });

  // Toggle master on when both sub-toggles were off -> enables original
  const masterFromBothOff = applySubtitlesEnabledToggle(bothOff, true);
  assert.deepEqual(resolveEffectiveSubtitleFlags(masterFromBothOff), {
    showOriginal: true,
    showTranslation: false,
    showAny: true,
  });
});

test('FOCUS_DARK_COLORS uses pure OLED black primary background for battery saving', () => {
  assert.equal(FOCUS_DARK_COLORS.bgPrimary, '#000000');
});
