import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getEffectiveCuratedFallbackChannels,
  getEpisodeInboxStates,
  getRecentPlays,
  PlaybackPosition,
  removeRecentChannel,
  removeRecentPlay,
  subscribeRecentPlaysChange,
} from '../../../db/storage';
import { PodcastChannel, RecentPlayItem } from '../../../types/podcast';

interface UseContinueListeningParams {
  subs: PodcastChannel[];
  curatedMap?: Map<string, PodcastChannel>;
}

export function useContinueListening({
  subs,
  curatedMap,
}: UseContinueListeningParams) {
  const [recentPlays, setRecentPlays] = useState<RecentPlayItem[]>([]);
  const [allRecentPlays, setAllRecentPlays] = useState<RecentPlayItem[]>([]);
  const [savedPositions, setSavedPositions] = useState<
    Map<string, PlaybackPosition>
  >(new Map());

  const reloadContinueListening = useCallback(() => {
    const states = getEpisodeInboxStates();
    const rawRecent: RecentPlayItem[] = getRecentPlays(24);
    setAllRecentPlays(rawRecent);
    setRecentPlays(
      rawRecent.filter((item: RecentPlayItem) => !states.get(item.episode.id)?.completed)
    );
  }, []);

  useEffect(() => {
    return subscribeRecentPlaysChange(reloadContinueListening);
  }, [reloadContinueListening]);

  const resolveChannel = useCallback(
    (item: RecentPlayItem): PodcastChannel | null => {
      if (item.channel) return item.channel;
      const fromSub = subs.find(
        (s) =>
          s.id === item.episode.channelId ||
          s.title === item.episode.channelTitle
      );
      if (fromSub) return fromSub;

      const fromCuratedMap =
        curatedMap?.get(item.episode.channelId) ??
        curatedMap?.get(item.episode.channelTitle);
      if (fromCuratedMap) return fromCuratedMap;

      return (
        getEffectiveCuratedFallbackChannels().find(
          (c) =>
            c.id === item.episode.channelId ||
            c.title === item.episode.channelTitle
        ) ?? null
      );
    },
    [subs, curatedMap]
  );

  const recentChannels = useMemo(() => {
    const channels: PodcastChannel[] = [];
    const seenChannelKeys = new Set<string>();
    for (const item of allRecentPlays) {
      const resolved = resolveChannel(item);
      if (!resolved) continue;
      const key = resolved.id || resolved.title;
      if (seenChannelKeys.has(key)) continue;
      seenChannelKeys.add(key);
      channels.push(resolved);
    }
    return channels;
  }, [allRecentPlays, resolveChannel]);

  const handleRemoveRecentPlay = useCallback(
    (episodeId: string) => {
      removeRecentPlay(episodeId);
      reloadContinueListening();
    },
    [reloadContinueListening]
  );

  const handleRemoveRecentChannel = useCallback(
    (channel: PodcastChannel) => {
      removeRecentChannel(channel);
      reloadContinueListening();
    },
    [reloadContinueListening]
  );

  return useMemo(
    () => ({
      recentPlays,
      savedPositions,
      recentChannels,
      resolveChannel,
      reloadContinueListening,
      handleRemoveRecentPlay,
      handleRemoveRecentChannel,
      setRecentPlays,
      setSavedPositions,
    }),
    [
      recentPlays,
      savedPositions,
      recentChannels,
      resolveChannel,
      reloadContinueListening,
      handleRemoveRecentPlay,
      handleRemoveRecentChannel,
    ]
  );
}
