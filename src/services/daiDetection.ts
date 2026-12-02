import { getAllChannelTags, normalizeCurationFeedKey, saveChannelTags } from '../db/channelSettings';
import type { PodcastChannel } from '../types/podcast';

const KNOWN_DAI_HOST_SUFFIXES = [
  'megaphone.fm',
  'acast.com',
  'omnycontent.com',
  'omny.fm',
  'art19.com',
  'simplecast.com',
  'simplecastaudio.com',
  'chtbl.com',
  'pdst.fm',
  'swap.fm',
  'podtrac.com',
  'adswizz.com',
  'streamguys1.com',
  'tritondigital.com',
  'audioboom.com',
  'spreaker.com',
  'redcircle.com',
  'buzzsprout.com',
  'backtracks.fm',
  'npr.org',
  'adtonos.com',
  'podscribe.com',
  'soundstack.com',
  'claritas.com',
  'veritonic.com',
];

const KNOWN_STATIC_HOST_SUFFIXES = [
  'bbci.co.uk',
  'imbc.com',
  'kbs.co.kr',
  'sbs.co.kr',
  'ebsonline.co.kr',
  'gilbut.co.kr',
  'robotstart.jp',
  'archive.org',
];

const probedFeedUrls = new Set<string>();
const inFlightProbes = new Map<string, Promise<boolean | undefined>>();

function extractHostname(rawUrl?: string | null): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  try {
    return new URL(rawUrl.trim()).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function matchesHostSuffix(host: string, suffixes: string[]): boolean {
  if (!host) return false;
  return suffixes.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}

/**
 * Synchronously classify known DAI or static podcast hosts from a feed or audio URL.
 * Returns `undefined` for mixed/custom hosts that require probing or runtime observation.
 */
export function detectKnownDaiByUrl(rawUrl?: string | null): boolean | undefined {
  const host = extractHostname(rawUrl);
  if (!host) return undefined;
  if (matchesHostSuffix(host, KNOWN_DAI_HOST_SUFFIXES)) return true;
  if (matchesHostSuffix(host, KNOWN_STATIC_HOST_SUFFIXES)) return false;
  return undefined;
}

export function inferChannelDaiFromUrls(
  feedUrl?: string | null,
  audioUrl?: string | null
): boolean | undefined {
  const fromAudio = detectKnownDaiByUrl(audioUrl);
  if (fromAudio !== undefined) return fromAudio;
  return detectKnownDaiByUrl(feedUrl);
}

export function persistDetectedChannelDai(
  feedUrl: string,
  hasDai: boolean,
  forceOverride = false
): void {
  const cleanFeed = feedUrl?.trim();
  if (!cleanFeed) return;
  try {
    const normKey = normalizeCurationFeedKey(cleanFeed);
    const existing = getAllChannelTags().get(normKey);
    if (existing?.hasDai === hasDai) return;
    if (existing?.hasDai !== undefined && !forceOverride) return;
    saveChannelTags({ id: cleanFeed, feedUrl: cleanFeed }, { hasDai });
  } catch {
    // Non-fatal: DB may not be ready during early boot
  }
}

export function getChannelDaiStatus(
  channel: Pick<PodcastChannel, 'feedUrl' | 'hasDai'> | null | undefined
): boolean | undefined {
  if (!channel) return undefined;
  if (channel.hasDai !== undefined) return channel.hasDai;
  if (!channel.feedUrl) return undefined;
  try {
    const saved = getAllChannelTags().get(normalizeCurationFeedKey(channel.feedUrl));
    if (saved?.hasDai !== undefined) return saved.hasDai;
  } catch {
    // ignore
  }
  return detectKnownDaiByUrl(channel.feedUrl);
}

interface ProbeSnapshot {
  ok: boolean;
  finalHost: string;
  sizeSig: string;
  etag: string;
}

function extractTotalBytesFromHeaders(headers: Headers): string {
  const contentRange = headers.get('content-range') || '';
  const rangeMatch = /\/(\d+)\s*$/.exec(contentRange);
  if (rangeMatch?.[1]) return rangeMatch[1];
  const contentLength = headers.get('content-length') || '';
  return contentLength.trim();
}

async function fetchAudioProbeSnapshot(audioUrl: string): Promise<ProbeSnapshot> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const useProxy =
      typeof window !== 'undefined' && typeof document !== 'undefined';
    const target = useProxy
      ? `/api/proxy/audio?url=${encodeURIComponent(audioUrl)}`
      : audioUrl;

    const res = await fetch(target, {
      method: useProxy ? 'GET' : 'HEAD',
      headers: useProxy ? { Range: 'bytes=0-0' } : undefined,
      redirect: 'follow',
      signal: controller.signal,
    });
    try {
      await res.body?.cancel();
    } catch {
      // ignore stream cancel error
    }
    if (!res.ok) {
      return { ok: false, finalHost: '', sizeSig: '', etag: '' };
    }
    const finalUrl = res.headers.get('x-final-url') || res.url || audioUrl;
    return {
      ok: true,
      finalHost: extractHostname(finalUrl),
      sizeSig: extractTotalBytesFromHeaders(res.headers),
      etag: (res.headers.get('etag') || '').trim(),
    };
  } catch {
    return { ok: false, finalHost: '', sizeSig: '', etag: '' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Resolve and persist `hasDai` for a channel using fast URL heuristics first,
 * falling back to a lightweight dual-probe header check for unknown/mixed hosts.
 */
export async function probeAndPersistChannelDai(
  feedUrl: string,
  audioUrl?: string | null
): Promise<boolean | undefined> {
  const cleanFeed = feedUrl?.trim();
  if (!cleanFeed) return undefined;

  const normKey = normalizeCurationFeedKey(cleanFeed);
  try {
    const saved = getAllChannelTags().get(normKey)?.hasDai;
    if (saved !== undefined) {
      probedFeedUrls.add(normKey);
      return saved;
    }
  } catch {
    // ignore
  }

  const known = inferChannelDaiFromUrls(cleanFeed, audioUrl);
  if (known !== undefined) {
    probedFeedUrls.add(normKey);
    persistDetectedChannelDai(cleanFeed, known);
    return known;
  }

  if (!audioUrl || !audioUrl.startsWith('http') || probedFeedUrls.has(normKey)) {
    return undefined;
  }

  const existingInFlight = inFlightProbes.get(normKey);
  if (existingInFlight) return existingInFlight;

  const task = (async (): Promise<boolean | undefined> => {
    probedFeedUrls.add(normKey);
    const p1 = await fetchAudioProbeSnapshot(audioUrl);
    if (!p1.ok) return undefined;
    if (matchesHostSuffix(p1.finalHost, KNOWN_DAI_HOST_SUFFIXES)) {
      persistDetectedChannelDai(cleanFeed, true);
      return true;
    }

    const p2 = await fetchAudioProbeSnapshot(audioUrl);
    if (!p2.ok) return undefined;
    if (matchesHostSuffix(p2.finalHost, KNOWN_DAI_HOST_SUFFIXES)) {
      persistDetectedChannelDai(cleanFeed, true);
      return true;
    }

    const sizeChanged = Boolean(p1.sizeSig && p2.sizeSig && p1.sizeSig !== p2.sizeSig);
    const etagChanged = Boolean(p1.etag && p2.etag && p1.etag !== p2.etag);
    if (sizeChanged || etagChanged) {
      persistDetectedChannelDai(cleanFeed, true);
      return true;
    }
    if (p1.sizeSig && p1.sizeSig === p2.sizeSig) {
      persistDetectedChannelDai(cleanFeed, false);
      return false;
    }
    return undefined;
  })().finally(() => {
    inFlightProbes.delete(normKey);
  });

  inFlightProbes.set(normKey, task);
  return task;
}
