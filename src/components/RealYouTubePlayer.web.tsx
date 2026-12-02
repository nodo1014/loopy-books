import React, { useRef, useEffect, useState, useId } from 'react';
import { View, StyleSheet, TouchableOpacity, Image, Platform } from 'react-native';
import { AudioSpecInfo, PreferredAudioLanguage, AudioLanguageCode } from '../types';
import { AudioOnlyStageOverlay } from './player/AudioOnlyStageOverlay';

export interface YouTubePlayerProps {
  videoId: string;
  isPlaying: boolean;
  speed: number;
  seekTime: number | null;
  initialTime?: number;
  volume?: number;
  poster?: string;
  squareCrop?: boolean;
  audioOnly?: boolean;
  isShorts?: boolean;
  isFullscreen?: boolean;
  cropToFrame?: boolean;
  onAspectRatioDetected?: (width: number, height: number) => void;
  onTimeUpdate: (currentTime: number) => void;
  onDurationChange?: (duration: number) => void;
  onStateChange?: (state: 'playing' | 'paused' | 'ended') => void;
  onTogglePlay?: () => void;
  pipTrigger?: number;
  onPipModeChange?: (isPip: boolean, meta?: { isPaused?: boolean }) => void;
  forceOriginalAudio?: boolean;   // ⭐️ 원본 오디오 우선 (자동 더빙 회피)
  preferredAudioLanguage?: PreferredAudioLanguage; // ⭐️ 선호 오디오 언어 ('original' | 'en' | 'ja' | 'ko')
  audioLanguageOrder?: AudioLanguageCode[]; // ⭐️ 선호 오디오 언어 우선순위 순서 목록
  originalLanguage?: string;      // ⭐️ 영상 원본 언어 코드 (예: 'en', 'ko', 'ja')
  title?: string;                 // ⭐️ 영상 제목 (한국어 콘텐츠 및 언어 식별용)
  channel?: string;               // ⭐️ 채널명
  localUri?: string;              // ⭐️ 로컬 미디어(영상/음원) 파일 경로 (file://...)
  streamUrl?: string;             // ⭐️ 직접 스트림 주소 (HLS, MP4 등)
  pageUrl?: string;               // ⭐️ 원본 웹페이지 주소 (Referer 주입용)
  mediaType?: 'video' | 'audio';  // ⭐️ 미디어 종류
  onError?: (errorCode?: number) => void; // ⭐️ 재생 불가 / 오류 이벤트
  backgroundAudio?: boolean;      // ⭐️ 백그라운드 오디오 재생 유지
  audioSpec?: AudioSpecInfo;      // ⭐️ 오디오 코덱 / 음질 스펙 (Bitrate, SampleRate, Channels)
  style?: any;
}

// Global script loader for YouTube IFrame API
let isApiLoading = false;
const readyCallbacks: (() => void)[] = [];

function loadYouTubeApi(onReady: () => void) {
  if (typeof window === 'undefined') return;

  if ((window as any).YT && (window as any).YT.Player) {
    onReady();
    return;
  }

  readyCallbacks.push(onReady);

  if (!isApiLoading) {
    isApiLoading = true;
    const existing = document.getElementById('yt-iframe-api');
    if (!existing) {
      const tag = document.createElement('script');
      tag.id = 'yt-iframe-api';
      tag.src = 'https://www.youtube.com/iframe_api';
      const firstScriptTag = document.getElementsByTagName('script')[0];
      if (firstScriptTag && firstScriptTag.parentNode) {
        firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
      } else {
        document.head.appendChild(tag);
      }
    }

    const prevReady = (window as any).onYouTubeIframeAPIReady;
    (window as any).onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') prevReady();
      while (readyCallbacks.length > 0) {
        const cb = readyCallbacks.shift();
        if (cb) cb();
      }
    };
  }
}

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
  originalLanguage,
  audioSpec,
  style
}) => {
  const uniqueId = useId();
  const containerId = `yt-player-${uniqueId.replace(/:/g, '')}`;
  const containerIdRef = useRef(containerId);
  const playerRef = useRef<any>(null);
  const isReadyRef = useRef<boolean>(false);
  const currentLoadedVideoIdRef = useRef<string>(videoId);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const [prevVideoId, setPrevVideoId] = useState<string>(videoId);
  const [, setIsActuallyPlaying] = useState<boolean>(false);
  const [hasStarted, setHasStarted] = useState<boolean>(false);
  const [hasEnded, setHasEnded] = useState<boolean>(false);
  const [isShortsDetected, setIsShortsDetected] = useState<boolean>(Boolean(isShorts));

  if (videoId !== prevVideoId) {
    setPrevVideoId(videoId);
    setIsActuallyPlaying(false);
    setHasStarted(false);
    setHasEnded(false);
    if (isShorts !== undefined) {
      setIsShortsDetected(isShorts);
    }
  }

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  const activeIsShorts = Boolean(isShorts !== undefined ? isShorts : isShortsDetected);

  const posterUri = poster || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  // ⭐️ 영상 종횡비별 모드 (가로영상 vs 세로영상):
  // 1) 세로영상 (쇼츠/릴스):
  //    - 원본/크롭 공통: 컨테이너(가로 100% 또는 세로 100%) 비율에 맞춰 왜곡 확대 없이 100% 원본 비율 표시
  // 2) 가로영상:
  //    - 세로모드 스마트핏 크롭 모드: 4:3 비율 센터 크롭
  //    - 원본 비율 모드 / 가로 전체화면: 고유 와이드 원본 비율 표시
  const iframeStyle = cropToFrame && activeIsShorts
    ? {
        width: '142.22%',
        height: '142.22%',
        top: '-21.11%',
        left: '-21.11%'
      }
    : cropToFrame
    ? {
        width: '133.33%',
        height: '100%',
        top: '0%',
        left: '-16.67%'
      }
    : activeIsShorts
    ? {
        width: '100%',
        height: '100%',
        top: '0%',
        left: '0%'
      }
    : (squareCrop && !isFullscreen
        ? {
            width: '133.33%',
            height: '100%',
            top: '0%',
            left: '-16.67%'
          }
        : {
            width: '100%',
            height: '100%',
            top: '0%',
            left: '0%'
          });

  const onTimeUpdateRef = useRef(onTimeUpdate);
  const onDurationChangeRef = useRef(onDurationChange);
  const onStateChangeRef = useRef(onStateChange);

  useEffect(() => {
    onTimeUpdateRef.current = onTimeUpdate;
    onDurationChangeRef.current = onDurationChange;
    onStateChangeRef.current = onStateChange;
  }, [onTimeUpdate, onDurationChange, onStateChange]);

  const isSeekingRef = useRef<boolean>(false);
  const seekTargetRef = useRef<number>(0);
  const seekTimestampRef = useRef<number>(0);

  // Initialize YouTube Player
  useEffect(() => {
    if (playerRef.current) {
      try {
        playerRef.current.pauseVideo?.();
        playerRef.current.mute?.();
      } catch {}
    }
    currentLoadedVideoIdRef.current = videoId;
    let ticker: any = null;
    let captionTimers: any[] = [];
    let lastCaptionDisableAt = 0;

    const disableCaptions = () => {
      const player = playerRef.current;
      if (!player) return;

      const now = Date.now();
      if (now - lastCaptionDisableAt < 250) return;
      lastCaptionDisableAt = now;

      // The embedded player follows the viewer's YouTube CC preference, so
      // cc_load_policy=0 alone is not sufficient. Remove the captions module
      // and both legacy/current track options, then reapply after load/play.
      try { player.unloadModule('captions'); } catch {}
      try { player.setOption('captions', 'track', {}); } catch {}
      try { player.setOption('cc', 'track', {}); } catch {}
    };

    const forceOriginalAudioTrack = () => {
      try {
        const player = playerRef.current;
        if (!player || typeof player.getAvailableAudioTracks !== 'function') return;
        const tracks = player.getAvailableAudioTracks();
        if (!tracks || !tracks.length || tracks.length <= 1) return;

        const current = typeof player.getAudioTrack === 'function' ? player.getAudioTrack() : null;
        const targetLang = ((originalLanguage || '') + '').toLowerCase().split(/[-_]/)[0];
        let bestTrack: any = null;
        let bestScore = -999999;

        for (let i = 0; i < tracks.length; i++) {
          const t = tracks[i];
          const info = typeof t.getLanguageInfo === 'function' ? t.getLanguageInfo() : t;
          const name = ((info.name || t.name || t.displayName || '') + '').toLowerCase();
          const id = ((info.id || t.id || '') + '').toLowerCase();
          const lang = ((info.languageCode || t.languageCode || t.language || '') + '').toLowerCase();
          const kind = ((info.kind || t.kind || '') + '').toLowerCase();

          let isDubbed = kind === 'dubbed' || name.includes('더빙') || name.includes('dub') || name.includes('translated') || name.includes('번역') || id.includes('dub');
          if (isDubbed) continue;

          let score = 0;
          const isOriginalMarked = name.includes('original') || name.includes('원음') || name.includes('원본') || id.includes('original') || id.includes('orig') || kind === 'original';
          if (isOriginalMarked) score += 800;

          let normalizedLang = lang.split(/[-_]/)[0];
          if (!normalizedLang) {
            const match = id.match(/^([a-z]{2,3})(?:[._-]|$)/);
            if (match) normalizedLang = match[1];
          }

          if (targetLang && normalizedLang) {
            if (normalizedLang === targetLang) {
              score += 400;
            } else if (!isOriginalMarked) {
              score -= 300;
            }
          }

          if (t.isDefault && (!targetLang || !normalizedLang || normalizedLang === targetLang)) {
            score += 30;
          }

          if (score > bestScore) {
            bestScore = score;
            bestTrack = t;
          }
        }

        if (bestTrack && typeof player.setAudioTrack === 'function' && bestTrack !== current) {
          player.setAudioTrack(bestTrack);
        }
      } catch {}
    };

    loadYouTubeApi(() => {
      if (!containerIdRef.current) return;
      const YT = (window as any).YT;
      if (!YT || !YT.Player) return;

      try {
        if (playerRef.current && typeof playerRef.current.destroy === 'function') {
          playerRef.current.destroy();
        }
      } catch {}

      playerRef.current = new YT.Player(containerIdRef.current, {
        videoId: videoId,
        playerVars: {
          hl: (originalLanguage || 'ko').toLowerCase().split(/[-_]/)[0],
          autoplay: isPlayingRef.current ? 1 : 0,
          controls: 0,          // ⭐️ 유튜브 자체 컨트롤 바 및 진행바 비표시 (사용자 요청)
          cc_load_policy: 0,    // ⭐️ 유튜브 자체 자막(CC) 비표시 (앱 자체 자막 사용)
          iv_load_policy: 3,    // ⭐️ 동영상 더보기 / 주석 비표시 (사용자 요청)
          modestbranding: 1,    // ⭐️ 유튜브 로고 최소화
          rel: 0,               // 관련 동영상 비표시
          fs: 0,                // 전체화면 버튼 비표시
          disablekb: 1,         // 키보드 조작 오버레이 비표시
          playsinline: 1,       // 인라인 재생
          origin: typeof window !== 'undefined' ? window.location.origin : undefined
        },
        events: {
          onReady: (event: any) => {
            isReadyRef.current = true;

            // ⭐️ 유튜브 내부 자막 모듈 완전 언로드 (자막 중복 방지)
            disableCaptions();
            captionTimers.push(
              setTimeout(disableCaptions, 400),
              setTimeout(disableCaptions, 1200),
              setTimeout(disableCaptions, 2500)
            );

            // ⭐️ 원본 오디오 강제 선택
            forceOriginalAudioTrack();
            setTimeout(forceOriginalAudioTrack, 500);
            setTimeout(forceOriginalAudioTrack, 1500);

            // 초기 시작 위치 설정 (지정된 문장 시작 지점으로 이동)
            const startTime = initialTime > 0 ? initialTime : (seekTime !== null ? seekTime : 0);
            if (startTime > 0) {
              event.target.seekTo(startTime, true);
            }

            event.target.setPlaybackRate(speed);

            if (isPlayingRef.current) {
              event.target.playVideo();
            } else {
              event.target.pauseVideo();
            }

            if (onDurationChangeRef.current) {
              const dur = event.target.getDuration();
              if (typeof dur === 'number' && dur > 0) {
                onDurationChangeRef.current(dur);
              }
            }
          },
          onApiChange: () => {
            disableCaptions();
          },
          onStateChange: (event: any) => {
            const YT = (window as any).YT;
            if (!YT) return;

            disableCaptions();

            if (event.data === YT.PlayerState.PLAYING) {
              if (!isPlayingRef.current) {
                try { playerRef.current?.pauseVideo(); } catch {}
                setIsActuallyPlaying(false);
                clearInterval(ticker);
                return;
              }
              setIsActuallyPlaying(true);
              setHasStarted(true);
              setHasEnded(false);
              if (onStateChangeRef.current) onStateChangeRef.current('playing');
              clearInterval(ticker);
              ticker = setInterval(() => {
                if (playerRef.current && typeof playerRef.current.getCurrentTime === 'function') {
                  try {
                    const cur = playerRef.current.getCurrentTime();
                    if (typeof cur === 'number' && !isNaN(cur)) {
                      // ⭐️ Seek 중에는 구형 시간 및 버퍼링 잔상 노출 방지
                      if (isSeekingRef.current) {
                        const elapsed = Date.now() - seekTimestampRef.current;
                        if (elapsed < 180) {
                          return;
                        }
                        if (Math.abs(cur - seekTargetRef.current) < 0.35 || elapsed > 700) {
                          isSeekingRef.current = false;
                        } else {
                          return;
                        }
                      }
                      onTimeUpdateRef.current(cur);
                    }
                  } catch {}
                }
              }, 160);
            } else if (event.data === YT.PlayerState.PAUSED) {
              if (!isSeekingRef.current && !isPlayingRef.current) {
                setIsActuallyPlaying(false);
              }
              if (onStateChangeRef.current) onStateChangeRef.current('paused');
              clearInterval(ticker);
            } else if (event.data === YT.PlayerState.ENDED) {
              setIsActuallyPlaying(false);
              setHasEnded(true);
              if (onStateChangeRef.current) onStateChangeRef.current('ended');
              clearInterval(ticker);
            }
          }
        }
      });
    });

    return () => {
      clearInterval(ticker);
      captionTimers.forEach(clearTimeout);
      captionTimers = [];
      if (playerRef.current && typeof playerRef.current.destroy === 'function') {
        try {
          playerRef.current.destroy();
        } catch {}
      }
      isReadyRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  // Sync isPlaying
  useEffect(() => {
    if (!playerRef.current || !isReadyRef.current) return;
    if (videoId !== currentLoadedVideoIdRef.current && isPlaying) return;
    try {
      if (isPlaying) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setHasEnded(false);
        playerRef.current.playVideo();
      } else {
        playerRef.current.pauseVideo();
      }
    } catch {}
  }, [isPlaying, videoId]);

  // Sync seekTime
  useEffect(() => {
    if (seekTime === null || !playerRef.current || !isReadyRef.current) return;
    try {
      isSeekingRef.current = true;
      seekTargetRef.current = seekTime;
      seekTimestampRef.current = Date.now();
      playerRef.current.seekTo(seekTime, true);
      if (isPlayingRef.current) {
        try { playerRef.current.playVideo(); } catch {}
      } else {
        try { playerRef.current.pauseVideo(); } catch {}
      }
    } catch {}
  }, [seekTime]);

  // Sync speed
  useEffect(() => {
    if (!playerRef.current || !isReadyRef.current) return;
    try {
      playerRef.current.setPlaybackRate(speed);
    } catch {}
  }, [speed]);

  // Sync volume
  useEffect(() => {
    if (!playerRef.current || !isReadyRef.current) return;
    try {
      playerRef.current.setVolume(Math.round(volume * 100));
    } catch {}
  }, [volume]);

  return (
    <View style={[styles.container, style]}>
      {/* 
        height: 115% with overflow: hidden clips out YouTube's bottom overlay:
        - Share button (bottom-left)
        - "동영상 더보기" card (bottom-right)
        - YouTube logo (bottom-right)
        pointerEvents: 'none' prevents hover cards and rogue clicks.
      */}
      <div
        id={containerId}
        style={{
          ...iframeStyle,
          position: 'absolute',
          pointerEvents: 'none',
          backgroundColor: '#000000'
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

      {/* Audio-Only Mode Overlay (keeps YouTube iframe active without showing video) */}
      {audioOnly && (
        <AudioOnlyStageOverlay audioSpec={audioSpec} isFullscreen={isFullscreen} />
      )}

      {/* Tap Video Overlay: Tapping anywhere on the video cleanly toggles Play/Pause */}
      {onTogglePlay && (
        <TouchableOpacity
          style={styles.touchOverlay}
          activeOpacity={1}
          onPress={onTogglePlay}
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
    opacity: 1,
    ...Platform.select({
      web: {
        filter: 'sepia(0.65) contrast(0.95)',
      },
    }),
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
