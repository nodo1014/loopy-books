import React from 'react';
import { ControlMode } from '../../types';
import { PlayerFullStudyControls } from './PlayerFullStudyControls';

export interface TransportGestures {
  onPlayBtnPress: () => void;
  onPlayBtnLongPress: () => void;
  onPlayBtnPressOut: () => void;
  onPrevStepPress: () => void;
  onPrevStepLongPress: () => void;
  onPrevStepPressOut: () => void;
  onNextStepPress: () => void;
  onNextStepLongPress: () => void;
  onNextStepPressOut: () => void;
  trackSkipHoldDurationMs?: number;
  playButtonHoldEnabled?: boolean;
}

export interface PlayerControlDeckProps {
  visible?: boolean;
  squareCrop?: boolean;
  controlMetrics: any;
  effectiveControlMode?: ControlMode;
  showToast?: (msg: string, durationMs?: number, icon?: string) => void;
  gestures?: TransportGestures;
}

/**
 * ⭐️ 플레이어 컨트롤 덱 (PlayerControlDeck)
 * - 2번 일반 모드/슬림 모드로 버튼 배치를 분기하지 않고, 1번 어학모드와 동일한 5버튼 배치
 *   ([🔖 북마크/트랙마크] ➔ [|◀ 이전 구간] ➔ [▶/⏸ 재생] ➔ [▶| 다음 구간] ➔ [🔁 반복])로 100% 통일합니다.
 * - 모드 간의 차이는 오직 웨이브폼(파형/타임라인 스크러버) 공간의 축소/숨김 유무만 달라집니다.
 */
export const PlayerControlDeck: React.FC<PlayerControlDeckProps> = React.memo(({
  visible = true,
  squareCrop = false,
  controlMetrics,
  gestures,
}) => {
  if (!visible) return null;

  return (
    <PlayerFullStudyControls
      controlMetrics={controlMetrics}
      gestures={gestures}
      squareCrop={squareCrop}
    />
  );
});

PlayerControlDeck.displayName = 'PlayerControlDeck';
