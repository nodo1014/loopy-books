import { PlayerDisplayMode } from '../../types';

/**
 * Resolve effective 3-state player display mode from new `playerDisplayMode`
 * with fallback to legacy `squareCrop` boolean.
 */
export function resolvePlayerDisplayMode(
  playerDisplayMode?: PlayerDisplayMode | string,
  squareCrop?: boolean
): PlayerDisplayMode {
  if (
    playerDisplayMode === 'smartfit' ||
    playerDisplayMode === 'original' ||
    playerDisplayMode === 'audioOnly'
  ) {
    return playerDisplayMode;
  }
  return squareCrop === false ? 'original' : 'smartfit';
}

/**
 * Cycle order: smartfit (4:3 / 4:5) -> original (16:9 / 9:16) -> audioOnly -> smartfit
 */
export function getNextPlayerDisplayMode(current: PlayerDisplayMode): PlayerDisplayMode {
  if (current === 'smartfit') return 'original';
  if (current === 'original') return 'audioOnly';
  return 'smartfit';
}

export function getPlayerDisplayModeToast(
  mode: PlayerDisplayMode,
  opts: { isShorts?: boolean; isFullscreen?: boolean } = {}
): { message: string; icon: string } {
  const { isShorts = false, isFullscreen = false } = opts;

  if (mode === 'audioOnly') {
    return { message: '오디오만 듣기', icon: 'headset' };
  }

  if (mode === 'smartfit') {
    if (isShorts) {
      return { message: '스마트핏 (4:5 채움)', icon: 'scan' };
    }
    return {
      message: isFullscreen ? '최대 화면 (100%)' : '스마트핏 (4:3 확대)',
      icon: 'scan',
    };
  }

  if (isShorts) {
    return { message: '원본 비율 (세로영상)', icon: 'scan-outline' };
  }
  return {
    message: isFullscreen ? '스마트 여백 (10% 축소)' : '원본 비율 (가로영상)',
    icon: 'scan-outline',
  };
}

export function getPlayerDisplayModeAccessibilityLabel(
  mode: PlayerDisplayMode,
  isFullscreen = false
): string {
  if (mode === 'smartfit') {
    return isFullscreen
      ? '스마트핏 활성화됨 (10% 축소로 전환)'
      : '스마트핏 활성화됨 (원본 비율로 전환)';
  }
  if (mode === 'original') {
    return isFullscreen
      ? '10% 축소 활성화됨 (오디오만 듣기로 전환)'
      : '원본 비율 (오디오만 듣기로 전환)';
  }
  return '오디오만 듣기 활성화됨 (스마트핏으로 전환)';
}
