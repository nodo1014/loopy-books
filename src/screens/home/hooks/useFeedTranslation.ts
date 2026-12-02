import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../../i18n';
import { countryToLanguage } from '../../../i18n/languages';
import { needsTranslation, translateTitles } from '../../../services/summaryApi';
import { UnifiedEntry } from '../types';

interface UseFeedTranslationParams {
  unifiedEntries: UnifiedEntry[];
  region: string;
}

export function useFeedTranslation({
  unifiedEntries,
  region,
}: UseFeedTranslationParams) {
  const { learnerLang } = useI18n();

  const [listTitleTranslations, setListTitleTranslations] = useState<
    Map<string, string>
  >(new Map());
  const [listTranslating, setListTranslating] = useState(false);
  // 자동 번역 방지: 사용자가 상단 번역 버튼을 누르기 전까지는 항상 원문(false)으로 표시
  const [showListTranslation, setShowListTranslation] = useState<boolean>(false);
  const attemptedKeysRef = useRef<Set<string>>(new Set());

  const activeRegionRef = useRef<string>(region);
  const learnerLangRef = useRef<string>(learnerLang);

  useEffect(() => {
    activeRegionRef.current = region;
  }, [region]);

  useEffect(() => {
    learnerLangRef.current = learnerLang;
  }, [learnerLang]);

  const getTranslatedListTitle = useCallback(
    (raw?: string): string | undefined => {
      if (!raw) return undefined;
      return listTitleTranslations.get(raw.replace(/\s+/g, ' ').trim());
    },
    [listTitleTranslations]
  );

  const runListTranslation = useCallback(
    async (
      entries: UnifiedEntry[],
      targetLang: string,
      regionKey: string
    ) => {
      const sourceLangHint =
        regionKey !== 'ambient' ? countryToLanguage(regionKey) : undefined;
      const targets = entries
        .slice(0, 40)
        .map(({ ch }) => ch.title)
        .filter((title) => needsTranslation(title, targetLang, sourceLangHint));
      if (targets.length === 0) return;

      setListTranslating(true);
      try {
        const translated = await translateTitles(targets, targetLang, sourceLangHint);
        if (
          activeRegionRef.current !== regionKey ||
          learnerLangRef.current !== targetLang
        ) {
          return;
        }
        if (translated.size > 0) {
          setListTitleTranslations((prev) => {
            const merged = new Map(prev);
            translated.forEach((v, k) => merged.set(k, v));
            return merged;
          });
        }
      } finally {
        if (
          activeRegionRef.current === regionKey &&
          learnerLangRef.current === targetLang
        ) {
          setListTranslating(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setListTitleTranslations(new Map());
    setListTranslating(false);
  }, [learnerLang]);

  useEffect(() => {
    // 국가/지역 변경 시 자동 번역 없이 항상 원문 상태로 시작
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShowListTranslation(false);
  }, [region, learnerLang]);

  useEffect(() => {
    if (!showListTranslation || region === 'ambient' || unifiedEntries.length === 0) {
      return;
    }
    const sourceLangHint = countryToLanguage(region);
    const untranslatedEntries = unifiedEntries
      .slice(0, 40)
      .filter(({ ch }) => {
        const key = ch.title.replace(/\s+/g, ' ').trim();
        return (
          needsTranslation(key, learnerLang, ch.language || sourceLangHint) &&
          !listTitleTranslations.has(key) &&
          !attemptedKeysRef.current.has(key)
        );
      });

    if (untranslatedEntries.length > 0) {
      for (const { ch } of untranslatedEntries) {
        attemptedKeysRef.current.add(ch.title.replace(/\s+/g, ' ').trim());
      }
      void runListTranslation(unifiedEntries, learnerLang, region);
    }
  }, [
    showListTranslation,
    region,
    learnerLang,
    unifiedEntries,
    listTitleTranslations,
    runListTranslation,
  ]);

  const showListTranslateBtn = useMemo(() => {
    return (
      region !== 'ambient' &&
      (region !== 'kr' ||
        showListTranslation ||
        unifiedEntries.some(({ ch }) =>
          needsTranslation(ch.title, learnerLang, ch.language)
        ))
    );
  }, [region, showListTranslation, unifiedEntries, learnerLang]);

  const toggleListTranslation = useCallback(() => {
    const next = !showListTranslation;
    setShowListTranslation(next);
    if (next) {
      void runListTranslation(unifiedEntries, learnerLang, region);
    }
  }, [showListTranslation, runListTranslation, unifiedEntries, learnerLang, region]);

  return {
    listTitleTranslations,
    listTranslating,
    showListTranslation,
    showListTranslateBtn,
    setShowListTranslation,
    getTranslatedListTitle,
    runListTranslation,
    toggleListTranslation,
    setListTitleTranslations,
  };
}

export type FeedTranslationHook = ReturnType<typeof useFeedTranslation>;
