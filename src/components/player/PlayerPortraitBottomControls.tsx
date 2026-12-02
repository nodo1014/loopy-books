import React from 'react';
import { View, StyleSheet, LayoutChangeEvent } from 'react-native';
import { ControlMode, PlayerControlDeckTheme } from '../../types';
import { PlayerDeckResizeHandle } from './PlayerDeckResizeHandle';
import { PlayerTimelineScrubberRow } from './PlayerTimelineScrubberRow';
import { PlayerSeekBarRow } from './PlayerSeekBarRow';
import { PlayerControlDeck, TransportGestures } from './PlayerControlDeck';
import { PlayerBottomDockBar } from './PlayerBottomDockBar';
import { usePlayerContext } from './PlayerContext';

export interface PlayerPortraitBottomControlsProps {
  isPortraitHudVisible: boolean;
  localDeckTheme: PlayerControlDeckTheme;
  onChangeDeckTheme: (theme: PlayerControlDeckTheme) => void;
  localHandedness: 'right' | 'left';
  onChangeHandedness: (handedness: 'right' | 'left') => void;
  hasSubtitles: boolean;
  onToggleFullscreen?: () => void;
  squareCrop?: boolean;
  controlMetrics: any;
  effectiveControlMode?: ControlMode;
  showToast?: (message: string, durationMs?: number, icon?: any) => void;
  transportGestures?: TransportGestures;
  bottomDockInset?: number;
  minimalMinHeight?: number;
  onLayout?: (e: LayoutChangeEvent) => void;
}

/**
 * ⭐️ 세로모드 전용 하단 UI 컨트롤 컨테이너 (하단 고정)
 * - 전체화면 중에는 마운트 해제되어 가로 회전 시 연산 지연/버벅임 완전 제거
 * - 원터치 숨김 시에는 자리(높이)를 유지한 채 투명 처리 → 영상/자막 위치 불변
 */
export const PlayerPortraitBottomControls: React.FC<PlayerPortraitBottomControlsProps> = React.memo(({
  isPortraitHudVisible,
  localDeckTheme,
  onChangeDeckTheme,
  localHandedness,
  onChangeHandedness,
  hasSubtitles,
  onToggleFullscreen,
  squareCrop,
  controlMetrics,
  effectiveControlMode,
  showToast,
  transportGestures,
  bottomDockInset = 0,
  minimalMinHeight,
  onLayout,
}) => {
  const { video } = usePlayerContext();

  return (
    <View
      onLayout={onLayout}
      pointerEvents={isPortraitHudVisible ? 'box-none' : 'none'}
      style={[
        styles.portraitBottomControlsContainer,
        {
          paddingBottom: bottomDockInset,
          ...(localDeckTheme === 'minimal' && minimalMinHeight
            ? { minHeight: minimalMinHeight, justifyContent: 'space-between' as const }
            : {}),
        },
        !isPortraitHudVisible && styles.hudHiddenKeepSpace,
      ]}
    >
      {/* 1. 컨트롤 덱 조절 핸들 바 (풀 어학 ↔ 미디어 확장 ↔ 슬림 어학 / 왼손↔오른손 전환) */}
      <PlayerDeckResizeHandle
        theme={localDeckTheme}
        onChangeTheme={onChangeDeckTheme}
        handedness={localHandedness}
        onChangeHandedness={onChangeHandedness}
        showToast={showToast}
      />

      {/* 2. 자막 구간 블럭 타임라인 스크러버 (1단계 풀 어학 모드에서만 표시) */}
      <PlayerTimelineScrubberRow
        visible={localDeckTheme === 'spacious'}
        hasSubtitles={hasSubtitles || Boolean(video?.sentences && video.sentences.length > 0)}
      />

      {/* 3. Time Scrubber Slider Row (미니멈 모드에서는 숨김) */}
      <PlayerSeekBarRow
        visible={localDeckTheme !== 'minimal'}
        onToggleFullscreen={onToggleFullscreen}
      />

      {/* 4. Primary Control Deck (Speed, Transport, Loop) */}
      <PlayerControlDeck
        visible
        squareCrop={squareCrop}
        controlMetrics={controlMetrics}
        effectiveControlMode={effectiveControlMode}
        showToast={showToast}
        gestures={transportGestures}
      />

      {/* 5. Bottom Dedicated Dock Bar (Quick Settings, PLAYLIST, SCRIPT, A·B) */}
      <PlayerBottomDockBar
        visible={localDeckTheme !== 'minimal'}
        controlMetrics={controlMetrics}
      />
    </View>
  );
});

PlayerPortraitBottomControls.displayName = 'PlayerPortraitBottomControls';

const styles = StyleSheet.create({
  portraitBottomControlsContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    width: '100%',
    backgroundColor: '#000000',
    zIndex: 30,
    elevation: 10,
  },
  hudHiddenKeepSpace: {
    opacity: 0,
  },
});
