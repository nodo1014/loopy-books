import React, { useMemo, useCallback } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { usePlayerContext } from './PlayerContext';
import { formatTime } from '../../data/videos';
import { ACCENT_COLORS } from '../../theme/tokens';
import {
  PlayerRecentBookmarkBar,
  getLatestMediaBookmark,
} from './PlayerRecentBookmarkBar';

export interface PlayerTimelineScrubberRowProps {
  visible: boolean;
  hasSubtitles?: boolean;
}

/**
 * ⭐️ 구간 반복(A·B / 퀵루프) 상태 바 또는 최근 문장 북마크 리마인더 행
 * - A-B 루프나 3초/5초 퀵루프가 활성 중일 때는 활성 시간 구간을 표시하고 탭 시 즉시 해제합니다.
 * - 평상시 자막 북마크가 없으면 불필요한 빈 배너를 숨겨 강의 화면을 가리지 않습니다.
 */
export const PlayerTimelineScrubberRow: React.FC<PlayerTimelineScrubberRowProps> = React.memo(({
  visible,
}) => {
  const {
    video,
    sentenceBookmarks,
    onSeekToTime,
    onJumpToSentence,
    showToast,
    isActive,
    playerHandedness,
    playerControlDeckTheme,
    pointA,
    pointB,
    isAbActive,
    quickLoopSeconds,
    onToggleQuickLoop,
    onToggleAb,
  } = usePlayerContext();

  const isSpacious = playerControlDeckTheme === 'spacious';

  const latestBookmark = useMemo(
    () => getLatestMediaBookmark(sentenceBookmarks, video),
    [sentenceBookmarks, video]
  );

  const handlePressBookmark = useCallback(
    (start: number) => {
      if (video?.sentences && video.sentences.length > 0 && onJumpToSentence) {
        const matchedIdx = video.sentences.findIndex(
          (s) => Math.abs(s.start - start) < 0.15
        );
        if (matchedIdx >= 0) {
          onJumpToSentence(matchedIdx);
          showToast?.(`북마크 문장 시작 지점(${formatTime(video.sentences[matchedIdx].start)})으로 이동`, 1400, 'bookmark');
          return;
        }
      }
      if (onSeekToTime) {
        onSeekToTime(start);
        showToast?.(`북마크 문장 시작 지점(${formatTime(start)})으로 이동`, 1400, 'bookmark');
      }
    },
    [video, onJumpToSentence, onSeekToTime, showToast]
  );

  const hasLoopBanner =
    (isAbActive || (pointA !== null && pointA !== undefined)) &&
    pointA !== null &&
    pointA !== undefined;

  if (!visible || (!hasLoopBanner && !latestBookmark)) {
    return null;
  }

  if (hasLoopBanner) {
    const labelText = quickLoopSeconds
      ? `-${quickLoopSeconds}초 퀵루프 중 · ${formatTime(pointA)} ~ ${formatTime(pointB ?? pointA)}`
      : pointB !== null && pointB !== undefined
      ? `A·B 반복 중 · ${formatTime(pointA)} ~ ${formatTime(pointB)}`
      : `A 지점 설정됨 · ${formatTime(pointA)} (B 지점 탭 대기)`;

    return (
      <View style={[styles.scrubberRow, isSpacious && styles.scrubberRowSpacious]}>
        <TouchableOpacity
          style={styles.loopBannerBox}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            if (quickLoopSeconds && onToggleQuickLoop) {
              onToggleQuickLoop(quickLoopSeconds);
            } else {
              onToggleAb?.();
            }
          }}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel={`${labelText}. 탭하면 해제하거나 다음 단계로 전환합니다.`}
        >
          <Ionicons
            name={quickLoopSeconds ? 'refresh' : 'repeat'}
            size={14}
            color={ACCENT_COLORS.sky.primary}
          />
          <Text style={styles.loopBannerText} numberOfLines={1}>
            {labelText}
          </Text>
          <Text style={styles.loopBannerAction}>
            {isAbActive ? '해제' : 'B 설정'}
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  const canJump = Boolean(onSeekToTime || (video?.sentences?.length && onJumpToSentence));

  return (
    <View
      style={[
        styles.scrubberRow,
        isSpacious && styles.scrubberRowSpacious,
        playerHandedness === 'left' && { flexDirection: 'row-reverse' },
      ]}
    >
      <PlayerRecentBookmarkBar
        bookmark={latestBookmark}
        isActive={isActive !== false && visible}
        onPress={canJump ? handlePressBookmark : undefined}
      />
    </View>
  );
});

PlayerTimelineScrubberRow.displayName = 'PlayerTimelineScrubberRow';

const styles = StyleSheet.create({
  scrubberRow: {
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginVertical: 2,
    position: 'relative',
    zIndex: 10,
  },
  scrubberRowSpacious: {
    marginVertical: 5,
  },
  loopBannerBox: {
    flex: 1,
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
  },
  loopBannerText: {
    flex: 1,
    color: '#e4e4e7',
    fontSize: 12,
    fontWeight: '600',
  },
  loopBannerAction: {
    color: ACCENT_COLORS.sky.primary,
    fontSize: 11,
    fontWeight: '700',
  },
});
