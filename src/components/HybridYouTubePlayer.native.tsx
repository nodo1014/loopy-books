/* eslint-disable react-hooks/refs, react-hooks/set-state-in-effect */
import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { View, StyleSheet, TouchableOpacity, Image, AppState, AppStateStatus, Alert, Animated } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RealYouTubePlayer } from './RealYouTubePlayer.native';
import { YouTubePlayerProps } from './RealYouTubePlayer.web';
import { YouTubeService } from '../services/youtube';
import { PlayerAudioSpecBadge } from './player/PlayerAudioSpecBadge';
import { AudioOnlyStageOverlay } from './player/AudioOnlyStageOverlay';
import { ACCENT_COLORS } from '../theme/tokens';

// Safe runtime detection for expo-video
let ExpoVideo: any = null;
let isExpoVideoSupported = false;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ExpoVideo = require('expo-video');
  if (ExpoVideo && typeof ExpoVideo.useVideoPlayer === 'function' && ExpoVideo.VideoView) {
    isExpoVideoSupported = true;
  }
} catch {
  isExpoVideoSupported = false;
}

/**
 * Native stream player driven by expo-video (AVPlayer on iOS).
 * Delivers ~10ms seek latency and 0% YouTube chrome overlay.
 */
interface NativeStreamPlayerProps extends YouTubePlayerProps {
  streamUrl: string;
  onErrorFallback: () => void;
}

const NativeStreamPlayer: React.FC<NativeStreamPlayerProps> = ({
  videoId,
  streamUrl,
  pageUrl,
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
  onTimeUpdate,
  onDurationChange,
  onStateChange,
  onTogglePlay,
  pipTrigger,
  onErrorFallback,
  onAspectRatioDetected,
  onPipModeChange,
  forceOriginalAudio = true,
  preferredAudioLanguage = 'original',
  audioLanguageOrder,
  originalLanguage,
  title,
  channel,
  localUri,
  mediaType,
  onError,
  backgroundAudio = true,
  audioSpec,
  style
}) => {
  const videoViewRef = useRef<any>(null);
  const [hasStarted, setHasStarted] = useState<boolean>(false);
  const [isShortsDetected, setIsShortsDetected] = useState<boolean>(false);
  const lastSeekRef = useRef<number | null>(null);
  const seekTimestampRef = useRef<number>(0);
  const nativeSeekingTargetRef = useRef<number | null>(null);
  const lastReportedDurationRef = useRef<number>(0);

  // ⭐️ Stable callback & state refs (이벤트 리스너가 매 렌더링마다 재등록/해제되는 루프 방지)
  const onTimeUpdateRef = useRef(onTimeUpdate);
  onTimeUpdateRef.current = onTimeUpdate;

  const onErrorFallbackRef = useRef(onErrorFallback);
  onErrorFallbackRef.current = onErrorFallback;

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const onStateChangeRef = useRef(onStateChange);
  onStateChangeRef.current = onStateChange;

  const onDurationChangeRef = useRef(onDurationChange);
  onDurationChangeRef.current = onDurationChange;

  const onAspectRatioDetectedRef = useRef(onAspectRatioDetected);
  onAspectRatioDetectedRef.current = onAspectRatioDetected;

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const forceOriginalAudioRef = useRef(forceOriginalAudio);
  forceOriginalAudioRef.current = forceOriginalAudio;

  const preferredAudioLanguageRef = useRef(preferredAudioLanguage);
  preferredAudioLanguageRef.current = preferredAudioLanguage;

  const audioLanguageOrderRef = useRef(audioLanguageOrder);
  audioLanguageOrderRef.current = audioLanguageOrder;

  const originalLanguageRef = useRef(originalLanguage);
  originalLanguageRef.current = originalLanguage;

  const titleRef = useRef(title);
  titleRef.current = title;

  const channelRef = useRef(channel);
  channelRef.current = channel;

  const source = useMemo(() => {
    if (!streamUrl) return null;
    const lower = streamUrl.toLowerCase();
    const isHls = lower.includes('.m3u8') || lower.includes('manifest');
    const isVkOrOkCdn =
      lower.includes('okcdn.ru/') ||
      lower.includes('mycdn.me/') ||
      lower.includes('vkuservideo.net/');
    const isYandexStream =
      lower.includes('strm.yandex.ru') ||
      lower.includes('/kal/') ||
      lower.includes('yandex.net/') ||
      lower.includes('/video-hls/');
    const isVimeoStream =
      lower.includes('vimeocdn.com') ||
      lower.includes('player.vimeo.com');
    const isBbcStream =
      lower.includes('bbc.co.uk') ||
      lower.includes('bbci.co.uk');

    let headers: Record<string, string> | undefined;
    if (isVkOrOkCdn) {
      let ua =
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
      if (streamUrl.includes('srcAg=SAFARI_MAC')) {
        ua =
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
      } else if (streamUrl.includes('srcAg=CHROME_ANDROID')) {
        ua =
          'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
      }
      headers = {
        'User-Agent': ua,
        Referer: 'https://m.vkvideo.ru/',
      };
    } else if (isYandexStream) {
      // ⭐️ Yandex CDN 403 Forbidden 방지: Referer & Origin 정밀 스푸핑 주입
      headers = {
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
        Referer: pageUrl && pageUrl.startsWith('http') ? pageUrl : 'https://yandex.ru/',
        Origin: 'https://yandex.ru',
      };
    } else if (isVimeoStream) {
      headers = {
        Referer: pageUrl && pageUrl.startsWith('http') ? pageUrl : 'https://vimeo.com/',
      };
    } else if (isBbcStream) {
      headers = {
        Referer: pageUrl && pageUrl.startsWith('http') ? pageUrl : 'https://www.bbc.co.uk/',
      };
    } else if (pageUrl && pageUrl.startsWith('http') && isHls) {
      // ⭐️ 일반 웹페이지 HLS 스트림: 원본 방문 URL 및 Origin 자동 전달
      try {
        const parsed = new URL(pageUrl);
        headers = {
          Referer: pageUrl,
          Origin: parsed.origin,
        };
      } catch {}
    }

    return isHls
      ? { uri: streamUrl, contentType: 'hls' as const, ...(headers ? { headers } : {}) }
      : { uri: streamUrl, ...(headers ? { headers } : {}) };
  }, [streamUrl, pageUrl]);

  const player = ExpoVideo.useVideoPlayer(source, (p: any) => {
    p.loop = false;
    p.timeUpdateEventInterval = 0.2; // 200ms: 자막/루프 정밀도를 유지하면서 네이티브→JS 브릿지 부하 50% 절감
    p.playbackRate = speed;
    p.volume = volume;
    p.muted = false;
    p.staysActiveInBackground = Boolean(backgroundAudio); // ⭐️ 환경설정(backgroundAudio) 실시간 연동
    p.showNowPlayingNotification = Boolean(backgroundAudio); // ⭐️ 잠금화면/제어센터 NowPlaying 미디어 컨트롤 위젯
    if (initialTime > 0) {
      p.currentTime = initialTime;
    }
    if (isPlaying) {
      p.play();
    } else {
      p.pause();
    }
  });

  // ⭐️ 백그라운드 오디오 유지 및 잠금화면 알림 동기화
  useEffect(() => {
    if (!player) return;
    try {
      player.staysActiveInBackground = Boolean(backgroundAudio);
      player.showNowPlayingNotification = Boolean(backgroundAudio);
    } catch {}
  }, [player, backgroundAudio]);
  const lastForcedTrackIdRef = useRef<string | null>(null);

  useEffect(() => {
    lastForcedTrackIdRef.current = null;
  }, [player, localUri]);

  const selectOriginalAudioTrack = useCallback(() => {
    if (!player) return;
    try {
      if (forceOriginalAudioRef.current === false && (!preferredAudioLanguageRef.current || preferredAudioLanguageRef.current === 'original')) return;
      const audioTracks = player.availableAudioTracks;
      if (!Array.isArray(audioTracks) || audioTracks.length <= 1) return;

      const orderList = audioLanguageOrderRef.current && audioLanguageOrderRef.current.length > 0
        ? audioLanguageOrderRef.current
        : [preferredAudioLanguageRef.current || 'original'];
      const hasKoreanInTitle = /[\uac00-\ud7a3]/.test(titleRef.current || '') || /[\uac00-\ud7a3]/.test(channelRef.current || '');
      const hasJapaneseInTitle = /[\u3040-\u30ff]/.test(titleRef.current || '') || /[\u3040-\u30ff]/.test(channelRef.current || '');
      const detectedOrigLang = hasKoreanInTitle ? 'ko' : hasJapaneseInTitle ? 'ja' : ((originalLanguageRef.current || '') + '').toLowerCase().split(/[-_]/)[0];
      let bestTrack: any = null;
      let bestScore = -999999;

      for (let i = 0; i < audioTracks.length; i++) {
        const t: any = audioTracks[i];
        const name = ((t.label || t.name || t.displayName || '') + '').toLowerCase();
        const id = ((t.id || '') + '').toLowerCase();
        const lang = ((t.language || t.languageCode || '') + '').toLowerCase();

        let normalizedLang = lang.split(/[-_]/)[0];
        if (!normalizedLang) {
          const match = id.match(/^([a-z]{2,3})(?:[._-]|$)/);
          if (match) normalizedLang = match[1];
        }

        let score = 0;
        const isDubbed = name.includes('더빙') || name.includes('dub') || name.includes('translated') || name.includes('번역');
        const isOriginalMarked =
          name.includes('original') || name.includes('원음') || name.includes('원본') ||
          id.includes('original') || id.includes('orig');

        // ⭐️ 선호 오디오 언어 우선순위 목록(orderList)에 따른 매칭 스코어링 (1순위: 10000점, 2순위: 8000점...)
        let matchedPriorityRank = -1;
        for (let pIdx = 0; pIdx < orderList.length; pIdx++) {
          const pref = orderList[pIdx];
          if (pref === 'original') {
            const isOrigMatch = isOriginalMarked ||
              (!isDubbed && (
                normalizedLang === detectedOrigLang ||
                (detectedOrigLang === 'ko' && (name.includes('korean') || name.includes('한국어') || id.startsWith('ko'))) ||
                (detectedOrigLang === 'ja' && (name.includes('japanese') || name.includes('일본어') || id.startsWith('ja')))
              ));
            if (isOrigMatch) {
              matchedPriorityRank = pIdx;
              break;
            }
          } else {
            const isLangMatch = normalizedLang === pref ||
              (pref === 'en' && (name.includes('english') || name.includes('영어') || id.startsWith('en'))) ||
              (pref === 'ko' && (name.includes('korean') || name.includes('한국어') || id.startsWith('ko'))) ||
              (pref === 'ja' && (name.includes('japanese') || name.includes('일본어') || id.startsWith('ja'))) ||
              (pref === 'es' && (name.includes('spanish') || name.includes('스페인') || id.startsWith('es'))) ||
              (pref === 'fr' && (name.includes('french') || name.includes('프랑스') || id.startsWith('fr'))) ||
              (pref === 'de' && (name.includes('german') || name.includes('독일') || id.startsWith('de'))) ||
              (pref === 'zh' && (name.includes('chinese') || name.includes('중국') || id.startsWith('zh')));
            if (isLangMatch) {
              matchedPriorityRank = pIdx;
              break;
            }
          }
        }

        if (matchedPriorityRank >= 0) {
          score += 10000 - (matchedPriorityRank * 2000);
        } else {
          score -= 500;
        }

        // 1순위가 'original'인 경우 더빙 트랙은 감점
        if (orderList[0] === 'original' && isDubbed && matchedPriorityRank !== 0) {
          score -= 1000;
        }

        if (t.isDefault && score >= 0) {
          score += 30;
        }

        if (score > bestScore) {
          bestScore = score;
          bestTrack = t;
        }
      }

      if (!bestTrack || bestScore <= -1000) return;

      const trackId = bestTrack.id || bestTrack.label || bestTrack.language || String(bestScore);
      const currentTrackId = player.audioTrack?.id || player.audioTrack?.label || player.audioTrack?.language;

      if (lastForcedTrackIdRef.current === trackId || (currentTrackId && currentTrackId === trackId)) {
        return;
      }
      lastForcedTrackIdRef.current = trackId;

      const label = bestTrack.label || bestTrack.name || bestTrack.language || bestTrack.id;
      console.log('[NativeStreamPlayer] Setting audio track:', label, '(order:', orderList.join('>'), 'orig:', detectedOrigLang || 'unknown', ')');
      player.audioTrack = bestTrack;
    } catch (err) {
      console.warn('[NativeStreamPlayer] Error selecting original audio track:', err);
    }
  }, [player]);

  // ⭐️ Event Listeners: 오직 player 인스턴스 생성/변경 시에만 1회 등록 (무한 루프 원천 차단)
  useEffect(() => {
    if (!player) return;

    const subStatus = player.addListener?.('statusChange', (payload: any) => {
      // ⭐️ AVPlayer 비동기 스트림 로드 후 자의적 자동 재생 원천 차단
      if (payload?.status === 'readyToPlay' && !isPlayingRef.current) {
        try {
          player.pause();
        } catch {}
      }
      const dur = typeof player.duration === 'number' && isFinite(player.duration) && player.duration > 0
        ? player.duration
        : 0;
      if (dur > 0 && Math.abs((lastReportedDurationRef.current || 0) - dur) >= 0.5) {
        lastReportedDurationRef.current = dur;
        onDurationChangeRef.current?.(dur);
      }
      if (payload?.status === 'error') {
        const isRealLocalFile = Boolean(
          localUri &&
          (localUri.startsWith('file://') || (localUri.startsWith('/') && !localUri.startsWith('//'))) &&
          !localUri.startsWith('http://') &&
          !localUri.startsWith('https://')
        );
        if (isRealLocalFile) {
          console.warn('[HybridPlayer] Local media decode error:', payload?.error);
          onErrorRef.current?.(-1);
          Alert.alert(
            '재생 안내',
            '영상을 재생할 수 없는 파일입니다.\n\n언어 학습을 위해 보관함의 파일 [옵션] > [학습용 음원(MP3)으로 변환]을 이용해 주세요.',
            [{ text: '확인', style: 'default' }]
          );
        } else {
          console.warn('[HybridPlayer] Native player error, switching to fallback:', payload?.error);
          onErrorFallbackRef.current?.();
          onErrorRef.current?.(-1);
        }
      }
    });

    const subTime = player.addListener?.('timeUpdate', (payload: any) => {
      const cur = payload?.currentTime;
      if (typeof cur === 'number') {
        // ⭐️ AVPlayer/HLS 시크 도중 청크 버퍼 리셋으로 인한 0초 역행(Snap-to-0) 방지
        if (nativeSeekingTargetRef.current !== null) {
          const target = nativeSeekingTargetRef.current;
          const elapsed = Date.now() - seekTimestampRef.current;
          if (elapsed < 2500) {
            // HLS 스트림 청크 리셋 시 순간적으로 0.0을 방출하므로 목표가 1초 이상이면 무시
            if (cur < 0.5 && target > 1.0) {
              return;
            }
            if (Math.abs(cur - target) <= 1.5) {
              nativeSeekingTargetRef.current = null;
            } else {
              // 아직 목표 청크 도달 전이므로 이전 시간대 이벤트 드롭
              return;
            }
          } else {
            // 2.5초 안전 타임아웃
            nativeSeekingTargetRef.current = null;
            if (cur < 0.5 && target > 1.0) {
              return;
            }
          }
        }
        onTimeUpdateRef.current?.(cur);
        setHasStarted(prev => (prev ? prev : cur > 0));
      }
      // ⭐️ HLS/웹 비디오에서 비동기로 늦게 계산되는 전체 duration 실시간 감지
      const liveDur = typeof player.duration === 'number' && isFinite(player.duration) && player.duration > 0
        ? player.duration
        : (typeof payload?.duration === 'number' && isFinite(payload.duration) && payload.duration > 0 ? payload.duration : 0);
      if (liveDur > 0 && Math.abs((lastReportedDurationRef.current || 0) - liveDur) >= 0.5) {
        lastReportedDurationRef.current = liveDur;
        onDurationChangeRef.current?.(liveDur);
      }
    });

    const subPlaying = player.addListener?.('playingChange', (payload: any) => {
      if (typeof payload?.isPlaying === 'boolean') {
        // ⭐️ isPlaying이 false인데 네이티브 플레이어가 재생 상태로 들어선 경우 즉시 정지 강제
        if (payload.isPlaying && !isPlayingRef.current) {
          try {
            player.pause();
          } catch {}
          return;
        }
        if (payload.isPlaying) {
          setHasStarted(true);
        }
        onStateChangeRef.current?.(payload.isPlaying ? 'playing' : 'paused');
      }
    });

    const subSourceLoad = player.addListener?.('sourceLoad', (payload: any) => {
      // ⭐️ 소스 로드 완료 시에도 의도치 않은 자동 재생 차단
      if (!isPlayingRef.current) {
        try {
          player.pause();
        } catch {}
      }
      const loadDur = typeof payload?.duration === 'number' && payload.duration > 0
        ? payload.duration
        : (typeof player.duration === 'number' && isFinite(player.duration) && player.duration > 0 ? player.duration : 0);
      if (loadDur > 0 && Math.abs((lastReportedDurationRef.current || 0) - loadDur) >= 0.5) {
        lastReportedDurationRef.current = loadDur;
        onDurationChangeRef.current?.(loadDur);
      }
      const tracks = payload?.availableVideoTracks;
      if (Array.isArray(tracks) && tracks.length > 0) {
        const t = tracks[0];
        if (t?.size?.width && t?.size?.height) {
          const detected = t.size.height > t.size.width;
          setIsShortsDetected(detected);
          onAspectRatioDetectedRef.current?.(t.size.width, t.size.height);
        }
      }
      selectOriginalAudioTrack();
    });

    const subAudioTracks = player.addListener?.('availableAudioTracksChange', () => {
      selectOriginalAudioTrack();
    });

    const timer1 = setTimeout(selectOriginalAudioTrack, 400);
    const timer2 = setTimeout(selectOriginalAudioTrack, 1500);

    // ⭐️ HLS/라이브 청크 로딩 시 뒤늦게 duration이 확정되는 현상 보조 타이머 (확정 즉시 또는 최대 10초 후 자동 해제)
    let durTicks = 0;
    const durInterval = setInterval(() => {
      durTicks += 1;
      if (player && typeof player.duration === 'number' && isFinite(player.duration) && player.duration > 0) {
        if (Math.abs((lastReportedDurationRef.current || 0) - player.duration) >= 0.5) {
          lastReportedDurationRef.current = player.duration;
          onDurationChangeRef.current?.(player.duration);
        }
        clearInterval(durInterval);
        return;
      }
      if (durTicks >= 10 || (lastReportedDurationRef.current || 0) > 0) {
        clearInterval(durInterval);
      }
    }, 1000);

    const subPlayToEnd = player.addListener?.('playToEnd', () => {
      onStateChangeRef.current?.('ended');
    });

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
      clearInterval(durInterval);
      subStatus?.remove?.();
      subTime?.remove?.();
      subPlaying?.remove?.();
      subSourceLoad?.remove?.();
      subAudioTracks?.remove?.();
      subPlayToEnd?.remove?.();
    };
  }, [player, selectOriginalAudioTrack, localUri, streamUrl, videoId]);

  // 언어 설정 변경 시 오디오 트랙 갱신
  useEffect(() => {
    if (!player) return;
    selectOriginalAudioTrack();
  }, [forceOriginalAudio, preferredAudioLanguage, audioLanguageOrder, originalLanguage, selectOriginalAudioTrack, player]);

  // React to Play / Pause
  useEffect(() => {
    if (!player) return;
    if (isPlaying) {
      // ⭐️ 재생 끝에 도달한 상태에서 다시 재생할 경우 0초로 리셋 후 재생
      if (typeof player.duration === 'number' && player.duration > 0 && player.currentTime >= player.duration - 0.5) {
        player.currentTime = 0;
      }
      player.play();
    } else {
      player.pause();
    }
  }, [isPlaying, player]);

  // React to Speed
  useEffect(() => {
    if (!player) return;
    player.playbackRate = speed;
  }, [speed, player]);

  // React to Volume
  useEffect(() => {
    if (!player) return;
    player.muted = false;
    player.volume = volume;
  }, [volume, player]);

  // React to Seek
  useEffect(() => {
    if (seekTime === null) {
      lastSeekRef.current = null;
      return;
    }
    if (!player) return;
    lastSeekRef.current = seekTime;
    nativeSeekingTargetRef.current = seekTime;
    seekTimestampRef.current = Date.now();
    player.currentTime = seekTime;
    if (isPlaying) {
      player.play();
    }
  }, [seekTime, isPlaying, player]);

  // ⭐️ HLS 스트림이 준비됐는데도 재생이 시작되지 않는 경우 WebView 로 자동 폴백
  //    (추출 URL 만료/403/코덱 문제 등으로 화면만 멈추는 현상 방지)
  useEffect(() => {
    if (!isPlaying || hasStarted || localUri) return;
    const timer = setTimeout(() => {
      console.warn('[NativeStreamPlayer] Playback watchdog timeout, switching to WebView');
      onErrorFallbackRef.current?.();
    }, 8000);
    return () => clearTimeout(timer);
  }, [isPlaying, hasStarted, localUri]);

  // ⭐️ 컴포넌트 언마운트(플레이어 화면 뒤로가기 등) 시 즉시 비디오/오디오 완전 정지
  useEffect(() => {
    return () => {
      try {
        player?.pause?.();
      } catch {}
    };
  }, [player]);

  // React to manual PiP trigger
  useEffect(() => {
    if (pipTrigger && pipTrigger > 0) {
      if (videoViewRef.current) {
        try {
          const promise = videoViewRef.current.startPictureInPicture?.();
          if (promise && typeof promise.catch === 'function') {
            promise.catch((err: any) => {
              console.warn('[NativeStreamPlayer] PiP start failed:', err);
            });
          }
        } catch (e) {
          console.warn('[NativeStreamPlayer] PiP exception:', e);
        }
      }
    }
  }, [pipTrigger]);

  // ⭐️ 백그라운드 전환 시 오디오 및 PiP 통제 (backgroundAudio 설정 연동)
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      // ⭐️ 'inactive'는 제어센터/알림/방향 전환 등에서도 발생하므로, 실제 앱 이탈('background')에서만 분기
      if (nextState === 'background' && isPlaying) {
        if (!backgroundAudio) {
          try {
            player.pause();
          } catch {}
        } else if (!audioOnly && mediaType !== 'audio') {
          try {
            videoViewRef.current?.startPictureInPicture?.();
          } catch {}
        }
      }
    });
    return () => subscription.remove();
  }, [isPlaying, backgroundAudio, audioOnly, mediaType, player]);

  const posterUri = poster || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  const activeIsShorts = Boolean(isShorts || isShortsDetected);

  // Exact crop geometry
  const zoomStyle = activeIsShorts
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

  const VideoView = ExpoVideo.VideoView;

  return (
    <View style={[styles.container, style]}>
      <VideoView
        ref={videoViewRef}
        player={player}
        style={[styles.videoView, zoomStyle]}
        nativeControls={false}
        contentFit={cropToFrame ? 'cover' : 'contain'}
        allowsPictureInPicture={!audioOnly && mediaType !== 'audio'}
        startsPictureInPictureAutomatically={!audioOnly && mediaType !== 'audio'}
        onPictureInPictureStart={() => onPipModeChange?.(true)}
        onPictureInPictureStop={() => onPipModeChange?.(false)}
      />

      {/* Audio visualization cover when mediaType is audio */}
      {mediaType === 'audio' && !audioOnly && (
        <Animated.View style={[styles.audioCoverOverlay, zoomStyle]} pointerEvents="box-none">
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            {poster && poster.trim().length > 0 ? (
              <>
                <Image
                  source={{ uri: poster }}
                  style={styles.audioArtworkBackground}
                  blurRadius={32}
                  resizeMode="cover"
                />
                <View style={styles.audioArtworkBackdropDim} />
                <View style={styles.audioArtworkContainer}>
                  <Image
                    source={{ uri: poster }}
                    style={styles.audioArtworkImage}
                    resizeMode="contain"
                  />
                </View>
              </>
            ) : (
              <View style={styles.audioIconCenteredBox}>
                <View style={styles.audioIconCircle}>
                  <Ionicons name="musical-notes" size={48} color={ACCENT_COLORS.sky.primary} />
                </View>
              </View>
            )}
          </View>

          {/* ⭐️ 오디오 코덱 / 음향 스펙 뱃지 */}
          {audioSpec && (
            <PlayerAudioSpecBadge
              spec={audioSpec}
              containerStyle={styles.audioSpecBadgeContainer}
            />
          )}
        </Animated.View>
      )}

      {/* Poster while initializing (video only) */}
      {!hasStarted && mediaType !== 'audio' && !audioOnly && (
        <View style={styles.pausedCover} pointerEvents="none">
          <Image source={{ uri: posterUri }} style={styles.pausedPoster} resizeMode="cover" />
          {/* ☕️ 세피아 감성 필터 오버레이 */}
          <View style={styles.posterSepiaOverlay} pointerEvents="none" />
        </View>
      )}

      {/* Audio-Only Mode Overlay (keeps VideoView active without showing video) */}
      {audioOnly && (
        <AudioOnlyStageOverlay audioSpec={audioSpec} isFullscreen={isFullscreen} />
      )}

      {/* Tap Video Overlay: Tapping video toggles Play/Pause */}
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

/**
 * Hybrid YouTube Player:
 * 1. Tries to play clean, hardware-accelerated HLS stream via native AVPlayer (expo-video).
 * 2. If stream URL cannot be extracted or encounters an error, automatically falls back to
 *    the bulletproof RealYouTubePlayer (WebView) with 0 user disruption.
 */
export const HybridYouTubePlayer: React.FC<YouTubePlayerProps> = (props) => {
  const { videoId, localUri } = props;

  // ⭐️ 전용 플레이어는 네이티브 HLS(고속/저지연)를 우선 사용하고,
  //    추출 실패/코덱 오류 시에만 WebView 플레이어로 자동 폴백합니다.
  const initialNativeStream = useMemo(
    () => props.streamUrl || localUri || YouTubeService.getCachedStreamUrl(videoId),
    [videoId, localUri, props.streamUrl]
  );

  const [streamUrl, setStreamUrl] = useState<string | null>(initialNativeStream);
  const [useFallback, setUseFallback] = useState<boolean>(!initialNativeStream);
  const lastSourceKeyRef = useRef<string>(`${videoId || ''}::${localUri || ''}::${props.streamUrl || ''}`);

  // ⭐️ 영상 전환 시 useEffect 대기 없이 첫 렌더 프레임부터 즉시 새 스트림/폴백 상태 적용 (이전 영상 1프레임 재생 원천 차단)
  const currentSourceKey = `${videoId || ''}::${localUri || ''}::${props.streamUrl || ''}`;
  if (lastSourceKeyRef.current !== currentSourceKey) {
    lastSourceKeyRef.current = currentSourceKey;
    setStreamUrl(initialNativeStream);
    setUseFallback(!initialNativeStream);
  }
  const isHangulContent = /[\uac00-\ud7a3]/.test(props.title || '') || /[\uac00-\ud7a3]/.test(props.channel || '');
  const initialResolvedLang = isHangulContent ? 'ko' : props.originalLanguage;
  // ⭐️ 원본 오디오 언어: 한국어 영상이면 즉시 'ko' 확정, 부모가 알려주면 사용, 없으면 비동기 메타데이터 조회
  const [resolvedOriginalLanguage, setResolvedOriginalLanguage] = useState<string | undefined>(initialResolvedLang);

  useEffect(() => {
    const directStream = props.streamUrl || localUri;
    if (directStream) {
      setStreamUrl(directStream);
      setUseFallback(false);
      return;
    }

    let isMounted = true;

    // 1) 캐시된 스트림이 있으면 즉시 네이티브 재생
    const cached = YouTubeService.getCachedStreamUrl(videoId);
    if (cached) {
      setStreamUrl(cached);
      setUseFallback(false);
      return () => { isMounted = false; };
    }

    // 2) expo-video 미지원이면 WebView 폴백
    if (!isExpoVideoSupported) {
      setStreamUrl(null);
      setUseFallback(true);
      return () => { isMounted = false; };
    }

    // 3) 스트림 추출 중에는 WebView 를 먼저 띄워 무한 로딩을 방지하고,
    //    추출 성공 시 네이티브 플레이어로 교체합니다.
    setStreamUrl(null);
    setUseFallback(true);
    YouTubeService.fetchStreamUrl(videoId)
      .then((url) => {
        if (!isMounted) return;
        if (url) {
          setStreamUrl(url);
          setUseFallback(false);
        } else {
          setUseFallback(true);
        }
      })
      .catch(() => {
        if (isMounted) setUseFallback(true);
      });

    return () => { isMounted = false; };
  }, [videoId, localUri, props.streamUrl]);

  useEffect(() => {
    let isMounted = true;

    if (isHangulContent) {
      setResolvedOriginalLanguage('ko');
      return () => { isMounted = false; };
    }

    if (localUri) {
      setResolvedOriginalLanguage(props.originalLanguage);
      return () => { isMounted = false; };
    }

    if (props.originalLanguage) {
      setResolvedOriginalLanguage(props.originalLanguage);
      return () => { isMounted = false; };
    }

    if (props.forceOriginalAudio === false) {
      setResolvedOriginalLanguage(undefined);
      return () => { isMounted = false; };
    }

    // 영상이 바뀌면 이전 영상의 언어가 남지 않도록 초기화 후 재조회
    setResolvedOriginalLanguage(undefined);
    YouTubeService.fetchOriginalAudioLanguage(videoId).then((lang) => {
      if (isMounted && lang) setResolvedOriginalLanguage(lang);
    });

    return () => { isMounted = false; };
  }, [videoId, localUri, props.originalLanguage, props.forceOriginalAudio, isHangulContent]);

  const handleErrorFallback = useCallback(() => {
    console.warn('[HybridYouTubePlayer] Native player error, switching to fallback');
    setStreamUrl(null);
    setUseFallback(true);
  }, []);

  const effectiveOriginalLanguage = isHangulContent ? 'ko' : (props.originalLanguage || resolvedOriginalLanguage);

  // 스트림 URL이 준비되면 네이티브 HLS 우선 재생 (로컬/YouTube 공통)
  if (streamUrl && !useFallback && isExpoVideoSupported) {
    return (
      <NativeStreamPlayer
        {...props}
        originalLanguage={effectiveOriginalLanguage}
        streamUrl={streamUrl}
        onErrorFallback={handleErrorFallback}
      />
    );
  }

  // ⭐️ YouTube 영상이 아닌 경우(web-, file-, local-, export-, wifi-, 또는 localUri 존재)에는 YouTube WebView로 폴백하지 않고 네이티브 플레이어 유지
  const isYouTubeId = Boolean(
    videoId &&
    !props.localUri &&
    !videoId.startsWith('web-') &&
    !videoId.startsWith('file-') &&
    !videoId.startsWith('local-') &&
    !videoId.startsWith('export-') &&
    !videoId.startsWith('wifi-') &&
    props.mediaType !== 'audio' &&
    (props.mediaType !== 'video' || (!props.streamUrl?.startsWith('file://') && !props.streamUrl?.startsWith('/')))
  );
  if (!isYouTubeId) {
    if ((streamUrl || props.localUri) && isExpoVideoSupported) {
      return (
        <NativeStreamPlayer
          {...props}
          originalLanguage={effectiveOriginalLanguage}
          streamUrl={streamUrl || props.localUri || ''}
          onErrorFallback={handleErrorFallback}
        />
      );
    }
    return <View style={styles.container} />;
  }

  // 추출 실패/대기 중에는 WebView 플레이어로 즉시 폴백
  return <RealYouTubePlayer {...props} originalLanguage={effectiveOriginalLanguage} />;
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
    overflow: 'hidden',
    position: 'relative'
  },
  videoView: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
    backgroundColor: '#000000'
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
    width: '100%',
    height: '100%'
  },
  posterSepiaOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(125, 78, 30, 0.32)',
  },
  touchOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'transparent',
    zIndex: 10
  },
  audioCoverOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#090d16',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    zIndex: 6
  },
  audioArtworkBackground: {
    ...StyleSheet.absoluteFill,
    width: '100%',
    height: '100%',
    opacity: 0.45,
  },
  audioArtworkBackdropDim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },
  audioArtworkContainer: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 2,
  },
  audioArtworkImage: {
    width: '100%',
    height: '100%',
    aspectRatio: 1,
    maxWidth: '100%',
    maxHeight: '100%',
    backgroundColor: '#111827',
  },
  audioIconCircle: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderWidth: 1.5,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    justifyContent: 'center',
    alignItems: 'center'
  },
  audioIconCenteredBox: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  audioSpecBadgeContainer: {
    position: 'absolute',
    top: 12,
    alignSelf: 'center',
    zIndex: 15,
  }
});
