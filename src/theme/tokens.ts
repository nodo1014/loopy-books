export interface ThemeTokens {
  isDark: boolean;
  background: string;
  surface: string;
  surfaceSecondary: string;
  surfaceSubtle: string;
  surfaceRaised: string;
  surfaceElevated: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  textMuted: string;
  border: string;
  borderSubtle: string;
  primary: string;
  primaryBg: string;
  tabBarBg: string;
  tabBarBorder: string;
  tabBarActive: string;
  tabBarInactive: string;
  danger: string;
  dangerBg: string;
  success: string;
  successBg: string;
  warning: string;
  warningBg: string;
  inputBg: string;
  inputBorder: string;
  cardShadowColor: string;
  cardShadowOpacity: number;
  // ⭐️ 플레이어/시네마 전용 시맨틱 토큰 (Single Source of Truth)
  playerBg: string;
  playerSurface: string;
  playerSurfaceElevated: string;
  playerSurfaceSubtle: string;
  playerOverlay: string;
  // ⭐️ 유일한 시각적 포인트: 초소형 레드 닷 (The Red Dot Principle)
  focalDot: string;
}

export type ThemeColors = ThemeTokens;

/**
 * ⭐️ 앱플레이어 및 UI 전반 디자인 가이드 액센트 컬러 시스템 (Design Guide Accent Tokens)
 * - 임의의 파편화된 색상 사용을 지양하고, 일관된 시각 위계(Visual Hierarchy)를 형성합니다.
 */
export const ACCENT_COLORS = {
  /** 
   * ⭐️ 네온 하늘색 (Sky / Neon Cyan):
   * - AB 구간 반복 활성 (AB 버튼, 타임라인 침 & 박스 하이라이트)
   * - 1곡 반복 모드 (100x 곡 반복 아이콘)
   * - 탐색바(SeekBar) 트랙마크 뱃지 (tmBadge)
   * - AI 번역 / 실시간 스크립트 활성화 상태
   * - 고속 재생 액센트 (1.5x)
   */
  sky: {
    primary: '#38bdf8',               // Sky-400 (네온 스카이 메인)
    light: '#7dd3fc',                 // Sky-300 (부드러운 하늘색)
    deep: '#0284c7',                  // Sky-600 (라이트 모드 고대비용)
    dim: 'rgba(56, 189, 248, 0.18)',  // 영역 하이라이트 배경
    glow: 'rgba(56, 189, 248, 0.35)', // 포커스/글로우
    border: 'rgba(56, 189, 248, 0.60)' // 하이라이트 박스 경계선
  },
  /** 
   * ⭐️ 주황색 (Amber / Warm Yellow):
   * - 북마크 / 즐겨찾기 별표 및 플래그
   * - 대기 및 알림 상태 (번역 대기 중, 주의/재시도 알림)
   * - 시간 점프 고정 뱃지 (fixedSecondsBadge)
   * - 셔플 재생 모드 인디케이터
   */
  amber: {
    primary: '#f59e0b',               // Amber-500 (메인 웜 옐로우/오렌지)
    light: '#fbbf24',                 // Amber-400 (북마크 별표 및 밝은 텍스트)
    deep: '#b45309',                  // Amber-700 (페이퍼/라이트 모드용)
    dim: 'rgba(245, 158, 11, 0.18)',
    border: 'rgba(245, 158, 11, 0.55)'
  },
  /** 
   * ⭐️ 에메랄드 & 그린 (Emerald & Green):
   * - 지능형 스마트 반복(Smart Repeat) 모드 활성화
   * - 0.8x 저속 정밀 청취 배속 액센트
   * - 화면 스마트핏(Square Crop / Smart Fit) 모드 활성화
   * - 정상 완료 / 성공 상태 피드백
   */
  emerald: {
    primary: '#10b981',               // Emerald-500 (정밀 청취 배속 0.8x)
    light: '#34d399',                 // Emerald-400
    success: '#22c55e',               // Green-500 (스마트 반복 활성, 스마트핏)
    dim: 'rgba(16, 185, 129, 0.18)',
    border: 'rgba(16, 185, 129, 0.55)'
  },
  /** 
   * ⭐️ 로즈/레드 (Rose & Red):
   * - 오디오 녹음 진행 중 (글로우 잔향 효과)
   * - 문장 일반 반복(Repeat On)
   * - 에러, 삭제 경고, 긴급 중지
   */
  rose: {
    primary: '#ef4444',               // Red-500 (녹음 및 일반 반복 ON)
    dim: 'rgba(239, 68, 68, 0.20)',
    glow: 'rgba(239, 68, 68, 0.45)',
    border: 'rgba(239, 68, 68, 0.60)'
  }
} as const;

export type AccentColors = typeof ACCENT_COLORS;

export const lightThemeTokens: ThemeTokens = {
  isDark: false,
  // ⭐️ Yandex 스타일 라이트: 배경이 은은하게 비치는 연한 회색 + 두꺼운 모노톤 아이콘/텍스트
  background: '#F2F2F2',
  surface: '#FFFFFF',
  surfaceSecondary: '#F0F0F0',
  surfaceSubtle: '#F0F0F0',
  surfaceRaised: '#FFFFFF',
  surfaceElevated: '#F7F7F7',
  textPrimary: '#1F1F1F',
  textSecondary: '#6B6B6B',
  textTertiary: '#8A8A8A',
  textMuted: '#A3A3A3',
  border: '#E5E5E5',
  borderSubtle: '#F0F0F0',
  primary: '#1F1F1F',
  primaryBg: 'rgba(31, 31, 31, 0.06)',
  tabBarBg: '#FFFFFF',
  tabBarBorder: '#E8E8E8',
  tabBarActive: '#1F1F1F',
  tabBarInactive: '#8A8A8A',
  danger: '#E5484D',
  dangerBg: 'rgba(229, 72, 77, 0.08)',
  success: '#2E7D32',
  successBg: 'rgba(46, 125, 50, 0.08)',
  warning: '#B26A00',
  warningBg: 'rgba(178, 106, 0, 0.08)',
  inputBg: '#F0F0F0',
  inputBorder: '#E5E5E5',
  cardShadowColor: '#000000',
  cardShadowOpacity: 0.05,
  playerBg: '#000000',
  playerSurface: '#1C1C1E',
  playerSurfaceElevated: '#2C2C2E',
  playerSurfaceSubtle: '#18181A',
  playerOverlay: 'rgba(0, 0, 0, 0.88)',
  focalDot: '#E5484D'
};

export const darkThemeTokens: ThemeTokens = {
  isDark: true,
  // ⭐️ 구글 기기 스타일 중성 다크 그레이 (Material dark gray 램프): 눈 편안함 우선, 블루 틴트 없음
  background: '#202124',
  surface: '#292a2d',
  surfaceSecondary: '#333438',
  surfaceSubtle: '#2d2e31',
  surfaceRaised: '#2f3033',
  surfaceElevated: '#3a3c40',
  textPrimary: '#e8eaed',
  textSecondary: '#9aa0a6',
  textTertiary: '#80868b',
  textMuted: '#6e7276',
  border: 'rgba(255, 255, 255, 0.10)',
  borderSubtle: 'rgba(255, 255, 255, 0.06)',
  primary: '#FFFFFF',
  primaryBg: 'rgba(255, 255, 255, 0.10)',
  tabBarBg: '#18181a',
  tabBarBorder: 'rgba(255, 255, 255, 0.10)',
  tabBarActive: '#ffffff',
  tabBarInactive: '#8d9195',
  danger: '#ef4444',
  dangerBg: 'rgba(239, 68, 68, 0.15)',
  success: '#22c55e',
  successBg: 'rgba(34, 197, 94, 0.15)',
  warning: '#f59e0b',
  warningBg: 'rgba(245, 158, 11, 0.15)',
  inputBg: '#2d2e31',
  inputBorder: 'rgba(255, 255, 255, 0.12)',
  cardShadowColor: '#000000',
  cardShadowOpacity: 0.4,
  playerBg: '#000000',
  playerSurface: '#1C1C1E',
  playerSurfaceElevated: '#2C2C2E',
  playerSurfaceSubtle: '#18181A',
  playerOverlay: 'rgba(0, 0, 0, 0.88)',
  focalDot: '#ef4444'
};

// ⭐️ 플레이어 모드 전용 시네마 OLED True Black & iOS Dark Surface 토큰
export const cinemaDarkTokens: ThemeTokens = {
  isDark: true,
  background: '#000000',
  surface: '#1C1C1E',
  surfaceSecondary: '#2C2C2E',
  surfaceSubtle: '#18181A',
  surfaceRaised: '#242426',
  surfaceElevated: '#2C2C2E',
  textPrimary: '#FFFFFF',
  textSecondary: 'rgba(235, 235, 245, 0.60)',
  textTertiary: 'rgba(235, 235, 245, 0.38)',
  textMuted: 'rgba(235, 235, 245, 0.28)',
  border: 'rgba(255, 255, 255, 0.10)',
  borderSubtle: 'rgba(255, 255, 255, 0.06)',
  primary: '#0A84FF',
  primaryBg: 'rgba(10, 132, 255, 0.15)',
  tabBarBg: '#000000',
  tabBarBorder: 'rgba(255, 255, 255, 0.10)',
  tabBarActive: '#ffffff',
  tabBarInactive: '#8d9195',
  danger: '#FF453A',
  dangerBg: 'rgba(255, 69, 58, 0.2)',
  success: '#30D158',
  successBg: 'rgba(48, 209, 88, 0.2)',
  warning: '#FF9F0A',
  warningBg: 'rgba(255, 159, 10, 0.2)',
  inputBg: '#1C1C1E',
  inputBorder: 'rgba(255, 255, 255, 0.12)',
  cardShadowColor: '#000000',
  cardShadowOpacity: 0.35,
  playerBg: '#000000',
  playerSurface: '#1C1C1E',
  playerSurfaceElevated: '#2C2C2E',
  playerSurfaceSubtle: '#18181A',
  playerOverlay: 'rgba(0, 0, 0, 0.88)',
  focalDot: '#FF453A'
};
