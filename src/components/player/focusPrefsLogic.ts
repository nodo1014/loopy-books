export interface FocusSubtitlePrefs {
  subtitlesEnabled: boolean;
  originalEnabled: boolean;
  translationEnabled: boolean;
}

export const DEFAULT_FOCUS_SUBTITLE_PREFS: FocusSubtitlePrefs = {
  subtitlesEnabled: true,
  originalEnabled: true,
  translationEnabled: true,
};

/**
 * Applies a master subtitle On/Off toggle.
 * Turning master ON ensures at least original subtitles are active if both sub-toggles were OFF.
 */
export function applySubtitlesEnabledToggle(
  prev: FocusSubtitlePrefs,
  nextEnabled: boolean
): FocusSubtitlePrefs {
  if (!nextEnabled) {
    return { ...prev, subtitlesEnabled: false };
  }
  if (!prev.originalEnabled && !prev.translationEnabled) {
    return {
      subtitlesEnabled: true,
      originalEnabled: true,
      translationEnabled: false,
    };
  }
  return { ...prev, subtitlesEnabled: true };
}

/**
 * Applies an original-language subtitle toggle.
 * Automatically syncs master visibility so turning ON shows subtitles immediately
 * and turning OFF both sub-toggles hides subtitles cleanly.
 */
export function applyOriginalSubtitleToggle(
  prev: FocusSubtitlePrefs,
  nextOriginal: boolean
): FocusSubtitlePrefs {
  if (nextOriginal) {
    return {
      ...prev,
      subtitlesEnabled: true,
      originalEnabled: true,
    };
  }
  return {
    ...prev,
    originalEnabled: false,
    subtitlesEnabled: prev.translationEnabled ? prev.subtitlesEnabled : false,
  };
}

/**
 * Applies a translated-language subtitle toggle.
 */
export function applyTranslationSubtitleToggle(
  prev: FocusSubtitlePrefs,
  nextTranslation: boolean
): FocusSubtitlePrefs {
  if (nextTranslation) {
    return {
      ...prev,
      subtitlesEnabled: true,
      translationEnabled: true,
    };
  }
  return {
    ...prev,
    translationEnabled: false,
    subtitlesEnabled: prev.originalEnabled ? prev.subtitlesEnabled : false,
  };
}

export function resolveEffectiveSubtitleFlags(prefs: FocusSubtitlePrefs): {
  showOriginal: boolean;
  showTranslation: boolean;
  showAny: boolean;
} {
  const showOriginal = prefs.subtitlesEnabled && prefs.originalEnabled;
  const showTranslation = prefs.subtitlesEnabled && prefs.translationEnabled;
  return {
    showOriginal,
    showTranslation,
    showAny: showOriginal || showTranslation,
  };
}
