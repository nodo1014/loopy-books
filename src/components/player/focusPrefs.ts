import { useCallback, useEffect, useState } from 'react';
import { getSettingBool, setSettingBool } from '../../db/settings';
import {
  applyOriginalSubtitleToggle,
  applySubtitlesEnabledToggle,
  applyTranslationSubtitleToggle,
  type FocusSubtitlePrefs,
} from './focusPrefsLogic';

export type { FocusSubtitlePrefs } from './focusPrefsLogic';
export { resolveEffectiveSubtitleFlags } from './focusPrefsLogic';

const KEY_SUBTITLES_ENABLED = 'study_subtitle_enabled';
const KEY_ORIGINAL_ENABLED = 'study_subtitle_original_enabled';
const KEY_TRANSLATION_ENABLED = 'study_subtitle_translation_enabled';
const KEY_SCREEN_DIMMING_ENABLED = 'study_focus_screen_dimming';

const subtitleListeners = new Set<(prefs: FocusSubtitlePrefs) => void>();
const dimmingListeners = new Set<(enabled: boolean) => void>();

export function readFocusSubtitlePrefs(): FocusSubtitlePrefs {
  return {
    subtitlesEnabled: getSettingBool(KEY_SUBTITLES_ENABLED, true),
    originalEnabled: getSettingBool(KEY_ORIGINAL_ENABLED, true),
    translationEnabled: getSettingBool(KEY_TRANSLATION_ENABLED, true),
  };
}

function writeFocusSubtitlePrefs(next: FocusSubtitlePrefs): void {
  setSettingBool(KEY_SUBTITLES_ENABLED, next.subtitlesEnabled);
  setSettingBool(KEY_ORIGINAL_ENABLED, next.originalEnabled);
  setSettingBool(KEY_TRANSLATION_ENABLED, next.translationEnabled);
  for (const listener of subtitleListeners) {
    listener(next);
  }
}

export function readFocusScreenDimmingPref(): boolean {
  return getSettingBool(KEY_SCREEN_DIMMING_ENABLED, true);
}

export function writeFocusScreenDimmingPref(enabled: boolean): void {
  setSettingBool(KEY_SCREEN_DIMMING_ENABLED, enabled);
  for (const listener of dimmingListeners) {
    listener(enabled);
  }
}

export function useFocusSubtitlePrefs() {
  const [prefs, setPrefs] = useState<FocusSubtitlePrefs>(() =>
    readFocusSubtitlePrefs()
  );

  useEffect(() => {
    subtitleListeners.add(setPrefs);
    return () => {
      subtitleListeners.delete(setPrefs);
    };
  }, []);

  const setSubtitlesEnabled = useCallback((next: boolean) => {
    const updated = applySubtitlesEnabledToggle(readFocusSubtitlePrefs(), next);
    writeFocusSubtitlePrefs(updated);
  }, []);

  const setOriginalEnabled = useCallback((next: boolean) => {
    const updated = applyOriginalSubtitleToggle(readFocusSubtitlePrefs(), next);
    writeFocusSubtitlePrefs(updated);
  }, []);

  const setTranslationEnabled = useCallback((next: boolean) => {
    const updated = applyTranslationSubtitleToggle(readFocusSubtitlePrefs(), next);
    writeFocusSubtitlePrefs(updated);
  }, []);

  return {
    prefs,
    setSubtitlesEnabled,
    setOriginalEnabled,
    setTranslationEnabled,
  };
}

export function useFocusScreenDimmingPref() {
  const [enabled, setEnabled] = useState<boolean>(() =>
    readFocusScreenDimmingPref()
  );

  useEffect(() => {
    dimmingListeners.add(setEnabled);
    return () => {
      dimmingListeners.delete(setEnabled);
    };
  }, []);

  const updateEnabled = useCallback((next: boolean) => {
    writeFocusScreenDimmingPref(next);
  }, []);

  return [enabled, updateEnabled] as const;
}
