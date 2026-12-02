import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { getSettingString, setSettingString } from '../db/storage';
import { ko, TranslationKey } from './ko';
import {
  DEFAULT_LEARNER_LANG,
  getLearnerLanguageOption,
  LearnerLanguageOption,
} from './languages';

export type UiLocale = 'ko' | 'en' | 'ja' | 'zh-CN' | 'zh-TW' | 'es' | 'fr' | 'de';

const UI_LOCALE_KEY = 'ui_locale';
const LEARNER_LANG_KEY = 'learner_language';

/**
 * Optional partial overrides for future UI localization.
 * Missing keys automatically fall back to the canonical Korean dictionary (`ko`),
 * so feature work never requires populating every locale upfront.
 */
const LOCALE_OVERRIDES: Partial<Record<UiLocale, Partial<Record<TranslationKey, string>>>> = {};

export function translateUi(
  key: TranslationKey,
  params?: Record<string, string | number>,
  locale: UiLocale = 'ko'
): string {
  const template = LOCALE_OVERRIDES[locale]?.[key] ?? ko[key];
  if (!params) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
    params[name] !== undefined ? String(params[name]) : ''
  );
}

export function getSavedLearnerLanguage(): string {
  return getSettingString(LEARNER_LANG_KEY, DEFAULT_LEARNER_LANG) || DEFAULT_LEARNER_LANG;
}

interface I18nContextValue {
  uiLocale: UiLocale;
  setUiLocale: (locale: UiLocale) => void;
  learnerLang: string;
  setLearnerLang: (code: string) => void;
  learnerLangOption: LearnerLanguageOption;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [uiLocale, setUiLocaleState] = useState<UiLocale>(
    () => (getSettingString(UI_LOCALE_KEY, 'ko') as UiLocale) || 'ko'
  );
  const [learnerLang, setLearnerLangState] = useState<string>(() =>
    getSavedLearnerLanguage()
  );

  const setUiLocale = useCallback((locale: UiLocale) => {
    setUiLocaleState(locale);
    setSettingString(UI_LOCALE_KEY, locale);
  }, []);

  const setLearnerLang = useCallback((code: string) => {
    const resolved = getLearnerLanguageOption(code).code;
    setLearnerLangState(resolved);
    setSettingString(LEARNER_LANG_KEY, resolved);
  }, []);

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translateUi(key, params, uiLocale),
    [uiLocale]
  );

  const learnerLangOption = useMemo(
    () => getLearnerLanguageOption(learnerLang),
    [learnerLang]
  );

  const value = useMemo(
    () => ({
      uiLocale,
      setUiLocale,
      learnerLang,
      setLearnerLang,
      learnerLangOption,
      t,
    }),
    [uiLocale, setUiLocale, learnerLang, setLearnerLang, learnerLangOption, t]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return ctx;
}
