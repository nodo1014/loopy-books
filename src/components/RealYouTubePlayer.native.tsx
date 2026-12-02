/* eslint-disable react-hooks/refs, react-hooks/set-state-in-effect */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, Image, AppState, AppStateStatus } from 'react-native';
import { WebView } from 'react-native-webview';
import { YouTubePlayerProps } from './RealYouTubePlayer.web';
import { AudioOnlyStageOverlay } from './player/AudioOnlyStageOverlay';
import {
  INJECTED_HIDE_SPINNER_JS,
  generatePlayerEmbedHtml,
  createLoadVideoScript,
  createForceAudioScript,
  createStopAudioLeakScript,
  createTogglePipScript,
  createEnterPipScript,
  createSetPlaybackRateScript,
  createSetVolumeScript,
  createPlayPauseScript,
  createSeekScript,
  createApplyReadyStateScript,
  createResumeIfPausedScript
} from '../injectedScripts/youtubePlayerScripts';

export const RealYouTubePlayer: React.FC<YouTubePlayerProps> = ({
  videoId,
  isPlaying,
  speed,
  seekTime,
  initialTime = 0,
  volume = 1.0,
  poster,
  squareCrop = true,
  audioOnly = false,
  isShorts = false,
  isFullscreen = false,
  cropToFrame = false,
  onAspectRatioDetected,
  onTimeUpdate,
  onDurationChange,
  onStateChange,
  onTogglePlay,
  pipTrigger,
  onPipModeChange,
  forceOriginalAudio = true,
  preferredAudioLanguage = 'original',
  audioLanguageOrder,
  originalLanguage,
  backgroundAudio = true,
  audioSpec,
  onError,
  style
}) => {
  const webViewRef = useRef<WebView>(null);
  const [isActuallyPlaying, setIsActuallyPlaying] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [hasEnded, setHasEnded] = useState(false);
  const [isShortsDetected, setIsShortsDetected] = useState(Boolean(isShorts));

  const initialVideoIdRef = useRef(videoId);
  const initialVideoId = initialVideoIdRef.current;
  // ⭐️ WebView source(HTML)는 최초 1회만 고정합니다.
  //    isPlaying 이 바뀔 때마다 source 가 바뀌면 WebView 가 리로드되어
  //    (1) 재생이 끊기고 (2) 이전 initialVideoId 로 되돌아가는 문제가 생깁니다.
  const initialIsPlayingRef = useRef(isPlaying);
  // ⭐️ HTML source 를 만드는 값은 최초 마운트 시점으로 고정합니다.
  //    (이후 값 변경은 injectJavaScript 로만 반영 → WebView 리로드 방지)
  const initialForceOriginalAudioRef = useRef(forceOriginalAudio);
  const initialPreferredAudioLanguageRef = useRef(preferredAudioLanguage);
  const initialAudioLanguageOrderRef = useRef(audioLanguageOrder);
  const initialOriginalLanguageRef = useRef(originalLanguage);
  const currentLoadedVideoIdRef = useRef<string>(videoId);

  const isReadyRef = useRef(false);
  const isPlayingRef = useRef(isPlaying);
  const isActuallyPlayingRef = useRef(isActuallyPlaying);
  const speedRef = useRef(speed);
  const volumeRef = useRef(volume);
  const initialTimeRef = useRef(initialTime);
  const pendingSeekRef = useRef<number | null>(null);
  const seekTargetRef = useRef<number | null>(null);
  const seekTimestampRef = useRef<number>(0);

  initialTimeRef.current = initialTime;
  isPlayingRef.current = isPlaying;
  isActuallyPlayingRef.current = isActuallyPlaying;
  speedRef.current = speed;
  volumeRef.current = volume;

  useEffect(() => {
    if (isShorts !== undefined) {
      setIsShortsDetected(isShorts);
    }
  }, [isShorts]);

  useEffect(() => {
    if (isActuallyPlaying) {
      setHasStarted(true);
      setHasEnded(false);
    }
  }, [isActuallyPlaying]);

  // ⭐️ 신규 영상 선택 시: WebView 리마운트 없이 YouTube Iframe API(loadVideoById)로 즉각 교체
  // 이전 영상 백그라운드 오디오 즉시 차단 및 0.2초 초고속 전환
  useEffect(() => {
    if (videoId === currentLoadedVideoIdRef.current) {
      // ⭐️ 동일한 영상인 경우에도 신규 initialTime 또는 seekTime이 전달되었으면 해당 시점으로 즉시 이동
      const targetSec = initialTime > 0 ? initialTime : (seekTime !== null ? seekTime : null);
      if (targetSec !== null) {
        pendingSeekRef.current = targetSec;
        seekTargetRef.current = targetSec;
        seekTimestampRef.current = Date.now();
        webViewRef.current?.injectJavaScript(createSeekScript(targetSec, isPlayingRef.current));
      }
      return;
    }
    currentLoadedVideoIdRef.current = videoId;

    setIsActuallyPlaying(false);
    setHasStarted(false);
    setHasEnded(false);
    pendingSeekRef.current = null;
    seekTargetRef.current = null;
    setIsShortsDetected(Boolean(isShorts));

    const startSec = initialTime > 0 ? initialTime : (seekTime !== null ? seekTime : 0);
    // ⭐️ effect 실행 시점의 최신 재생 의도를 사용합니다.
    //    (setIsPlaying(false) → true 가 한 렌더로 배치되면서 false 가 캡처되는 것 방지)
    const shouldPlay = isPlayingRef.current;

    // ⭐️ 페이지 내부(__loopyLoadVideo)가 player ready 여부를 직접 판단해
    //    즉시 로드하거나 onReady 로 예약합니다. RN 의 isReadyRef 타이밍에 의존하지 않습니다.
    webViewRef.current?.injectJavaScript(
      createLoadVideoScript(videoId, startSec, shouldPlay, originalLanguage)
    );
  }, [videoId, initialTime, seekTime, isPlaying, isShorts, originalLanguage]);

  // ⭐️ 원본 오디오 언어/설정 변경 시 실시간 오디오 트랙 전환 동기화
  //    (HTML source 를 다시 만들지 않아 WebView 리로드/재생 끊김이 없습니다)
  useEffect(() => {
    webViewRef.current?.injectJavaScript(
      createForceAudioScript(originalLanguage, forceOriginalAudio, preferredAudioLanguage, audioLanguageOrder)
    );
  }, [originalLanguage, forceOriginalAudio, preferredAudioLanguage, audioLanguageOrder]);

  // ⭐️ 컴포넌트 언마운트 시 백그라운드 오디오 누수 원천 차단
  useEffect(() => {
    const webView = webViewRef.current;
    return () => {
      try {
        webView?.injectJavaScript(createStopAudioLeakScript());
      } catch {}
    };
  }, []);

  // ⭐️ 수동 PiP 트리거 (버튼 탭 시)
  useEffect(() => {
    if (pipTrigger && pipTrigger > 0) {
      webViewRef.current?.injectJavaScript(createTogglePipScript());
    }
  }, [pipTrigger]);

  // ⭐️ 백그라운드 전환 시 (앱 밖으로 나가거나 홈 스와이프 시) PiP 자동 진입 또는 백그라운드 오디오 차단
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      const isCurrentlyPlaying = isPlayingRef.current || isActuallyPlaying;
      // ⭐️ 'inactive'는 제어센터/알림/방향 전환 등에서도 발생하므로, 실제 앱 이탈('background')에서만 분기
      if (nextState === 'background' && isCurrentlyPlaying) {
        if (!backgroundAudio) {
          webViewRef.current?.injectJavaScript(
            `document.querySelectorAll('video').forEach(function(v){ v.pause(); }); true;`
          );
        } else if (!audioOnly) {
          webViewRef.current?.injectJavaScript(createEnterPipScript());
        }
      }
    });
    return () => subscription.remove();
  }, [isActuallyPlaying, isPlaying, backgroundAudio, audioOnly]);

  const posterUri = poster || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  const activeIsShorts = Boolean(isShorts || isShortsDetected);

  // ⭐️ 영상 종횡비별 모드 (가로영상 vs 세로영상):
  // 1) 세로영상 (쇼츠/릴스):
  //    - 원본/크롭 공통: 컨테이너(가로 100% 또는 세로 100%) 비율에 맞춰 왜곡 확대 없이 100% 원본 비율 표시
  // 2) 가로영상:
  //    - 세로모드 스마트핏 크롭 모드: 4:3 비율로 최적화 센터 크롭 (width = 133.33%, left = -16.67%)
  //    - 원본 비율 모드 / 가로 전체화면: 100% 원본 비율 그대로 표시
  const zoomStyle = cropToFrame && activeIsShorts
    ? {
        width: '142.22%' as const,
        height: '142.22%' as const,
        top: '-21.11%' as const,
        left: '-21.11%' as const
      }
    : cropToFrame
    ? {
        width: '133.33%' as const,
        height: '100%' as const,
        top: 0 as const,
        left: '-16.67%' as const
      }
    : activeIsShorts
    ? {
        width: '100%' as const,
        height: '100%' as const,
        top: 0 as const,
        left: 0 as const
      }
    : (squareCrop && !isFullscreen
        ? {
            width: '133.33%' as const,
            height: '100%' as const,
            top: 0 as const,
            left: '-16.67%' as const
          }
        : {
            width: '100%' as const,
            height: '100%' as const,
            top: 0 as const,
            left: 0 as const
          });

  // ⚠️ source(HTML)는 최초 1회만 생성해야 WebView 가 리로드되지 않습니다.
  //    (deps 에 isPlaying/originalLanguage 를 넣으면 재생/설정 변경 때마다 WebView 가 리로드됨)
  const [embedHtml] = useState(() =>
    generatePlayerEmbedHtml({
      initialVideoId,
      // ⭐️ 최초 마운트 시점의 값으로 고정 (이후 재생/일시정지/오디오 설정은 injectJavaScript 로 제어)
      isPlaying: initialIsPlayingRef.current,
      initialTime,
      forceOriginalAudio: initialForceOriginalAudioRef.current,
      preferredAudioLanguage: initialPreferredAudioLanguageRef.current,
      audioLanguageOrder: initialAudioLanguageOrderRef.current,
      originalLanguage: initialOriginalLanguageRef.current
    })
  );

  const source = useMemo(
    () => ({ html: embedHtml, baseUrl: 'https://www.youtube-nocookie.com' }),
    [embedHtml]
  );

  // ⭐️ iOS WebView 자동재생이 첫 시도에서 막히는 경우를 대비한 재생 킥.
  //    (사용자가 일시정지하면 isPlaying=false 가 되어 타이머가 즉시 해제됩니다)
  useEffect(() => {
    if (!isPlaying) return;
    const kick = () => {
      if (!isActuallyPlayingRef.current) {
        webViewRef.current?.injectJavaScript(createPlayPauseScript(true));
      }
    };
    const timers = [600, 1500, 3000].map((ms) => setTimeout(kick, ms));
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
    };
  }, [isPlaying, videoId]);

  // Speed
  useEffect(() => {
    if (!isReadyRef.current) return;
    webViewRef.current?.injectJavaScript(createSetPlaybackRateScript(speed));
  }, [speed]);

  // Volume
  useEffect(() => {
    if (!isReadyRef.current) return;
    webViewRef.current?.injectJavaScript(createSetVolumeScript(volume));
  }, [volume]);

  // Play / Pause
  useEffect(() => {
    // ⭐️ 영상 교체 중에는 이전 영상 재생(playVideo) 방지
    if (videoId !== currentLoadedVideoIdRef.current && isPlaying) {
      return;
    }
    if (isPlaying) {
      setHasEnded(false);
    }
    webViewRef.current?.injectJavaScript(createPlayPauseScript(isPlaying));
  }, [isPlaying, videoId]);

  // Seek
  useEffect(() => {
    if (seekTime === null) return;

    pendingSeekRef.current = seekTime;
    if (!isReadyRef.current) return;

    seekTargetRef.current = seekTime;
    seekTimestampRef.current = Date.now();

    // ⭐️ If currently playing, seekTo moves the playhead seamlessly without
    // flashing YouTube's center play/pause bezel icon.
    // allowSeekAhead is ALWAYS true as recommended in DOCS/youtube_iframe.md.
    webViewRef.current?.injectJavaScript(createSeekScript(seekTime, isPlayingRef.current));
  }, [seekTime]);

  // ⭐️ iOS 자동재생이 막힌 경우에도 영상 터치 한 번으로 확실하게 재생
  const handleTouchPlayToggle = () => {
    if (isActuallyPlaying) {
      onTogglePlay?.();
      return;
    }
    webViewRef.current?.injectJavaScript(createPlayPauseScript(true));
    // 앱 상태가 paused 로 남아 있으면 playing 으로 동기화
    if (!isPlayingRef.current) {
      onTogglePlay?.();
    }
  };

  const applyReadyState = (duration: number) => {
    isReadyRef.current = true;

    if (onDurationChange && duration > 0) {
      onDurationChange(duration);
    }

    const pendingSeek = pendingSeekRef.current;
    const target = pendingSeek !== null
      ? pendingSeek
      : (initialTimeRef.current > 0 ? initialTimeRef.current : null);

    if (target !== null) {
      seekTargetRef.current = target;
      seekTimestampRef.current = Date.now();
    }

    const volumePercent = Math.round(volumeRef.current * 100);
    webViewRef.current?.injectJavaScript(
      createApplyReadyStateScript({
        isPlaying: isPlayingRef.current,
        speed: speedRef.current,
        volumePercent,
        target
      })
    );

    pendingSeekRef.current = null;
  };

  const RNWebView = WebView as any;

  return (
    <View style={[styles.container, style]}>
      <RNWebView
        ref={webViewRef}
        pointerEvents="none"
        originWhitelist={['*']}
        source={source}
        allowsInlineMediaPlayback={true}
        allowsPictureInPictureMediaPlayback={true}
        mediaPlaybackRequiresUserAction={false}
        hideKeyboardAccessoryView={true}
        keyboardDisplayRequiresUserAction={true}
        javaScriptEnabled={true}
        domStorageEnabled={true}
        injectedJavaScriptBeforeContentLoadedForMainFrameOnly={false}
        injectedJavaScriptForMainFrameOnly={false}
        injectedJavaScriptBeforeContentLoaded={INJECTED_HIDE_SPINNER_JS}
        injectedJavaScript={INJECTED_HIDE_SPINNER_JS}
        onShouldStartLoadWithRequest={(request: any) => {
          const url = (request?.url || '').toLowerCase();
          if (
            url.startsWith('vnd.youtube:') ||
            url.startsWith('youtube:') ||
            url.startsWith('intent:') ||
            url.startsWith('itms-apps:') ||
            url.startsWith('market:')
          ) {
            return false;
          }
          return true;
        }}
        style={[styles.webView, zoomStyle]}
        onMessage={(event: any) => {
          try {
            const data = JSON.parse(event.nativeEvent.data);

            if (data.type === 'error') {
              // ⭐️ YouTube error codes (100: not found/deleted, 101/150: embed restricted, 2: invalid parameter)
              console.warn('[RealYouTubePlayer] YouTube error code:', data.code);
              onError?.(Number(data.code));
            } else if (data.type === 'pipMode') {
              onPipModeChange?.(Boolean(data.isPip), { isPaused: Boolean(data.isPaused) });
            } else if (data.type === 'videoDimensions') {
              if (
                typeof data.width === 'number' &&
                Number.isFinite(data.width) &&
                data.width > 0 &&
                typeof data.height === 'number' &&
                Number.isFinite(data.height) &&
                data.height > 0
              ) {
                const detectedShorts = data.height > data.width;
                setIsShortsDetected(detectedShorts);
                onAspectRatioDetected?.(data.width, data.height);
              }
            } else if (data.type === 'time') {
              if (seekTargetRef.current !== null) {
                const elapsed = Date.now() - seekTimestampRef.current;
                if (elapsed < 180) return;
                if (Math.abs(data.currentTime - seekTargetRef.current) < 0.35 || elapsed > 700) {
                  seekTargetRef.current = null;
                } else {
                  return;
                }
              }
              onTimeUpdate(data.currentTime);
            } else if (data.type === 'ready') {
              applyReadyState(Number(data.duration) || 0);
            } else if (data.type === 'state') {
              if (data.state === 'playing') {
                setIsActuallyPlaying(true);
                setHasEnded(false);
              } else if (data.state === 'paused') {
                // 문장 반복 seek 중 일시정지 상태가 순간 노출되어 깜빡이는 현상 방지
                if (seekTargetRef.current === null && !isPlayingRef.current) {
                  setIsActuallyPlaying(false);
                } else if (isPlayingRef.current) {
                  // The app wants playback but YouTube paused itself (seek/stall on a
                  // loop). Resume immediately so the center pause bezel & YouTube's
                  // pause overlay never stay on screen.
                  webViewRef.current?.injectJavaScript(createResumeIfPausedScript());
                }
              } else if (data.state === 'ended') {
                setHasEnded(true);
                setIsActuallyPlaying(false);
              }
              if (onStateChange) {
                onStateChange(data.state);
              }
            }
          } catch {}
        }}
      />

      {/* Initial/ended crisp poster (no blur) */}
      {(!hasStarted || hasEnded) && !audioOnly && (
        <View style={styles.pausedCover} pointerEvents="none">
          <Image
            source={{ uri: posterUri }}
            style={styles.pausedPoster}
            resizeMode="cover"
          />
          {/* ☕️ 세피아 감성 필터 오버레이 */}
          <View style={styles.posterSepiaOverlay} pointerEvents="none" />
        </View>
      )}

      {/* Audio-Only Mode Overlay (keeps YouTube WebView active without showing video) */}
      {audioOnly && (
        <AudioOnlyStageOverlay audioSpec={audioSpec} isFullscreen={isFullscreen} />
      )}

      {/* Tap Video Overlay for Native: Tapping video toggles Play/Pause */}
      {onTogglePlay && (
        <TouchableOpacity
          style={styles.touchOverlay}
          activeOpacity={1}
          onPress={handleTouchPlayToggle}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
    overflow: 'hidden',
    position: 'relative'
  },
  webView: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
    backgroundColor: '#000000'
  },
  pausedFrameOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 6
  },
  pausedTopMask: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '18%',
    backgroundColor: 'rgba(0, 0, 0, 0.94)'
  },
  pausedBottomMask: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '24%',
    backgroundColor: 'rgba(0, 0, 0, 0.94)'
  },
  pausedCenterButton: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: 84,
    height: 84,
    marginLeft: -42,
    marginTop: -42,
    borderRadius: 42,
    backgroundColor: 'rgba(0, 0, 0, 0.82)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  pausedCover: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#000000',
    overflow: 'hidden',
    zIndex: 5
  },
  pausedPoster: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 1
  },
  posterSepiaOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(125, 78, 30, 0.32)',
  },
  pausedDim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.15)'
  },
  touchOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'transparent',
    zIndex: 10
  }
});
