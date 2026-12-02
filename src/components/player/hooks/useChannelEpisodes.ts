import { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { rootNavRef } from '../../../../App';
import {
  getCachedCharts,
  getEffectiveCuratedFallbackChannels,
  getRecentPlays,
  getSubscriptions,
} from '../../../db/storage';
import {
  fetchPodcastEpisodesPage,
  getCachedChannelFirstPageSnapshot,
} from '../../../services/rssParser';
import { fetchCuratedChannels } from '../../../services/summaryApi';
import { inferEpisodeLanguageCode } from '../../../services/sttLanguageConfig';
import type { PodcastChannel, PodcastEpisode } from '../../../types/podcast';

export interface UseChannelEpisodesOptions {
  visible: boolean;
  currentEpisode: PodcastEpisode | null;
  currentChannel: PodcastChannel | null;
  requestOpenChannel: (ch: PodcastChannel) => void;
  onClose: () => void;
}

export function useChannelEpisodes({
  visible,
  currentEpisode,
  currentChannel,
  requestOpenChannel,
  onClose,
}: UseChannelEpisodesOptions) {
  const [isEpisodeListOpen, setIsEpisodeListOpen] = useState(false);
  const [channelEpisodes, setChannelEpisodes] = useState<PodcastEpisode[]>([]);
  const [channelEpisodesLoading, setChannelEpisodesLoading] = useState(false);
  const resolvedChannelRef = useRef<PodcastChannel | null>(null);

  if (!visible && isEpisodeListOpen) {
    setIsEpisodeListOpen(false);
  }

  const resolveTargetChannel = async (): Promise<PodcastChannel | null> => {
    if (currentChannel) return currentChannel;
    if (resolvedChannelRef.current) return resolvedChannelRef.current;
    if (!currentEpisode) return null;

    // 1. 구독 목록에서 검색 (SQLite - 0ms)
    const subs = getSubscriptions();
    let target =
      subs.find(
        (s) =>
          s.id === currentEpisode.channelId ||
          s.title === currentEpisode.channelTitle
      ) ?? null;

    // 2. 최근 재생 목록에서 검색 (SQLite - 0ms, 채널 정보 보존)
    if (!target) {
      const recents = getRecentPlays(30)
        .map((r) => r.channel)
        .filter((c): c is PodcastChannel => c != null);
      target =
        recents.find(
          (c) =>
            c.id === currentEpisode.channelId ||
            c.title === currentEpisode.channelTitle
        ) ?? null;
    }

    // 3. 차트 캐시에서 검색 (SQLite - 0ms)
    if (!target) {
      const kr = getCachedCharts('kr')?.channels ?? [];
      const us = getCachedCharts('us')?.channels ?? [];
      target =
        [...kr, ...us].find(
          (c) =>
            c.id === currentEpisode.channelId ||
            c.title === currentEpisode.channelTitle
        ) ?? null;
    }

    // 4. 활성 플러그인/번들 큐레이션 채널에서 검색 (In-memory - 0ms)
    if (!target) {
      target =
        getEffectiveCuratedFallbackChannels().find(
          (c) =>
            c.id === currentEpisode.channelId ||
            c.title === currentEpisode.channelTitle
        ) ?? null;
    }

    // 5. 원격 큐레이션 채널에서 검색 (네트워크 폴백)
    if (!target) {
      try {
        const curated = await fetchCuratedChannels();
        target =
          curated.find(
            (c) =>
              c.id === currentEpisode.channelId ||
              c.title === currentEpisode.channelTitle
          ) ?? null;
      } catch {
        // ignore
      }
    }

    // 6. fallback: feedUrl이 없더라도 기본 채널 객체 생성
    if (!target && currentEpisode.channelTitle) {
      target = {
        id: currentEpisode.channelId,
        title: currentEpisode.channelTitle,
        author: '',
        language: inferEpisodeLanguageCode(currentEpisode),
        feedUrl: '',
        artworkUrl: currentEpisode.artworkUrl,
      };
    }

    if (target) {
      resolvedChannelRef.current = target;
    }
    return target;
  };

  useEffect(() => {
    resolvedChannelRef.current = null;
    if (currentEpisode) {
      void resolveTargetChannel();
    }
  }, [currentEpisode?.channelId, currentEpisode?.channelTitle, currentChannel]);

  const loadChannelEpisodes = async () => {
    setChannelEpisodesLoading(true);
    try {
      const channel = await resolveTargetChannel();
      if (!channel?.feedUrl) {
        if (currentEpisode) {
          setChannelEpisodes([currentEpisode]);
        }
        return;
      }
      const snapshot = getCachedChannelFirstPageSnapshot(channel.feedUrl);
      if (snapshot && snapshot.episodes.length > 0) {
        setChannelEpisodes(snapshot.episodes);
        if (snapshot.isFresh) {
          setChannelEpisodesLoading(false);
          return;
        }
      }
      const pageRes = await fetchPodcastEpisodesPage(
        channel.feedUrl,
        channel.id,
        channel.title,
        channel.artworkUrl,
        { page: 0, pageSize: 60, sort: 'oldest' }
      );
      if (pageRes.episodes.length > 0) {
        setChannelEpisodes(pageRes.episodes);
      }
    } catch {
      // Keep existing episodes if any
    } finally {
      setChannelEpisodesLoading(false);
    }
  };

  const toggleEpisodeList = () => {
    const nextState = !isEpisodeListOpen;
    setIsEpisodeListOpen(nextState);
    if (nextState) {
      void loadChannelEpisodes();
    }
  };

  const handleOpenChannelHome = async () => {
    const target = await resolveTargetChannel();
    if (!target || !target.feedUrl) {
      Alert.alert(
        '채널 정보 없음',
        '이 에피소드의 팟캐스트 채널 피드를 찾을 수 없습니다.'
      );
      return;
    }

    // 1. 플레이어 모달 먼저 닫기
    onClose();

    // 2. iOS Modal dismiss 완료 후 안전하게 ShowDetail 화면 열기
    setTimeout(() => {
      try {
        if (rootNavRef.isReady()) {
          const currentRoute = rootNavRef.getCurrentRoute();
          const currentParamChannel = (currentRoute?.params as any)?.channel;
          const isAlreadyOnShow =
            currentRoute?.name === 'ShowDetail' &&
            (currentParamChannel?.feedUrl === target.feedUrl ||
              currentParamChannel?.id === target.id);

          if (!isAlreadyOnShow) {
            if (currentRoute?.name === 'Settings') {
              (rootNavRef as any).navigate('Home', {
                screen: 'ShowDetail',
                params: { channel: target },
              });
            } else {
              (rootNavRef as any).navigate('ShowDetail', { channel: target });
            }
          }
        }
      } catch (e) {
        console.warn('handleOpenChannelHome error:', e);
      }
    }, 200);
  };

  return {
    isEpisodeListOpen,
    setIsEpisodeListOpen,
    channelEpisodes,
    channelEpisodesLoading,
    toggleEpisodeList,
    resolveTargetChannel,
    loadChannelEpisodes,
    handleOpenChannelHome,
  };
}
