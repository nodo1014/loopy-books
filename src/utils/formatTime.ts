export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '00:00';
  }
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

/**
 * Format duration for podcast episode badge (Apple Podcasts style).
 * Examples:
 * - <45s -> "1분 미만"
 * - 900s (15 min) -> "15분"
 * - 2520s (42 min) -> "42분"
 * - 3600s (1 hr) -> "1시간"
 * - 4500s (1 hr 15 min) -> "1시간 15분"
 * - 7200s (2 hr) -> "2시간"
 */
export function formatDurationBadge(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return '';
  }
  const total = Math.round(seconds);
  if (total < 45) {
    return '1분 미만';
  }
  const hrs = Math.floor(total / 3600);
  const mins = Math.round((total % 3600) / 60);

  if (hrs === 0) {
    if (mins >= 60) return '1시간';
    return `${Math.max(1, mins)}분`;
  }
  if (mins >= 60) {
    return `${hrs + 1}시간`;
  }
  if (mins === 0) {
    return `${hrs}시간`;
  }
  return `${hrs}시간 ${mins}분`;
}
