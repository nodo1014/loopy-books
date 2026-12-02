import React, { useMemo, useCallback } from 'react';
import { NowPlayingMiniBar } from './NowPlayingMiniBar';
import { AppScreen, VideoData, VideoMeta, DetectedVideoInfo } from '../types';
import { useSubscribedPlayerTime } from './player/PlayerContext';

export interface MiniBarBrowserRefLike {
  togglePlay?: () => void;
  pause?: () => void;
}

interface NowPlayingMiniBarContainerProps {
  isLandscapeView: boolean;
  activeScreen: AppScreen;
  isReaderModalVisible: boolean;
  shouldRenderBrowserPlaybar: boolean;
  isMiniBarDismissed: boolean;
  hasEverOpenedPlayer: boolean;
  currentVideo: VideoData;
  browserDetectedVideo: DetectedVideoInfo | null;
  browserCurrentUrl: string;
  isBrowserVideoPlaying: boolean;
  isPlaying: boolean;
  currentTime?: number;
  currentTimeRef?: React.MutableRefObject<number>;
  lastActiveMediaSource: 'player' | 'browser';
  browserRef?: React.RefObject<MiniBarBrowserRefLike | null>;
  setIsBrowserVideoPlaying?: React.Dispatch<React.SetStateAction<boolean>>;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  setIsMiniBarDismissed: (dismissed: boolean) => void;
  setStatus: (status: { text: string; level?: 'info' | 'success' | 'warning' | 'error'; autoDismissMs?: number }) => void;
  navigateTo: (screen: AppScreen) => void;
  notifyPlayerEntryFromBrowser: () => void;
  handleSelectVideoById: (
    videoId: string,
    meta?: VideoMeta,
    autoPlay?: boolean,
    startAt?: number,
    forceFresh?: boolean
  ) => void;
}

export const NowPlayingMiniBarContainer: React.FC<NowPlayingMiniBarContainerProps> = React.memo(({
  isLandscapeView,
  activeScreen,
  isReaderModalVisible,
  shouldRenderBrowserPlaybar,
  isMiniBarDismissed,
  hasEverOpenedPlayer,
  currentVideo,
  browserDetectedVideo,
  browserCurrentUrl,
  isBrowserVideoPlaying,
  isPlaying,
  currentTime = 0,
  currentTimeRef,
  lastActiveMediaSource,
  browserRef,
  setIsBrowserVideoPlaying,
  setIsPlaying,
  setIsMiniBarDismissed,
  setStatus,
  navigateTo,
  notifyPlayerEntryFromBrowser,
  handleSelectVideoById,
}) => {
  const hasPlayerMedia = Boolean(hasEverOpenedPlayer && (currentVideo?.youtubeId || currentVideo?.id));
  const isWebMedia = Boolean(browserDetectedVideo?.videoId?.startsWith('web-'));
  const isDedicatedWebSite = Boolean(
    browserCurrentUrl &&
      /(?:youtube\.com|youtu\.be)/i.test(browserCurrentUrl)
  );
  const hasBrowserMedia = Boolean(
    browserDetectedVideo?.videoId && (!isWebMedia || isDedicatedWebSite)
  );

  const isMiniBarTargetBrowser =
    (activeScreen === 'browser' && Boolean(isBrowserVideoPlaying) && (!isWebMedia || isDedicatedWebSite)) ||
    (isBrowserVideoPlaying && !isPlaying && (!isWebMedia || isDedicatedWebSite)) ||
    (!hasPlayerMedia && hasBrowserMedia) ||
    (lastActiveMediaSource === 'browser' && !isPlaying && hasBrowserMedia);

  const browserChannel = useMemo(() => {
    let ch = browserDetectedVideo?.channel?.trim() || '';
    if (!ch && browserCurrentUrl) {
      try {
        const host = new URL(browserCurrentUrl).hostname.toLowerCase().replace(/^www\./, '');
        if (host.includes('chzzk.naver.com')) ch = '치지직';
        else if (host.includes('naver.com')) ch = '네이버';
        else if (host.includes('daum.net') || host.includes('kakao.com')) ch = '다음';
        else if (host.includes('youtube.com') || host.includes('youtu.be')) ch = 'YouTube';
        else if (host.includes('bbc.co.uk') || host.includes('bbc.com')) ch = 'BBC';
        else {
          const domainName = host.split('.')[0];
          ch = domainName ? domainName.charAt(0).toUpperCase() + domainName.slice(1) : '웹 비디오';
        }
      } catch {
        ch = isWebMedia ? '웹 비디오' : 'YouTube';
      }
    }
    return ch || (isWebMedia ? '웹 비디오' : 'YouTube');
  }, [browserDetectedVideo?.channel, browserCurrentUrl, isWebMedia]);

  const browserThumb =
    browserDetectedVideo?.videoId && !isWebMedia
      ? `https://i.ytimg.com/vi/${browserDetectedVideo.videoId}/hqdefault.jpg`
      : undefined;

  const targetVideo = isMiniBarTargetBrowser
    ? {
        title: browserDetectedVideo?.title || '웹 비디오',
        channel: browserChannel,
        thumb: browserThumb,
        videoId: browserDetectedVideo?.videoId,
        isShorts: browserDetectedVideo?.isShorts,
      }
    : {
        title: currentVideo?.title || '학습 영상',
        channel: currentVideo?.channel || 'YouTube',
        thumb: currentVideo?.thumb,
        videoId: currentVideo?.youtubeId || currentVideo?.id,
        isShorts: currentVideo?.isShorts,
      };

  const hasValidMedia = isMiniBarTargetBrowser ? hasBrowserMedia : hasPlayerMedia;
  const isCurrentlyPlaying = isMiniBarTargetBrowser ? Boolean(isBrowserVideoPlaying) : Boolean(isPlaying);

  // ⭐️ 브라우저 탭에서 미니바 표시 조건:
  //   - isMiniBarTargetBrowser=true(브라우저 영상 재생 중)이면 브라우저 탭에서는 숨김 (해당 탭에 이미 콘텐츠가 있으므로)
  //   - isMiniBarTargetBrowser=false(앱 플레이어 영상이 타겟)이면 브라우저 탭에서도 플레이어 미니바 표시 ✅
  const shouldShowMiniBar =
    !isLandscapeView &&
    activeScreen !== 'player' &&
    !(activeScreen === 'browser' && isMiniBarTargetBrowser) &&
    !isReaderModalVisible &&
    // 미디어독이 활성화된 경우: 브라우저 미디어 미니바(isMiniBarTargetBrowser)는 중복이므로 숨기되,
    // 앱 플레이어 미니바는 미디어독과 무관하므로 그대로 표시
    !(shouldRenderBrowserPlaybar && isMiniBarTargetBrowser) &&
    !isMiniBarDismissed &&
    hasValidMedia &&
    Boolean(targetVideo.videoId);

  const livePlayerTime = useSubscribedPlayerTime(
    shouldShowMiniBar && !isMiniBarTargetBrowser,
    1000
  );
  const resolvedPlayerTime =
    livePlayerTime > 0 ? livePlayerTime : (currentTimeRef?.current ?? currentTime);

  const progressRatio =
    !isMiniBarTargetBrowser && currentVideo?.durationSeconds && currentVideo.durationSeconds > 0
      ? resolvedPlayerTime / currentVideo.durationSeconds
      : 0;

  const handleTogglePlay = useCallback(() => {
    if (isMiniBarTargetBrowser) {
      browserRef?.current?.togglePlay?.();
      setIsBrowserVideoPlaying?.((prev) => !prev);
    } else {
      setIsPlaying((prev) => !prev);
    }
  }, [isMiniBarTargetBrowser, browserRef, setIsBrowserVideoPlaying, setIsPlaying]);

  const handlePressMiniBar = useCallback(() => {
    // ⭐️ 웹과 앱플레이어 각각 독립 화면 유지:
    // 웹 미니바 탭 시 웹 브라우저로 이동, 앱플레이어 미니바 탭 시 앱플레이어로 이동.
    if (isMiniBarTargetBrowser) {
      navigateTo('browser');
    } else {
      const curVidId = currentVideo?.youtubeId || currentVideo?.id;
      if (curVidId && curVidId === targetVideo.videoId) {
        if (activeScreen === 'browser') notifyPlayerEntryFromBrowser();
        navigateTo('player');
      } else if (targetVideo.videoId) {
        handleSelectVideoById(
          targetVideo.videoId,
          {
            title: targetVideo.title,
            channel: targetVideo.channel,
            thumb: targetVideo.thumb,
            isShorts: targetVideo.isShorts,
          },
          true,
          resolvedPlayerTime > 0 ? resolvedPlayerTime : 0,
          isPlaying
        );
      }
    }
  }, [
    isMiniBarTargetBrowser,
    navigateTo,
    currentVideo?.youtubeId,
    currentVideo?.id,
    targetVideo.videoId,
    targetVideo.title,
    targetVideo.channel,
    targetVideo.thumb,
    targetVideo.isShorts,
    activeScreen,
    notifyPlayerEntryFromBrowser,
    handleSelectVideoById,
    resolvedPlayerTime,
    isPlaying,
  ]);

  const handleCloseMiniBar = useCallback(() => {
    if (isMiniBarTargetBrowser) {
      // 브라우저 미디어 미니바 닫기: 브라우저 재생 멈춤
      try {
        browserRef?.current?.pause?.();
        setIsBrowserVideoPlaying?.(false);
      } catch {}
    } else {
      // 앱 플레이어 미니바 닫기: 플레이어 재생만 멈춤
      setIsPlaying(false);
    }
    setIsMiniBarDismissed(true);
    setStatus({ text: '미니 플레이어가 닫혔습니다', level: 'info', autoDismissMs: 1800 });
  }, [isMiniBarTargetBrowser, setIsPlaying, browserRef, setIsBrowserVideoPlaying, setIsMiniBarDismissed, setStatus]);

  if (!shouldShowMiniBar) return null;

  return (
    <NowPlayingMiniBar
      visible={shouldShowMiniBar}
      title={targetVideo.title}
      channel={targetVideo.channel}
      thumb={targetVideo.thumb}
      isPlaying={isCurrentlyPlaying}
      progressRatio={progressRatio}
      targetMode={isMiniBarTargetBrowser ? 'browser' : 'player'}
      onTogglePlay={handleTogglePlay}
      onPress={handlePressMiniBar}
      onClose={handleCloseMiniBar}
    />
  );
});

NowPlayingMiniBarContainer.displayName = 'NowPlayingMiniBarContainer';
