import { useEffect, useMemo, useState } from 'react';
import {
  normalizeFeedKey,
  subscribeCurationUpdates,
} from '../../../db/storage';
import { getBookPodcastChannels } from '../../../services/bookCatalogAdapter';
import { PodcastChannel, RecentPlayItem } from '../../../types/podcast';

interface UsePersonalizedRecommendationsParams {
  subs: PodcastChannel[];
  recentPlays: RecentPlayItem[];
}

export function usePersonalizedRecommendations({
  subs,
  recentPlays,
}: UsePersonalizedRecommendationsParams) {
  const [books, setBooks] = useState<PodcastChannel[]>(() =>
    getBookPodcastChannels()
  );

  useEffect(() => {
    const load = () => {
      setBooks(getBookPodcastChannels());
    };
    load();
    return subscribeCurationUpdates(load);
  }, []);

  const curatedMap = useMemo(() => {
    const m = new Map<string, PodcastChannel>();
    for (const ch of books) {
      m.set(ch.id, ch);
      m.set(ch.title, ch);
    }
    return m;
  }, [books]);

  const recommendedChannels = useMemo(() => {
    if (subs.length === 0 && recentPlays.length === 0) {
      return books.slice(0, 6);
    }
    const subIds = new Set(subs.map((s) => s.id));
    const subFeeds = new Set(subs.map((s) => normalizeFeedKey(s.feedUrl)));

    const langCounts = new Map<string, number>();
    const primaryCounts = new Map<string, number>();
    const subCatCounts = new Map<string, number>();
    const addAffinity = (ch: PodcastChannel | null) => {
      if (!ch) return;
      if (ch.language && ch.language !== 'ambient') {
        langCounts.set(ch.language, (langCounts.get(ch.language) ?? 0) + 1);
      }
      if (ch.primaryCategory) {
        primaryCounts.set(
          ch.primaryCategory,
          (primaryCounts.get(ch.primaryCategory) ?? 0) + 1
        );
      }
      if (ch.subCategory) {
        subCatCounts.set(
          ch.subCategory,
          (subCatCounts.get(ch.subCategory) ?? 0) + 1
        );
      }
    };
    subs.forEach(addAffinity);
    recentPlays.forEach((p) => addAffinity(p.channel));

    const seenKeys = new Set<string>();
    const scored: { ch: PodcastChannel; score: number }[] = [];
    for (const ch of books) {
      if (!ch.feedUrl) continue;
      const feedKey = normalizeFeedKey(ch.feedUrl);
      if (subIds.has(ch.id) || subFeeds.has(feedKey) || seenKeys.has(feedKey)) {
        continue;
      }
      seenKeys.add(feedKey);
      let score = 0;
      score += (langCounts.get(ch.language) ?? 0) * 3;
      if (ch.subCategory) score += (subCatCounts.get(ch.subCategory) ?? 0) * 3;
      if (ch.primaryCategory) {
        score += (primaryCounts.get(ch.primaryCategory) ?? 0) * 2;
      }
      if (score > 0) scored.push({ ch, score });
    }

    if (scored.length === 0) {
      return books
        .filter((ch) => !subIds.has(ch.id) && !subFeeds.has(normalizeFeedKey(ch.feedUrl)))
        .slice(0, 6);
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 6).map((s) => s.ch);
  }, [books, recentPlays, subs]);

  return useMemo(
    () => ({
      curatedList: books,
      curatedMap,
      recommendedChannels,
    }),
    [books, curatedMap, recommendedChannels]
  );
}
