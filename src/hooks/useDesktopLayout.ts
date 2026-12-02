import { Platform, useWindowDimensions } from 'react-native';

export const DESKTOP_WEB_BREAKPOINT = 768;
export const DESKTOP_SIDEBAR_WIDTH = 228;
export const DESKTOP_MAX_CONTENT_WIDTH = 1120;

export interface DesktopLayoutInfo {
  isDesktopWeb: boolean;
  windowWidth: number;
  windowHeight: number;
  contentWidth: number;
}

/**
 * 웹 데스크톱/태블릿 뷰포트에서는 하단 독 대신 좌측 사이드바 레이아웃을 사용합니다.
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
