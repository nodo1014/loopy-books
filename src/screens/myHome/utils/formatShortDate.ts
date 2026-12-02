export function formatShortDate(publishedAt: string): string {
  const ms = Date.parse(publishedAt);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  const now = new Date();
  if (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  ) {
    return '오늘';
  }
  return `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, '0')}`;
}
