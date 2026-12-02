import { useCallback, useMemo, useState } from 'react';
import {
  getBookmarks,
  getChannelSettings,
  updateChannelSettings,
} from '../../../db/storage';
import type { PodcastChannel, PodcastEpisode } from '../../../types/podcast';

interface UsePlayerBookmarksParams {
  currentEpisode: PodcastEpisode | null;
  currentChannel: PodcastChannel | null;
  durationSec?: number;
  resolveTargetChannel: () => Promise<PodcastChannel | null>;
  flashHint?: (msg: string) => void;
  seekTo: (sec: number) => Promise<void>;
}

export function usePlayerBookmarks({
  currentEpisode,
  currentChannel,
  durationSec = 0,
  resolveTargetChannel,
  flashHint,
  seekTo,
}: UsePlayerBookmarksParams) {
  const [bookmarkTick, setBookmarkTick] = useState(0);

  const episodeBookmarks = useMemo(() => {
    if (!currentEpisode) return [];
    return getBookmarks(currentEpisode.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentEpisode, bookmarkTick]);

  const bookmarkPositions = useMemo(
    () => episodeBookmarks.map((b) => b.positionSec),
    [episodeBookmarks]
  );

  // 쇼(채널) 전체 공통 인트로 건너뛰기 지점 (초 단위)
  const channelSkipIntroSec = useMemo(() => {
    const target = currentChannel ?? currentEpisode?.channelId;
    if (!target) return null;
    try {
      const cfg = getChannelSettings(target);
      return cfg.skipIntroSec && cfg.skipIntroSec > 0 ? cfg.skipIntroSec : null;
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentChannel, currentEpisode?.channelId, bookmarkTick]);

  // 쇼(채널) 전체 공통 종료 지점 (끝에서 남은 초 단위)
  const channelSkipEndingSec = useMemo(() => {
    const target = currentChannel ?? currentEpisode?.channelId;
    if (!target) return null;
    try {
      const cfg = getChannelSettings(target);
      return cfg.skipEndingSec && cfg.skipEndingSec > 0 ? cfg.skipEndingSec : null;
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentChannel, currentEpisode?.channelId, bookmarkTick]);

  const handleSetSkipIntro = useCallback(
    async (sec: number) => {
      const resolved = (await resolveTargetChannel()) ?? currentChannel;
      const targetKey = resolved ?? currentEpisode?.channelId;
      if (!targetKey) return;
      const skipSec = Math.max(0, Math.round(sec));
      updateChannelSettings(targetKey, { skipIntroSec: skipSec });
      setBookmarkTick((v) => v + 1);
      const timeDisplay =
        skipSec >= 60
          ? `${Math.floor(skipSec / 60)}분 ${skipSec % 60 > 0 ? `${skipSec % 60}초` : ''}`
          : `${skipSec}초`;
      flashHint?.(`⏩ ${timeDisplay} 시작 건너뛰기 등록됨`);
    },
    [resolveTargetChannel, currentChannel, currentEpisode?.channelId, flashHint]
  );

  const handleRemoveSkipIntro = useCallback(async () => {
    const resolved = (await resolveTargetChannel()) ?? currentChannel;
    const targetKey = resolved ?? currentEpisode?.channelId;
    if (!targetKey) return;
    updateChannelSettings(targetKey, { skipIntroSec: 0 });
    setBookmarkTick((v) => v + 1);
    flashHint?.('🗑 시작 건너뛰기 삭제됨');
  }, [resolveTargetChannel, currentChannel, currentEpisode?.channelId, flashHint]);

  const handleSetSkipEnding = useCallback(
    async (posSec: number, totalDurationSec?: number) => {
      const resolved = (await resolveTargetChannel()) ?? currentChannel;
      const targetKey = resolved ?? currentEpisode?.channelId;
      if (!targetKey) return;
      const duration =
        totalDurationSec && totalDurationSec > 0
          ? totalDurationSec
          : durationSec > 0
            ? durationSec
            : (currentEpisode?.durationSec ?? 0);
      if (duration <= 0 || duration <= posSec) {
        flashHint?.('전체 재생 시간을 확인한 뒤 조기 종료를 설정할 수 있습니다.');
        return;
      }
      let remainSec = Math.round(duration - posSec);
      if (remainSec <= 0) remainSec = 5;
      updateChannelSettings(targetKey, { skipEndingSec: remainSec });
      setBookmarkTick((v) => v + 1);
      const timeDisplay =
        remainSec >= 60
          ? `${Math.floor(remainSec / 60)}분 ${remainSec % 60 > 0 ? `${remainSec % 60}초` : ''}`
          : `${remainSec}초`;
      flashHint?.(`⏹️ 끝 ${timeDisplay} 전 조기 종료 등록됨`);
    },
    [resolveTargetChannel, currentChannel, currentEpisode, durationSec, flashHint]
  );

  const handleRemoveSkipEnding = useCallback(async () => {
    const resolved = (await resolveTargetChannel()) ?? currentChannel;
    const targetKey = resolved ?? currentEpisode?.channelId;
    if (!targetKey) return;
    updateChannelSettings(targetKey, { skipEndingSec: 0 });
    setBookmarkTick((v) => v + 1);
    flashHint?.('🗑 조기 종료 삭제됨');
  }, [resolveTargetChannel, currentChannel, currentEpisode?.channelId, flashHint]);

  const handleBookmarkSeek = useCallback(
    (sec: number) => void seekTo(sec),
    [seekTo]
  );

  return {
    bookmarkPositions,
    channelSkipIntroSec,
    channelSkipEndingSec,
    handleSetSkipIntro,
    handleRemoveSkipIntro,
    handleSetSkipEnding,
    handleRemoveSkipEnding,
    handleBookmarkSeek,
  };
}
