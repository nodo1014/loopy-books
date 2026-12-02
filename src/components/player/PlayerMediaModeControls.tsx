import React from 'react';
import { PlayerFullStudyControls, PlayerFullStudyControlsProps } from './PlayerFullStudyControls';

export type PlayerMediaModeControlsProps = PlayerFullStudyControlsProps;

/**
 * ⭐️ 2번 일반 미디어 모드 컨트롤러 통합
 * 1번 어학 모드와 동일한 5버튼 배치(트랙마크, 이전, 재생, 다음, 반복)를 공유하며,
 * 구간 분석 여부에 따라 이전/다음 구간 이동 또는 시간 단위 스킵 동작을 수행합니다.
 */
export const PlayerMediaModeControls: React.FC<PlayerMediaModeControlsProps> = PlayerFullStudyControls;
