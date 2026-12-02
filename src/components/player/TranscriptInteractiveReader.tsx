import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  type StyleProp,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ViewStyle,
} from 'react-native';
import { LocateFixed } from 'lucide-react-native';
import { usePlayerPosition } from '../../context/player/contexts';
import { FONTS } from '../../theme/tokens';
import type { TranscriptBlockItem, ScriptTypography } from './playerUtils';
import type { ThemeColors } from './types';

interface MonochromePalette {
  untimed: string;
  activeCue: string;
  activeCueBg: string;
  activeCuePast: string;
  activeCueUpcoming: string;
  pastBlock: string;
  upcomingBlock: string;
}

interface ActivePosition {
  blockIdx: number;
  cueIdx: number;
  lastPassedBlockIdx: number;
}

function findActivePosition(
  blocks: TranscriptBlockItem[],
  positionSec: number
): ActivePosition {
  let activeBlockIdx = -1;
  let activeCueIdx = -1;
  let lastPassedBlockIdx = -1;

  for (let bIdx = 0; bIdx < blocks.length; bIdx += 1) {
    const block = blocks[bIdx];
    if (block.startSec < 0) continue;

    if (block.startSec <= positionSec + 0.02) {
      lastPassedBlockIdx = bIdx;
    }

    if (positionSec < block.startSec - 0.02 || positionSec > block.endSec + 0.25) {
      continue;
    }

    const cues = block.cues;
    for (let cIdx = 0; cIdx < cues.length; cIdx += 1) {
      const cue = cues[cIdx];
      if (cue.startSec < 0) continue;
      if (positionSec >= cue.startSec - 0.02 && positionSec <= cue.endSec + 0.25) {
        activeBlockIdx = bIdx;
        activeCueIdx = cIdx;
      }
    }
  }

  return {
    blockIdx: activeBlockIdx,
    cueIdx: activeCueIdx,
    lastPassedBlockIdx,
  };
}

interface TranscriptBlockRowProps {
  block: TranscriptBlockItem;
  blockIndex: number;
  isActiveBlock: boolean;
  isPastBlock: boolean;
  activeCueIdx: number;
  highlightEnabled: boolean;
  lyricsStyle?: boolean;
  accentColor?: string;
  isDark?: boolean;
  typo: ScriptTypography;
  palette: MonochromePalette;
  onSeekTime: (sec: number) => void;
}

const TranscriptBlockRow = React.memo(function TranscriptBlockRow({
  block,
  isActiveBlock,
  isPastBlock,
  activeCueIdx,
  highlightEnabled,
  lyricsStyle = false,
  accentColor,
  isDark = false,
  typo,
  palette,
  onSeekTime,
}: TranscriptBlockRowProps) {
  const baseTextStyle = useMemo(
    () => ({
      fontFamily: FONTS.medium,
      fontWeight: '500' as const,
      fontSize: typo.fontSize,
      lineHeight: typo.lineHeight,
      letterSpacing: typo.letterSpacing,
    }),
    [typo.fontSize, typo.lineHeight, typo.letterSpacing]
  );

  // If untimed or highlighting disabled without word seek, or timed without active highlight:
  const defaultBlockColor =
    block.startSec < 0 || !highlightEnabled
      ? palette.untimed
      : isPastBlock
        ? palette.pastBlock
        : palette.upcomingBlock;

  const textNode = (
    <Text style={[baseTextStyle, { color: defaultBlockColor }]}>
      {block.cues.map((cue, cIdx) => {
        const cuePrefix = cIdx > 0 ? ' ' : '';
        const isCueTimed = cue.startSec >= 0;
        const isThisCueActive = isActiveBlock && cIdx === activeCueIdx;
        let cueColor = defaultBlockColor;
        let cueBg: string | undefined;

        if (highlightEnabled && isCueTimed) {
          if (isThisCueActive) {
            cueColor = palette.activeCue;
            // In lyricsStyle, single-cue blocks (e.g. translated paragraph) already have card tint;
            // multi-cue blocks highlight the active sentence within the paragraph card.
            cueBg =
              lyricsStyle && block.cues.length <= 1
                ? undefined
                : palette.activeCueBg;
          } else if (isActiveBlock && activeCueIdx >= 0) {
            cueColor =
              cIdx < activeCueIdx
                ? palette.activeCuePast
                : palette.activeCueUpcoming;
          }
        }

        return (
          <React.Fragment key={`${block.id}_c_${cIdx}`}>
            {cuePrefix}
            <Text
              onPress={
                isCueTimed
                  ? () => onSeekTime(Math.max(0, cue.startSec - 0.05))
                  : undefined
              }
              style={
                cueBg
                  ? { color: cueColor, backgroundColor: cueBg }
                  : { color: cueColor }
              }
            >
              {cue.text}
            </Text>
          </React.Fragment>
        );
      })}
    </Text>
  );

  if (!lyricsStyle) {
    return textNode;
  }

  const isHighlightedLine = isActiveBlock && highlightEnabled;
  const activeBg = isDark
    ? 'rgba(255, 255, 255, 0.07)'
    : 'rgba(17, 24, 39, 0.05)';
  const rowContent = (
    <View
      style={[
        styles.lyricsLine,
        isHighlightedLine && {
          backgroundColor: activeBg,
          borderLeftColor: accentColor ?? (isDark ? '#F59E0B' : '#111827'),
        },
      ]}
    >
      {textNode}
    </View>
  );

  if (block.startSec >= 0) {
    return (
      <Pressable onPress={() => onSeekTime(Math.max(0, block.startSec - 0.05))}>
        {rowContent}
      </Pressable>
    );
  }
  return rowContent;
});

interface TranscriptSelectionViewProps {
  selectionText: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  selectionTextColor: string;
  selectionColor: string;
  isEbook: boolean;
  contentContainerStyle?: StyleProp<ViewStyle>;
  headerElement?: React.ReactElement | null;
  footerElement?: React.ReactElement | null;
  anchorRatioRef: React.MutableRefObject<number>;
  pendingRestoreRef: React.MutableRefObject<boolean>;
}

const TranscriptSelectionView = React.memo(function TranscriptSelectionView({
  selectionText,
  fontSize,
  lineHeight,
  letterSpacing,
  selectionTextColor,
  selectionColor,
  isEbook,
  contentContainerStyle,
  headerElement = null,
  footerElement = null,
  anchorRatioRef,
  pendingRestoreRef,
}: TranscriptSelectionViewProps) {
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const metricsRef = useRef({ contentH: 0, viewportH: 0 });
  const didScrollRef = useRef(false);

  useEffect(() => {
    didScrollRef.current = false;
  }, [selectionText]);

  const tryRestoreScroll = useCallback(() => {
    if (!pendingRestoreRef.current || didScrollRef.current) {
      return;
    }
    const { contentH, viewportH } = metricsRef.current;
    if (contentH <= 0 || viewportH <= 0) return;
    didScrollRef.current = true;
    pendingRestoreRef.current = false;
    const maxScroll = Math.max(0, contentH - viewportH);
    const targetY = Math.min(maxScroll, Math.max(0, anchorRatioRef.current * maxScroll));
    if (targetY > 4) {
      scrollRef.current?.scrollTo({ y: targetY, animated: false });
    }
  }, [anchorRatioRef, pendingRestoreRef]);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
      const maxScroll = Math.max(1, contentSize.height - layoutMeasurement.height);
      anchorRatioRef.current = Math.min(1, Math.max(0, contentOffset.y / maxScroll));
    },
    [anchorRatioRef]
  );

  const scrollContentStyle = useMemo(
    () => [styles.defaultContent, contentContainerStyle],
    [contentContainerStyle]
  );

  const inputStyle = useMemo(
    () => [
      styles.selectionInput,
      {
        fontSize,
        lineHeight,
        letterSpacing,
        color: selectionTextColor,
      },
    ],
    [fontSize, lineHeight, letterSpacing, selectionTextColor]
  );

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.fill}
      contentContainerStyle={scrollContentStyle}
      showsVerticalScrollIndicator
      keyboardShouldPersistTaps="handled"
      onScroll={handleScroll}
      scrollEventThrottle={64}
      onLayout={(e) => {
        metricsRef.current.viewportH = e.nativeEvent.layout.height;
        tryRestoreScroll();
      }}
      onContentSizeChange={(_, h) => {
        metricsRef.current.contentH = h;
        tryRestoreScroll();
      }}
    >
      <View style={isEbook ? styles.ebookColumn : undefined}>
        {headerElement}
        {Platform.OS !== 'ios' ? (
          <Text selectable selectionColor={selectionColor} style={inputStyle}>
            {selectionText}
          </Text>
        ) : (
          <TextInput
            value={selectionText}
            multiline
            scrollEnabled={false}
            editable={false}
            showSoftInputOnFocus={false}
            contextMenuHidden={false}
            selectionColor={selectionColor}
            onChangeText={() => {}}
            style={inputStyle}
          />
        )}
        {footerElement}
      </View>
    </ScrollView>
  );
});

interface TranscriptHighlightViewProps {
  blocks: TranscriptBlockItem[];
  highlightEnabled: boolean;
  lyricsStyle?: boolean;
  typo: ScriptTypography;
  palette: MonochromePalette;
  colors: ThemeColors;
  isDark: boolean;
  isEbook: boolean;
  contentContainerStyle?: StyleProp<ViewStyle>;
  headerElement?: React.ReactElement | null;
  footerElement?: React.ReactElement | null;
  onSeekTime: (sec: number) => void;
  onNearEnd?: () => void;
  anchorRatioRef: React.MutableRefObject<number>;
  pendingRestoreRef: React.MutableRefObject<boolean>;
}

const TranscriptHighlightView = React.memo(function TranscriptHighlightView({
  blocks,
  highlightEnabled,
  lyricsStyle = false,
  typo,
  palette,
  colors,
  isDark,
  isEbook,
  contentContainerStyle,
  headerElement = null,
  footerElement = null,
  onSeekTime,
  onNearEnd,
  anchorRatioRef,
  pendingRestoreRef,
}: TranscriptHighlightViewProps) {
  const positionSec = usePlayerPosition();
  const flatListRef = useRef<FlatList<TranscriptBlockItem>>(null);
  const [userScrolling, setUserScrolling] = useState(false);
  const userScrollingRef = useRef(false);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAutoScrollIdxRef = useRef(-1);

  useLayoutEffect(() => {
    userScrollingRef.current = userScrolling;
  }, [userScrolling]);

  useEffect(() => {
    return () => {
      if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    };
  }, []);

  const scheduleAutoScrollResume = useCallback(() => {
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = setTimeout(() => {
      userScrollingRef.current = false;
      setUserScrolling(false);
      resumeTimerRef.current = null;
    }, 4500);
  }, []);

  const handleScrollBeginDrag = useCallback(() => {
    lastAutoScrollIdxRef.current = -1;
    userScrollingRef.current = true;
    setUserScrolling(true);
    scheduleAutoScrollResume();
  }, [scheduleAutoScrollResume]);

  const handleScrollEndDrag = useCallback(() => {
    if (userScrollingRef.current) {
      scheduleAutoScrollResume();
    }
  }, [scheduleAutoScrollResume]);

  const [visibleRange, setVisibleRange] = useState<{
    first: number;
    last: number;
  }>({ first: 0, last: 999 });

  const totalChars = useMemo(() => {
    if (blocks.length === 0) return 1;
    const last = blocks[blocks.length - 1];
    return Math.max(1, last.charOffset + last.text.length);
  }, [blocks]);

  const activePos = useMemo(
    () =>
      blocks.length === 0
        ? { blockIdx: -1, cueIdx: -1, lastPassedBlockIdx: -1 }
        : findActivePosition(blocks, positionSec),
    [blocks, positionSec]
  );

  // Restore approximate scroll position when switching back from Selection Mode to Highlight Mode
  useEffect(() => {
    if (!pendingRestoreRef.current || blocks.length === 0) {
      return;
    }
    pendingRestoreRef.current = false;
    const targetChar = anchorRatioRef.current * totalChars;
    let targetIdx = 0;
    for (let i = 0; i < blocks.length; i += 1) {
      if (blocks[i].charOffset <= targetChar) {
        targetIdx = i;
      } else {
        break;
      }
    }
    if (targetIdx > 0) {
      const timer = setTimeout(() => {
        flatListRef.current?.scrollToIndex({
          index: targetIdx,
          viewPosition: 0,
          animated: false,
        });
      }, 40);
      return () => clearTimeout(timer);
    }
  }, [blocks, totalChars, anchorRatioRef, pendingRestoreRef]);

  const viewabilityConfig = useMemo(
    () => ({ itemVisiblePercentThreshold: 15 }),
    []
  );

  const blocksRef = useRef(blocks);
  const totalCharsRef = useRef(totalChars);
  const onNearEndRef = useRef(onNearEnd);
  useLayoutEffect(() => {
    blocksRef.current = blocks;
    totalCharsRef.current = totalChars;
    onNearEndRef.current = onNearEnd;
  });

  const handleViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
      if (viewableItems.length === 0) return;
      let minIdx = Number.MAX_SAFE_INTEGER;
      let maxIdx = -1;
      for (const v of viewableItems) {
        if (typeof v.index === 'number') {
          if (v.index < minIdx) minIdx = v.index;
          if (v.index > maxIdx) maxIdx = v.index;
        }
      }
      if (maxIdx >= 0 && minIdx < Number.MAX_SAFE_INTEGER) {
        setVisibleRange((prev) =>
          prev.first === minIdx && prev.last === maxIdx
            ? prev
            : { first: minIdx, last: maxIdx }
        );
        const firstBlock = blocksRef.current[minIdx];
        if (firstBlock) {
          anchorRatioRef.current =
            firstBlock.charOffset / Math.max(1, totalCharsRef.current);
        }
      }
    },
    [anchorRatioRef]
  );

  const handleScrollToIndexFailed = useCallback(
    (info: {
      index: number;
      highestMeasuredFrameIndex: number;
      averageItemLength: number;
    }) => {
      const approxOffset = Math.max(0, info.averageItemLength * info.index);
      flatListRef.current?.scrollToOffset({
        offset: approxOffset,
        animated: false,
      });
      setTimeout(() => {
        flatListRef.current?.scrollToIndex({
          index: info.index,
          viewPosition: lyricsStyle ? 0.26 : 0.35,
          animated: true,
        });
      }, 60);
    },
    [lyricsStyle]
  );

  useEffect(() => {
    if (!lyricsStyle || !highlightEnabled) return;
    if (activePos.blockIdx < 0 || userScrolling) return;
    if (lastAutoScrollIdxRef.current === activePos.blockIdx) return;
    lastAutoScrollIdxRef.current = activePos.blockIdx;
    flatListRef.current?.scrollToIndex({
      index: activePos.blockIdx,
      viewPosition: 0.26,
      animated: true,
    });
  }, [lyricsStyle, highlightEnabled, activePos.blockIdx, userScrolling]);

  const effectivePosIdx = Math.max(
    activePos.blockIdx,
    activePos.lastPassedBlockIdx
  );
  const isNearPlayheadEnd =
    blocks.length > 0 &&
    effectivePosIdx >= 0 &&
    effectivePosIdx >= blocks.length - 6;

  useEffect(() => {
    if (isNearPlayheadEnd) {
      onNearEndRef.current?.();
    }
  }, [isNearPlayheadEnd, blocks.length]);

  const handleEndReached = useCallback(() => {
    onNearEndRef.current?.();
  }, []);

  const handleJumpToActive = useCallback(() => {
    if (activePos.blockIdx < 0) return;
    if (resumeTimerRef.current) {
      clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    userScrollingRef.current = false;
    setUserScrolling(false);
    lastAutoScrollIdxRef.current = activePos.blockIdx;
    flatListRef.current?.scrollToIndex({
      index: activePos.blockIdx,
      viewPosition: lyricsStyle ? 0.26 : 0.35,
      animated: true,
    });
  }, [activePos.blockIdx, lyricsStyle]);

  const renderBlock = useCallback(
    ({ item, index }: { item: TranscriptBlockItem; index: number }) => {
      const isActiveBlock = index === activePos.blockIdx;
      const isPastBlock =
        index < activePos.blockIdx ||
        (activePos.blockIdx < 0 && index <= activePos.lastPassedBlockIdx);

      return (
        <View style={isEbook ? styles.ebookColumn : undefined}>
          <TranscriptBlockRow
            block={item}
            blockIndex={index}
            isActiveBlock={isActiveBlock}
            isPastBlock={isPastBlock}
            activeCueIdx={isActiveBlock ? activePos.cueIdx : -1}
            highlightEnabled={highlightEnabled}
            lyricsStyle={lyricsStyle}
            accentColor={colors.accentLoop}
            isDark={isDark}
            typo={typo}
            palette={palette}
            onSeekTime={onSeekTime}
          />
        </View>
      );
    },
    [
      activePos.blockIdx,
      activePos.cueIdx,
      activePos.lastPassedBlockIdx,
      highlightEnabled,
      lyricsStyle,
      colors.accentLoop,
      isDark,
      isEbook,
      typo,
      palette,
      onSeekTime,
    ]
  );

  const isActiveOffscreen =
    highlightEnabled &&
    activePos.blockIdx >= 0 &&
    (activePos.blockIdx < visibleRange.first ||
      activePos.blockIdx > visibleRange.last);
  const showSyncPill =
    isActiveOffscreen ||
    (lyricsStyle && highlightEnabled && userScrolling && activePos.blockIdx >= 0);

  const listContentStyle = useMemo(
    () => [
      styles.defaultContent,
      contentContainerStyle,
      lyricsStyle
        ? styles.lyricsGap
        : isEbook
          ? styles.ebookGap
          : styles.inlineGap,
    ],
    [contentContainerStyle, isEbook, lyricsStyle]
  );

  return (
    <View style={styles.fill}>
      <FlatList
        ref={flatListRef}
        data={blocks}
        keyExtractor={(item) => item.id}
        renderItem={renderBlock}
        style={styles.fill}
        contentContainerStyle={listContentStyle}
        ListHeaderComponent={
          headerElement ? (
            <View style={isEbook ? styles.ebookColumn : undefined}>
              {headerElement}
            </View>
          ) : undefined
        }
        ListFooterComponent={
          footerElement ? (
            <View style={isEbook ? styles.ebookColumn : undefined}>
              {footerElement}
            </View>
          ) : undefined
        }
        showsVerticalScrollIndicator
        keyboardShouldPersistTaps="handled"
        initialNumToRender={10}
        maxToRenderPerBatch={8}
        windowSize={7}
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={handleViewableItemsChanged}
        onScrollBeginDrag={lyricsStyle ? handleScrollBeginDrag : undefined}
        onScrollEndDrag={lyricsStyle ? handleScrollEndDrag : undefined}
        onMomentumScrollEnd={lyricsStyle ? handleScrollEndDrag : undefined}
        onEndReached={onNearEnd ? handleEndReached : undefined}
        onEndReachedThreshold={0.35}
        onScrollToIndexFailed={handleScrollToIndexFailed}
      />

      {showSyncPill ? (
        <Pressable
          onPress={handleJumpToActive}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={[
            styles.syncPill,
            {
              backgroundColor: isDark
                ? 'rgba(38, 38, 41, 0.94)'
                : 'rgba(255, 255, 255, 0.94)',
              borderColor: colors.borderSubtle,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel="현재 재생 위치로 스크롤"
        >
          <LocateFixed size={13} color={colors.textPrimary} />
          <Text style={[styles.syncPillText, { color: colors.textPrimary }]}>
            현재 위치
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
});

export interface TranscriptInteractiveReaderProps {
  blocks: TranscriptBlockItem[];
  plainParagraphs: string[];
  selectionMode: boolean;
  highlightEnabled: boolean;
  lyricsStyle?: boolean;
  typo: ScriptTypography;
  colors: ThemeColors;
  isDark: boolean;
  variant?: 'inline' | 'ebook';
  inkColor?: string;
  contentContainerStyle?: StyleProp<ViewStyle>;
  headerElement?: React.ReactElement | null;
  footerElement?: React.ReactElement | null;
  onSeekTime: (sec: number) => void;
  onNearEnd?: () => void;
}

export const TranscriptInteractiveReader = React.memo(
  function TranscriptInteractiveReader({
    blocks,
    plainParagraphs,
    selectionMode,
    highlightEnabled,
    lyricsStyle = false,
    typo,
    colors,
    isDark,
    variant = 'inline',
    inkColor,
    contentContainerStyle,
    headerElement = null,
    footerElement = null,
    onSeekTime,
    onNearEnd,
  }: TranscriptInteractiveReaderProps) {
    const anchorRatioRef = useRef(0);
    const pendingRestoreRef = useRef(false);
    const prevSelectionModeRef = useRef(selectionMode);

    useEffect(() => {
      if (prevSelectionModeRef.current !== selectionMode) {
        prevSelectionModeRef.current = selectionMode;
        pendingRestoreRef.current = true;
      }
    }, [selectionMode]);

    const palette = useMemo<MonochromePalette>(() => {
      const baseInk = inkColor ?? (isDark ? '#ECEAE4' : colors.textPrimary);
      if (isDark) {
        return {
          untimed: baseInk,
          activeCue: '#FFFFFF',
          activeCueBg: 'rgba(255, 255, 255, 0.14)',
          activeCuePast: 'rgba(236, 234, 228, 0.70)',
          activeCueUpcoming: 'rgba(236, 234, 228, 0.38)',
          pastBlock: 'rgba(236, 234, 228, 0.50)',
          upcomingBlock: 'rgba(236, 234, 228, 0.35)',
        };
      }
      return {
        untimed: baseInk,
        activeCue: '#000000',
        activeCueBg: 'rgba(17, 24, 39, 0.09)',
        activeCuePast: 'rgba(17, 24, 39, 0.70)',
        activeCueUpcoming: 'rgba(17, 24, 39, 0.40)',
        pastBlock: 'rgba(17, 24, 39, 0.50)',
        upcomingBlock: 'rgba(17, 24, 39, 0.36)',
      };
    }, [isDark, inkColor, colors.textPrimary]);

    const hasTimedBlocks = useMemo(
      () => blocks.some((b) => b.startSec >= 0),
      [blocks]
    );

    const isEbook = variant === 'ebook';
    const selectionText = useMemo(
      () => plainParagraphs.join('\n\n'),
      [plainParagraphs]
    );
    const selectionTextColor = inkColor ?? (isDark ? '#ECEAE4' : colors.textPrimary);
    const selectionColor = isDark ? '#FFFFFF' : '#111827';

    if (selectionMode || !hasTimedBlocks) {
      return (
        <TranscriptSelectionView
          selectionText={selectionText}
          fontSize={typo.fontSize}
          lineHeight={typo.lineHeight}
          letterSpacing={typo.letterSpacing}
          selectionTextColor={selectionTextColor}
          selectionColor={selectionColor}
          isEbook={isEbook}
          contentContainerStyle={contentContainerStyle}
          headerElement={headerElement}
          footerElement={footerElement}
          anchorRatioRef={anchorRatioRef}
          pendingRestoreRef={pendingRestoreRef}
        />
      );
    }

    return (
      <TranscriptHighlightView
        blocks={blocks}
        highlightEnabled={highlightEnabled}
        lyricsStyle={lyricsStyle}
        typo={typo}
        palette={palette}
        colors={colors}
        isDark={isDark}
        isEbook={isEbook}
        contentContainerStyle={contentContainerStyle}
        headerElement={headerElement}
        footerElement={footerElement}
        onSeekTime={onSeekTime}
        onNearEnd={onNearEnd}
        anchorRatioRef={anchorRatioRef}
        pendingRestoreRef={pendingRestoreRef}
      />
    );
  }
);

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  defaultContent: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  inlineGap: {
    gap: 14,
  },
  ebookGap: {
    gap: 18,
  },
  lyricsGap: {
    gap: 4,
  },
  lyricsLine: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderLeftWidth: 3,
    borderLeftColor: 'transparent',
  },
  ebookColumn: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  selectionInput: {
    fontFamily: FONTS.medium,
    fontWeight: '500',
    paddingTop: 0,
    paddingBottom: 0,
    paddingHorizontal: 0,
    margin: 0,
    backgroundColor: 'transparent',
    textAlignVertical: 'top',
  },
  syncPill: {
    position: 'absolute',
    right: 14,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.16,
    shadowRadius: 6,
    elevation: 4,
  },
  syncPillText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
});
