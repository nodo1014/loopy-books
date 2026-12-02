import { useCallback, useState } from 'react';
import { addSubscription, removeSubscription, isSubscribed } from '../../../db/subscriptions';
import { inferEpisodeLanguageCode } from '../../../services/sttLanguageConfig';
import type { PodcastChannel, PodcastEpisode } from '../../../types/podcast';

interface UsePlayerSubscriptionParams {
  currentEpisode: PodcastEpisode | null;
  resolveTargetChannel: () => Promise<PodcastChannel | null>;
  flashHint?: (msg: string) => void;
}

export function usePlayerSubscription({
  currentEpisode,
  resolveTargetChannel,
  flashHint,
}: UsePlayerSubscriptionParams) {
  const [prevChannelId, setPrevChannelId] = useState<string | null>(
    currentEpisode?.channelId ?? null
  );
  const [isSubbed, setIsSubbed] = useState(() =>
    currentEpisode ? isSubscribed(currentEpisode.channelId) : false
  );

  if (currentEpisode && currentEpisode.channelId !== prevChannelId) {
    setPrevChannelId(currentEpisode.channelId);
    setIsSubbed(isSubscribed(currentEpisode.channelId));
  }

  const handleToggleSubscription = useCallback(async () => {
    if (!currentEpisode) return;
    const chId = currentEpisode.channelId;
    const following = isSubscribed(chId);
    if (following) {
      removeSubscription(chId);
      setIsSubbed(false);
      flashHint?.('쇼 팔로우 취소됨');
    } else {
      const ch = (await resolveTargetChannel()) ?? {
        id: currentEpisode.channelId,
        title: currentEpisode.channelTitle,
        author: '',
        language: inferEpisodeLanguageCode(currentEpisode),
        feedUrl: '',
        artworkUrl: currentEpisode.artworkUrl,
      };
      addSubscription(ch);
      setIsSubbed(true);
      flashHint?.('쇼 팔로우됨');
    }
  }, [currentEpisode, resolveTargetChannel, flashHint]);

  return { isSubbed, handleToggleSubscription };
}
