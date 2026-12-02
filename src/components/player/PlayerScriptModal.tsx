import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
  TouchableOpacity,
  Animated,
  StyleSheet,
  FlatList,
  Platform,
  LayoutChangeEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  PlayerLoopMode,
  RepeatMode,
  Sentence,
} from '../../types';
import { findSentenceIndexByTime } from '../../data/videos';
import { PlayerPlaylistMiniControls } from './PlayerPlaylistMiniControls';
import { IosSegmentedTabs, IosSegmentedTabItem } from './IosSegmentedTabs';
import { usePlaylistSheetPan } from '../../hooks/player/usePlaylistSheetPan';
import { styles, HUB_TOKENS } from './PlayerQueueTrackmarkModal.styles';
import { ALL_MODAL_ORIENTATIONS } from '../../core/fullscreenNotchMetrics';

const MAX_SCROLL_TO_INDEX_RETRIES = 5;
const FALLBACK_AVERAGE_ITEM_LENGTH = 76;

export type PlayerScriptTab = 'script' | 'translation';

interface ScriptSentenceRowProps {
  sentence: Sentence;
  index: number;
  isCurrent: boolean;
  onSelect: (time: number, index: number) => void;
  mode: PlayerScriptTab;
}

const ScriptSentenceRow: React.FC<ScriptSentenceRowProps> = React.memo(
  ({ sentence, index, isCurrent, onSelect, mode }) => {
    const isTranslation = mode === 'translation';
    const displayText = isTranslation && sentence.ko && sentence.ko.trim().length > 0
      ? sentence.ko
      : sentence.text;

    return (
      <TouchableOpacity
        style={styles.scriptSentenceRow}
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          onSelect(sentence.start, index);
        }}
        activeOpacity={0.65}
        accessibilityRole="button"
        accessibilityLabel={displayText}
        accessibilityState={{ selected: isCurrent }}
      >
        <Text style={[styles.scriptText, isCurrent && styles.scriptTextActive]}>
          {displayText}
        </Text>
      </TouchableOpacity>
    );
  },
  (prev, next) => {
    return (
      prev.mode === next.mode &&
      prev.isCurrent === next.isCurrent &&
      prev.sentence.text === next.sentence.text &&
      prev.sentence.ko === next.sentence.ko &&
      prev.sentence.start === next.sentence.start &&
      prev.index === next.index
    );
  }
);

ScriptSentenceRow.displayName = 'ScriptSentenceRow';

export interface PlayerScriptModalProps {
  visible: boolean;
  initialTab?: PlayerScriptTab;
  onClose: () => void;

  // 1. 자막 스크립트
  sentences?: Sentence[];
  currentSentenceIndex?: number;
  onSeekToSentence?: (time: number, index?: number) => void;

  // 2. 재생목록 이동 연동 (미니 컨트롤러 이전/다음 곡 버튼)
  queueCurrentIndex?: number;
  queueTotalCount?: number;
  onPlayQueueItem?: (index: number) => void;

  // 3. 미니 재생 컨트롤러 연동
  currentTime?: number;
  duration?: number;
  isPlaying?: boolean;
  onTogglePlay?: () => void;
  onSeek?: (time: number) => void;
  onPrevSectionOrStart?: () => void;
  onNextSentence?: () => void;
  speed?: number;
  onSetSpeed?: (speed: number) => void;
  loopMode?: PlayerLoopMode;
  onCycleLoopMode?: () => void;
  repeatMode?: RepeatMode;
  onToggleRepeat?: () => void;
  hasSegments?: boolean;
  mediaSeekSeconds?: number;
}

export const PlayerScriptModal: React.FC<PlayerScriptModalProps> = React.memo(({
  visible,
  initialTab = 'script',
  onClose,
  sentences = [],
  currentSentenceIndex = -1,
  onSeekToSentence,
  queueCurrentIndex = -1,
  queueTotalCount = 0,
  onPlayQueueItem,
  currentTime = 0,
  duration = 0,
  isPlaying = false,
  onTogglePlay,
  onSeek,
  onPrevSectionOrStart,
  onNextSentence,
  speed = 1.0,
  onSetSpeed,
  loopMode = 'all',
  onCycleLoopMode,
  repeatMode = 'off',
  onToggleRepeat,
  hasSegments = true,
  mediaSeekSeconds = 3,
}) => {
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<PlayerScriptTab>(initialTab);
  const flatListRef = useRef<FlatList<Sentence>>(null);
  const isUserDraggingRef = useRef(false);
  const resumeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const scrollRetryCountRef = useRef(0);
  const pendingScrollRef = useRef<{ index: number; animated: boolean } | null>(null);
  const hasListLayoutRef = useRef(false);
  const awaitingLayoutRef = useRef(false);
  const [showFloatingLocate, setShowFloatingLocate] = useState(false);

  useEffect(() => {
    if (visible && initialTab) {
      setActiveTab(initialTab);
    }
  }, [visible, initialTab]);

  const { heightAnim, dragTranslateY, panResponder, handleClose } = usePlaylistSheetPan({
    visible,
    onClose,
  });

  // 현재 재생 중인 활성 문장 인덱스 도출
  const activeIndex = currentSentenceIndex >= 0
    ? currentSentenceIndex
    : findSentenceIndexByTime(sentences, currentTime);

  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;
  const sentencesRef = useRef(sentences);
  sentencesRef.current = sentences;

  const hasAnyTranslation = activeTab === 'translation'
    ? Boolean(sentences && sentences.some((s) => s.ko && s.ko.trim().length > 0))
    : true;
  const isEmptyScript = !sentences || sentences.length === 0 || !hasAnyTranslation;

  const clearPendingScrollTimers = useCallback(() => {
    if (scrollRetryTimerRef.current) {
      clearTimeout(scrollRetryTimerRef.current);
      scrollRetryTimerRef.current = null;
    }
    if (scrollRafRef.current !== null) {
      cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = null;
    }
  }, []);

  const scheduleFallbackOffsetAndRetry = useCallback((
    targetIdx: number,
    averageItemLength: number,
    animated: boolean
  ) => {
    const list = flatListRef.current;
    const currentSentences = sentencesRef.current;
    if (!list || !currentSentences || currentSentences.length === 0) return;
    if (scrollRetryCountRef.current >= MAX_SCROLL_TO_INDEX_RETRIES) {
      pendingScrollRef.current = null;
      return;
    }

    scrollRetryCountRef.current += 1;
    const avgLen = averageItemLength > 0 ? averageItemLength : FALLBACK_AVERAGE_ITEM_LENGTH;
    const approxOffset = Math.max(0, avgLen * targetIdx - 80);

    // 미측정 영역까지 즉시 점프해 대상 문장 주변 셀 높이를 측정시킨 뒤 scrollToIndex를 재시도합니다.
    list.scrollToOffset({
      offset: approxOffset,
      animated: false,
    });
    list.recordInteraction?.();

    if (scrollRetryTimerRef.current) {
      clearTimeout(scrollRetryTimerRef.current);
    }
    scrollRetryTimerRef.current = setTimeout(() => {
      scrollRetryTimerRef.current = null;
      if (isUserDraggingRef.current) return;
      const latestSentences = sentencesRef.current;
      if (!latestSentences || latestSentences.length === 0) return;
      const clampedTarget = Math.max(0, Math.min(targetIdx, latestSentences.length - 1));
      try {
        flatListRef.current?.scrollToIndex({
          index: clampedTarget,
          viewPosition: 0.3,
          animated,
        });
      } catch {
        // 다음 onScrollToIndexFailed 또는 레이아웃 측정 대기
      }
    }, 60);
  }, []);

  const performScrollToIndex = useCallback((targetIdx: number, animated: boolean) => {
    const currentSentences = sentencesRef.current;
    if (!currentSentences || currentSentences.length === 0) return;
    const clampedIdx = Math.max(0, Math.min(targetIdx, currentSentences.length - 1));
    pendingScrollRef.current = { index: clampedIdx, animated };

    if (!flatListRef.current || !hasListLayoutRef.current) {
      awaitingLayoutRef.current = true;
      return;
    }

    awaitingLayoutRef.current = false;
    try {
      flatListRef.current.scrollToIndex({
        index: clampedIdx,
        viewPosition: 0.3,
        animated,
      });
    } catch {
      scheduleFallbackOffsetAndRetry(clampedIdx, FALLBACK_AVERAGE_ITEM_LENGTH, animated);
    }
  }, [scheduleFallbackOffsetAndRetry]);

  // 활성 문장으로 부드럽게 스크롤 (첫 탭 한 번으로 정확히 안착)
  const scrollToCurrent = useCallback(() => {
    const currentSentences = sentencesRef.current;
    if (!currentSentences || currentSentences.length === 0) return;

    const latestIdx = activeIndexRef.current;
    const targetIdx = Math.max(0, Math.min(latestIdx, currentSentences.length - 1));

    isUserDraggingRef.current = false;
    setShowFloatingLocate(false);
    if (resumeTimeoutRef.current) {
      clearTimeout(resumeTimeoutRef.current);
      resumeTimeoutRef.current = null;
    }
    clearPendingScrollTimers();
    scrollRetryCountRef.current = 0;

    // 플로팅 버튼 언마운트/레이아웃 반영 직후 실행해 첫 탭 유실 방지
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      performScrollToIndex(targetIdx, true);
    });
  }, [clearPendingScrollTimers, performScrollToIndex]);

  // 시트가 닫히거나 빈 상태로 전환되면 스크롤/레이아웃 상태 초기화
  useEffect(() => {
    if (!visible || isEmptyScript) {
      hasListLayoutRef.current = false;
      awaitingLayoutRef.current = false;
    }
    if (!visible) {
      isUserDraggingRef.current = false;
      pendingScrollRef.current = null;
      scrollRetryCountRef.current = 0;
      if (resumeTimeoutRef.current) {
        clearTimeout(resumeTimeoutRef.current);
        resumeTimeoutRef.current = null;
      }
      clearPendingScrollTimers();
      setShowFloatingLocate((prev) => (prev ? false : prev));
    }
  }, [visible, isEmptyScript, clearPendingScrollTimers]);

  // 문장 인덱스/모드 변경 시 자동 스크롤 추적 (사용자 직접 드래그 중에는 중단)
  useEffect(() => {
    if (!visible) return;
    if (isUserDraggingRef.current) return;
    if (!sentences || sentences.length === 0) return;
    if (activeIndex < 0 || activeIndex >= sentences.length) return;

    clearPendingScrollTimers();
    scrollRetryCountRef.current = 0;
    performScrollToIndex(activeIndex, true);
  }, [visible, activeIndex, sentences, activeTab, clearPendingScrollTimers, performScrollToIndex]);

  // 컴포넌트 언마운트 시 타이머 정리
  useEffect(() => {
    return () => {
      if (resumeTimeoutRef.current) {
        clearTimeout(resumeTimeoutRef.current);
      }
      clearPendingScrollTimers();
    };
  }, [clearPendingScrollTimers]);

  const handleScrollBeginDrag = useCallback(() => {
    isUserDraggingRef.current = true;
    awaitingLayoutRef.current = false;
    pendingScrollRef.current = null;
    clearPendingScrollTimers();
    if (resumeTimeoutRef.current) clearTimeout(resumeTimeoutRef.current);
    setShowFloatingLocate(true);
  }, [clearPendingScrollTimers]);

  const handleScrollEnd = useCallback(() => {
    if (resumeTimeoutRef.current) clearTimeout(resumeTimeoutRef.current);
    resumeTimeoutRef.current = setTimeout(() => {
      isUserDraggingRef.current = false;
      setShowFloatingLocate(false);
    }, 4000);
  }, []);

  const handleListLayout = useCallback((e: LayoutChangeEvent) => {
    if (e.nativeEvent.layout.height <= 0) return;
    hasListLayoutRef.current = true;
    flatListRef.current?.recordInteraction?.();

    const pending = pendingScrollRef.current;
    if (awaitingLayoutRef.current && pending && !isUserDraggingRef.current) {
      awaitingLayoutRef.current = false;
      performScrollToIndex(pending.index, pending.animated);
    }
  }, [performScrollToIndex]);

  const handleScrollToIndexFailed = useCallback((info: {
    index: number;
    highestMeasuredFrameIndex: number;
    averageItemLength: number;
  }) => {
    if (isUserDraggingRef.current) return;
    const targetIdx = pendingScrollRef.current?.index ?? info.index;
    const animated = pendingScrollRef.current?.animated ?? true;
    scheduleFallbackOffsetAndRetry(targetIdx, info.averageItemLength, animated);
  }, [scheduleFallbackOffsetAndRetry]);

  const originalSpeedRef = useRef<number>(speed);
  const handlePlayBtnLongPress = useCallback(() => {
    originalSpeedRef.current = speed;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    onSetSpeed?.(0.8);
  }, [speed, onSetSpeed]);

  const handlePlayBtnPressOut = useCallback(() => {
    onSetSpeed?.(originalSpeedRef.current);
  }, [onSetSpeed]);

  const handlePlayPreviousTrack = useCallback(() => {
    if (queueTotalCount > 0 && onPlayQueueItem) {
      if (queueCurrentIndex > 0) {
        onPlayQueueItem(queueCurrentIndex - 1);
      } else {
        onPlayQueueItem(queueTotalCount - 1);
      }
    } else if (onSeek) {
      onSeek(0);
    }
  }, [queueCurrentIndex, queueTotalCount, onPlayQueueItem, onSeek]);

  const handlePlayNextTrack = useCallback(() => {
    if (queueTotalCount > 0 && onPlayQueueItem) {
      if (queueCurrentIndex < queueTotalCount - 1) {
        onPlayQueueItem(queueCurrentIndex + 1);
      } else {
        onPlayQueueItem(0);
      }
    } else if (onSeek) {
      onSeek(0);
    }
  }, [queueCurrentIndex, queueTotalCount, onPlayQueueItem, onSeek]);

  const handlePrevStepLongPress = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    handlePlayPreviousTrack();
  }, [handlePlayPreviousTrack]);

  const handleNextStepLongPress = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    handlePlayNextTrack();
  }, [handlePlayNextTrack]);

  const handleSelectSentenceAction = useCallback(
    (time: number, index: number) => {
      if (onSeekToSentence) {
        onSeekToSentence(time, index);
      } else if (onSeek) {
        onSeek(time);
      }
    },
    [onSeekToSentence, onSeek]
  );

  const renderSentenceItem = useCallback(({ item, index }: { item: Sentence; index: number }) => {
    return (
      <ScriptSentenceRow
        sentence={item}
        index={index}
        isCurrent={index === activeIndex}
        onSelect={handleSelectSentenceAction}
        mode={activeTab}
      />
    );
  }, [activeIndex, handleSelectSentenceAction, activeTab]);

  const keyExtractor = useCallback((item: Sentence, index: number) => {
    return `${item.start}-${index}`;
  }, []);

  const scriptTabItems = useMemo<readonly IosSegmentedTabItem<PlayerScriptTab>[]>(
    () => [
      {
        key: 'script',
        label: '대본',
        accessibilityLabel: `원어 대본 탭, 총 ${sentences.length}개 문장`,
      },
      {
        key: 'translation',
        label: '번역',
        accessibilityLabel: `한국어 번역 탭, 총 ${sentences.length}개 문장`,
      },
    ],
    [sentences.length]
  );

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={handleClose}
      supportedOrientations={ALL_MODAL_ORIENTATIONS}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />

        <Animated.View style={{ width: '100%', transform: [{ translateY: dragTranslateY }] }}>
          <Animated.View
            style={[
              styles.sheet,
              {
                backgroundColor: HUB_TOKENS.sheetBg,
                borderColor: HUB_TOKENS.sheetBorder,
                height: heightAnim,
                paddingBottom: onTogglePlay ? 0 : Math.max(insets.bottom, 12),
              },
            ]}
          >
            {/* 1. 상단 그랩 바 */}
            <View
              style={styles.grabberWrap}
              {...panResponder.panHandlers}
              hitSlop={{ top: 12, bottom: 4, left: 16, right: 16 }}
            >
              <View style={[styles.grabber, { backgroundColor: HUB_TOKENS.dragPill }]} />
            </View>

            {/* 2. 헤더: [닫기] | [대본 / 번역] | [현재 재생 위치 이동] */}
            <View style={[styles.header, { borderBottomColor: HUB_TOKENS.headerBorder }]}>
              <View style={styles.headerLeft}>
                <TouchableOpacity
                  style={[styles.headerCloseBtn, { backgroundColor: HUB_TOKENS.closeBtnBg }]}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    handleClose();
                  }}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  activeOpacity={0.6}
                  accessibilityLabel="스크립트 창 닫기"
                >
                  <Ionicons name="chevron-down" size={20} color={HUB_TOKENS.textPrimary} />
                </TouchableOpacity>
              </View>

              <View style={styles.headerCenter}>
                <IosSegmentedTabs
                  items={scriptTabItems}
                  activeKey={activeTab}
                  onChange={setActiveTab}
                />
              </View>

              <View style={styles.headerRight}>
                {sentences.length > 0 ? (
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      scrollToCurrent();
                    }}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    activeOpacity={0.6}
                    accessibilityLabel="현재 재생 위치로 이동"
                    style={[styles.headerCloseBtn, { backgroundColor: HUB_TOKENS.closeBtnBg }]}
                  >
                    <Ionicons name="locate-outline" size={17} color={HUB_TOKENS.accent} />
                  </TouchableOpacity>
                ) : (
                  <View style={{ width: 36 }} />
                )}
              </View>
            </View>

            {/* 3. 자막 스크립트 본문 */}
            <View style={{ flex: 1 }}>
              {isEmptyScript ? (
                <View style={styles.emptyContainer}>
                  <Ionicons
                    name={activeTab === 'translation' ? 'globe-outline' : 'document-text-outline'}
                    size={36}
                    color={HUB_TOKENS.textMuted}
                    style={{ marginBottom: 8 }}
                  />
                  <Text style={[styles.emptyText, { color: HUB_TOKENS.textSecondary }]}>
                    {activeTab === 'translation'
                      ? `한국어 번역 자막이 없습니다.\n자막 번역이 완료된 영상에서 확인하실 수 있습니다.`
                      : `표시할 원어 스크립트가 없습니다.\n자막이 있는 영상에서 스크립트를 확인할 수 있습니다.`}
                  </Text>
                </View>
              ) : (
                <View style={styles.contentContainer}>
                  <FlatList
                    ref={flatListRef}
                    data={sentences}
                    renderItem={renderSentenceItem}
                    keyExtractor={keyExtractor}
                    extraData={`${activeIndex}_${activeTab}`}
                    initialNumToRender={15}
                    maxToRenderPerBatch={10}
                    windowSize={5}
                    removeClippedSubviews={Platform.OS === 'android'}
                    contentContainerStyle={{ paddingVertical: 16, paddingBottom: 36 }}
                    showsVerticalScrollIndicator={false}
                    onLayout={handleListLayout}
                    onScrollBeginDrag={handleScrollBeginDrag}
                    onScrollEndDrag={handleScrollEnd}
                    onMomentumScrollEnd={handleScrollEnd}
                    onScrollToIndexFailed={handleScrollToIndexFailed}
                  />

                  {/* 사용자 수동 스크롤 시 나타나는 현재 위치 복귀 플로팅 버튼 */}
                  {showFloatingLocate && (
                    <View style={styles.scriptFloatLocateWrap}>
                      <TouchableOpacity
                        style={styles.scriptFloatLocateBtn}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                          scrollToCurrent();
                        }}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityLabel="현재 재생 문장 위치로 이동"
                      >
                        <Ionicons name="locate" size={14} color={HUB_TOKENS.accent} />
                        <Text style={styles.scriptFloatLocateText}>현재 재생 위치</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              )}
            </View>

            {/* 4. 하단 간이 재생 컨트롤러 */}
            {onTogglePlay && (
              <PlayerPlaylistMiniControls
                currentIndex={queueCurrentIndex}
                totalCount={queueTotalCount}
                currentTime={currentTime}
                duration={duration}
                isPlaying={isPlaying}
                onTogglePlay={onTogglePlay}
                onSeek={onSeek ?? (() => {})}
                onPrevSectionOrStart={onPrevSectionOrStart ?? (() => {})}
                onNextSentence={onNextSentence ?? (() => {})}
                onPlayPreviousTrack={handlePlayPreviousTrack}
                onPlayNextTrack={handlePlayNextTrack}
                onPrevStepLongPress={handlePrevStepLongPress}
                onNextStepLongPress={handleNextStepLongPress}
                onPlayBtnLongPress={onSetSpeed ? handlePlayBtnLongPress : undefined}
                onPlayBtnPressOut={onSetSpeed ? handlePlayBtnPressOut : undefined}
                loopMode={loopMode}
                onCycleLoopMode={onCycleLoopMode}
                repeatMode={repeatMode}
                onToggleRepeat={onToggleRepeat}
                hasSegments={hasSegments}
                mediaSeekSeconds={mediaSeekSeconds}
              />
            )}
          </Animated.View>
        </Animated.View>
      </View>
    </Modal>
  );
});

PlayerScriptModal.displayName = 'PlayerScriptModal';
