export type CompactEpisodeTuple = [
  title: string,
  relUri: string,
  durationSeconds: number,
  publishedAt?: string,
];
export type CompactShowEpisodes = [baseUrl: string, tracks: CompactEpisodeTuple[]];
export type CompactPublisherEpisodesMap = Record<string, CompactShowEpisodes>;

const shardCache = new Map<string, CompactPublisherEpisodesMap>();
const inflight = new Map<string, Promise<CompactPublisherEpisodesMap | null>>();

export function loadPublisherEpisodesShard(
  publisherId: string
): CompactPublisherEpisodesMap | null {
  return shardCache.get(publisherId) ?? null;
}

export async function ensurePublisherEpisodesShard(
  publisherId: string
): Promise<CompactPublisherEpisodesMap | null> {
  const cached = shardCache.get(publisherId);
  if (cached) return cached;

  const existing = inflight.get(publisherId);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const origin =
        typeof window !== 'undefined' && window.location?.origin
          ? window.location.origin
          : '';
      const url = `${origin}/episodes/${encodeURIComponent(publisherId)}.json`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = (await res.json()) as CompactPublisherEpisodesMap;
      if (data && typeof data === 'object') {
        shardCache.set(publisherId, data);
        return data;
      }
      return null;
    } catch {
      return null;
    } finally {
      inflight.delete(publisherId);
    }
  })();

  inflight.set(publisherId, promise);
  return promise;
}
