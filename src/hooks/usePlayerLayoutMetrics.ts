import { useState, useRef, useCallback, useMemo } from 'react';
import { LayoutChangeEvent, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  VideoData,
  ControlMode,
  PlayerControlDeckTheme,
  SubtitleFontSize,
  SubtitleFontFamily,
} from '../types';
import {
  getPlayerSubtitleBaseSizes,
  resolveSubtitleFontFamily,
} from '../core/subtitleStyle';
import {
  getLandscapeNotchSafeInsets,
  useLandscapeOrientationSide,
} from '../core/fullscreenNotchMetrics';

export interface PlayerLayoutMetrics {
  videoTop: number;
  videoHeight: number;
  videoAspectRatio: number;
  subtitleBottom: number;
  isCustomLayout: boolean;
}

export interface UsePlayerLayoutMetricsOptions {
  video: VideoData;
  portraitFullscreen?: boolean;
  squareCrop?: boolean;
  audioOnly?: boolean;
  controlMode?: ControlMode;
  playerControlDeckTheme?: PlayerControlDeckTheme;
  subtitleFontSize?: SubtitleFontSize;
  subtitleFontFamily?: SubtitleFontFamily;
  playerHandedness?: 'right' | 'left';
}

/**
 * ⭐️ 플레이어 뷰포트 레이아웃, 화면 반응형 메트릭스 및 서브타이틀 타이포그래피 총괄 훅
 */
export function usePlayerLayoutMetrics({
  video,
  squareCrop = true,
  audioOnly = false,
  controlMode = 'auto',
  playerControlDeckTheme = 'spacious',
  subtitleFontSize = 'medium',
  subtitleFontFamily = 'pretendard',
  playerHandedness = 'right',
}: UsePlayerLayoutMetricsOptions) {
  // 1. 윈도우 및 인셋
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isLandscape = windowWidth > windowHeight;

  // 2. 전체화면 상태 (물리적 가로 회전 시에만 전체화면 활성화)
  const isFullscreen = isLandscape;
  const landscapeOrientation = useLandscapeOrientationSide(isLandscape);

  // 3. 쇼츠 및 비디오 화면비
  const [isShorts, setIsShorts] = useState<boolean>(Boolean(video.isShorts));
  const [videoAspectRatio, setVideoAspectRatio] = useState(video.isShorts ? 9 / 16 : 16 / 9);

  const [prevVideoKey, setPrevVideoKey] = useState(() => `${video.id}_${video.youtubeId}_${video.isShorts}`);
  const currentVideoKey = `${video.id}_${video.youtubeId}_${video.isShorts}`;
  if (currentVideoKey !== prevVideoKey) {
    setPrevVideoKey(currentVideoKey);
    setIsShorts(Boolean(video.isShorts));
    setVideoAspectRatio(video.isShorts ? 9 / 16 : 16 / 9);
  }

  const handleAspectRatioDetected = useCallback((width: number, height: number) => {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return;
    setVideoAspectRatio(width / height);
    setIsShorts(height > width);
  }, []);

  const isShortsView = Boolean(isShorts && !isFullscreen && !audioOnly);

  // 4. 스테이지 레이아웃 측정
  const [stageDimensions, setStageDimensions] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const stageHeightRef = useRef<number>(0);
  const stageWidthRef = useRef<number>(0);

  const handleStageLayout = useCallback((e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    if (h > 0 && w > 0) {
      stageHeightRef.current = h;
      stageWidthRef.current = w;
      setStageDimensions((prev) => {
        if (Math.abs(prev.width - w) < 1 && Math.abs(prev.height - h) < 1) return prev;
        return { width: Math.round(w), height: Math.round(h) };
      });
    }
  }, []);

  // 5. 비디오 및 자막 배치 메트릭스 연산
  const layoutMetrics = useMemo<PlayerLayoutMetrics>(() => {
    const stageW = stageDimensions.width || 390;
    const stageH = stageDimensions.height || 600;
    const subH = 80;

    if (isFullscreen) {
      return {
        videoTop: 0,
        videoHeight: stageH,
        videoAspectRatio: 16 / 9,
        subtitleBottom: 12,
        isCustomLayout: false,
      };
    }

    // 0. 오디오만 듣기 모드 (세로모드 상단 컴팩트 오디오 전용 스테이지 + 중앙 자막 여백)
    if (audioOnly) {
      const vRatio = 16 / 9;
      const vHeight = Math.round(stageW * (9 / 16));
      const vTop = 0;
      const vBottom = vTop + vHeight;
      const gapUnderVideo = 14;
      const subtitleTop = vBottom + gapUnderVideo;
      const subtitleBottom = Math.max(12, Math.round(stageH - subtitleTop - subH));

      return {
        videoTop: vTop,
        videoHeight: vHeight,
        videoAspectRatio: vRatio,
        subtitleBottom,
        isCustomLayout: true,
      };
    }

    // A. 세로영상 스마트핏 (4:5 크롭 모드)
    if (isShorts && squareCrop) {
      const vRatio = 4 / 5;
      const vHeight = Math.round(stageW * (5 / 4));
      const vTop = 0; // ⭐️ 상단 밀착 배치
      const vBottom = vTop + vHeight;
      const gapUnderVideo = 8;
      const subtitleTop = vBottom + gapUnderVideo;
      const subtitleBottom = Math.max(10, Math.round(stageH - subtitleTop - subH));

      return {
        videoTop: vTop,
        videoHeight: vHeight,
        videoAspectRatio: vRatio,
        subtitleBottom,
        isCustomLayout: true,
      };
    }

    // B. 세로영상 원본 비율 모드
    if (isShorts && !squareCrop) {
      return {
        videoTop: 0,
        videoHeight: stageH,
        videoAspectRatio: 9 / 16,
        subtitleBottom: 16,
        isCustomLayout: false,
      };
    }

    // C. 가로영상 스마트핏 (4:3 크롭 모드)
    if (!isShorts && squareCrop) {
      const vRatio = 4 / 3;
      const vHeight = Math.round(stageW * (3 / 4));
      const vTop = 0; // ⭐️ 세로모드 상단 정렬 (최상단 밀착)
      const vBottom = vTop + vHeight;
      const gapUnderVideo = 12;
      const subtitleTop = vBottom + gapUnderVideo;
      const subtitleBottom = Math.max(12, Math.round(stageH - subtitleTop - subH));

      return {
        videoTop: vTop,
        videoHeight: vHeight,
        videoAspectRatio: vRatio,
        subtitleBottom,
        isCustomLayout: true,
      };
    }

    // D. 가로영상 원본 비율 모드
    const vRatio = 16 / 9;
    const vHeight = Math.round(stageW * (9 / 16));
    const vTop = 0; // ⭐️ 세로모드 상단 정렬 (최상단 밀착)
    const vBottom = vTop + vHeight;
    const gapUnderVideo = 14;
    const subtitleTop = vBottom + gapUnderVideo;
    const subtitleBottom = Math.max(12, Math.round(stageH - subtitleTop - subH));

    return {
      videoTop: vTop,
      videoHeight: vHeight,
      videoAspectRatio: vRatio,
      subtitleBottom,
      isCustomLayout: true,
    };
  }, [stageDimensions, isFullscreen, isShorts, squareCrop, audioOnly]);

  // 6. 디바이스 및 컨트롤 버튼 메트릭스
  const isSmartphone = Math.min(windowWidth, windowHeight) < 500;
  const isTabletOrDesktop = !isSmartphone;
  const effectiveControlMode: 'basic' | 'advanced' = useMemo(() => {
    if (controlMode === 'auto') {
      return isSmartphone ? 'basic' : 'advanced';
    }
    return controlMode;
  }, [controlMode, isSmartphone]);

  const controlMetrics = useMemo(() => {
    const scale = isTabletOrDesktop
      ? Math.min(Math.max(windowWidth / 480, 1.25), 1.55)
      : Math.min(Math.max(windowWidth / 375, 0.88), 1.15);
    const isHeroPlay = effectiveControlMode === 'basic' || isTabletOrDesktop;
    const isSpacious = playerControlDeckTheme === 'spacious';
    const isMinimal = playerControlDeckTheme === 'minimal';
    // ⭐️ 1단계 어학 모드(spacious)와 2단계 미디어 모드(compact)는 5버튼 동일 크기/간격/높이 공유
    const isFullOrCompact = !isMinimal;

    return {
      scale,
      isTabletOrDesktop,
      isHeroPlay,
      isSpacious,
      isMinimal,
      playBtnSize: Math.round(
        (isFullOrCompact
          ? (isHeroPlay ? 64 : 46)
          : (isHeroPlay ? 44 : 28)) * scale
      ),
      playIconSize: Math.round(
        (isFullOrCompact
          ? (isHeroPlay ? 30 : 22)
          : (isHeroPlay ? 21 : 14)) * scale
      ),
      stepBtnSize: Math.round(
        (isTabletOrDesktop ? 58 : isFullOrCompact ? 58 : 36) * scale
      ),
      stepIconSize: Math.round(
        (isTabletOrDesktop ? 31 : isFullOrCompact ? 31 : 21) * scale
      ),
      trackmarkBtnSize: Math.round((isTabletOrDesktop ? 46 : isMinimal ? 34 : 42) * scale),
      trackmarkIconSize: Math.round((isTabletOrDesktop ? 26 : isMinimal ? 20 : 24) * scale),
      sideBtnSize: Math.round((isTabletOrDesktop ? 52 : isFullOrCompact ? 50 : 35) * scale),
      sideIconSize: Math.round((isTabletOrDesktop ? 26 : isFullOrCompact ? 25 : 19) * scale),
      repeatIconSize: Math.round((isTabletOrDesktop ? 32 : isMinimal ? 24 : 28) * scale),
      repeatSmartIconSize: Math.round((isTabletOrDesktop ? 24 : isMinimal ? 17 : 20) * scale),
      sideAbTextSize: Math.round((isTabletOrDesktop ? 22 : isMinimal ? 16 : 20) * scale),
      subBtnWidth: Math.round((isTabletOrDesktop ? 48 : 44) * scale),
      subBtnHeight: Math.round((isTabletOrDesktop ? 24 : 22) * scale),
      subTextSize: Math.round((isTabletOrDesktop ? 11.5 : 10.5) * scale),
      transportGap: Math.round(
        (effectiveControlMode === 'advanced' && !isTabletOrDesktop
          ? (isFullOrCompact ? 10 : 8)
          : (isFullOrCompact ? 16 : 16)) * scale
      ),
      rowVerticalMargin: isFullOrCompact ? 12 : 0,
      seekBarHeight: isFullOrCompact ? 44 : 34,
      seekBarMarginVertical: isFullOrCompact ? 4 : 0,
      scrubberMarginVertical: isSpacious ? 4 : 0,
    };
  }, [windowWidth, isTabletOrDesktop, effectiveControlMode, playerControlDeckTheme]);

  // 7. 전체화면 비디오 프레임 스타일 (Safe Area 내부에서 비율 유지 최대 크기 배치)
  const fullscreenVideoFrameStyle = useMemo(() => {
    if (!isFullscreen) return undefined;

    const sourceAspectRatio =
      Number.isFinite(videoAspectRatio) && videoAspectRatio > 0 ? videoAspectRatio : 16 / 9;
    const aspectRatio = squareCrop
      ? isLandscape
        ? isShorts ? 4 / 5 : sourceAspectRatio
        : isShorts ? 4 / 5 : 4 / 3
      : sourceAspectRatio;

    // ⭐️ Safe Area 가용 영역 계산:
    // "노치 바로 아래부터, 하단(가로 시 우측)은 화면 끝까지 전체 공간"
    let safeLeft = 0;
    let safeTop = 0;
    let safeWidth = windowWidth;
    let safeHeight = windowHeight;

    if (isLandscape) {
      const { isNotchOnLeft, leftNotchInset, rightNotchInset } = getLandscapeNotchSafeInsets(
        insets,
        landscapeOrientation
      );
      if (isNotchOnLeft) {
        // 노치가 좌측인 가로(왼쪽 눕힘): 노치 바로 다음부터 시작, 우측(하단)은 끝까지 전체 공간
        safeLeft = leftNotchInset;
        safeWidth = Math.max(0, windowWidth - leftNotchInset);
      } else {
        // 노치가 우측인 가로(오른쪽 눕힘): 좌측은 전체 공간, 우측 노치 직전까지
        safeLeft = 0;
        safeWidth = Math.max(0, windowWidth - rightNotchInset);
      }
      safeTop = 0;
      safeHeight = windowHeight;
    } else {
      // 세로 모드: 상단 노치 바로 아래부터, 하단(홈바)은 전체 공간
      safeLeft = 0;
      safeWidth = windowWidth;
      safeTop = insets.top;
      safeHeight = Math.max(0, windowHeight - insets.top);
    }

    const safeAspectRatio = safeWidth / Math.max(1, safeHeight);

    const baseWidth =
      aspectRatio > safeAspectRatio ? safeWidth : safeHeight * aspectRatio;
    const baseHeight = baseWidth / aspectRatio;

    // ⭐️ 가로 모드 가로영상의 2단계 스마트핏:
    // - squareCrop(스마트핏 ON, 기본값): 1.0 (세이프에어리어 원본 비율 최대 크기 100%)
    // - !squareCrop(스마트핏 OFF / 원본비율): 0.9 (10% 축소 - 상하좌우 자막/HUD 완충 여백 확보)
    const scale = isLandscape && !isShorts && !squareCrop && !audioOnly ? 0.9 : 1.0;
    const width = Math.round(baseWidth * scale);
    const height = Math.round(baseHeight * scale);

    // ⭐️ 뷰포트 정렬:
    // - 세로 모드 / 오디오만 듣기 / 쇼츠(세로 영상): 중앙 정렬
    // - 가로 영상 (왼손 모드, 버튼 좌측): 영상 우측 밀착 정렬 (스마트핏 & 10% 축소 공통)
    // - 가로 영상 (오른손 모드, 버튼 우측): 영상 좌측 밀착 정렬 (스마트핏 & 10% 축소 공통)
    const isLeftHanded = playerHandedness === 'left';
    let left: number;
    if (!isLandscape || audioOnly || isShorts) {
      left = Math.round(safeLeft + (safeWidth - width) / 2);
    } else if (isLeftHanded) {
      left = Math.round(safeLeft + safeWidth - width);
    } else {
      left = Math.round(safeLeft);
    }
    const top = Math.round(safeTop + (safeHeight - height) / 2);

    return {
      position: 'absolute' as const,
      width,
      height,
      left,
      top,
    };
  }, [
    isFullscreen,
    isLandscape,
    windowWidth,
    windowHeight,
    insets,
    landscapeOrientation,
    videoAspectRatio,
    isShorts,
    squareCrop,
    audioOnly,
    playerHandedness,
  ]);

  // 8. 디바이스별 자막 폰트 스케일 & 타이포그래피
  const shortestDimension = Math.min(windowWidth, windowHeight);
  const deviceSubScale = useMemo(() => {
    if (shortestDimension < 356) return 0.92;
    if (shortestDimension < 380) return 0.96;
    if (shortestDimension >= 768) return 1.35;
    if (shortestDimension >= 600) return 1.18;
    return 1.0;
  }, [shortestDimension]);

  // 플레이어 자막 크기는 2단계만 유지: 보통(100%, 19/17pt) / 크게(21/18pt)
  const { enPt: baseEnSize, koPt: baseKoSize } = getPlayerSubtitleBaseSizes(subtitleFontSize);
  const dynamicEnFontSize = Math.round(baseEnSize * deviceSubScale);
  const dynamicEnLineHeight = Math.round(dynamicEnFontSize * 1.30);
  const dynamicKoFontSize = Math.round(baseKoSize * deviceSubScale);
  const dynamicKoLineHeight = Math.round(dynamicKoFontSize * 1.38);

  const fsDeviceScale = useMemo(() => {
    if (isTabletOrDesktop) return 1.4;
    if (windowWidth < 680) return 0.92;
    if (windowWidth < 780) return 1.0;
    return 1.1;
  }, [windowWidth, isTabletOrDesktop]);

  const dynamicFsEnFontSize = Math.round(baseEnSize * fsDeviceScale);
  const dynamicFsEnLineHeight = Math.round(dynamicFsEnFontSize * 1.28);
  const dynamicFsKoFontSize = Math.round(baseKoSize * fsDeviceScale);
  const dynamicFsKoLineHeight = Math.round(dynamicFsKoFontSize * 1.36);

  const dynamicFontFamily = useMemo(
    () => resolveSubtitleFontFamily(subtitleFontFamily),
    [subtitleFontFamily]
  );

  return {
    // 윈도우 & 인셋 & 오리엔테이션
    insets,
    isLandscape,
    isFullscreen,

    // 쇼츠 & 화면비
    isShorts,
    setIsShorts,
    videoAspectRatio,
    setVideoAspectRatio,
    isShortsView,
    handleAspectRatioDetected,

    // 스테이지 & 레이아웃 메트릭스
    stageDimensions,
    handleStageLayout,
    layoutMetrics,

    // 컨트롤 & 스타일
    effectiveControlMode,
    controlMetrics,
    fullscreenVideoFrameStyle,

    // 자막 타이포그래피
    dynamicEnFontSize,
    dynamicEnLineHeight,
    dynamicKoFontSize,
    dynamicKoLineHeight,
    dynamicFsEnFontSize,
    dynamicFsEnLineHeight,
    dynamicFsKoFontSize,
    dynamicFsKoLineHeight,
    dynamicFontFamily,
  };
}
