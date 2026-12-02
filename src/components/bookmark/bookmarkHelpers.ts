export function isShortsBookmarkItem(item: { url?: string; category?: string; title?: string }): boolean {
  if (item.category === 'shorts' || item.category === '쇼츠') return true;
  if (item.url && (item.url.includes('/shorts/') || item.url.includes('/shorts'))) return true;
  if (item.title && (item.title.includes('#shorts') || item.title.includes('#Shorts'))) return true;
  return false;
}
