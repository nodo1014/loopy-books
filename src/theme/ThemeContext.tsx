import React, { createContext, useContext, useMemo, useState, useEffect, useCallback } from 'react';
import { useColorScheme } from 'react-native';
import { ThemeMode } from '../types';
import { ThemeTokens, lightThemeTokens, darkThemeTokens, cinemaDarkTokens } from './tokens';
import { StorageService } from '../services/storage';

export type EffectiveTheme = 'light' | 'dark';

interface ThemeContextType {
  themeMode: ThemeMode;
  effectiveTheme: EffectiveTheme;
  isDark: boolean;
  colors: ThemeTokens;
  cinemaColors: ThemeTokens;
  setThemeMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextType>({
  themeMode: 'system',
  effectiveTheme: 'dark',
  isDark: true,
  colors: darkThemeTokens,
  cinemaColors: cinemaDarkTokens,
  setThemeMode: () => {},
});

interface ThemeProviderProps {
  children: React.ReactNode;
  initialThemeMode?: ThemeMode;
  onThemeModeChange?: (mode: ThemeMode) => void;
}

export const ThemeProvider: React.FC<ThemeProviderProps> = ({
  children,
  initialThemeMode = 'system',
  onThemeModeChange,
}) => {
  const systemColorScheme = useColorScheme();
  const [themeMode, setThemeModeState] = useState<ThemeMode>(initialThemeMode);
  const [prevInitialThemeMode, setPrevInitialThemeMode] = useState<ThemeMode>(initialThemeMode);

  if (initialThemeMode !== prevInitialThemeMode) {
    setPrevInitialThemeMode(initialThemeMode);
    setThemeModeState(initialThemeMode);
  }

  useEffect(() => {
    StorageService.getSettings()
      .then(s => {
        if (s?.themeMode) {
          setThemeModeState(s.themeMode);
        }
      })
      .catch(() => {});
  }, []);

  const setThemeMode = useCallback((mode: ThemeMode) => {
    setThemeModeState(mode);
    onThemeModeChange?.(mode);
    StorageService.saveSettings({ themeMode: mode }).catch(() => {});
  }, [onThemeModeChange]);

  const effectiveTheme: EffectiveTheme = useMemo(() => {
    if (themeMode === 'light') return 'light';
    if (themeMode === 'dark') return 'dark';
    return systemColorScheme === 'dark' ? 'dark' : 'light';
  }, [themeMode, systemColorScheme]);

  const isDark = effectiveTheme === 'dark';
  const colors = useMemo(() => (isDark ? darkThemeTokens : lightThemeTokens), [isDark]);

  const value = useMemo(
    () => ({
      themeMode,
      effectiveTheme,
      isDark,
      colors,
      cinemaColors: cinemaDarkTokens,
      setThemeMode,
    }),
    [themeMode, effectiveTheme, isDark, colors, setThemeMode]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => useContext(ThemeContext);
