import { ACCENT_COLORS } from '../theme/tokens';

/**
 * ⭐️ 배속 설정 및 제어 SSOT (Single Source of Truth)
 *
 * 향후 배속 단계(예: 0.8, 1.0, 1.5, 2 등)를 손쉽게 변경할 수 있도록
 * 모든 배속 사이클, 포맷팅, 색상 규칙을 중앙화하여 관리합니다.
 */

// 1. 배속 기본값 및 최소/최대 한계선
export const DEFAULT_PLAYBACK_SPEED = 1.0;
export const MIN_PLAYBACK_SPEED = 0.5;
export const MAX_PLAYBACK_SPEED = 2.0;

// 2. 플레이어 독 및 브라우저·가로화면 HUD 원터치 토글 배속 단계
//    (어학용: 0.7x ↔ 1.0x 2단계만 토글)
export const PLAYBACK_SPEED_CYCLE: readonly number[] = [0.7, 1.0] as const;

// 3. 배속 선택 모달 등 상세 피커 프리셋 목록
export const PLAYBACK_SPEED_PRESETS = {
  slow: [0.7, 0.8, 0.9] as const,
  standard: 1.0,
  fastStudy: [1.1, 1.2, 1.3] as const,
  extra: [0.5, 1.5, 2.0] as const,
} as const;

/**
 * 현재 배속을 기준으로 다음 순환 배속을 계산하여 반환
 */
export function getNextPlaybackSpeed(
  currentSpeed: number,
  cycle: readonly number[] = PLAYBACK_SPEED_CYCLE
): number {
  if (!cycle || cycle.length === 0) return DEFAULT_PLAYBACK_SPEED;

  const currentIdx = cycle.findIndex((s) => Math.abs(s - currentSpeed) < 0.05);
  if (currentIdx !== -1) {
    return cycle[(currentIdx + 1) % cycle.length];
  }

  // 사이클에 정확히 매칭되지 않는 임의 배속인 경우:
  // 현재 배속보다 큰 첫 번째 단계로 이동하거나, 초과 시 첫 번째 단계로 리셋
  const nextGreater = cycle.find((s) => s > currentSpeed + 0.05);
  return nextGreater !== undefined ? nextGreater : cycle[0];
}

/**
 * 배속 UI 표시용 라벨 포맷팅
 * - 0.8x, 1.0x, 1.5x, 2x 등 깔끔한 가독성 보장
 */
export function formatPlaybackSpeed(speed: number): string {
  if (Math.abs(speed - 0.7) < 0.05) return '0.7x';
  if (Math.abs(speed - 0.8) < 0.05) return '0.8x';
  if (Math.abs(speed - 1.0) < 0.05) return '1.0x';
  if (Math.abs(speed - 1.5) < 0.05) return '1.5x';
  if (Math.abs(speed - 2.0) < 0.05) return '2x';

  const rounded = Math.round(speed * 10) / 10;
  if (Number.isInteger(rounded)) {
    return `${rounded}x`;
  }
  return `${rounded.toFixed(1)}x`;
}

/**
 * 기본 배속(1.0x) 여부 판별
 */
export function isCustomPlaybackSpeed(speed: number): boolean {
  return Math.abs(speed - DEFAULT_PLAYBACK_SPEED) > 0.05;
}

/**
 * 배속 단계별 액센트 컬러 반환 (iOS HIG & 시맨틱 색상 체계 준수)
 * - 1.0x (기본): 모노크롬(#e4e4e7)
 * - 0.8x: Emerald (#10b981 - 저속 정밀 청취)
 * - 1.5x: Sky (#38bdf8 - 고속 청취)
 * - 2.0x: Amber (#f59e0b - 고속 점프/가속)
 */
export function getPlaybackSpeedAccentColor(speed: number): string {
  if (!isCustomPlaybackSpeed(speed)) {
    return '#e4e4e7';
  }
  if (Math.abs(speed - 0.7) < 0.05 || Math.abs(speed - 0.8) < 0.05) {
    return ACCENT_COLORS.emerald.primary;
  }
  if (Math.abs(speed - 1.5) < 0.05) {
    return ACCENT_COLORS.sky.primary;
  }
  if (Math.abs(speed - 2.0) < 0.05) {
    return ACCENT_COLORS.amber.primary;
  }
  return ACCENT_COLORS.sky.primary;
}
