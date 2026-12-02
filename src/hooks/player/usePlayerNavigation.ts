import { useState, useCallback, useEffect } from 'react';
import { BackHandler } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';
import { AppScreen, AppSettings, VideoData, DetectedVideoInfo } from '../../types';
import { TranslationService } from '../../services/translation';
import { isCorruptedWebVideoUrl, isValidYouTubeVideoId } from '../../core/mediaUrlUtils';
import { YouTubeService } from '../../services/youtube';

interface UsePlayerNavigationProps {
  activeScreen: AppScreen;
  setActiveScreen: (screen: AppScreen) => void;
  activeScreenRef: React.MutableRefObject<AppScreen>;
  previousScreen: AppScreen;
  setPreviousScreen: (screen: AppScreen) => void;
  settings: AppSettings;
  currentVideo: VideoData;
  currentTime: number;
  currentTimeRef: React.MutableRefObject<number>;
  browserRef: React.RefObject<any>;
  browserCurrentUrl: string;
  browserDetectedVideo: DetectedVideoInfo | null;
  setIsBrowserVideoPlaying: (playing: boolean) => void;
  setTranslationStatus: (status: any) => void;
  setStatus: (status: any) => void;
  setIsPlayerFullscreen: (fullscreen: boolean) => void;
  setIsPlaying: (playing: boolean) => void;
  setHasEverOpenedPlayer: (opened: boolean) => void;
  setSeekTime: (time: number | null) => void;
  setPointA: (a: number | null) => void;
  setPointB: (b: number | null) => void;
  setIsAbActive: (active: boolean) => void;
  setAbBadge: (badge: string | null) => void;
}

export function usePlayerNavigation({
  activeScreen,
  setActiveScreen,
  activeScreenRef,
  previousScreen,
  setPreviousScreen,
  settings,
  currentVideo,
  currentTime,
  currentTimeRef,
  browserRef,
  browserCurrentUrl,
  browserDetectedVideo,
  setIsBrowserVideoPlaying,
  setTranslationStatus,
  setStatus,
  setIsPlayerFullscreen,
  setIsPlaying,
  setHasEverOpenedPlayer,
  setSeekTime,
  setPointA,
  setPointB,
  setIsAbActive,
  setAbBadge,
}: UsePlayerNavigationProps) {
  // ⭐️ 브라우저(웹) → 앱 플레이어 전환 시 제스처 안내를 띄우기 위한 카운터
  const [playerEntryHintNonce, setPlayerEntryHintNonce] = useState<number>(0);
  const notifyPlayerEntryFromBrowser = useCallback(() => {
    setPlayerEntryHintNonce((prev) => prev + 1);
  }, []);

  const handleBackFromPlayer = useCallback(() => {
    setIsPlayerFullscreen(false);
    const target =
      previousScreen && previousScreen !== 'player'
        ? previousScreen
        : currentVideo.isLocalMedia
        ? 'library'
        : 'browser';
    activeScreenRef.current = target;

    // ⭐️ 설정에서 백그라운드 오디오를 꺼둔 경우에만 일시정지
    if (settings.backgroundAudio === false) {
      setIsPlaying(false);
    }

    const curVid = currentVideo.youtubeId || currentVideo.id;
    TranslationService.cancelTranslation(curVid);
    setTranslationStatus({ isTranslating: false, translated: 0, total: 0, percent: 0 });
    setActiveScreen(target);

    // ⭐️ 브라우저(웹)로 돌아갈 때의 오디오 전환 처리
    if (target === 'browser') {
      if (currentVideo.isLocalMedia) {
        // 1. 로컬 미디어는 브라우저와 충돌 방지를 위해 즉시 정지 (사용자 요청: "앱플레이어가 로컬일 때는 로컬을 끊고")
        setIsPlaying(false);
      } else {
        // 2. 비디오 재생 모드(유튜브 등): 브라우저에서 이어서 재생 (Seamless Handoff)
        const vid = currentVideo.youtubeId;
        const rawWebUrl = currentVideo.url;
        const isShorts = Boolean(
          currentVideo.isShorts ||
          (rawWebUrl && YouTubeService.isShortsUrl(rawWebUrl)) ||
          (browserCurrentUrl && YouTubeService.isShortsUrl(browserCurrentUrl))
        );
        const webUrl = rawWebUrl && !isCorruptedWebVideoUrl(rawWebUrl, vid) ? rawWebUrl : undefined;
        const curTime = currentTimeRef.current > 0 ? currentTimeRef.current : currentTime;

        // 앱 플레이어 오디오는 정지 (브라우저와 오디오 겹침 방지)
        setIsPlaying(false);

        const isAlreadyOnVideo = Boolean(
          (vid && (browserDetectedVideo?.videoId === vid || (!vid.startsWith('web-') && browserCurrentUrl.includes(vid)))) ||
          (webUrl && browserCurrentUrl === webUrl)
        );

        if (isAlreadyOnVideo && browserRef.current) {
          if (curTime > 0) {
            browserRef.current.seekTo?.(curTime);
          }
          browserRef.current.play?.();
          setIsBrowserVideoPlaying(true);
        } else if (webUrl || isValidYouTubeVideoId(vid)) {
          const targetUrl = isShorts
            ? `https://m.youtube.com/shorts/${vid}`
            : (webUrl || `https://m.youtube.com/watch?v=${vid}${curTime > 2 ? `&t=${Math.floor(curTime)}` : ''}`);
          browserRef.current?.loadUrl(targetUrl);
          setTimeout(() => {
            try {
              if (curTime > 0) {
                browserRef.current?.seekTo?.(curTime);
              }
              browserRef.current?.play?.();
              setIsBrowserVideoPlaying(true);
            } catch {}
          }, 1200);
        }
      }
    }
  }, [
    previousScreen,
    currentVideo.isLocalMedia,
    currentVideo.youtubeId,
    currentVideo.id,
    currentVideo.url,
    currentVideo.isShorts,
    activeScreenRef,
    settings.backgroundAudio,
    setTranslationStatus,
    setActiveScreen,
    browserDetectedVideo?.videoId,
    browserCurrentUrl,
    browserRef,
    currentTime,
    currentTimeRef,
    setIsPlayerFullscreen,
    setIsPlaying,
    setIsBrowserVideoPlaying,
  ]);

  const handleOpenCurrentVideoInBrowser = useCallback(() => {
    const vid = currentVideo.youtubeId;
    const rawWebUrl = currentVideo.url;
    const webUrl = rawWebUrl && !isCorruptedWebVideoUrl(rawWebUrl, vid) ? rawWebUrl : undefined;
    const isWebVideo = Boolean(vid && vid.startsWith('web-'));
    if (!vid && !webUrl) return;
    if (isWebVideo && !webUrl && browserDetectedVideo?.videoId !== vid) return;
    const isShorts = Boolean(
      currentVideo.isShorts ||
      (rawWebUrl && YouTubeService.isShortsUrl(rawWebUrl)) ||
      (browserCurrentUrl && YouTubeService.isShortsUrl(browserCurrentUrl))
    );
    const curTime = currentTimeRef.current > 0 ? currentTimeRef.current : currentTime;

    setIsPlayerFullscreen(false);
    try {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    } catch {}

    setIsPlaying(false);
    TranslationService.cancelTranslation(vid);

    setPreviousScreen('player');
    activeScreenRef.current = 'browser';
    setActiveScreen('browser');

    // ⭐️ 일반 웹 비디오(web-*) 또는 원본 웹페이지 URL이 있는 경우 브라우저 원본 페이지로 이동
    if (isWebVideo || (webUrl && !isValidYouTubeVideoId(vid))) {
      const isAlreadyOnVideo = Boolean(
        (webUrl && browserCurrentUrl === webUrl) || (vid && browserDetectedVideo?.videoId === vid)
      );
      if (isAlreadyOnVideo && browserRef.current) {
        if (curTime > 0) {
          browserRef.current.seekTo?.(curTime);
        }
        browserRef.current.play?.();
        setIsBrowserVideoPlaying(true);
      } else if (webUrl) {
        browserRef.current?.loadUrl(webUrl);
        setTimeout(() => {
          try {
            if (curTime > 0) {
              browserRef.current?.seekTo?.(curTime);
            }
            browserRef.current?.play?.();
            setIsBrowserVideoPlaying(true);
          } catch {}
        }, 1200);
      }
      return;
    }

    if (!isValidYouTubeVideoId(vid)) return;

    const isAlreadyOnVideo = Boolean(
      browserDetectedVideo?.videoId === vid || browserCurrentUrl.includes(vid)
    );

    if (isAlreadyOnVideo && browserRef.current) {
      if (curTime > 0) {
        browserRef.current.seekTo?.(curTime);
      }
      browserRef.current.play?.();
      setIsBrowserVideoPlaying(true);
    } else {
      const targetUrl = isShorts
        ? `https://m.youtube.com/shorts/${vid}`
        : `https://m.youtube.com/watch?v=${vid}${curTime > 2 ? `&t=${Math.floor(curTime)}` : ''}`;
      browserRef.current?.loadUrl(targetUrl);
      setTimeout(() => {
        try {
          browserRef.current?.play?.();
          setIsBrowserVideoPlaying(true);
        } catch {}
      }, 1200);
    }
  }, [
    currentVideo.youtubeId,
    currentVideo.url,
    currentVideo.isShorts,
    currentTime,
    currentTimeRef,
    setPreviousScreen,
    activeScreenRef,
    setActiveScreen,
    browserDetectedVideo?.videoId,
    browserCurrentUrl,
    browserRef,
    setIsBrowserVideoPlaying,
    setIsPlayerFullscreen,
    setIsPlaying,
  ]);

  // ⭐️ 플레이어 닫기 및 미디어 해제
  const handleClosePlayer = useCallback(() => {
    setIsPlayerFullscreen(false);
    setIsPlaying(false);
    setHasEverOpenedPlayer(false);
    setSeekTime(null);
    setPointA(null);
    setPointB(null);
    setIsAbActive(false);
    setAbBadge(null);

    try {
      browserRef.current?.pause?.();
      setIsBrowserVideoPlaying(false);
    } catch {}

    const closingVid = currentVideo.youtubeId || currentVideo.id;
    TranslationService.cancelTranslation(closingVid);
    setTranslationStatus({ isTranslating: false, translated: 0, total: 0, percent: 0 });

    try {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    } catch {}

    const target =
      previousScreen && previousScreen !== 'player'
        ? previousScreen
        : currentVideo.isLocalMedia
        ? 'library'
        : 'browser';

    activeScreenRef.current = target;
    setActiveScreen(target);
    setStatus({ text: '미디어 재생을 종료했습니다', level: 'info', autoDismissMs: 1500 });
  }, [
    previousScreen,
    currentVideo.isLocalMedia,
    currentVideo.youtubeId,
    currentVideo.id,
    activeScreenRef,
    setActiveScreen,
    setIsPlaying,
    setHasEverOpenedPlayer,
    setSeekTime,
    setPointA,
    setPointB,
    setIsAbActive,
    setAbBadge,
    browserRef,
    setIsBrowserVideoPlaying,
    setTranslationStatus,
    setStatus,
    setIsPlayerFullscreen,
  ]);

  // ⭐️ Android hardware back button support
  useEffect(() => {
    const onBackPress = () => {
      if (activeScreen === 'player') {
        handleBackFromPlayer();
        return true;
      }
      return false;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => sub.remove();
  }, [activeScreen, handleBackFromPlayer]);

  return {
    handleBackFromPlayer,
    handleOpenCurrentVideoInBrowser,
    handleClosePlayer,
    playerEntryHintNonce,
    notifyPlayerEntryFromBrowser,
  };
}
