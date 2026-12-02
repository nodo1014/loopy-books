import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  getDeadFeedUrls,
  getRecentPlays,
  getSubscriptions,
  normalizeFeedKey,
} from '../../../db/storage';
import { getBookPodcastChannels } from '../../../services/bookCatalogAdapter';
import {
  getAvailableBookCategories,
  matchesBookCategory,
} from '../../../services/bookCategories';
import { PodcastChannel } from '../../../types/podcast';

export interface InterestGenreSection {
  genreId: string;
  label: string;
  emoji: string;
  channels: PodcastChannel[];
}

interface UseInterestGenreChartsParams {
  region: string;
  allowExplicit: boolean;
  enabled: boolean;
}

const MAX_INTEREST_CATEGORIES = 3;
const CAROUSEL_ITEM_LIMIT = 12;

function buildBookCategorySections(region: string): InterestGenreSection[] {
  const deadFeeds = getDeadFeedUrls();
  const books = getBookPodcastChannels(region).filter((ch) => {
    const key = normalizeFeedKey(ch.feedUrl || '');
    return !deadFeeds.has(ch.id) && !(key && deadFeeds.has(key));
  });
  if (books.length === 0) return [];

  const { subOptions } = getAvailableBookCategories(books);
  if (subOptions.length === 0) return [];

  const subById = new Map(subOptions.map((opt) => [opt.id, opt]));
  const subs = getSubscriptions();
  const recentPlays = getRecentPlays(15);

  const scores = new Map<string, number>();
  const addScore = (ch: PodcastChannel | null | undefined, weight: number) => {
    if (!ch?.subCategory || !subById.has(ch.subCategory)) return;
    scores.set(ch.subCategory, (scores.get(ch.subCategory) ?? 0) + weight);
  };

  subs.forEach((s) => addScore(s, 3));
  recentPlays.forEach((p) => addScore(p.channel, 2));

  const rankedIds = [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);

  // Fill remaining slots with the richest active textbook subcategories
  const byPopularity = [...subOptions]
    .sort((a, b) => (b.count ?? 0) - (a.count ?? 0))
    .map((o) => o.id);

  const selectedIds: string[] = [];
  for (const id of [...rankedIds, ...byPopularity]) {
    if (selectedIds.length >= MAX_INTEREST_CATEGORIES) break;
    if (!selectedIds.includes(id)) {
      selectedIds.push(id);
    }
  }

  return selectedIds
    .map((id) => {
      const opt = subById.get(id);
      if (!opt) return null;
      const matched = books
        .filter((ch) => matchesBookCategory(ch, id))
        .slice(0, CAROUSEL_ITEM_LIMIT);
      if (matched.length === 0) return null;
      return {
        genreId: opt.id,
        label: opt.label,
        emoji: opt.emoji,
        channels: matched,
      };
    })
    .filter((s): s is InterestGenreSection => s !== null);
}

export function useInterestGenreCharts({
  region,
  enabled,
}: UseInterestGenreChartsParams) {
  const [refreshTick, setRefreshTick] = useState(0);

  useFocusEffect(
    useCallback(() => {
      setRefreshTick((t) => t + 1);
    }, [])
  );

  const sections = useMemo(() => {
    if (!enabled) return [];
    void refreshTick;
    return buildBookCategorySections(region);
  }, [enabled, refreshTick, region]);

  const refreshInterestCharts = useCallback(async () => {
    setRefreshTick((t) => t + 1);
  }, []);

  return {
    sections,
    refreshInterestCharts,
  };
}
