import { formatTime } from '../data/videos';

/**
 * 트랙마크 구간 길이를 간결한 문자열로 포맷 (예: 40s, 3m40s, 1h15m20s)
 */
export function formatTrackmarkDuration(seconds: number): string {
  const totalSec = Math.max(0, Math.round(seconds));
  if (totalSec < 60) {
    return `${totalSec}s`;
  }
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (m < 60) {
    return s > 0 ? `${m}m${s}s` : `${m}m`;
  }
  const h = Math.floor(m / 60);
  const remM = m % 60;
  return `${h}h${remM > 0 ? `${remM}m` : ''}${s > 0 ? `${s}s` : ''}`;
}

/**
 * 트랙마크의 시작시간 및 구간 길이 라벨 생성
 * 예: "0:00 (3m34s)"
 */
export function formatTrackmarkRange(startTime: number, endTime: number): string {
  const startStr = formatTime(startTime);
  if (endTime <= startTime) {
    return startStr;
  }
  const durationStr = formatTrackmarkDuration(endTime - startTime);
  return `${startStr} (${durationStr})`;
}

/**
 * 초 단위 시간을 2자리 분 패딩(MM:SS 또는 H:MM:SS)으로 포맷
 * 예: 80 -> "01:20"
 */
export function formatPadMinutesTime(seconds: number): string {
  if (!isFinite(seconds) || isNaN(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

/**
 * A-B 루프 구간을 칩/리스트용 범위 문자열로 포맷
 * 예: "01:20-01:27"
 */
export function formatAbLoopRange(startTime: number, endTime: number): string {
  return `${formatPadMinutesTime(startTime)}-${formatPadMinutesTime(endTime)}`;
}
