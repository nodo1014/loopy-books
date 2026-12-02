import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../../i18n';
import { normalizeFeedKey } from '../../../db/storage';
import { needsTranslation, translateTitles } from '../../../services/summaryApi';
import { PodcastChannel, PodcastEpisode } from '../../../types/podcast';

interface UseChannelTranslationsParams {
  activeChannelFeedRef: React.MutableRefObject<string>;
}

export function useChannelTranslations({
  activeChannelFeedRef,
}: UseChannelTranslationsParams) {
  const { learnerLang } = useI18n();
  const [titleTranslations, setTitleTranslations] = useState<Map<string, string>>(new Map());
  const [titleTranslating, setTitleTranslating] = useState(false);
  const [showTitleTranslation, setShowTitleTranslation] = useState(false);

  const learnerLangRef = useRef<string>(learnerLang);
  useEffect(() => {
    learnerLangRef.current = learnerLang;
  }, [learnerLang]);

  const getTranslatedTitle = useCallback(
    (raw?: string): string | undefined => {
      if (!raw) return undefined;
      return titleTranslations.get(raw.replace(/\s+/g, ' ').trim());
    },
    [titleTranslations]
  );

  const runTitleTranslation = useCallback(
    async (channel: PodcastChannel, epList: PodcastEpisode[]) => {
      const reqKey = normalizeFeedKey(channel.feedUrl || '');
      const targetLang = learnerLangRef.current;
      const texts = [channel.title, ...epList.map((e) => e.title)].filter((t) =>
        needsTranslation(t, targetLang, channel.language)
      );
      if (texts.length === 0) return;

      setTitleTranslating(true);
      try {
        const translated = await translateTitles(texts, targetLang, channel.language);
        if (
          activeChannelFeedRef.current !== reqKey ||
          learnerLangRef.current !== targetLang
        ) {
          return;
        }
        if (translated.size > 0) {
          setTitleTranslations((prev) => {
            const merged = new Map(prev);
            translated.forEach((v, k) => merged.set(k, v));
            return merged;
          });
        }
      } finally {
        if (
          activeChannelFeedRef.current === reqKey &&
          learnerLangRef.current === targetLang
        ) {
          setTitleTranslating(false);
        }
      }
    },
    [activeChannelFeedRef]
  );

  return useMemo(
    () => ({
      titleTranslations,
      setTitleTranslations,
      titleTranslating,
      setTitleTranslating,
      showTitleTranslation,
      setShowTitleTranslation,
      getTranslatedTitle,
      runTitleTranslation,
      learnerLangRef,
    }),
    [
      titleTranslations,
      titleTranslating,
      showTitleTranslation,
      getTranslatedTitle,
      runTitleTranslation,
    ]
  );
}
