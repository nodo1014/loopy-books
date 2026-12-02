export interface ZipRangeTrackSpec {
  zipUrl: string;
  offset: number;
  csize: number;
  usize: number;
  method: number;
}

const ZIP_FRAGMENT_PREFIX = '#zip=';

/**
 * Formats an HTTP/HTTPS ZIP file URL with byte-range metadata for single-track extraction.
 */
export function buildZipRangeTrackUri(
  zipUrl: string,
  spec: Omit<ZipRangeTrackSpec, 'zipUrl'>
): string {
  const cleanUrl = zipUrl.split('#')[0];
  return (
    `${cleanUrl}${ZIP_FRAGMENT_PREFIX}` +
    `offset:${Math.max(0, Math.floor(spec.offset))},` +
    `csize:${Math.max(0, Math.floor(spec.csize))},` +
    `usize:${Math.max(0, Math.floor(spec.usize))},` +
    `method:${Math.max(0, Math.floor(spec.method))}`
  );
}

/**
 * Parses a `#zip=offset:...,csize:...,usize:...,method:...` URI if present.
 */
export function parseZipRangeTrackUri(uri?: string | null): ZipRangeTrackSpec | null {
  if (!uri || typeof uri !== 'string') return null;
  const hashIdx = uri.indexOf(ZIP_FRAGMENT_PREFIX);
  if (hashIdx < 0) return null;

  const zipUrl = uri.slice(0, hashIdx).trim();
  if (!/^https?:\/\//i.test(zipUrl)) return null;

  const rawSpec = uri.slice(hashIdx + ZIP_FRAGMENT_PREFIX.length);
  const fields: Record<string, number> = {};
  for (const part of rawSpec.split(',')) {
    const [k, v] = part.split(':');
    if (k && v !== undefined) {
      const n = Number(v);
      if (Number.isFinite(n)) fields[k.trim()] = n;
    }
  }

  if (
    typeof fields.offset !== 'number' ||
    typeof fields.csize !== 'number' ||
    fields.offset < 0 ||
    fields.csize <= 0
  ) {
    return null;
  }

  return {
    zipUrl,
    offset: fields.offset,
    csize: fields.csize,
    usize: typeof fields.usize === 'number' && fields.usize > 0 ? fields.usize : fields.csize,
    method: typeof fields.method === 'number' ? fields.method : 8,
  };
}

export function isZipRangeTrackUri(uri?: string | null): boolean {
  return parseZipRangeTrackUri(uri) !== null;
}

/**
 * Builds the `/api/zip-track` proxy URL for Web HTML5 <audio> playback.
 */
export function buildZipTrackProxyUrl(uri: string, proxyBaseUrl = ''): string {
  const spec = parseZipRangeTrackUri(uri);
  if (!spec) return uri;

  const cleanBase = proxyBaseUrl.replace(/\/+$/, '');
  const query = new URLSearchParams({
    url: spec.zipUrl,
    offset: String(spec.offset),
    csize: String(spec.csize),
    usize: String(spec.usize),
    method: String(spec.method),
  });
  return `${cleanBase}/api/zip-track?${query.toString()}`;
}

/**
 * Resolves the local dev or production base URL for the `/api/zip-track` proxy on Web.
 */
export function resolveWebZipProxyBaseUrl(): string {
  const configured = (process.env.EXPO_PUBLIC_ZIP_PROXY_URL || '').trim();
  if (configured) return configured;
  if (typeof window !== 'undefined') {
    const port = window.location.port;
    if (port === '8088' || port === '8081') {
      return `${window.location.protocol}//${window.location.hostname}:4173`;
    }
  }
  return '';
}

/**
 * Converts a `#zip=` range track URI into its playable `/api/zip-track` proxy URL on Web,
 * returning non-ZIP URLs untouched.
 */
export function resolveWebAudioStreamUrl(rawUrl: string): string {
  if (!isZipRangeTrackUri(rawUrl)) return rawUrl;
  return buildZipTrackProxyUrl(rawUrl, resolveWebZipProxyBaseUrl());
}
