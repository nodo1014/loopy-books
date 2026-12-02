import React, { useState, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { styles } from '../LoopyPlayerView.styles';
import { usePlayerContext } from './PlayerContext';
import { TransportGestures } from './PlayerControlDeck';
import { PlayerRepeatCountQuickModal } from './PlayerRepeatCountQuickModal';
import { RepeatLoopIcon } from './RepeatLoopIcon';

export interface PlayerSlimStudyControlsProps {
  controlMetrics: any;
  gestures?: TransportGestures;
  squareCrop?: boolean;
}

const SLIM_SUB_BTN_SIZE = 44;
const SLIM_SUB_BTN_RADIUS = Math.round(SLIM_SUB_BTN_SIZE / 2);
const SLIM_SUB_ICON_SIZE = 22;

const SLIM_PLAY_BTN_SIZE = 48;
const SLIM_PLAY_BTN_RADIUS = Math.round(SLIM_PLAY_BTN_SIZE / 2);
const SLIM_PLAY_ICON_SIZE = 24;

/**
 * ⭐️ 3단계 슬림 어학 모드 컨트롤러 (PlayerSlimStudyControls)
 * - 5버튼 균등 배분 독 (Equal 5-Column Dock):
 *   [📖 스크립트] ➔ [|◀ 이전 / 스마트 리플레이] ➔ [▶/⏸ 정중앙 재생] ➔ [▶| 다음] ➔ [🔁 반복 모드]
 * - 모바일 터치 권장 규격 44pt 충족 & 메인 재생 버튼 48pt 강조
 * - 5열 균등 슬롯(slot) 배치로 화면 가로 전체에 시원하고 고른 간격 제공
 * - Speater 1.5초 스마트 리플레이 룰 지원
 */
export const PlayerSlimStudyControls: React.FC<PlayerSlimStudyControlsProps> = React.memo(({
  controlMetrics: _controlMetrics,
  gestures,
  squareCrop = false,
}) => {
  const {
    video,
    isPlaying,
    repeatMode,
    repeatCount = 0,
    onToggleRepeat,
    onCycleRepeatMode,
    onSelectRepeatCount,
    onOpenScript,
    onPrevSentence,
    onPrevSectionOrStart,
    onNextSentence,
    onTogglePlay,
    playerHandedness,
    mediaSeekSeconds = 3,
    currentTimeRef,
    duration,
    onSeekToTime,
    onSeekBackward,
    onSeekForward,
  } = usePlayerContext();

  const isRepeatOn = repeatMode === 'all';

  const hasRealSubtitles = Boolean(
    video?.sentences &&
    video.sentences.length > 0 &&
    video.sentences[0].text !== '자막 준비 중...' &&
    video.captionQuality !== 'none' &&
    !video.isVirtualChunk &&
    video.hasRealSubtitles !== false &&
    video.sentences.some((s) => Boolean(s.text && s.text.trim().length > 0))
  );
  const hasSegments = hasRealSubtitles;

  const handlePressScript = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onOpenScript?.();
  }, [onOpenScript]);

  const handlePressPrev = useCallback(() => {
    if (gestures?.onPrevStepPress) {
      gestures.onPrevStepPress();
    } else if (!hasSegments) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      if (onSeekBackward) {
        onSeekBackward(mediaSeekSeconds);
      } else {
        const cur = currentTimeRef?.current ?? 0;
        const target = Math.max(0, cur - mediaSeekSeconds);
        onSeekToTime?.(target);
      }
    } else if (onPrevSectionOrStart) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      onPrevSectionOrStart();
    } else {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      onPrevSentence?.();
    }
  }, [
    gestures,
    hasSegments,
    onSeekBackward,
    mediaSeekSeconds,
    currentTimeRef,
    onSeekToTime,
    onPrevSectionOrStart,
    onPrevSentence,
  ]);

  const handlePressPlay = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    if (gestures?.onPlayBtnPress) {
      gestures.onPlayBtnPress();
    } else {
      onTogglePlay();
    }
  }, [gestures, onTogglePlay]);

  const handlePressNext = useCallback(() => {
    if (gestures?.onNextStepPress) {
      gestures.onNextStepPress();
    } else if (!hasSegments) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      if (onSeekForward) {
        onSeekForward(mediaSeekSeconds);
      } else {
        const cur = currentTimeRef?.current ?? 0;
        const maxDur = duration > 0 ? duration : 999999;
        const target = Math.min(maxDur, cur + mediaSeekSeconds);
        onSeekToTime?.(target);
      }
    } else {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      onNextSentence?.();
    }
  }, [
    gestures,
    hasSegments,
    onSeekForward,
    mediaSeekSeconds,
    currentTimeRef,
    duration,
    onSeekToTime,
    onNextSentence,
  ]);

  const [quickRepeatModalVisible, setQuickRepeatModalVisible] = useState(false);

  const handlePressRepeat = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (onToggleRepeat) {
      onToggleRepeat();
    } else if (onCycleRepeatMode) {
      onCycleRepeatMode();
    }
  }, [onToggleRepeat, onCycleRepeatMode]);

  const handleRepeatLongPress = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setQuickRepeatModalVisible(true);
  }, []);

  return (
    <View
      style={[
        styles.controlsRow,
        localStyles.slimRow,
        squareCrop && styles.controlsRowSquare,
        playerHandedness === 'left' && { flexDirection: 'row-reverse' },
      ]}
    >
      {/* 1. [📖 스크립트 보기] 도서 아이콘 (44×44) */}
      <View style={localStyles.slot}>
        <TouchableOpacity
          style={localStyles.slimSideBtn}
          onPress={handlePressScript}
          activeOpacity={0.7}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel="자막 스크립트 보기"
        >
          <Ionicons name="book-outline" size={SLIM_SUB_ICON_SIZE} color="#e4e4e7" />
        </TouchableOpacity>
      </View>

      {/* 2. [|◀ 이전 구간 / 스마트 다시듣기 / 되감기] (44×44) */}
      <View style={localStyles.slot}>
        <TouchableOpacity
          style={localStyles.slimSubBtn}
          delayLongPress={gestures?.trackSkipHoldDurationMs ?? 500}
          onLongPress={(gestures?.trackSkipHoldDurationMs ?? 500) > 0 ? gestures?.onPrevStepLongPress : undefined}
          onPressOut={gestures?.onPrevStepPressOut}
          onPress={handlePressPrev}
          activeOpacity={0.7}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel={hasSegments ? '이전 구간 / 스마트 다시듣기' : `${mediaSeekSeconds}초 뒤로 이동`}
        >
          <Ionicons name="play-skip-back" size={SLIM_SUB_ICON_SIZE} color="#e4e4e7" />
          {!hasSegments && (
            <View style={styles.fixedSecondsBadge}>
              <Text style={styles.fixedSecondsText}>-{mediaSeekSeconds}s</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {/* 3. [▶/⏸ 정중앙 재생] (48×48, 다크 글래스 배경 & 화이트 아이콘) */}
      <View style={localStyles.slot}>
        <TouchableOpacity
          style={localStyles.slimPlayBtn}
          delayLongPress={220}
          onLongPress={gestures?.playButtonHoldEnabled !== false ? gestures?.onPlayBtnLongPress : undefined}
          onPressOut={gestures?.onPlayBtnPressOut}
          onPress={handlePressPlay}
          activeOpacity={0.8}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? '일시정지' : '재생'}
        >
          <Ionicons
            name={isPlaying ? 'pause' : 'play'}
            size={SLIM_PLAY_ICON_SIZE}
            color="#ffffff"
            style={!isPlaying ? { marginLeft: 2 } : undefined}
          />
        </TouchableOpacity>
      </View>

      {/* 4. [▶| 다음 구간 / 건너뛰기] (44×44) */}
      <View style={localStyles.slot}>
        <TouchableOpacity
          style={localStyles.slimSubBtn}
          delayLongPress={gestures?.trackSkipHoldDurationMs ?? 500}
          onLongPress={(gestures?.trackSkipHoldDurationMs ?? 500) > 0 ? gestures?.onNextStepLongPress : undefined}
          onPressOut={gestures?.onNextStepPressOut}
          onPress={handlePressNext}
          activeOpacity={0.7}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel={hasSegments ? '다음 구간으로 이동' : `${mediaSeekSeconds}초 앞으로 이동`}
        >
          <Ionicons name="play-skip-forward" size={SLIM_SUB_ICON_SIZE} color="#e4e4e7" />
          {!hasSegments && (
            <View style={styles.fixedSecondsBadge}>
              <Text style={styles.fixedSecondsText}>+{mediaSeekSeconds}s</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {/* 5. [🔁 반복 모드] 버튼 (44×44) */}
      <View style={localStyles.slot}>
        <TouchableOpacity
          style={[
            localStyles.slimSideBtn,
            isRepeatOn && styles.loopBtnActive,
          ]}
          onPress={handlePressRepeat}
          onLongPress={handleRepeatLongPress}
          delayLongPress={400}
          activeOpacity={0.7}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel={`반복 모드: ${
            repeatMode === 'all' ? '구간 반복 켜짐' : '반복 꺼짐'
          }`}
          accessibilityHint="길게 누르면 2회, 5회, 10회, 무한 반복 횟수를 선택할 수 있습니다"
        >
          <RepeatLoopIcon
            size={32}
            isRepeatOn={isRepeatOn}
            repeatCount={repeatCount}
          />
        </TouchableOpacity>
      </View>

      {/* ⭐️ 구간 반복 횟수 퀵 선택 모달 (2회, 5회, 10회, 무한 - 왼손/오른손 모드 연동) */}
      <PlayerRepeatCountQuickModal
        visible={quickRepeatModalVisible}
        onClose={() => setQuickRepeatModalVisible(false)}
        currentCount={repeatCount}
        onSelectCount={onSelectRepeatCount}
        playerHandedness={playerHandedness}
        isRepeatOn={isRepeatOn}
        onToggleRepeat={onToggleRepeat}
      />
    </View>
  );
});

PlayerSlimStudyControls.displayName = 'PlayerSlimStudyControls';

const localStyles = StyleSheet.create({
  slimRow: {
    paddingTop: 6,
    paddingBottom: 12,
    marginBottom: 4,
    paddingHorizontal: 8,
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  slot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slimSideBtn: {
    width: SLIM_SUB_BTN_SIZE,
    height: SLIM_SUB_BTN_SIZE,
    borderRadius: SLIM_SUB_BTN_RADIUS,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    position: 'relative',
  },
  slimSubBtn: {
    width: SLIM_SUB_BTN_SIZE,
    height: SLIM_SUB_BTN_SIZE,
    borderRadius: SLIM_SUB_BTN_RADIUS,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    position: 'relative',
  },
  slimPlayBtn: {
    width: SLIM_PLAY_BTN_SIZE,
    height: SLIM_PLAY_BTN_SIZE,
    borderRadius: SLIM_PLAY_BTN_RADIUS,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
