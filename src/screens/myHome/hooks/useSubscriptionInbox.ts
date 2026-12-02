import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DownloadedEpisode,
  getDownloads,
  getEpisodeInboxStates,
  getSubscriptions,
  markEpisodeDismissed,
  subscribeDownloadsChange,
} from '../../../db/storage';
import { downloadEpisode } from '../../../services/downloadService';
import { buildSubscriptionInbox, InboxEpisodeItem } from '../../../services/rssParser';
import { PodcastChannel } from '../../../types/podcast';
import { InboxFilter } from '../types';

export function useSubscriptionInbox() {
  const [subs, setSubs] = useState<PodcastChannel[]>([]);
  const [inboxItems, setInboxItems] = useState<InboxEpisodeItem[]>([]);
  const [unreadByChannel, setUnreadByChannel] = useState<Map<string, number>>(
    new Map()
  );
  const [inboxLoading, setInboxLoading] = useState(false);
  const [inboxRefreshing, setInboxRefreshing] = useState(false);
  const [inboxFilter, setInboxFilter] = useState<InboxFilter>('all');
  const [downloadedIds, setDownloadedIds] = useState<Set<string>>(new Set());
  const [downloadingIds, setDownloadingIds] = useState<Set<string>>(new Set());

  const inboxSeqRef = useRef(0);
  const hasInboxRef = useRef(false);
  const lastFetchTimeRef = useRef(0);

  useEffect(() => {
    hasInboxRef.current = inboxItems.length > 0;
  }, [inboxItems.length]);

  useEffect(() => {
    return subscribeDownloadsChange(() => {
      setDownloadedIds(
        new Set(getDownloads().map((d: DownloadedEpisode) => d.episodeId))
      );
    });
  }, []);

  const loadInbox = useCallback(
    async (currentSubs: PodcastChannel[], forceRefresh = false) => {
      inboxSeqRef.current += 1;
      const seq = inboxSeqRef.current;
      if (currentSubs.length === 0) {
        setInboxItems([]);
        setUnreadByChannel(new Map());
        setInboxLoading(false);
        setInboxRefreshing(false);
        return;
      }

      if (forceRefresh) {
        setInboxRefreshing(true);
      } else if (!hasInboxRef.current) {
        setInboxLoading(true);
      }

      try {
        const res = await buildSubscriptionInbox(currentSubs, {
          forceRefresh,
          concurrency: 3,
        });
        if (inboxSeqRef.current !== seq) return;
        setInboxItems(res.items);
        setUnreadByChannel(res.unreadCountByChannelId);
      } finally {
        if (inboxSeqRef.current === seq) {
          setInboxLoading(false);
          setInboxRefreshing(false);
        }
      }
    },
    []
  );

  const reloadInbox = useCallback(
    (refreshInbox = true) => {
      const states = getEpisodeInboxStates();
      const nextSubs = getSubscriptions();
      setSubs(nextSubs);
      setInboxItems((prev) =>
        prev.filter((item) => {
          const st = states.get(item.episode.id);
          return !st?.completed && !st?.dismissed;
        })
      );
      setDownloadedIds(new Set(getDownloads().map((d: DownloadedEpisode) => d.episodeId)));
      const now = Date.now();
      if (
        refreshInbox &&
        (now - lastFetchTimeRef.current > 5 * 60 * 1000 || !hasInboxRef.current)
      ) {
        lastFetchTimeRef.current = now;
        void loadInbox(nextSubs, false);
      }
      return nextSubs;
    },
    [loadInbox]
  );

  const filteredInbox = useMemo(() => {
    if (inboxFilter === 'transcript') {
      return inboxItems.filter((item) => Boolean(item.episode.transcriptUrl));
    }
    if (inboxFilter === 'downloaded') {
      return inboxItems.filter((item) => downloadedIds.has(item.episode.id));
    }
    return inboxItems;
  }, [downloadedIds, inboxFilter, inboxItems]);

  const handleDismissInbox = useCallback((item: InboxEpisodeItem) => {
    markEpisodeDismissed(item.episode.id, true);
    setInboxItems((prev) =>
      prev.filter((entry) => entry.episode.id !== item.episode.id)
    );
    setUnreadByChannel((prev) => {
      const next = new Map(prev);
      const cur = next.get(item.channel.id) ?? 0;
      if (cur <= 1) next.delete(item.channel.id);
      else next.set(item.channel.id, cur - 1);
      return next;
    });
  }, []);

  const handleDownloadInboxEp = useCallback(
    async (item: InboxEpisodeItem) => {
      const epId = item.episode.id;
      if (downloadedIds.has(epId) || downloadingIds.has(epId)) return;
      setDownloadingIds((prev) => new Set(prev).add(epId));
      try {
        await downloadEpisode(item.episode);
        setDownloadedIds(new Set(getDownloads().map((d: DownloadedEpisode) => d.episodeId)));
      } catch {
        // Non-fatal: failure stops spinner cleanly
      } finally {
        setDownloadingIds((prev) => {
          const next = new Set(prev);
          next.delete(epId);
          return next;
        });
      }
    },
    [downloadedIds, downloadingIds]
  );

  return {
    subs,
    inboxItems,
    filteredInbox,
    unreadByChannel,
    inboxLoading,
    inboxRefreshing,
    inboxFilter,
    downloadedIds,
    downloadingIds,
    setInboxFilter,
    loadInbox,
    reloadInbox,
    handleDismissInbox,
    handleDownloadInboxEp,
  };
}
