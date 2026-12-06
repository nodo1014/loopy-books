export type ThemeMode = 'light' | 'dark' | 'system';

export interface ColorPalette {
  bgPrimary: string;
  bgGrouped: string;
  bgElevated: string;
  bgDock: string;
  textPrimary: string;
  textSecondary: string;
  borderSubtle: string;
  brandAccent: string;
  accentLoop: string;
  accentBookmark: string;
  accentSuccess: string;
}

export const LIGHT_COLORS: ColorPalette = {
  bgPrimary: '#FFFFFF',
  bgGrouped: '#F5F6F8',
  bgElevated: '#FFFFFF',
  bgDock: '#EAECEF',
  textPrimary: '#111827',
  textSecondary: '#6B7280',
  borderSubtle: '#E5E7EB',
  brandAccent: '#FF5A36',
  accentLoop: '#0EA5E9',
  accentBookmark: '#F59E0B',
  accentSuccess: '#10B981',
};

export const DARK_COLORS: ColorPalette = {
  bgPrimary: '#111113',
  bgGrouped: '#1C1C1E',
  bgElevated: '#262629',
  bgDock: '#1B1B1F',
  textPrimary: '#F9FAFB',
  textSecondary: '#9CA3AF',
  borderSubtle: '#2E2E32',
  brandAccent: '#FF6B4A',
  accentLoop: '#38BDF8',
  accentBookmark: '#FBBF24',
  accentSuccess: '#34D399',
};

/**
 * OLED 배터리 절약을 위해 집중모드(제스처 화면)에 공통 적용하는 순수 블랙 기반 다크 팔레트.
 */
export const FOCUS_DARK_COLORS: ColorPalette = {
  ...DARK_COLORS,
  bgPrimary: '#000000',
  bgGrouped: '#121214',
  bgElevated: '#1C1C1E',
  bgDock: '#0B0B0D',
  borderSubtle: '#26262A',
};

export const FONTS = {
  regular: 'Pretendard-Regular',
  medium: 'Pretendard-Medium',
  semiBold: 'Pretendard-SemiBold',
  bold: 'Pretendard-Bold',
} as const;

export const TYPOGRAPHY = {
  largeTitle: { fontFamily: FONTS.bold, fontSize: 34, fontWeight: '700' as const, lineHeight: 41, letterSpacing: -0.4 },
  title1: { fontFamily: FONTS.bold, fontSize: 28, fontWeight: '700' as const, lineHeight: 34, letterSpacing: -0.3 },
  title2: { fontFamily: FONTS.bold, fontSize: 22, fontWeight: '700' as const, lineHeight: 28, letterSpacing: -0.2 },
  title3: { fontFamily: FONTS.semiBold, fontSize: 20, fontWeight: '600' as const, lineHeight: 25, letterSpacing: -0.1 },
  headline: { fontFamily: FONTS.semiBold, fontSize: 17, fontWeight: '600' as const, lineHeight: 22, letterSpacing: -0.4 },
  body: { fontFamily: FONTS.regular, fontSize: 17, fontWeight: '400' as const, lineHeight: 22, letterSpacing: -0.4 },
  bodyMedium: { fontFamily: FONTS.medium, fontSize: 17, fontWeight: '500' as const, lineHeight: 22, letterSpacing: -0.4 },
  bodySemibold: { fontFamily: FONTS.semiBold, fontSize: 17, fontWeight: '600' as const, lineHeight: 22, letterSpacing: -0.4 },
  callout: { fontFamily: FONTS.regular, fontSize: 16, fontWeight: '400' as const, lineHeight: 21, letterSpacing: -0.3 },
  subhead: { fontFamily: FONTS.medium, fontSize: 15, fontWeight: '500' as const, lineHeight: 20, letterSpacing: -0.2 },
  footnote: { fontFamily: FONTS.regular, fontSize: 13, fontWeight: '400' as const, lineHeight: 18, letterSpacing: -0.1 },
  caption: { fontFamily: FONTS.semiBold, fontSize: 12, fontWeight: '600' as const, lineHeight: 16, letterSpacing: 0 },
};

export const SPACING = {
  screenPadding: 20,
  rowGap: 14,
  cardRadius: 16,
  artworkRadius: 16,
  sheetRadius: 24,
  minTouchTarget: 44,
};

export const RADIUS = {
  xs: 4,
  sm: 6,
  md: 10,
  lg: 16,
  xl: 24,
  full: 999,
};

export const HIT_SLOP_44 = { top: 10, bottom: 10, left: 10, right: 10 };

export const CAROUSEL_GAP = 12;

/**
 * Compute responsive horizontal carousel card width based on viewport width.
 * Defaults to Apple Podcasts' 2.2-cards-visible rhythm (2 full cards + ~20% peek).
 */
export function getCarouselCardWidth(
  screenWidth: number,
  visibleCards = 2.2,
  maxWidth = 196,
  minWidth = 140
): number {
  const available = Math.max(
    240,
    screenWidth - SPACING.screenPadding - CAROUSEL_GAP * 2
  );
  return Math.round(
    Math.min(maxWidth, Math.max(minWidth, available / visibleCards))
  );
}
