import { PodcastChannel } from '../../../types/podcast';
import { FALLBACK_EN_CLASSICS } from './classics';
import { FALLBACK_EN_CULTURE_TALK } from './cultureTalk';
import { FALLBACK_EN_SOLO_HOSTS } from './soloHosts';
import { FALLBACK_EN_HEALING_KIDS } from './healingKids';
import { FALLBACK_EN_UK_DRAMA } from './ukDrama';

export {
  FALLBACK_EN_CLASSICS,
  FALLBACK_EN_CULTURE_TALK,
  FALLBACK_EN_SOLO_HOSTS,
  FALLBACK_EN_HEALING_KIDS,
  FALLBACK_EN_UK_DRAMA,
};

export const FALLBACK_EN_CHANNELS: PodcastChannel[] = [
  ...FALLBACK_EN_CLASSICS,
  ...FALLBACK_EN_UK_DRAMA,
  ...FALLBACK_EN_CULTURE_TALK,
  ...FALLBACK_EN_SOLO_HOSTS,
  ...FALLBACK_EN_HEALING_KIDS,
];
