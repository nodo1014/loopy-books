import {
  getChannelSettings,
  getEpisodeInboxStates,
  markFeedHasTranscript,
} from '../../db/storage';
import { PodcastChannel, PodcastEpisode } from '../../types/podcast';
import { fetchPodcastEpisodesPage } from './channelEpisodes';
import { InboxEpisodeItem, SubscriptionInboxResult } from './types';

/**
 * Aggregate unheard, un-dismissed episodes across all subscribed channels.
 * Channels sorted 'newest' surface up to 4 latest episodes; channels set to
 * 'oldest' (처음부터) surface the next unheard episode in sequential order.
 */
export async function buildSubscriptionInbox(
  subscriptions: PodcastChannel[],
  options: { forceRefresh?: boolean; concurrency?: number } = {}
): Promise<SubscriptionInboxResult> {
  const { forceRefresh = false, concurrency = 3 } = options;
  const unreadCountByChannelId = new Map<string, number>();
  const collected: InboxEpisodeItem[] = [];

  const validSubs = subscriptions.filter((ch) => Boolean(ch.feedUrl));
  if (validSubs.length === 0) {
    return { items: [], unreadCountByChannelId };
  }

  const inboxStates = getEpisodeInboxStates();
  const isUnheard = (ep: PodcastEpisode) => {
    const st = inboxStates.get(ep.id);
    return !st?.completed && !st?.dismissed;
  };

  let nextIndex = 0;
  const workerCount = Math.min(Math.max(1, concurrency), validSubs.length);

  async function worker() {
    while (nextIndex < validSubs.length) {
      const ch = validSubs[nextIndex];
      nextIndex += 1;
      try {
        const cfg = getChannelSettings(ch);
        if (cfg.sortOrder === 'oldest') {
          let page = 0;
          let nextUp: PodcastEpisode | null = null;
          let unreadTotal = 0;
          while (page < 3) {
            const res = await fetchPodcastEpisodesPage(
              ch.feedUrl,
              ch.id,
              ch.title,
              ch.artworkUrl,
              { page, pageSize: 30, sort: 'oldest', forceRefresh: forceRefresh && page === 0 }
            );
            if (page === 0 && res.episodes.some((ep) => Boolean(ep.transcriptUrl))) {
              markFeedHasTranscript(ch.feedUrl);
            }
            const unheard = res.episodes.filter(isUnheard);
            unreadTotal += unheard.length;
            if (!nextUp && unheard.length > 0) {
              nextUp = unheard[0];
            }
            if (nextUp || !res.hasMore) break;
            page += 1;
          }
          if (nextUp) {
            unreadCountByChannelId.set(ch.id, Math.max(1, unreadTotal));
            collected.push({
              episode: nextUp,
              channel: ch,
              publishedMs: Date.parse(nextUp.publishedAt) || 0,
              isOldestNextUp: true,
            });
          }
        } else {
          const res = await fetchPodcastEpisodesPage(
            ch.feedUrl,
            ch.id,
            ch.title,
            ch.artworkUrl,
            { page: 0, pageSize: 15, sort: 'newest', forceRefresh }
          );
          if (res.episodes.some((ep) => Boolean(ep.transcriptUrl))) {
            markFeedHasTranscript(ch.feedUrl);
          }
          const unheard = res.episodes.filter(isUnheard);
          if (unheard.length > 0) {
            unreadCountByChannelId.set(ch.id, unheard.length);
            for (const ep of unheard.slice(0, 4)) {
              collected.push({
                episode: ep,
                channel: ch,
                publishedMs: Date.parse(ep.publishedAt) || 0,
                isOldestNextUp: false,
              });
            }
          }
        }
      } catch {
        // Non-fatal: skip failing feed cleanly while keeping other channels intact
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  const nowMs = Date.now();
  const sortScore = (item: InboxEpisodeItem) =>
    item.isOldestNextUp
      ? Math.max(item.publishedMs, nowMs - 24 * 3600 * 1000)
      : item.publishedMs;

  collected.sort((a, b) => sortScore(b) - sortScore(a));
  return {
    items: collected.slice(0, 40),
    unreadCountByChannelId,
  };
}
