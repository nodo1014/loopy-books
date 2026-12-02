import { PodcastChannel } from '../../../types/podcast';
import { FALLBACK_KO_LEGENDS } from './legends';
import { FALLBACK_KO_CULTURE } from './culture';
import { FALLBACK_KO_HEALING_KIDS } from './healingKids';

export {
  FALLBACK_KO_LEGENDS,
  FALLBACK_KO_CULTURE,
  FALLBACK_KO_HEALING_KIDS,
};

export const FALLBACK_KO_CHANNELS: PodcastChannel[] = [
  ...FALLBACK_KO_LEGENDS,
  ...FALLBACK_KO_CULTURE,
  ...FALLBACK_KO_HEALING_KIDS,
];
