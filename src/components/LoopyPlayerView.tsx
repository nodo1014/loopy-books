import React, { useRef } from 'react';
import { View, Animated, Alert } from 'react-native';
import {
  ControlMode,
  PlayerControlDeckTheme,
} from '../types';
import { DEFAULT_GESTURE_SETTINGS } from '../types/gestures';
import { HybridYouTubePlayer } from './HybridYouTubePlayer';
import { VideoGestureController } from './VideoGestureController';
import { styles } from './LoopyPlayerView.styles';
import { LoopyFullscreenHUD } from './LoopyFullscreenHUD';
import { usePlayerLayoutMetrics } from '../hooks/usePlayerLayoutMetrics';
import { usePlayerToast } from '../hooks/usePlayerToast';
import { usePlayerGestures } from '../hooks/usePlayerGestures';
import { usePlayerOrientation } from '../hooks/usePlayerOrientation';
import { PlayerProvider } from './player/PlayerContext';
import { PlayerTopBar } from './player/PlayerTopBar';
import { PlayerSubtitleOverlay } from './player/PlayerSubtitleOverlay';
import { PlayerPortraitBottomControls } from './player/PlayerPortraitBottomControls';
import { usePlayerContextValue } from '../hooks/player/usePlayerContextValue';
import { usePlayerLandscapeMode } from '../hooks/player/usePlayerLandscapeMode';
import { LoopyPlayerViewProps as Props } from './player/types';
import { VideoGesturePill } from './player/VideoGesturePill';
import { resolvePlayerDisplayMode } from './player/playerDisplayMode';

export type { LoopyPlayerViewProps } from './player/types';

export const LoopyPlayerView: React.FC<Props> = React.memo((props) => {
  const {
    video,
    currentTime = 0,
    currentTimeRef: propCurrentTimeRef,
    duration,
    isPlaying,
    isActive = false,
    onBack,
    onTogglePlay,
    onPrevSentence,
    onPrevSectionOrStart,
    onNextSentence,
    onSeekToTime,
    onJumpToSentence,
    onEnableRepeat,
    onCycleRepeatMode,
    onToggleRepeat,
    onAddTrackmark,
    onPipModeChange,
    onTimeUpdate,
    onDurationChange,
    onStateChange,
    speed,
    seekTime,
    squareCrop = true,
    playerDisplayMode: propPlayerDisplayMode,
    onToggleSquareCrop,
    controlMode: propControlMode = 'auto',
    subtitleFontSize = 'medium',
    subtitleFontFamily = 'pretendard',
    forceOriginalAudio = true,
    preferredAudioLanguage = 'original',
    audioLanguageOrder,
    backgroundAudio = true,
    landscapeViewMode = 'immersive',
    onChangeLandscapeViewMode,
    activeQueue,
    onJumpToQueueItem,
    onPlayPreviousTrack: propOnPlayPreviousTrack,
    onPlayNextTrack: propOnPlayNextTrack,
    playButtonHoldSpeed = 0.7,
    trackSkipHoldDuration = 0.5,
    onSkipUnplayableQueueItem,
    playerHandedness: propPlayerHandedness = 'right',
    onChangePlayerHandedness,
    playerControlDeckTheme: propControlDeckTheme = 'spacious',
    onChangePlayerControlDeckTheme,
    mediaSeekSeconds = 3,
    rewindThresholdSeconds = 0.8,
    onReplayCurrent,
    trackmarks = [],
    subtitleMode = 'hidden',
    onCycleSubtitleMode,
    quickLoopSeconds,
    onToggleQuickLoop,
    onCycleQuickLoop,
  } = props;
  const [playerVolume, setPlayerVolume] = React.useState<number>(0.85);

  // ⭐️ HUD Toast (Headless Hook)
  const { toastData, toastAnim, showToast, handleDismissToast } = usePlayerToast({
    isActive,
  });

  const [localControlMode, setLocalControlMode] = React.useState<ControlMode>(propControlMode);
  const [localHandedness, setLocalHandedness] = React.useState<'right' | 'left'>(
    propPlayerHandedness
  );

  React.useEffect(() => {
    if (propPlayerHandedness) {
      setLocalHandedness(propPlayerHandedness);
    }
  }, [propPlayerHandedness]);

  const handleChangeHandedness = React.useCallback(
    (nextHandedness: 'right' | 'left') => {
      setLocalHandedness(nextHandedness);
      onChangePlayerHandedness?.(nextHandedness);
    },
    [onChangePlayerHandedness]
  );

  const [localDeckTheme, setLocalDeckTheme] = React.useState<PlayerControlDeckTheme>(
    propControlDeckTheme
  );

  React.useEffect(() => {
    if (propControlDeckTheme) {
      setLocalDeckTheme(propControlDeckTheme);
    }
  }, [propControlDeckTheme]);

  const handleChangeDeckTheme = React.useCallback(
    (nextTheme: PlayerControlDeckTheme) => {
      setLocalDeckTheme(nextTheme);
      onChangePlayerControlDeckTheme?.(nextTheme);
    },
    [onChangePlayerControlDeckTheme]
  );

  const effectiveDisplayMode = resolvePlayerDisplayMode(propPlayerDisplayMode, squareCrop);
  const effectiveSquareCrop = effectiveDisplayMode === 'smartfit';
  const isAudioOnly = effectiveDisplayMode === 'audioOnly';

  const [pipTrigger] = React.useState<number>(0);

  // ⭐️ Player Layout, Viewport & Dimensions (Headless Hook)
  const {
    insets,
    isLandscape,
    isFullscreen,
    isShorts,
    isShortsView,
    handleAspectRatioDetected,
    stageDimensions,
    handleStageLayout,
    layoutMetrics,
    effectiveControlMode,
    controlMetrics,
    fullscreenVideoFrameStyle,
    dynamicEnFontSize,
    dynamicEnLineHeight,
    dynamicKoFontSize,
    dynamicKoLineHeight,
    dynamicFsEnFontSize,
    dynamicFsEnLineHeight,
    dynamicFsKoFontSize,
    dynamicFsKoLineHeight,
    dynamicFontFamily,
  } = usePlayerLayoutMetrics({
    video,
    squareCrop: effectiveSquareCrop,
    audioOnly: isAudioOnly,
    controlMode: propControlMode || localControlMode || 'auto',
    playerControlDeckTheme: localDeckTheme,
    subtitleFontSize,
    subtitleFontFamily,
    playerHandedness: localHandedness,
  });

  const minimalBottomInset = React.useMemo(
    () => (insets.bottom > 20 ? Math.max(insets.bottom - 22, 6) : 2),
    [insets.bottom]
  );

  const bottomDockInset = React.useMemo(() => {
    if (localDeckTheme === 'minimal') {
      return minimalBottomInset;
    }
    return insets.bottom > 20 ? Math.max(insets.bottom - 10, 24) : Math.max(insets.bottom + 8, 14);
  }, [localDeckTheme, minimalBottomInset, insets.bottom]);

  // ⭐️ 쇼츠(9:16) 원본 비율 모드에서 미니멀 모드 핸들바를 영상 하단에 맞춤 (최소 높이는 미니멀 모드 자체 높이 유지)
  const shortsMinimalMinHeight = React.useMemo(() => {
    if (!isShortsView || effectiveSquareCrop) return undefined;
    if (stageDimensions.width <= 0 || stageDimensions.height <= 0) return undefined;
    const shortsMaxHeight = Math.round(stageDimensions.width * (16 / 9));
    const spaceBelowShorts = stageDimensions.height - shortsMaxHeight;
    return spaceBelowShorts > 0 ? spaceBelowShorts : undefined;
  }, [isShortsView, effectiveSquareCrop, stageDimensions.width, stageDimensions.height]);

  // ⭐️ 자막 위치는 덱 모드/높이 변화에 따라 동적으로 움직이지 않도록 미니멀 모드 기준 높이 위로 고정
  const minimalBaseHeight = React.useMemo(() => {
    const controlRowHeight = Math.max(
      controlMetrics.playBtnSize,
      controlMetrics.stepBtnSize,
      controlMetrics.sideBtnSize
    );
    return 22 + controlRowHeight + minimalBottomInset + 8;
  }, [controlMetrics.playBtnSize, controlMetrics.stepBtnSize, controlMetrics.sideBtnSize, minimalBottomInset]);

  const {
    internalLandscapeViewMode,
    isPortraitHudVisible,
    handleToggleLandscapeViewMode,
  } = usePlayerLandscapeMode({
    landscapeViewMode,
    onChangeLandscapeViewMode,
    isActive,
    isFullscreen,
  });

  const effectiveSubtitleBottom = React.useMemo(() => {
    if (isShortsView && !effectiveSquareCrop) {
      return layoutMetrics.subtitleBottom + minimalBaseHeight;
    }
    return Math.max(layoutMetrics.subtitleBottom, minimalBaseHeight + 8);
  }, [isShortsView, effectiveSquareCrop, layoutMetrics.subtitleBottom, minimalBaseHeight]);

  const handleDefaultPlayPrevTrack = React.useCallback(() => {
    if (propOnPlayPreviousTrack) {
      propOnPlayPreviousTrack();
      return;
    }
    if (activeQueue && activeQueue.items && activeQueue.items.length > 0) {
      if (activeQueue.index > 0) {
        const targetIndex = activeQueue.index - 1;
        onJumpToQueueItem?.(targetIndex);
        const itemTitle = activeQueue.items[targetIndex]?.title;
        showToast(`⏮️ 이전 곡: ${itemTitle || '이전 곡'}`, 2000);
      } else {
        onSeekToTime?.(0);
        showToast('⏮️ 첫 번째 곡입니다 (처음부터 재생)', 1800);
      }
    } else {
      showToast('⚠️ 재생목록에 이전 곡이 없습니다', 1800);
    }
  }, [propOnPlayPreviousTrack, activeQueue, onJumpToQueueItem, onSeekToTime, showToast]);

  const handleDefaultPlayNextTrack = React.useCallback(() => {
    if (propOnPlayNextTrack) {
      propOnPlayNextTrack();
      return;
    }
    if (activeQueue && activeQueue.items && activeQueue.items.length > 0) {
      if (activeQueue.index < activeQueue.items.length - 1) {
        const targetIndex = activeQueue.index + 1;
        onJumpToQueueItem?.(targetIndex);
        const itemTitle = activeQueue.items[targetIndex]?.title;
        showToast(`⏭️ 다음 곡: ${itemTitle || '다음 곡'}`, 2000);
      } else {
        showToast('🏁 재생목록의 마지막 곡입니다', 1800);
      }
    } else {
      showToast('⚠️ 재생목록에 다음 곡이 없습니다', 1800);
    }
  }, [propOnPlayNextTrack, activeQueue, onJumpToQueueItem, showToast]);

  const {
    overrideSpeed,
    effectivePlayerSpeed,
    handleSpeedOverrideStart,
    handleSpeedOverrideEnd,
    handleSingleTap,
    handlePlayBtnLongPress,
    handlePlayBtnPressOut,
    handlePlayBtnPress,
    handlePrevStepLongPress,
    handlePrevStepPressOut,
    handlePrevStepPress,
    handleNextStepLongPress,
    handleNextStepPressOut,
    handleNextStepPress,
  } = usePlayerGestures({
    video,
    currentTime,
    duration,
    speed,
    isPlaying,
    isLandscape,
    isFullscreen,
    internalLandscapeViewMode,
    onTogglePlay,
    onPrevSentence,
    onPrevSectionOrStart,
    onNextSentence,
    onSeekToTime,
    onJumpToSentence,
    onToggleLandscapeViewMode: handleToggleLandscapeViewMode,
    showToast,
    dismissToast: handleDismissToast,
    onPlayPreviousTrack: handleDefaultPlayPrevTrack,
    onPlayNextTrack: handleDefaultPlayNextTrack,
    playButtonHoldSpeed,
    gestureSettings: props.gestureSettings,
    trackSkipHoldDuration,
  });

  const isPlayButtonHoldEnabled =
    (props.gestureSettings?.longPress ?? DEFAULT_GESTURE_SETTINGS.longPress) === 'speedHold2x';

  const transportGestures = React.useMemo(() => ({
    onPlayBtnPress: handlePlayBtnPress,
    onPlayBtnLongPress: handlePlayBtnLongPress,
    onPlayBtnPressOut: handlePlayBtnPressOut,
    onPrevStepPress: handlePrevStepPress,
    onPrevStepLongPress: handlePrevStepLongPress,
    onPrevStepPressOut: handlePrevStepPressOut,
    onNextStepPress: handleNextStepPress,
    onNextStepLongPress: handleNextStepLongPress,
    onNextStepPressOut: handleNextStepPressOut,
    trackSkipHoldDurationMs: (trackSkipHoldDuration ?? 0.5) * 1000,
    playButtonHoldEnabled: isPlayButtonHoldEnabled,
  }), [
    handlePlayBtnPress,
    handlePlayBtnLongPress,
    handlePlayBtnPressOut,
    handlePrevStepPress,
    handlePrevStepLongPress,
    handlePrevStepPressOut,
    handleNextStepPress,
    handleNextStepLongPress,
    handleNextStepPressOut,
    trackSkipHoldDuration,
    isPlayButtonHoldEnabled,
  ]);

  const handleUserInteraction = React.useCallback(() => {
    handleDismissToast();
  }, [handleDismissToast]);

  const handleTimeUpdate = React.useCallback((t: number) => {
    onTimeUpdate?.(t);
  }, [onTimeUpdate]);

  const internalCurrentTimeRef = React.useRef(currentTime);
  if (!propCurrentTimeRef) {
    internalCurrentTimeRef.current = currentTime;
  }
  const currentTimeRef = propCurrentTimeRef ?? internalCurrentTimeRef;

  const initialVideoIdRef = useRef<string | null>(null);
  const initialTimeRef = useRef<number>(currentTimeRef.current);
  const currentVid = video.youtubeId || video.id;
  if (
    initialVideoIdRef.current !== currentVid ||
    (currentTimeRef.current > 0 && Math.abs(initialTimeRef.current - currentTimeRef.current) > 1)
  ) {
    initialVideoIdRef.current = currentVid;
    initialTimeRef.current = currentTimeRef.current;
  }

  React.useEffect(() => {
    setLocalControlMode(propControlMode);
  }, [propControlMode]);

  const { toggleFullscreen, handleBack } = usePlayerOrientation({
    isActive,
    isFullscreen,
    onBack,
    handleDismissToast,
  });

  // ⭐️ 자막 및 품질 상태 동적 판별 (자막 보기 꺼짐이 아니고 실제 문장이 존재할 때만 정상 자막 판정)
  const hasSubtitles = Boolean(
    subtitleMode !== 'hidden' &&
    video.sentences &&
    video.sentences.length > 0 &&
    video.sentences[0].text !== '자막 준비 중...' &&
    video.captionQuality !== 'none' &&
    !video.isVirtualChunk &&
    video.hasRealSubtitles !== false &&
    video.sentences.some(s => Boolean(s.text && s.text.trim().length > 0))
  );

  const handlePlayerError = React.useCallback(
    (errorCode?: number) => {
      console.warn('[LoopyPlayerView] Player error occurred:', errorCode);
      // ⭐️ 로컬 미디어 재생 중 에러가 발생한 경우 무작정 기존 큐의 다른 영상(유튜브 등)으로 자동 스킵하지 않음
      if (video.isLocalMedia) {
        return;
      }

      const isWebVideo = Boolean(
        video.youtubeId?.startsWith('web-') ||
        (video.streamUrl && !video.streamUrl.startsWith('file://')) ||
        (video.localUri && (video.localUri.startsWith('http://') || video.localUri.startsWith('https://')))
      );

      if (isWebVideo) {
        Alert.alert(
          '스트림 재생 안내',
          '동영상 스트림 주소가 유효하지 않거나 만료되었습니다.',
          [{ text: '닫기', style: 'cancel' }]
        );
        return;
      }

      if (activeQueue && activeQueue.items && activeQueue.items.length > 0) {
        onSkipUnplayableQueueItem?.();
      }
    },
    [video, activeQueue, onSkipUnplayableQueueItem]
  );

  const playerContextValue = usePlayerContextValue({
    props,
    duration,
    currentTimeRef,
    localDeckTheme,
    localHandedness,
    onChangeHandedness: handleChangeHandedness,
    mediaSeekSeconds,
    rewindThresholdSeconds,
    onReplayCurrent,
    onToggleLandscapeViewMode: handleToggleLandscapeViewMode,
    onBack: handleBack,
    showToast,
    playerVolume,
    onVolumeChange: setPlayerVolume,
  });

  return (
    <PlayerProvider value={playerContextValue}>
      <View style={styles.container}>
      {/* Top Bar (hidden in fullscreen or immersive mode)
          ⭐️ 세로모드 상단바: 쉐브론과 크기 조정 아이콘 영역(44pt)을 상단에 배치하여 플레이어 영상이 아이콘 라인에 위치하도록 함 */}
      {!isFullscreen && (
        <View
          collapsable={false}
          style={[
            styles.topBarContainer,
            {
              paddingTop: insets.top,
              paddingLeft: insets.left,
              paddingRight: insets.right,
            },
            !isPortraitHudVisible && styles.hudHiddenKeepSpace,
          ]}
          pointerEvents={isPortraitHudVisible ? 'auto' : 'none'}
        >
          <PlayerTopBar
            onToggleViewMode={handleToggleLandscapeViewMode}
          />
        </View>
      )}

      {/* ⭐️ 최상단 헤더 중앙 일체형 배너 알림 (볼륨, 구간이동, 배속, 스마트핏, 자막 토스트) */}
      <VideoGesturePill
        toastData={toastData}
        toastAnim={toastAnim}
        overrideSpeed={overrideSpeed}
        isLandscape={isFullscreen}
        safeAreaTop={insets.top}
      />

      {/* ⭐️ Main Video & Subtitle Stage: Portrait & Fullscreen Unified with Full-Stage Gestures */}
      <View
        style={
          isFullscreen
            ? styles.mainStageFullscreen
            : isShortsView
            ? styles.mainStageShorts
            : styles.mainStageNormal
        }
        onLayout={handleStageLayout}
      >
        <VideoGestureController
          isPlaying={isPlaying}
          isShorts={isShortsView}
          isLandscape={isLandscape}
          overrideSpeed={overrideSpeed}
          toastData={toastData}
          toastAnim={toastAnim}
          hasSubtitles={hasSubtitles}
          repeatMode={quickLoopSeconds ? 'all' : (props.repeatMode ?? 'off')}
          gestureSettings={props.gestureSettings}
          onTogglePlay={onTogglePlay}
          onSingleTap={isShortsView ? onTogglePlay : handleSingleTap}
          onDoubleTap={onTogglePlay}
          onTwoFingerTap={onTogglePlay}
          onPrevSection={onPrevSectionOrStart || onPrevSentence}
          onNextSection={onNextSentence}
          onToggleRepeat={
            onToggleQuickLoop
              ? () => onToggleQuickLoop(3)
              : onToggleRepeat || onCycleRepeatMode || onEnableRepeat || (() => {})
          }
          onCycleRepeatMode={onCycleQuickLoop ?? onCycleRepeatMode}
          onEnableRepeat={
            onToggleQuickLoop
              ? () => onToggleQuickLoop(3)
              : onToggleRepeat || onEnableRepeat || (() => {})
          }
          onAddTrackmark={() => {
            onAddTrackmark();
          }}
          onVolumeChange={setPlayerVolume}
          onSpeedOverrideStart={handleSpeedOverrideStart}
          onSpeedOverrideEnd={handleSpeedOverrideEnd}
          onUserInteraction={handleUserInteraction}
          safeAreaTop={insets.top}
          currentTimeRef={currentTimeRef}
          duration={duration}
          trackmarks={trackmarks}
          onSeekToTime={onSeekToTime}
          subtitleMode={subtitleMode}
          onCycleSubtitleMode={onCycleSubtitleMode}
          style={[
            styles.gestureControllerFill,
            {
              backgroundColor: isFullscreen ? '#000000' : 'transparent',
              justifyContent: isFullscreen ? 'center' : 'flex-start'
            }
          ]}
        >
          {/* ⭐️ Single Unified Video Viewport */}
          {/* 세로 모드: 16:9(또는 4:3) 또는 쇼츠 전용 flex: 1 뷰포트 - 상단 정렬 */}
          <View
            pointerEvents="none"
            style={
              isFullscreen
                ? styles.videoViewportFullscreen
                : isShortsView
                ? [
                    styles.videoViewportShorts,
                    effectiveSquareCrop && styles.videoViewportShortsCrop45
                  ]
                : [
                    styles.videoViewport,
                    effectiveSquareCrop ? styles.videoViewportCrop43 : undefined,
                    layoutMetrics.isCustomLayout && {
                      marginTop: layoutMetrics.videoTop,
                      aspectRatio: layoutMetrics.videoAspectRatio,
                      transform: []
                    }
                  ]
            }
          >
            {/* 가로 전체화면은 safe area 안에서 원본 비율을 유지하며 최대 크기로 표시 */}
            <Animated.View
              style={[
                isFullscreen
                  ? [
                      styles.fullscreenVideoFrame,
                      isShorts && (effectiveSquareCrop ? styles.fullscreenShortsCropFrame : styles.fullscreenShortsOriginalFrame)
                    ]
                  : isShortsView
                  ? (effectiveSquareCrop ? styles.shortsCropVideoFrame : styles.shortsOriginalVideoFrame)
                  : styles.portraitVideoFrame,
                  fullscreenVideoFrameStyle
              ]}
            >
              <HybridYouTubePlayer
                key={`${video.id || ''}::${video.youtubeId || ''}::${video.localUri || video.streamUrl || ''}`}
                videoId={video.youtubeId || 'GbQ5TWnIBeA'}
                streamUrl={video.streamUrl || video.localUri}
                localUri={video.localUri}
                mediaType={video.mediaType}
                isPlaying={isPlaying}
                speed={effectivePlayerSpeed}
                seekTime={seekTime ?? null}
                initialTime={initialTimeRef.current}
                volume={playerVolume}
                poster={video.thumb}
                audioSpec={video.audioSpec}
                squareCrop={effectiveSquareCrop}
                audioOnly={isAudioOnly}
                isShorts={isShorts}
                isFullscreen={isFullscreen}
                cropToFrame={effectiveSquareCrop && isShorts}
                forceOriginalAudio={forceOriginalAudio}
                preferredAudioLanguage={preferredAudioLanguage}
                audioLanguageOrder={audioLanguageOrder}
                backgroundAudio={backgroundAudio}
                originalLanguage={video.sourceLanguage}
                title={video.title}
                channel={video.channel}
                onAspectRatioDetected={handleAspectRatioDetected}
                pipTrigger={pipTrigger}
                onPipModeChange={onPipModeChange}
                onTimeUpdate={handleTimeUpdate}
                onDurationChange={onDurationChange}
                onStateChange={onStateChange}
                onError={handlePlayerError}
              />
            </Animated.View>
          </View>
        </VideoGestureController>

        {/* ⭐️ Fullscreen HUD Overlays (VideoGestureController 바깥 형제로 배치하여 덱 스와이프·시크바 드래그 가로채기 방지) */}
        {isFullscreen && (
          <LoopyFullscreenHUD
            insets={insets}
            landscapeViewMode={internalLandscapeViewMode}
            onToggleLandscapeViewMode={handleToggleLandscapeViewMode}
            dynamicFsEnFontSize={dynamicFsEnFontSize}
            dynamicFsEnLineHeight={dynamicFsEnLineHeight}
            dynamicFsKoFontSize={dynamicFsKoFontSize}
            dynamicFsKoLineHeight={dynamicFsKoLineHeight}
            dynamicFontFamily={dynamicFontFamily}
            onSpeedOverrideStart={handleSpeedOverrideStart}
            onSpeedOverrideEnd={handleSpeedOverrideEnd}
            toastData={toastData}
            toastAnim={toastAnim}
            onDismissToast={handleDismissToast}
            showToast={showToast}
            squareCrop={effectiveSquareCrop}
            playerDisplayMode={effectiveDisplayMode}
            onToggleSquareCrop={onToggleSquareCrop || props.onToggleSquareCrop}
            repeatMode={props.repeatMode ?? 'off'}
            repeatCount={props.repeatCount ?? 0}
            onToggleRepeat={props.onToggleRepeat ?? onToggleRepeat}
            onCycleRepeatMode={props.onCycleRepeatMode ?? onCycleRepeatMode}
            onCycleRepeatCount={props.onCycleRepeatCount}
            onEnableRepeat={props.onEnableRepeat ?? onEnableRepeat}
            onClosePlayer={props.onClosePlayer}
            onBack={props.onBack || handleBack}
            playerHandedness={localHandedness}
            onChangePlayerHandedness={handleChangeHandedness}
          />
        )}

        {/* ⭐️ 세로모드 자막 히어로 및 자막 생성 CTA */}
        {!isFullscreen && (
          <PlayerSubtitleOverlay
            stageHeight={stageDimensions.height}
            subtitleBottom={effectiveSubtitleBottom}
            isShorts={isShorts}
            isShortsView={isShortsView}
            dynamicEnFontSize={dynamicEnFontSize}
            dynamicEnLineHeight={dynamicEnLineHeight}
            dynamicKoFontSize={dynamicKoFontSize}
            dynamicKoLineHeight={dynamicKoLineHeight}
            dynamicFontFamily={dynamicFontFamily}
          />
        )}
      </View>

      {/* ⭐️ 세로모드 전용 하단 UI 컨트롤 (오버레이 레이어 - 영상 전체 화면 보존) */}
      {!isFullscreen && (
        <PlayerPortraitBottomControls
          isPortraitHudVisible={isPortraitHudVisible}
          localDeckTheme={localDeckTheme}
          onChangeDeckTheme={handleChangeDeckTheme}
          localHandedness={localHandedness}
          onChangeHandedness={handleChangeHandedness}
          hasSubtitles={hasSubtitles}
          onToggleFullscreen={toggleFullscreen}
          squareCrop={effectiveSquareCrop}
          controlMetrics={controlMetrics}
          effectiveControlMode={effectiveControlMode}
          showToast={showToast}
          transportGestures={transportGestures}
          bottomDockInset={bottomDockInset}
          minimalMinHeight={shortsMinimalMinHeight}
        />
      )}
    </View>
    </PlayerProvider>
  );
});

LoopyPlayerView.displayName = 'LoopyPlayerView';
