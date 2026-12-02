import { PodcastChannel } from '../../types/podcast';
import { FALLBACK_KO_CHANNELS } from './ko';
import { FALLBACK_EN_CHANNELS } from './en';
import { FALLBACK_JA_CHANNELS } from './ja';
import { FALLBACK_AMBIENT_CHANNELS } from './ambient';

export * from './ko';
export * from './en';
export * from './ja';
export { FALLBACK_AMBIENT_CHANNELS } from './ambient';

export const FALLBACK_CURATED_CHANNELS: PodcastChannel[] = [
  ...FALLBACK_KO_CHANNELS,
  ...FALLBACK_EN_CHANNELS,
  ...FALLBACK_AMBIENT_CHANNELS,
  ...FALLBACK_JA_CHANNELS,
];

export function matchesRegionOrLanguage(
  ch: PodcastChannel,
  regionOrLang?: string
): boolean {
  if (!regionOrLang) return true;
  const key = regionOrLang.trim().toLowerCase();
  if (!key) return true;
  if (key === 'ambient') return ch.language === 'ambient';
  if (key === 'kr' || key === 'ko') {
    return ch.language === 'ko' || ch.country?.toLowerCase() === 'kr';
  }
  if (key === 'us') return ch.language === 'en' && (!ch.country || ch.country === 'us');
  if (key === 'en') return ch.language === 'en';
  if (key === 'jp' || key === 'ja') return ch.language === 'ja' || ch.country === 'jp';
  return ch.country?.toLowerCase() === key || ch.language.toLowerCase() === key;
}

export function getFallbackCuratedChannels(regionOrLang?: string): PodcastChannel[] {
  if (!regionOrLang) return FALLBACK_CURATED_CHANNELS;
  return FALLBACK_CURATED_CHANNELS.filter((ch) =>
    matchesRegionOrLanguage(ch, regionOrLang)
  );
}
