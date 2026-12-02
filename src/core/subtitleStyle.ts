import { Platform } from 'react-native';
import type { SubtitleFontFamily, SubtitleFontSize } from '../types';

export type PlayerSubtitleSizeTier = 'medium' | 'large';

export const PLAYER_SUBTITLE_FONT_OPTIONS: readonly {
  label: string;
  value: PlayerSubtitleSizeTier;
}[] = [
  { label: '보통 (100%)', value: 'medium' },
  { label: '크게', value: 'large' },
];

export const SUBTITLE_FONT_FAMILY_OPTIONS: readonly {
  label: string;
  shortLabel: string;
  value: SubtitleFontFamily;
}[] = [
  { label: '프리텐다드 (Pretendard, 추천)', shortLabel: '프리텐다드', value: 'pretendard' },
  { label: '기본 고딕 (San Francisco)', shortLabel: '기본 고딕', value: 'system' },
  { label: '명조체 (Serif)', shortLabel: '명조체', value: 'serif' },
  { label: '둥근 고딕 (Rounded)', shortLabel: '둥근 고딕', value: 'rounded' },
  { label: '고정폭 (Monospace)', shortLabel: '고정폭', value: 'monospace' },
];

/** Normalizes legacy 4-tier subtitle size keys to the 2 player tiers. */
export function normalizePlayerSubtitleFontSize(size?: SubtitleFontSize): PlayerSubtitleSizeTier {
  return size === 'large' || size === 'xlarge' ? 'large' : 'medium';
}

/** Returns base English/Korean point sizes and label for player subtitle rendering. */
export function getPlayerSubtitleBaseSizes(size?: SubtitleFontSize): {
  tier: PlayerSubtitleSizeTier;
  enPt: number;
  koPt: number;
  label: string;
} {
  const tier = normalizePlayerSubtitleFontSize(size);
  if (tier === 'large') {
    return { tier, enPt: 21, koPt: 18, label: '크게' };
  }
  return { tier, enPt: 19, koPt: 17, label: '보통 (100%)' };
}

/** Resolves a SubtitleFontFamily setting into a platform fontFamily string (undefined = system font). */
export function resolveSubtitleFontFamily(
  fontFamily: SubtitleFontFamily = 'pretendard'
): string | undefined {
  switch (fontFamily) {
    case 'system':
      return undefined;
    case 'serif':
      return Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' });
    case 'rounded':
      return Platform.select({
        ios: 'Arial Rounded MT Bold',
        android: 'sans-serif-medium',
        default: 'sans-serif',
      });
    case 'monospace':
      return Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });
    case 'pretendard':
    default:
      return 'Pretendard-Bold';
  }
}

/** Returns display summary label for a SubtitleFontFamily setting. */
export function getSubtitleFontFamilyLabel(
  fontFamily: SubtitleFontFamily = 'pretendard'
): string {
  return (
    SUBTITLE_FONT_FAMILY_OPTIONS.find((opt) => opt.value === fontFamily)?.shortLabel ??
    '프리텐다드'
  );
}
