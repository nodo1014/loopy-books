import React, { useCallback } from 'react';
import { View, Text, TouchableOpacity, Image, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { SentenceBookmark } from '../../types';
import { useTheme } from '../../theme';
import { ACCENT_COLORS } from '../../theme/tokens';
import { formatTime } from '../../data/videos';
import { cleanSubtitleText } from '../../core/sentenceSplitter';
import { SwipeableRow } from '../library/SwipeableRow';
import { showActionSheet } from '../settings/actionSheetHelper';
import { formatBookmarkShortDate } from './sentenceBookmarkHelpers';
import { useInlineBookmarkStatus } from './SentenceBookmarkPreviewPlayer';

export interface SentenceBookmarkRowProps {
  bookmark: SentenceBookmark;
  itemKind?: 'bookmark' | 'loop';
  isFirst: boolean;
  isLast: boolean;
  isActive: boolean;
  isPlaying: boolean;
  isSelectMode: boolean;
  isSelected: boolean;
  isSwiped: boolean;
  hideMediaTitle?: boolean;
  onOpenSwipe: () => void;
  onCloseSwipe: () => void;
  onPress: (bookmark: SentenceBookmark) => void;
  onStopPlayback?: () => void;
  onOpenFullPlayer: (bookmark: SentenceBookmark) => void;
  onCopy: (text: string) => void;
  onAskAI: (bookmark: SentenceBookmark) => void;
  onRemove: (bookmark: SentenceBookmark) => void;
}

type RowAction = 'fullPlayer' | 'stop' | 'copy' | 'askAI' | 'delete';

export const SentenceBookmarkRow: React.FC<SentenceBookmarkRowProps> = React.memo(({
  bookmark,
  itemKind = 'bookmark',
  isFirst,
  isLast,
  isActive,
  isPlaying,
  isSelectMode,
  isSelected,
  isSwiped,
  hideMediaTitle = false,
  onOpenSwipe,
  onCloseSwipe,
  onPress,
  onStopPlayback,
  onOpenFullPlayer,
  onCopy,
  onAskAI,
  onRemove,
}) => {
  const { colors, isDark } = useTheme();
  const playbackStatus = useInlineBookmarkStatus(bookmark.id, isActive);
  const cleanText = cleanSubtitleText(bookmark.text || '').trim() || bookmark.text || '';
  const cleanKo = bookmark.ko ? cleanSubtitleText(bookmark.ko).trim() : '';
  const shortDate = formatBookmarkShortDate(bookmark);
  const timeRange = `${formatTime(bookmark.start || 0)}–${formatTime(bookmark.end || 0)}`;

  const isShadowWaiting = Boolean(isActive && playbackStatus && playbackStatus.shadowCountdownSec > 0);
  const repeatInfo =
    isActive && playbackStatus && playbackStatus.totalRepeats !== 1
      ? playbackStatus.totalRepeats === Infinity
        ? `${playbackStatus.currentRepeat}회째`
        : `${playbackStatus.currentRepeat}/${playbackStatus.totalRepeats}회`
      : '';

  const subtitleParts = [
    timeRange,
    isShadowWaiting
      ? `정지 대기 ${playbackStatus!.shadowCountdownSec.toFixed(1)}s`
      : repeatInfo,
    !hideMediaTitle ? (bookmark.videoTitle || '저장된 영상') : '',
    !isActive ? shortDate : '',
  ].filter(Boolean);

  const isLoopItem = itemKind === 'loop';

  const handleOpenRowMenu = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const options: { label: string; value: RowAction; destructive?: boolean }[] = [
      { label: '전체 영상 플레이어에서 열기', value: 'fullPlayer' },
      ...(isActive && onStopPlayback ? [{ label: '재생 정지', value: 'stop' as const }] : []),
      { label: isLoopItem ? '구간 정보 복사' : '문장 복사', value: 'copy' },
      { label: 'AI에게 질문하기', value: 'askAI' },
      { label: isLoopItem ? '루프 삭제' : '북마크 삭제', value: 'delete', destructive: true },
    ];

    showActionSheet<RowAction>({
      title: bookmark.videoTitle || (isLoopItem ? '저장된 루프' : '문장 북마크'),
      message: cleanText,
      options,
      onSelect: (action) => {
        if (action === 'fullPlayer') {
          onOpenFullPlayer(bookmark);
        } else if (action === 'stop') {
          onStopPlayback?.();
        } else if (action === 'copy') {
          onCopy(cleanKo ? `${cleanText}\n${cleanKo}` : cleanText);
        } else if (action === 'askAI') {
          onAskAI(bookmark);
        } else if (action === 'delete') {
          onRemove(bookmark);
        }
      },
    });
  }, [bookmark, isLoopItem, cleanText, cleanKo, isActive, onStopPlayback, onOpenFullPlayer, onCopy, onAskAI, onRemove]);

  const cardBg = isDark ? '#1C1C1E' : '#FFFFFF';
  const activeBg = isDark ? 'rgba(56, 189, 248, 0.10)' : 'rgba(56, 189, 248, 0.08)';
  const selectedBg = isDark ? 'rgba(255, 255, 255, 0.06)' : '#F2F2F7';
  const borderColor = isDark ? 'rgba(84, 84, 88, 0.45)' : 'rgba(60, 60, 67, 0.14)';
  const dividerColor = isDark ? 'rgba(84, 84, 88, 0.35)' : 'rgba(60, 60, 67, 0.12)';

  const progressRatio = isActive && playbackStatus ? playbackStatus.progressRatio : 0;

  return (
    <View
      style={[
        styles.groupContainer,
        {
          backgroundColor: cardBg,
          borderColor,
          borderTopLeftRadius: isFirst ? 12 : 0,
          borderTopRightRadius: isFirst ? 12 : 0,
          borderBottomLeftRadius: isLast ? 12 : 0,
          borderBottomRightRadius: isLast ? 12 : 0,
          borderTopWidth: isFirst ? StyleSheet.hairlineWidth : 0,
          borderBottomWidth: isLast ? StyleSheet.hairlineWidth : 0,
          borderLeftWidth: StyleSheet.hairlineWidth,
          borderRightWidth: StyleSheet.hairlineWidth,
        },
      ]}
    >
      <SwipeableRow
        id={bookmark.id}
        isOpen={isSwiped}
        onOpen={onOpenSwipe}
        onClose={onCloseSwipe}
        disabled={isSelectMode}
        optionLabel="더보기"
        optionIconName="ellipsis-horizontal"
        onOptions={() => {
          onCloseSwipe();
          handleOpenRowMenu();
        }}
        onDelete={() => {
          onCloseSwipe();
          onRemove(bookmark);
        }}
      >
        <TouchableOpacity
          activeOpacity={0.72}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            onPress(bookmark);
          }}
          style={[
            styles.row,
            { backgroundColor: isActive ? activeBg : isSelected ? selectedBg : cardBg },
          ]}
          accessibilityRole="button"
          accessibilityLabel={`${cleanText}, ${isActive && isPlaying ? '일시정지' : '재생'}`}
        >
          {isSelectMode && (
            <View style={styles.checkWrap}>
              <Ionicons
                name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                size={22}
                color={isSelected ? ACCENT_COLORS.sky.primary : colors.textMuted}
              />
            </View>
          )}

          {/* 44x44 iOS 스퀘어 아트워크 썸네일 + 재생/정지 아이콘 오버레이 */}
          <View
            style={[
              styles.artworkWrap,
              { backgroundColor: isDark ? '#2C2C2E' : '#F2F2F7' },
            ]}
          >
            {bookmark.thumb ? (
              <Image
                source={{ uri: bookmark.thumb }}
                style={styles.artworkImg}
                resizeMode="cover"
                fadeDuration={0}
              />
            ) : (
              <Ionicons name="musical-notes-outline" size={18} color={colors.textMuted} />
            )}

            <View
              style={[
                styles.thumbPlayScrim,
                isActive && styles.thumbPlayScrimActive,
              ]}
            >
              <Ionicons
                name={
                  isShadowWaiting
                    ? 'mic-outline'
                    : isActive && isPlaying
                    ? 'pause'
                    : 'play'
                }
                size={16}
                color={isActive ? ACCENT_COLORS.sky.primary : '#FFFFFF'}
                style={
                  !isShadowWaiting && !(isActive && isPlaying)
                    ? { marginLeft: 2 }
                    : undefined
                }
              />
            </View>
          </View>

          {/* 문장 본문 + 번역 + 메타 */}
          <View style={styles.contentCol}>
            <Text
              style={[
                styles.sentenceText,
                { color: isActive ? ACCENT_COLORS.sky.primary : colors.textPrimary },
              ]}
              numberOfLines={2}
            >
              {cleanText}
            </Text>

            {Boolean(cleanKo) && (
              <Text style={[styles.koText, { color: colors.textSecondary }]} numberOfLines={1}>
                {cleanKo}
              </Text>
            )}

            <Text
              style={[
                styles.metaText,
                {
                  color: isShadowWaiting ? ACCENT_COLORS.amber.primary : colors.textMuted,
                },
              ]}
              numberOfLines={1}
            >
              {subtitleParts.join(' · ')}
            </Text>
          </View>

          {/* 우측 44pt ActionSheet 트리거 */}
          {!isSelectMode && (
            <TouchableOpacity
              style={styles.moreBtn}
              onPress={(e) => {
                e.stopPropagation();
                handleOpenRowMenu();
              }}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityLabel={isLoopItem ? '루프 옵션' : '문장 북마크 옵션'}
            >
              <Ionicons name="ellipsis-horizontal" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </TouchableOpacity>
      </SwipeableRow>

      {/* 현재 재생 중인 행 하단 2px 인라인 진행 바 */}
      {isActive && (
        <View
          style={[
            styles.inlineProgressTrack,
            { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)' },
          ]}
        >
          <View
            style={[
              styles.inlineProgressFill,
              { width: `${Math.round(progressRatio * 100)}%` },
            ]}
          />
        </View>
      )}

      {!isLast && (
        <View style={[styles.insetDivider, { backgroundColor: dividerColor }]} />
      )}
    </View>
  );
});

SentenceBookmarkRow.displayName = 'SentenceBookmarkRow';

const styles = StyleSheet.create({
  groupContainer: {
    marginHorizontal: 16,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingLeft: 14,
    paddingRight: 8,
    gap: 12,
    minHeight: 64,
  },
  checkWrap: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  artworkWrap: {
    width: 44,
    height: 44,
    borderRadius: 8,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    flexShrink: 0,
  },
  artworkImg: {
    width: '100%',
    height: '100%',
  },
  thumbPlayScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.34)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbPlayScrimActive: {
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
  },
  contentCol: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  sentenceText: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.25,
  },
  koText: {
    fontSize: 14,
    lineHeight: 19,
  },
  metaText: {
    fontSize: 13,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  moreBtn: {
    width: 40,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  inlineProgressTrack: {
    height: 2,
    width: '100%',
  },
  inlineProgressFill: {
    height: '100%',
    backgroundColor: ACCENT_COLORS.sky.primary,
  },
  insetDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 70,
  },
});
