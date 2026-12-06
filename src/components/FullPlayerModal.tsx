import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ActionSheetIOS,
  Animated,
  BackHandler,
  Easing,
  LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { DESKTOP_WEB_BREAKPOINT } from '../hooks/useDesktopLayout';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePlayer } from '../context/PlayerContext';
import { usePro } from '../context/ProContext';
import { useTheme } from '../context/ThemeContext';
import { FOCUS_DARK_COLORS } from '../theme/tokens';
import {
  isFavorite,
  subscribeFavoritesChange,
  toggleFavorite,
} from '../db/storage';
import { useI18n } from '../i18n';
import { StudyWaveformBar } from './StudyWaveformBar';
import { VadQuickSettingsSheet } from './VadQuickSettingsSheet';
import {
  cyclePlaybackRate,
  FocusOptionsSheet,
  PlayerControllerBar,
  PlayerEbookModal,
  PlayerHandleBar,
  PlayerMoreOptionsSheet,
  PlayerProgressBar,
  PlayerQueueOverlay,
  PlayerStageArea,
  PlayerVolumeSlider,
  resolveEffectiveSubtitleFlags,
  useChannelEpisodes,
  useEpisodeDownload,
  useFocusBatterySaver,
  useFocusScreenDimmingPref,
  useFocusSubtitlePrefs,
  useHoldToBoostRate,
  usePlayerDock,
  useTranscript,
} from './player';
import { usePlayerBookmarks } from './player/hooks/usePlayerBookmarks';
import { usePlayerSubscription } from './player/hooks/usePlayerSubscription';
import type { FullPlayerModalProps } from './player/types';

export type { FullPlayerModalProps };

export function FullPlayerModal({ visible, onClose }: FullPlayerModalProps) {
  const { height: windowHeight } = useWindowDimensions();
  const screenHeight = Math.max(windowHeight, 600);

  const [prevVisible, setPrevVisible] = useState(visible);
  const [isAnimatingOut, setIsAnimatingOut] = useState(false);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    setIsAnimatingOut(!visible);
  }

  const [modalTranslateY] = useState(
    () => new Animated.Value(visible ? 0 : screenHeight)
  );
  const currentTranslateYRef = useRef(visible ? 0 : screenHeight);
  const onCloseRef = useRef(onClose);
  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const id = modalTranslateY.addListener(({ value }) => {
      currentTranslateYRef.current = value;
    });
    return () => {
      modalTranslateY.removeListener(id);
    };
  }, [modalTranslateY]);

  useEffect(() => {
    modalTranslateY.stopAnimation();
    if (visible) {
      if (currentTranslateYRef.current <= 1) {
        modalTranslateY.setValue(screenHeight);
      }
      Animated.timing(modalTranslateY, {
        toValue: 0,
        duration: 230,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    } else if (isAnimatingOut) {
      const alreadyDismissed = currentTranslateYRef.current >= screenHeight - 8;
      Animated.timing(modalTranslateY, {
        toValue: screenHeight,
        duration: alreadyDismissed ? 0 : 180,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) {
          setIsAnimatingOut(false);
        }
      });
    }
  }, [visible, isAnimatingOut, modalTranslateY, screenHeight]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onCloseRef.current();
      return true;
    });
    return () => sub.remove();
  }, [visible]);

  if (!visible && !isAnimatingOut) {
    return null;
  }

  return (
    <FullPlayerModalContent
      visible={visible}
      onClose={onClose}
      modalTranslateY={modalTranslateY}
    />
  );
}

interface FullPlayerModalContentProps extends FullPlayerModalProps {
  modalTranslateY: Animated.Value;
}

function FullPlayerModalContent({
  visible,
  onClose,
  modalTranslateY,
}: FullPlayerModalContentProps) {
  const { colors, isDark } = useTheme();
  const { isPro, openProGate } = usePro();
  const { learnerLang, learnerLangOption, t } = useI18n();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const isDesktopWeb = Platform.OS === 'web' && windowWidth >= DESKTOP_WEB_BREAKPOINT;
  const isWideWeb = Platform.OS === 'web' && windowWidth >= 760;

  const {
    currentEpisode,
    currentChannel,
    requestOpenChannel,
    addToPlayNext,
    queue,
    queueIndex,
    playNextEpisode,
    playPreviousEpisode,
    removeFromQueue,
    clearQueue,
    playQueueItem,
    isPlaying,
    durationSec,
    loadedAudioDurationSec,
    isPlayingLocalAudio,
    hasLocalAudioAvailable,
    switchToLocalAudio,
    rate,
    playbackRepeatMode,
    togglePlaybackRepeatMode,
    quickLoopSec,
    skipForwardSec,
    waveformVisible,
    volumeSliderVisible,
    autoTranscribeEnabled,
    sttLanguage,
    volume,
    setVolume,
    abLoop,
    savedAbLoops,
    togglePlayPause,
    quickLoop,
    skipForward,
    prevAction,
    nextAction,
    seekTo,
    setPlaybackRate,
    toggleAbLoopPoint,
    saveCurrentAbLoop,
    activateSavedAbLoop,
    deleteSavedAbLoop,
    clearCurrentAbLoop,
    studyModeEnabled,
    studyModeActive,
    toggleStudyMode,
    segments,
    segmentRepeatEnabled,
    toggleSegmentRepeat,
  } = usePlayer();

  const hasVadSegments = studyModeActive && segments.length > 0;
  const effectiveIsDark = studyModeActive ? true : isDark;
  const effectiveColors = studyModeActive ? FOCUS_DARK_COLORS : colors;
  const [vadSheetOpen, setVadSheetOpen] = useState(false);
  const [focusOptionsOpen, setFocusOptionsOpen] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [showLargeArtwork, setShowLargeArtwork] = useState(false);
  const [isQueueOpen, setIsQueueOpen] = useState(false);
  const [bottomControlsHeight, setBottomControlsHeight] = useState(185);
  const prevVisibleRef = useRef(visible);

  const {
    prefs: focusSubtitlePrefs,
    setSubtitlesEnabled: setFocusSubtitlesEnabled,
    setOriginalEnabled: setFocusOriginalSubtitleEnabled,
    setTranslationEnabled: setFocusTranslationSubtitleEnabled,
  } = useFocusSubtitlePrefs();
  const {
    showOriginal: focusShowOriginalSubtitle,
    showTranslation: focusShowTranslationSubtitle,
  } = resolveEffectiveSubtitleFlags(focusSubtitlePrefs);
  const [focusScreenDimmingEnabled, setFocusScreenDimmingEnabled] =
    useFocusScreenDimmingPref();

  const handleBottomControlsLayout = useCallback((e: LayoutChangeEvent) => {
    const h = Math.round(e.nativeEvent.layout.height);
    if (h > 0) {
      setBottomControlsHeight((prev) => (Math.abs(prev - h) > 1 ? h : prev));
    }
  }, []);

  const toggleQueue = useCallback(() => {
    setIsQueueOpen((prev) => !prev);
  }, []);

  const {
    isLeftHanded,
    dockHint,
    dockHeight,
    dockRef,
    dockPanResponder,
    handleDockLayout,
  } = usePlayerDock();

  const playPressHandlers = useHoldToBoostRate({
    rate,
    isPlaying,
    togglePlayPause,
    setPlaybackRate,
  });

  const handleTabSideEffect = useCallback(() => {
    setShowLargeArtwork(false);
  }, []);

  const {
    stageTab,
    selectStageTab,
    cues,
    cuesLoading,
    translatedParagraphs,
    scriptBlocks,
    scriptParagraphs,
    translating,
    translateError,
    isScriptAlreadyInTargetLang,
    scriptCopied,
    scriptSmallFont,
    scriptLargeFont,
    scriptHighlightEnabled,
    printing,
    ebookVisible,
    setEbookVisible,
    handleCopyScript,
    toggleScriptFontSize,
    toggleScriptHighlight,
    handlePrintScript,
    loadMoreTranslation,
    isTranscribing,
    transcribeProgress,
    transcribeStatusText,
    transcribeError,
    liveTranslateFallbackReason,
    sttEligibility,
    transcriptSyncIssue,
    transcriptDriftSec,
    generateTranscript,
    cancelTranscribe,
    clearTranscript,
    regenerateTranscript,
  } = useTranscript({
    currentEpisode,
    channelFeedUrl: currentChannel?.feedUrl ?? null,
    sourceLangHint: currentChannel?.language ?? null,
    learnerLang,
    learnerLangOption,
    t,
    onSelectTabSideEffect: handleTabSideEffect,
    isPlaying,
    autoTranscribeEnabled,
    sttLanguage,
    loadedAudioDurationSec,
    isPlayingLocalAudio,
    hasLocalAudioAvailable,
  });

  useEffect(() => {
    const wasVisible = prevVisibleRef.current;
    prevVisibleRef.current = visible;
    if (!visible && wasVisible) {
      setIsQueueOpen(false);
      setEbookVisible(false);
      setMoreSheetOpen(false);
      setFocusOptionsOpen(false);
      setVadSheetOpen(false);
    } else if (visible && !wasVisible) {
      setShowLargeArtwork(false);
      void selectStageTab('shownotes');
    }
  }, [visible, selectStageTab, setEbookVisible]);

  const { notifyInteraction: notifyFocusInteraction } = useFocusBatterySaver({
    active: visible && studyModeActive,
    enabled: focusScreenDimmingEnabled,
    pausedForReading: ebookVisible,
    sheetOpen: focusOptionsOpen || vadSheetOpen,
  });

  const {
    resolveTargetChannel,
    handleOpenChannelHome,
  } = useChannelEpisodes({
    visible,
    currentEpisode,
    currentChannel,
    requestOpenChannel,
    onClose,
  });

  const { isDownloaded, isDownloading, handleToggleDownload } =
    useEpisodeDownload({ currentEpisode });

  const { isSubbed: isFollowingShow, handleToggleSubscription } =
    usePlayerSubscription({
      currentEpisode,
      resolveTargetChannel,
    });

  const handleToggleFollowShow = useCallback(async () => {
    await handleToggleSubscription();
  }, [handleToggleSubscription]);

  const [isEpisodeFavorite, setIsEpisodeFavorite] = useState(() =>
    currentEpisode ? isFavorite(currentEpisode.id) : false
  );

  useEffect(() => {
    const syncFavorite = () => {
      setIsEpisodeFavorite(currentEpisode ? isFavorite(currentEpisode.id) : false);
    };
    syncFavorite();
    return subscribeFavoritesChange(syncFavorite);
  }, [currentEpisode]);

  const handleToggleEpisodeFavorite = useCallback(() => {
    if (!currentEpisode) return;
    const next = toggleFavorite(currentEpisode);
    setIsEpisodeFavorite(next);
  }, [currentEpisode]);

  const {
    bookmarkPositions,
    channelSkipIntroSec,
    channelSkipEndingSec,
    handleSetSkipIntro,
    handleRemoveSkipIntro,
    handleSetSkipEnding,
    handleRemoveSkipEnding,
    handleBookmarkSeek,
  } = usePlayerBookmarks({
    currentEpisode,
    currentChannel,
    durationSec,
    resolveTargetChannel,
    seekTo,
  });

  const handlePlayNext = useCallback(() => {
    if (!currentEpisode) return;
    addToPlayNext(currentEpisode);
  }, [currentEpisode, addToPlayNext]);

  const handleTranscriptSeek = useCallback(
    (sec: number) => {
      if (!isPlayingLocalAudio && hasLocalAudioAvailable) {
        void switchToLocalAudio(sec, true);
        return;
      }
      void seekTo(sec).then(() => {
        if (!isPlaying) {
          void togglePlayPause();
        }
      });
    },
    [
      isPlayingLocalAudio,
      hasLocalAudioAvailable,
      switchToLocalAudio,
      seekTo,
      isPlaying,
      togglePlayPause,
    ]
  );

  const openEbookUnlocked = useCallback(() => {
    if (cues.length > 0 || cuesLoading || isTranscribing) {
      setEbookVisible(true);
      return;
    }
    if (currentEpisode?.transcriptUrl) {
      void selectStageTab(stageTab === 'translate' ? 'translate' : 'script');
      setEbookVisible(true);
      return;
    }
    void selectStageTab('script');
    if (studyModeActive) {
      setEbookVisible(true);
    }
  }, [
    cues.length,
    cuesLoading,
    isTranscribing,
    currentEpisode?.transcriptUrl,
    selectStageTab,
    stageTab,
    setEbookVisible,
    studyModeActive,
  ]);

  const handleOpenEbook = useCallback(() => {
    if (!isPro) {
      openProGate(
        '이북 정독 모드',
        '원문·번역 전환, 글자 크기 조절 및 PDF 인쇄를 지원하는 이북 리더는 Podcast Books Pro 멤버십에서 이용할 수 있습니다.',
        openEbookUnlocked
      );
      return;
    }
    openEbookUnlocked();
  }, [isPro, openProGate, openEbookUnlocked]);

  const handleDismissPlayer = useCallback(() => {
    onClose();
  }, [onClose]);

  const handleToggleStudyMode = useCallback(() => {
    const toggled = toggleStudyMode();
    if (toggled) {
      setIsQueueOpen(false);
      setFocusOptionsOpen(false);
    }
    return toggled;
  }, [toggleStudyMode]);

  const handleOpenHeaderMore = useCallback(() => {
    if (!currentEpisode) return;

    if (Platform.OS === 'ios') {
      const favoriteLabel = isEpisodeFavorite
        ? '에피소드 즐겨찾기 해제'
        : '에피소드 즐겨찾기';
      const followLabel = isFollowingShow ? '쇼 팔로우 취소' : '쇼 팔로우';
      const downloadLabel = isDownloaded
        ? '다운로드된 에피소드 삭제'
        : '에피소드 다운로드';
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: [
            '취소',
            favoriteLabel,
            '쇼로 이동',
            followLabel,
            downloadLabel,
            '다음에 재생',
          ],
          cancelButtonIndex: 0,
          title: currentEpisode.title,
          message: currentEpisode.channelTitle,
        },
        (buttonIndex) => {
          if (buttonIndex === 1) {
            handleToggleEpisodeFavorite();
          } else if (buttonIndex === 2) {
            void handleOpenChannelHome();
          } else if (buttonIndex === 3) {
            void handleToggleFollowShow();
          } else if (buttonIndex === 4) {
            void handleToggleDownload();
          } else if (buttonIndex === 5) {
            handlePlayNext();
          }
        }
      );
    } else {
      setMoreSheetOpen(true);
    }
  }, [
    currentEpisode,
    isEpisodeFavorite,
    isFollowingShow,
    isDownloaded,
    handleToggleEpisodeFavorite,
    handleOpenChannelHome,
    handleToggleFollowShow,
    handleToggleDownload,
    handlePlayNext,
  ]);

  if (!currentEpisode) {
    return null;
  }

  const backdropOpacity = modalTranslateY.interpolate({
    inputRange: [0, 300],
    outputRange: [0.35, 0],
    extrapolate: 'clamp',
  });

  const canPlayPreviousEpisode =
    queue.length > 1 && (playbackRepeatMode === 'all' || queueIndex > 0);
  const canPlayNextEpisode =
    queue.length > 1 &&
    (playbackRepeatMode === 'all' || queueIndex < queue.length - 1);

  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        styles.modalBackdrop,
        isDesktopWeb && styles.modalBackdropDesktop,
      ]}
      pointerEvents={visible ? 'auto' : 'none'}
    >
      {visible && studyModeActive ? <StatusBar style="light" /> : null}
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: '#000000', opacity: backdropOpacity },
        ]}
        pointerEvents="none"
      />
      {isDesktopWeb ? (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handleDismissPlayer}
          accessibilityLabel="플레이어 닫기"
        />
      ) : null}
      <Animated.View
        onTouchStart={studyModeActive ? notifyFocusInteraction : undefined}
        style={[
          styles.root,
          isWideWeb && styles.rootWideWeb,
          isDesktopWeb && [
            styles.rootDesktopCard,
            { borderColor: effectiveColors.borderSubtle },
          ],
          {
            backgroundColor: effectiveColors.bgPrimary,
            paddingTop: isDesktopWeb ? 12 : Math.max(insets.top, 8),
            paddingBottom: isDesktopWeb ? 12 : Math.max(insets.bottom, 6),
            transform: [{ translateY: modalTranslateY }],
          },
        ]}
      >
          <PlayerHandleBar
            colors={effectiveColors}
            onClose={handleDismissPlayer}
            translateY={modalTranslateY}
            channelTitle={currentEpisode.channelTitle}
            episodeTitle={currentEpisode.title}
            artworkUrl={currentEpisode.artworkUrl}
            studyModeActive={studyModeActive}
            onExitStudyMode={handleToggleStudyMode}
            onPressChannel={() => void handleOpenChannelHome()}
            onPressMore={handleOpenHeaderMore}
          />
        <PlayerStageArea
          currentEpisode={currentEpisode}
          currentChannel={currentChannel}
          durationSec={durationSec}
          channelSkipIntroSec={channelSkipIntroSec}
          channelSkipEndingSec={channelSkipEndingSec}
          onSeek={handleBookmarkSeek}
          onSetSkipIntro={handleSetSkipIntro}
          onRemoveSkipIntro={handleRemoveSkipIntro}
          onSetSkipEnding={(sec) => void handleSetSkipEnding(sec, durationSec)}
          onRemoveSkipEnding={handleRemoveSkipEnding}
          abLoop={abLoop}
          savedAbLoops={savedAbLoops}
          onToggleAbLoopPoint={toggleAbLoopPoint}
          onSaveCurrentAbLoop={saveCurrentAbLoop}
          onActivateSavedAbLoop={activateSavedAbLoop}
          onDeleteSavedAbLoop={deleteSavedAbLoop}
          onClearCurrentAbLoop={clearCurrentAbLoop}
          showLargeArtwork={showLargeArtwork}
          setShowLargeArtwork={setShowLargeArtwork}
          stageTab={stageTab}
          selectStageTab={(tab) => void selectStageTab(tab)}
          cues={cues}
          cuesLoading={cuesLoading}
          translatedParagraphs={translatedParagraphs}
          scriptBlocks={scriptBlocks}
          scriptParagraphs={scriptParagraphs}
          translating={translating}
          translateError={translateError}
          isScriptAlreadyInTargetLang={isScriptAlreadyInTargetLang}
          scriptCopied={scriptCopied}
          scriptSmallFont={scriptSmallFont}
          scriptLargeFont={scriptLargeFont}
          scriptHighlightEnabled={scriptHighlightEnabled}
          printing={printing}
          learnerLang={learnerLang}
          learnerLangOption={learnerLangOption}
          sourceLangHint={currentChannel?.language ?? null}
          isPro={isPro}
          studyModeEnabled={studyModeEnabled}
          studyModeActive={studyModeActive}
          focusShowOriginalSubtitle={focusShowOriginalSubtitle}
          focusShowTranslationSubtitle={focusShowTranslationSubtitle}
          isDownloading={isDownloading}
          isDownloaded={isDownloaded}
          isFollowingShow={isFollowingShow}
          colors={effectiveColors}
          isDark={effectiveIsDark}
          isTranscribing={isTranscribing}
          transcribeProgress={transcribeProgress}
          transcribeStatusText={transcribeStatusText}
          transcribeError={transcribeError}
          liveTranslateFallbackReason={liveTranslateFallbackReason}
          sttEligibility={sttEligibility}
          transcriptSyncIssue={transcriptSyncIssue}
          transcriptDriftSec={transcriptDriftSec}
          onSwitchToLocalAudio={() => void switchToLocalAudio(undefined, isPlaying)}
          onToggleFontSize={toggleScriptFontSize}
          onToggleHighlight={toggleScriptHighlight}
          onPrint={() => void handlePrintScript()}
          onCopy={() => void handleCopyScript()}
          onLoadMoreTranslate={() => {
            if (!translating) {
              void loadMoreTranslation(
                scriptParagraphs,
                translatedParagraphs.length
              );
            }
          }}
          onSeekTranscript={handleTranscriptSeek}
          onToggleStudyMode={handleToggleStudyMode}
          onOpenVadSettings={() => setVadSheetOpen(true)}
          onToggleDownload={() => void handleToggleDownload()}
          onOpenChannelHome={() => void handleOpenChannelHome()}
          onToggleFollowShow={() => void handleToggleFollowShow()}
          onPlayNext={handlePlayNext}
          onGenerateTranscript={() => void generateTranscript()}
          onCancelTranscribe={cancelTranscribe}
          onClearTranscript={clearTranscript}
          onRegenerateTranscript={() => void regenerateTranscript()}
          onOpenEbook={studyModeActive ? handleOpenEbook : undefined}
          onClose={handleDismissPlayer}
        />

        {/* 하단 컨트롤 그룹: 집중모드는 파형 + 슬라이더 + 슬림 바, 일반모드는 슬라이더 + 2줄 도크 */}
        <View
          style={styles.bottomControls}
          onLayout={handleBottomControlsLayout}
        >
          {studyModeActive && waveformVisible ? (
            <StudyWaveformBar
              bookmarkPositions={bookmarkPositions}
              onOpenSettings={() => setVadSheetOpen(true)}
              colors={effectiveColors}
              isDark={effectiveIsDark}
            />
          ) : null}

          <PlayerProgressBar
            durationSec={durationSec}
            abLoop={abLoop}
            colors={effectiveColors}
            bookmarks={bookmarkPositions}
            onSeek={(sec) => void seekTo(sec)}
          />

          <PlayerControllerBar
            studyModeActive={studyModeActive}
            hasVadSegments={hasVadSegments}
            isLeftHanded={isLeftHanded}
            isPlaying={isPlaying}
            rate={rate}
            playbackRepeatMode={playbackRepeatMode}
            quickLoopSec={quickLoopSec}
            skipForwardSec={skipForwardSec}
            abLoop={abLoop}
            isEpisodeListOpen={isQueueOpen}
            studyModeEnabled={studyModeEnabled}
            isPro={isPro}
            segmentsCount={segments.length}
            segmentRepeatEnabled={segmentRepeatEnabled}
            dockHint={dockHint}
            colors={effectiveColors}
            isDark={effectiveIsDark}
            dockRef={dockRef}
            dockPanHandlers={dockPanResponder.panHandlers}
            onLayout={handleDockLayout}
            onPrev={() => void prevAction()}
            onNext={() => void nextAction()}
            onQuickLoop={() => {
              void quickLoop();
            }}
            onSkipForward={() => {
              void skipForward();
            }}
            onFastSkip={() => {
              void skipForward(60);
            }}
            playPressHandlers={playPressHandlers}
            onCycleRate={() => cyclePlaybackRate(rate, setPlaybackRate, studyModeActive)}
            onTogglePlaybackRepeatMode={togglePlaybackRepeatMode}
            onToggleSegmentRepeat={toggleSegmentRepeat}
            onToggleAbLoop={toggleAbLoopPoint}
            onToggleEpisodeList={toggleQueue}
            onToggleStudyMode={handleToggleStudyMode}
            onOpenVadSettings={() => setVadSheetOpen(true)}
            onOpenFocusOptions={
              studyModeActive
                ? () => {
                    notifyFocusInteraction();
                    setFocusOptionsOpen(true);
                  }
                : undefined
            }
            onOpenEbook={studyModeActive ? handleOpenEbook : undefined}
            onClose={handleDismissPlayer}
            canPlayPreviousEpisode={canPlayPreviousEpisode}
            canPlayNextEpisode={canPlayNextEpisode}
            onPlayPreviousEpisode={() => void playPreviousEpisode()}
            onPlayNextEpisode={() => void playNextEpisode()}
            middleSlot={
              volumeSliderVisible ? (
                <PlayerVolumeSlider
                  volume={volume}
                  colors={effectiveColors}
                  onChangeVolume={setVolume}
                />
              ) : undefined
            }
          />
        </View>

        <PlayerQueueOverlay
          visible={isQueueOpen && !studyModeActive}
          currentEpisode={currentEpisode}
          queue={queue}
          queueIndex={queueIndex}
          isPlaying={isPlaying}
          dockHeight={dockHeight}
          bottomControlsHeight={bottomControlsHeight}
          insetsTop={insets.top}
          insetsBottom={insets.bottom}
          colors={colors}
          isDark={isDark}
          onClose={toggleQueue}
          onPlayQueueItem={(idx) => void playQueueItem(idx)}
          onRemoveFromQueue={removeFromQueue}
          onClearQueue={clearQueue}
          onTogglePlayPause={() => void togglePlayPause()}
        />

        <PlayerEbookModal
          visible={studyModeActive && ebookVisible}
          episode={currentEpisode}
          stageTab={stageTab === 'translate' ? 'translate' : 'script'}
          cuesLoading={cuesLoading}
          translating={translating}
          translateError={translateError}
          isScriptAlreadyInTargetLang={isScriptAlreadyInTargetLang}
          translatedParagraphs={translatedParagraphs}
          scriptBlocks={scriptBlocks}
          scriptParagraphs={scriptParagraphs}
          scriptSmallFont={scriptSmallFont}
          scriptLargeFont={scriptLargeFont}
          scriptHighlightEnabled={scriptHighlightEnabled}
          scriptCopied={scriptCopied}
          printing={printing}
          learnerLang={learnerLang}
          learnerLangOption={learnerLangOption}
          colors={effectiveColors}
          isDark={effectiveIsDark}
          insetsTop={insets.top}
          insetsBottom={insets.bottom}
          onClose={() => setEbookVisible(false)}
          onSelectTab={(tab) => void selectStageTab(tab)}
          onToggleFontSize={toggleScriptFontSize}
          onToggleHighlight={toggleScriptHighlight}
          onPrint={() => void handlePrintScript()}
          onCopy={() => void handleCopyScript()}
          onLoadMoreTranslate={() => {
            if (!translating) {
              void loadMoreTranslation(
                scriptParagraphs,
                translatedParagraphs.length
              );
            }
          }}
          onSeekTime={handleTranscriptSeek}
          onSeek={(sec) => void seekTo(sec)}
        />

        <FocusOptionsSheet
          visible={studyModeActive && focusOptionsOpen}
          episodeTitle={currentEpisode.title}
          colors={effectiveColors}
          isDark={effectiveIsDark}
          subtitlesEnabled={focusSubtitlePrefs.subtitlesEnabled}
          originalSubtitleEnabled={focusSubtitlePrefs.originalEnabled}
          translationSubtitleEnabled={focusSubtitlePrefs.translationEnabled}
          isSameLanguage={isScriptAlreadyInTargetLang}
          screenDimmingEnabled={focusScreenDimmingEnabled}
          canPlayPreviousEpisode={canPlayPreviousEpisode}
          canPlayNextEpisode={canPlayNextEpisode}
          onClose={() => setFocusOptionsOpen(false)}
          onToggleSubtitles={setFocusSubtitlesEnabled}
          onToggleOriginalSubtitle={setFocusOriginalSubtitleEnabled}
          onToggleTranslationSubtitle={setFocusTranslationSubtitleEnabled}
          onToggleScreenDimming={setFocusScreenDimmingEnabled}
          onPlayPreviousEpisode={() => void playPreviousEpisode()}
          onPlayNextEpisode={() => void playNextEpisode()}
          onSwitchToNormalMode={handleToggleStudyMode}
        />

        <VadQuickSettingsSheet
          visible={vadSheetOpen}
          onClose={() => setVadSheetOpen(false)}
          colors={effectiveColors}
          isDark={effectiveIsDark}
        />

        <PlayerMoreOptionsSheet
          visible={moreSheetOpen}
          episode={currentEpisode}
          colors={colors}
          isDark={isDark}
          isFavorite={isEpisodeFavorite}
          isDownloading={isDownloading}
          isDownloaded={isDownloaded}
          isFollowingShow={isFollowingShow}
          onClose={() => setMoreSheetOpen(false)}
          onToggleFavorite={handleToggleEpisodeFavorite}
          onOpenChannelHome={() => void handleOpenChannelHome()}
          onToggleFollowShow={() => void handleToggleFollowShow()}
          onPlayNext={handlePlayNext}
          onToggleDownload={() => void handleToggleDownload()}
        />
      </Animated.View>
    </View>
  );
}

export default FullPlayerModal;

const styles = StyleSheet.create({
  modalBackdrop: {
    backgroundColor: 'transparent',
    zIndex: 1000,
    elevation: 24,
  },
  modalBackdropDesktop: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  root: {
    flex: 1,
    paddingHorizontal: 14,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    overflow: 'hidden',
  },
  rootWideWeb: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  rootDesktopCard: {
    maxWidth: 740,
    maxHeight: '92%',
    borderRadius: 22,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.32,
    shadowRadius: 34,
  },
  bottomControls: {
    marginTop: 6,
    gap: 4,
  },
});
