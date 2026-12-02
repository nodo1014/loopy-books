import { PodcastChannel } from '../../../types/podcast';
import { FALLBACK_JA_VOICES } from './voices';
import { FALLBACK_JA_ANIME } from './anime';

export {
  FALLBACK_JA_VOICES,
  FALLBACK_JA_ANIME,
};

export const FALLBACK_JA_CHANNELS: PodcastChannel[] = [
  ...FALLBACK_JA_VOICES,
  ...FALLBACK_JA_ANIME,
];
