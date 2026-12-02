import { Platform, useWindowDimensions } from 'react-native';

export const DESKTOP_WEB_BREAKPOINT = 960;
export const DESKTOP_SIDEBAR_WIDTH = 228;
export const DESKTOP_MAX_CONTENT_WIDTH = 1200;

export interface DesktopLayoutInfo {
  isDesktopWeb: boolean;
  windowWidth: number;
  windowHeight: number;
  contentWidth: number;
}

/**
 * Computes responsive desktop-web shell metrics while keeping mobile & native untouched.
 */
export function useDesktopLayout(): DesktopLayoutInfo {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isDesktopWeb =
    Platform.OS === 'web' && windowWidth >= DESKTOP_WEB_BREAKPOINT;
  const contentWidth = isDesktopWeb
    ? Math.min(
        Math.max(320, windowWidth - DESKTOP_SIDEBAR_WIDTH),
        DESKTOP_MAX_CONTENT_WIDTH
      )
    : windowWidth;

  return {
    isDesktopWeb,
    windowWidth,
    windowHeight,
    contentWidth,
  };
}
