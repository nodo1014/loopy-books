/**
 * Pure media / YouTube URL validation & stream detection helpers.
 */

const INTERNAL_VIDEO_ID_PREFIXES = ['web-', 'file-', 'local-', 'export-', 'wifi-'];

/**
 * Checks whether an ID is a pure 11-character YouTube video ID
 * (excluding internal virtual prefixes like web-, file-, local-, export-, wifi-).
 */
export function isValidYouTubeVideoId(id?: string | null): boolean {
  if (!id) return false;
  const trimmed = id.trim();
  if (INTERNAL_VIDEO_ID_PREFIXES.some((prefix) => trimmed.startsWith(prefix))) {
    return false;
  }
  return /^[\w-]{11}$/.test(trimmed);
}

/**
 * Checks whether a web video URL was erroneously polluted into a YouTube URL.
 */
export function isCorruptedWebVideoUrl(url?: string | null, youtubeId?: string | null): boolean {
  const rawUrl = (url || '').trim().toLowerCase();
  if (!rawUrl) return true;
  if (
    rawUrl.includes('youtube.com/watch?v=web-') ||
    rawUrl.includes('youtu.be/web-') ||
    rawUrl.includes('youtube.com/shorts/web-')
  ) {
    return true;
  }
  if (youtubeId?.trim().startsWith('web-')) {
    if (rawUrl.includes('youtube.com') || rawUrl.includes('youtu.be')) {
      return true;
    }
  }
  return false;
}

/**
 * Extracts an 11-character YouTube video ID from standard YouTube URLs.
 */
export function extractYouTubeVideoId(url: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  const match = trimmed.match(
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/))([\w-]{11})/i
  );
  if (!match || !isValidYouTubeVideoId(match[1])) return null;
  return match[1];
}

/**
 * Checks whether a URL points to a stream/file directly playable by native AVPlayer (expo-video).
 */
export function isPlayableStreamUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const clean = url.trim().toLowerCase();
  if (clean.startsWith('file://') || (clean.startsWith('/') && !clean.startsWith('//'))) return true;
  if (!clean.startsWith('http://') && !clean.startsWith('https://')) return false;

  const pathOnly = clean.split('?')[0].split('#')[0];
  if (
    pathOnly.endsWith('.html') ||
    pathOnly.endsWith('.htm') ||
    pathOnly.endsWith('.php') ||
    clean.includes('iframe-default') ||
    clean.includes('/videoembed/') ||
    clean.includes('video_ext.php') ||
    clean.includes('/play/embed/') ||
    clean.includes('frontend.vh.yandex.ru/player/') ||
    clean.includes('dzen.ru/embed/')
  ) {
    return false;
  }

  if (/\.(?:mpd|ts|m4s)(?:\?|$)/.test(clean)) {
    return false;
  }

  if (
    clean.includes('/range/prot/') ||
    clean.includes('/v2/range/') ||
    clean.includes('/bytes/') ||
    /[?&](?:bytes|range|bytestart|byteend)=/.test(clean) ||
    /[?&]ct=(?:4|6|10|11|12|13)(?:&|$)/.test(clean) ||
    ((clean.includes('okcdn.ru/') || clean.includes('mycdn.me/') || clean.includes('vkuservideo.net/')) &&
      clean.includes('/expires/'))
  ) {
    return false;
  }

  return (
    (pathOnly.endsWith('.zip') && clean.includes('#zip=')) ||
    pathOnly.endsWith('.m3u8') ||
    pathOnly.endsWith('.mp4') ||
    pathOnly.endsWith('.mov') ||
    pathOnly.endsWith('.m4v') ||
    pathOnly.endsWith('.webm') ||
    pathOnly.endsWith('.mp3') ||
    pathOnly.endsWith('.m4a') ||
    clean.includes('.m3u8') ||
    clean.includes('.mp4') ||
    clean.includes('video-hls') ||
    clean.includes('/manifest') ||
    clean.includes('playlist') ||
    clean.includes('mime=video') ||
    clean.includes('mime=audio')
  );
}

/**
 * Normalizes a shared URL or domain string into an HTTPS URL.
 */
export function normalizeMediaInputUrl(input: string): string {
  const trimmed = (input || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^www\./i.test(trimmed)) return `https://${trimmed}`;
  if (/^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)*\.[a-zA-Z]{2,}(:\d+)?([/?#].*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}
