/**
 * Apple Podcasts style date formatting for Library screen
 */
export function formatApplePodcastDate(dateString?: string): string {
  if (!dateString) return '';
  const ms = Date.parse(dateString);
  if (!Number.isFinite(ms)) return '';

  const date = new Date(ms);
  const now = new Date();

  // Reset time portions for day comparison
  const dStart = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const nStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diffDays = Math.round((nStart - dStart) / (1000 * 60 * 60 * 24));

  if (diffDays === 0) {
    return '오늘';
  }
  if (diffDays === 1) {
    return '어제';
  }
  if (diffDays > 1 && diffDays < 7) {
    return `${diffDays}일 전`;
  }
  if (diffDays >= 7 && diffDays < 30) {
    const weeks = Math.floor(diffDays / 7);
    return `${weeks}주 전`;
  }

  // Same year -> M월 D일, Different year -> YYYY.MM.DD
  if (date.getFullYear() === now.getFullYear()) {
    return `${date.getMonth() + 1}월 ${date.getDate()}일`;
  }
  return `${date.getFullYear()}.${date.getMonth() + 1}.${date.getDate()}`;
}

export function formatUpdatedBadge(dateString?: string, author?: string): string {
  const rel = formatApplePodcastDate(dateString);
  if (rel) {
    return `${rel} 업데이트됨`;
  }
  if (author) {
    return author;
  }
  return '최근 업데이트됨';
}
