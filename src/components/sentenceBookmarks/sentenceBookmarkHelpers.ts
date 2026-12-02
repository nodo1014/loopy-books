import { SavedLoop, SentenceBookmark, WebLinkItem } from '../../types';
import { YouTubeService } from '../../services/youtube';
import { isPlayableStreamUrl } from '../../core/mediaUrlUtils';
import { formatTime } from '../../data/videos';

export type BookmarkSortMode = 'loop' | 'recent' | 'title';

export interface MediaBookmarkGroup {
  key: string;
  videoId: string;
  title: string;
  channel?: string;
  thumb?: string;
  data: SentenceBookmark[];
}

export interface ResolvedBookmarkPlaybackSource {
  videoId: string;
  isYouTube: boolean;
  streamUrl?: string;
  pageUrl?: string;
  thumb?: string;
  isPlayableInline: boolean;
}

/**
 * Extracts a numeric timestamp (ms) from createdAt or fallback 13-digit ID suffix.
 */
export function getBookmarkTimestamp(bm: SentenceBookmark): number {
  if (bm.createdAt) {
    const parsed = Date.parse(bm.createdAt);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const match = bm.id?.match(/\d{13}/);
  return match ? parseInt(match[0], 10) : 0;
}

/**
 * Formats bookmark saved date into a compact `MM.DD` label.
 */
export function formatBookmarkShortDate(bm: SentenceBookmark): string {
  const ts = getBookmarkTimestamp(bm);
  if (!ts) return '';
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${mm}.${dd}`;
}

/**
 * Sorts sentence bookmarks by newest saved first.
 */
export function sortBookmarksRecent(bookmarks: SentenceBookmark[]): SentenceBookmark[] {
  return [...bookmarks].sort((a, b) => getBookmarkTimestamp(b) - getBookmarkTimestamp(a));
}

/**
 * Extracts a numeric timestamp (ms) from a SavedLoop's id (Date.now) or createdAt string.
 */
export function getLoopTimestamp(loop: SavedLoop): number {
  if (typeof loop.id === 'number' && Number.isFinite(loop.id) && loop.id > 1_000_000_000_000) {
    return loop.id;
  }
  if (loop.createdAt) {
    // Format used when saving loops: "YY.MM.DD HH:mm" or "YYYY.MM.DD"
    const m = loop.createdAt.trim().match(/^(\d{2,4})\.(\d{1,2})\.(\d{1,2})(?:\s+(\d{1,2}):(\d{1,2}))?/);
    if (m) {
      const rawYear = parseInt(m[1], 10);
      const year = rawYear < 100 ? 2000 + rawYear : rawYear;
      const month = parseInt(m[2], 10) - 1;
      const day = parseInt(m[3], 10);
      const hour = m[4] ? parseInt(m[4], 10) : 0;
      const minute = m[5] ? parseInt(m[5], 10) : 0;
      const ts = new Date(year, month, day, hour, minute).getTime();
      if (Number.isFinite(ts) && ts > 0) return ts;
    }
    const parsed = Date.parse(loop.createdAt);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return typeof loop.id === 'number' && Number.isFinite(loop.id) ? loop.id : 0;
}

/**
 * Sorts saved loops by newest registered first.
 */
export function sortLoopsRecent(loops: SavedLoop[]): SavedLoop[] {
  return [...loops].sort((a, b) => getLoopTimestamp(b) - getLoopTimestamp(a));
}

/**
 * Adapts a SavedLoop into a SentenceBookmark-shaped row item so loops
 * share the exact same inline preview, playlist playback, and row interactions.
 */
export function savedLoopToBookmarkItem(loop: SavedLoop): SentenceBookmark {
  const ts = getLoopTimestamp(loop);
  const start = Number.isFinite(loop.start) ? loop.start : 0;
  const end = Number.isFinite(loop.end) ? loop.end : start;
  const fallbackRange = `${formatTime(start)} ~ ${formatTime(end)} 구간`;
  const text = (loop.text || '').trim() || (loop.title || '').trim() || loop.label || fallbackRange;
  const videoTitle = (loop.videoTitle || '').trim() || (loop.title || '').trim() || '저장된 영상';

  return {
    id: `loop-${loop.id}`,
    videoId: loop.videoId || '',
    videoTitle,
    channel: loop.channel,
    thumb: loop.thumb,
    url: loop.url,
    streamUrl: loop.streamUrl,
    text,
    start,
    end,
    label: loop.label || `${formatTime(start)} - ${formatTime(end)}`,
    createdAt: ts > 0 ? new Date(ts).toISOString() : '',
  };
}

/**
 * Groups sentence bookmarks by media title (sorted alphabetically) and sorts
 * each group's sentences chronologically by start time for natural playlist playback.
 */
export function groupBookmarksByMediaTitle(
  bookmarks: SentenceBookmark[]
): MediaBookmarkGroup[] {
  const map = new Map<string, MediaBookmarkGroup>();

  for (const bm of bookmarks) {
    const cleanTitle = (bm.videoTitle || '').trim() || '제목 없는 미디어';
    const key = bm.videoId ? `vid:${bm.videoId}` : `title:${cleanTitle.toLowerCase()}`;
    let group = map.get(key);
    if (!group) {
      group = {
        key,
        videoId: bm.videoId,
        title: cleanTitle,
        channel: bm.channel,
        thumb: bm.thumb,
        data: [],
      };
      map.set(key, group);
    } else {
      if (!group.thumb && bm.thumb) group.thumb = bm.thumb;
      if (!group.channel && bm.channel) group.channel = bm.channel;
    }
    group.data.push(bm);
  }

  const groups = Array.from(map.values());
  for (const g of groups) {
    g.data.sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
  }

  groups.sort((a, b) =>
    a.title.localeCompare(b.title, 'ko', { sensitivity: 'base', numeric: true })
  );
  return groups;
}

/**
 * Resolves playback source metadata for inline preview in the Bookmark tab.
 */
export function resolveBookmarkPlaybackSource(
  bm: SentenceBookmark,
  webLinks: WebLinkItem[] = []
): ResolvedBookmarkPlaybackSource {
  const extractedYt = bm.videoId ? YouTubeService.extractVideoId(bm.videoId) : null;
  const isYouTube = Boolean(extractedYt && !bm.videoId.startsWith('web-'));
  const effectiveVideoId = extractedYt || bm.videoId || '';

  const matchedWebLink = webLinks.find(
    (w) =>
      (bm.videoId && (w.youtubeId === bm.videoId || `web-${w.id}` === bm.videoId)) ||
      (bm.url && w.url === bm.url)
  );

  const rawStream =
    (bm.streamUrl && isPlayableStreamUrl(bm.streamUrl) ? bm.streamUrl : undefined) ||
    (matchedWebLink?.streamUrl && isPlayableStreamUrl(matchedWebLink.streamUrl)
      ? matchedWebLink.streamUrl
      : undefined);

  const pageUrl =
    bm.url ||
    matchedWebLink?.url ||
    (isYouTube ? `https://m.youtube.com/watch?v=${effectiveVideoId}` : undefined);

  const thumb =
    bm.thumb ||
    matchedWebLink?.thumb ||
    (isYouTube
      ? `https://i.ytimg.com/vi/${effectiveVideoId}/hqdefault.jpg`
      : undefined);

  return {
    videoId: effectiveVideoId,
    isYouTube,
    streamUrl: rawStream,
    pageUrl,
    thumb,
    isPlayableInline: Boolean(isYouTube || rawStream),
  };
}
