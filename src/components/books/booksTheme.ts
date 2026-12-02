import { useMemo } from 'react';
import { useTheme } from '../../theme';

export interface BooksPalette {
  isDark: boolean;
  bgPrimary: string;
  bgGrouped: string;
  bgCard: string;
  bgElevated: string;
  bgSearch: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  separator: string;
  accent: string;
  accentTint: string;
  blue: string;
  sky: string;
  mint: string;
  amber: string;
  tabBarBg: string;
}

export const LIGHT_BOOKS_PALETTE: BooksPalette = {
  isDark: false,
  bgPrimary: '#FFFFFF',
  bgGrouped: '#F2F2F7',
  bgCard: '#FFFFFF',
  bgElevated: '#FFFFFF',
  bgSearch: 'rgba(118, 118, 128, 0.12)',
  textPrimary: '#1C1C1E',
  textSecondary: '#6C6C70',
  textTertiary: '#8E8E93',
  separator: '#E5E5EA',
  accent: '#FF5A36',
  accentTint: 'rgba(255, 90, 54, 0.12)',
  blue: '#007AFF',
  sky: '#0EA5E9',
  mint: '#10B981',
  amber: '#F59E0B',
  tabBarBg: '#FFFFFF',
};

export const DARK_BOOKS_PALETTE: BooksPalette = {
  isDark: true,
  bgPrimary: '#000000',
  bgGrouped: '#1C1C1E',
  bgCard: '#1C1C1E',
  bgElevated: '#2C2C2E',
  bgSearch: 'rgba(118, 118, 128, 0.24)',
  textPrimary: '#FFFFFF',
  textSecondary: '#AEAEB2',
  textTertiary: '#8E8E93',
  separator: 'rgba(84, 84, 88, 0.65)',
  accent: '#FF6B4A',
  accentTint: 'rgba(255, 107, 74, 0.18)',
  blue: '#0A84FF',
  sky: '#38BDF8',
  mint: '#34D399',
  amber: '#FBBF24',
  tabBarBg: '#1C1C1E',
};

export function useBooksPalette(): BooksPalette {
  const { isDark } = useTheme();
  return useMemo(
    () => (isDark ? DARK_BOOKS_PALETTE : LIGHT_BOOKS_PALETTE),
    [isDark]
  );
}

export function formatEpisodeMinutes(durationSeconds?: number): string {
  if (!durationSeconds || durationSeconds <= 0) return '오디오';
  const mins = Math.max(1, Math.round(durationSeconds / 60));
  return `${mins}분`;
}
