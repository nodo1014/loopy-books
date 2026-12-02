import { StyleSheet } from 'react-native';
import { cinemaDarkTokens as c, ACCENT_COLORS } from '../theme/tokens';

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: c.playerBg,
    flexDirection: 'column'
  },
  topBarContainer: {
    position: 'relative',
    zIndex: 120,
    elevation: 120,
  },
  topBar: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    gap: 12
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  hudToastInline: {
    position: 'absolute',
    top: 4,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.playerSurface,
    borderWidth: 1,
    borderColor: c.border,
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 20,
    zIndex: 99,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 8
  },
  hudToastText: {
    color: 'rgba(255, 255, 255, 0.82)',
    fontSize: 13,
    fontWeight: '600'
  },
  topIconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center'
  },
  topRecordBtnActive: {
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
    borderRadius: 18,
    paddingHorizontal: 8,
    width: 'auto',
    minWidth: 44,
    borderWidth: 1,
    borderColor: '#ef4444',
  },
  recordActiveWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  recordDotIcon: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#ef4444',
  },
  recordStopSquare: {
    width: 10,
    height: 10,
    borderRadius: 2,
    backgroundColor: '#ef4444',
  },
  recordSecText: {
    color: '#ef4444',
    fontSize: 12,
    fontWeight: '700',
  },
  // ⭐️ 원터치 숨김: 레이아웃 자리는 유지하고 시각적으로만 숨김 (영상/자막 위치 고정)
  hudHiddenKeepSpace: {
    opacity: 0,
  },
  mainStageNormal: {
    flex: 1,
    position: 'relative',
    width: '100%',
    justifyContent: 'flex-start', // ⭐️ 세로모드 상단 정렬
    alignItems: 'center',
    overflow: 'hidden'
  },
  gestureControllerFill: {
    width: '100%',
    height: '100%',
    justifyContent: 'flex-start', // ⭐️ 세로모드 상단 정렬
    alignItems: 'center'
  },
  mainStageShorts: {
    flex: 1,
    position: 'relative',
    width: '100%',
    overflow: 'hidden'
  },
  mainStageFullscreen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 40
  },
  videoViewport: {
    width: '100%',
    maxHeight: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: '#0a0a0a',
    position: 'relative',
    overflow: 'hidden',
    alignSelf: 'center',
  },
  videoViewportCrop43: {
    aspectRatio: 4 / 3
  },
  videoViewportSquare: {
    aspectRatio: 1
  },
  videoViewportShorts: {
    flex: 1,
    width: '100%',
    backgroundColor: '#000000',
    position: 'relative',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'flex-start'
  },
  videoViewportShortsCrop45: {
    justifyContent: 'flex-start',
    alignItems: 'center',
    paddingTop: 0
  },
  shortsCropVideoFrame: {
    // ⭐️ 세로 4:5 스마트핏 크롭: 최상단 밀착 배치 및 4:5 비율
    width: '100%',
    aspectRatio: 4 / 5,
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: '#000000',
    alignSelf: 'center'
  },
  shortsOriginalVideoFrame: {
    width: '100%',
    maxHeight: '100%',
    aspectRatio: 9 / 16,
    alignSelf: 'center',
    backgroundColor: '#000000',
    position: 'relative',
    overflow: 'hidden'
  },
  subtitleHeroShortsOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 12,
    zIndex: 45,
    paddingBottom: 4,
    paddingHorizontal: 4,
    alignItems: 'stretch',
    justifyContent: 'flex-end',
    backgroundColor: 'transparent',
    minHeight: 0,
    flex: 0
  },
  videoViewportFullscreen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 40
  },
  fullscreenVideoFrame: {
    height: '100%',
    aspectRatio: 16 / 9,
    maxWidth: '100%',
    position: 'relative',
    backgroundColor: '#000000',
    overflow: 'hidden'
  },
  fullscreenShortsOriginalFrame: {
    height: '100%',
    aspectRatio: 9 / 16,
    maxWidth: '100%',
    position: 'relative',
    backgroundColor: '#000000',
    overflow: 'hidden'
  },
  fullscreenShortsCropFrame: {
    height: '100%',
    aspectRatio: 4 / 5,
    maxWidth: '100%',
    position: 'relative',
    backgroundColor: '#000000',
    overflow: 'hidden'
  },
  portraitFullscreenVideoFrame: {
    width: '100%',
    aspectRatio: 16 / 9,
    maxHeight: '100%',
    position: 'relative',
    backgroundColor: '#000000',
    overflow: 'hidden',
    alignSelf: 'center'
  },
  portraitFullscreenShortsFrame: {
    width: '100%',
    height: '100%',
    aspectRatio: 9 / 16,
    maxHeight: '100%',
    position: 'relative',
    backgroundColor: '#000000',
    overflow: 'hidden',
    alignSelf: 'center'
  },
  portraitFullscreenHud: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 60,
    justifyContent: 'space-between',
    backgroundColor: 'transparent'
  },
  portraitFsTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    gap: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.45)'
  },
  portraitFsBackBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  portraitFsTitle: {
    flex: 1,
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700'
  },
  portraitFsBottomPlaybar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingBottom: 18,
    paddingTop: 12,
    gap: 7,
    backgroundColor: 'rgba(0, 0, 0, 0.72)'
  },
  portraitVideoFrame: {
    width: '100%',
    height: '100%'
  },
  hidden: {
    display: 'none'
  },
  fullscreenTopControls: {
    position: 'absolute',
    top: 10,
    right: 12,
    zIndex: 50
  },
  fullscreenProgressRow: {
    position: 'absolute',
    zIndex: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 32,
    backgroundColor: 'transparent',
    paddingHorizontal: 8,
  },
  fullscreenProgressLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fullscreenTimeSeek: {
    flex: 1,
    marginHorizontal: 4
  },
  fullscreenTimeVal: {
    color: 'rgba(255, 255, 255, 0.75)',
    fontSize: 12,
    fontWeight: '600',
    minWidth: 48,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    textShadowColor: 'rgba(0, 0, 0, 0.8)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  fullscreenMenuBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(24, 24, 26, 0.65)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  fullscreenMenuBtnImmersive: {
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    borderColor: 'rgba(255, 255, 255, 0.28)',
  },
  fullscreenRotateBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2
  },
  fullscreenCloseBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 2
  },
  // Landscape fullscreen bottom-corner action button. (동적 insets는 컴포넌트 레벨에서 합성)
  fullscreenBottomLeftBtns: {
    position: 'absolute',
    left: 16,
    bottom: 16,
    alignItems: 'center',
    zIndex: 60,
    backgroundColor: 'rgba(0, 0, 0, 0.32)',
    borderRadius: 20,
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  fullscreenTwoColumnDeck: {
    position: 'absolute',
    top: 36,
    bottom: 12,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 50,
  },
  twoColumnCard: {
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    paddingHorizontal: 5,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    width: 104,
  },
  twoColumnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    gap: 6,
  },
  twoColumnCenterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  deckCompactBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 44,
    height: 44,
  },
  deckCompactCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  deckPlayCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.20)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
  },
  fullscreenLeftDeck: {
    position: 'absolute',
    left: 8,
    top: 36,
    bottom: 12,
    width: 52,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 14,
    zIndex: 50
  },
  fullscreenRightDeck: {
    position: 'absolute',
    right: 8,
    top: 36,
    bottom: 12,
    width: 52,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 14,
    zIndex: 50
  },
  deckRepeatGroup: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative'
  },
  deckRepeatCountBtn: {
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
    minWidth: 44,
    minHeight: 28,
  },
  deckRepeatCountBtnActive: {
    borderColor: 'rgba(239, 68, 68, 0.6)',
    backgroundColor: 'rgba(239, 68, 68, 0.22)'
  },
  deckRepeatCountText: {
    color: '#a1a1aa',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.2
  },
  deckRepeatCountTextActive: {
    color: '#ef4444',
    fontWeight: '800'
  },
  deckBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 50,
    height: 50
  },
  deckIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    backgroundColor: 'rgba(0, 0, 0, 0.32)',
  },
  deckIconCircleActive: {
  },
  deckIconCircleActiveBlue: {
  },
  deckIconCircleActiveWhite: {
  },
  deckIconCircleAmber: {
  },
  deckIconCircleRed: {
  },
  deckAbText: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.5,
    textAlign: 'center'
  },
  deckSpeedText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#e4e4e7',
    letterSpacing: -0.3,
    textAlign: 'center'
  },
  deckSpeedTextActive: {
    color: '#38bdf8',
    fontWeight: '800'
  },
  deckActiveDot: {
    position: 'absolute',
    bottom: 4,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#22c55e'
  },
  deckActiveDotAmber: {
    backgroundColor: '#f59e0b'
  },
  deckActiveDotBlue: {
    backgroundColor: '#38bdf8'
  },
  deckActiveDotWhite: {
    backgroundColor: '#e4e4e7'
  },
  deckActiveDotRed: {
    backgroundColor: '#ff3b30'
  },
  deckBtnLabel: {
    color: '#9ca3af',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    letterSpacing: -0.2
  },
  deckBtnLabelActive: {
    color: '#22c55e',
    fontWeight: '700'
  },
  deckBtnLabelActiveBlue: {
    color: '#38bdf8',
    fontWeight: '700'
  },
  moreBackdropContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 85
  },
  moreBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 85,
    backgroundColor: 'rgba(0, 0, 0, 0.45)'
  },
  morePopupCard: {
    position: 'absolute',
    width: 260,
    backgroundColor: 'rgba(24, 24, 27, 0.97)',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    padding: 16,
    zIndex: 90,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.55,
    shadowRadius: 14,
    elevation: 14
  },
  moreHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)'
  },
  moreHeaderTitle: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '700'
  },
  moreSection: {
    marginTop: 14
  },
  moreSectionLabel: {
    color: '#a1a1aa',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8
  },
  moreBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  moreActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'transparent'
  },
  moreActionBtnActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderColor: 'rgba(255, 255, 255, 0.35)'
  },
  moreActionText: {
    color: '#e4e4e7',
    fontSize: 14,
    fontWeight: '600'
  },
  moreActionTextActive: {
    color: '#ffffff',
    fontWeight: '700'
  },
  moreActionBtnDisabled: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)'
  },
  moreActionTextDisabled: {
    color: '#4b5563'
  },
  moreSpeedPill: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)'
  },
  moreSpeedPillActive: {
    backgroundColor: '#22c55e'
  },
  moreSpeedText: {
    color: '#d1d5db',
    fontSize: 13,
    fontWeight: '600'
  },
  moreSpeedTextActive: {
    color: '#000000',
    fontWeight: '800'
  },
  moreSwapRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)'
  },
  moreSwapText: {
    color: '#e4e4e7',
    fontSize: 14,
    fontWeight: '600'
  },
  fullscreenSubtitleContainer: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 48,
    pointerEvents: 'box-none'
  },
  fullscreenSubtitlePressable: {
    alignItems: 'center',
    maxWidth: '100%'
  },
  fullscreenSubtitle: {
    position: 'absolute',
    left: 72,
    right: 72,
    bottom: 8,
    paddingHorizontal: 8,
    paddingBottom: 4,
    backgroundColor: 'transparent',
    zIndex: 48,
    alignItems: 'center'
  },
  fullscreenSubtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    borderRadius: 8,
    borderWidth: 0,
    borderColor: 'transparent',
    paddingHorizontal: 6,
    paddingVertical: 2,
    maxWidth: '100%',
    alignSelf: 'center'
  },
  fullscreenSubtitleEn: {
    flexShrink: 1,
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 24,
    textShadowColor: 'rgba(0, 0, 0, 0.95)',
    textShadowOffset: { width: 0, height: 1.5 },
    textShadowRadius: 4
  },
  fullscreenSubtitleBookmarked: {
    color: '#fbbf24',
    fontWeight: '800'
  },
  fullscreenSubtitleKoBox: {
    backgroundColor: 'transparent',
    borderRadius: 8,
    borderWidth: 0,
    borderColor: 'transparent',
    paddingHorizontal: 6,
    paddingVertical: 2,
    maxWidth: '94%',
    alignSelf: 'center',
    marginTop: 8
  },
  fullscreenSubtitleKo: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 21,
    textShadowColor: 'rgba(0, 0, 0, 0.95)',
    textShadowOffset: { width: 0, height: 1.5 },
    textShadowRadius: 3.5
  },
  fullscreenSubtitleKoBookmarked: {
    color: '#fef08a',
    fontWeight: '800'
  },
  fullscreenToastWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 999
  },
  fullscreenToastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.playerOverlay,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 7,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 8
  },
  videoThumb: {
    width: '100%',
    height: '100%'
  },
  videoOverlay: {
    position: 'absolute',
    top: 10,
    right: 10
  },
  videoBadge: {
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4
  },
  videoBadgeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700'
  },
  subtitleHero: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 12,
    alignItems: 'stretch',
    justifyContent: 'center',
    paddingHorizontal: 4,
    zIndex: 45
  },
  subtitleHeroSquare: {
    bottom: 8
  },
  subtitleHeroShorts: {
    paddingHorizontal: 4,
    width: '100%',
    bottom: 12
  },
  subtitleCardWrapper: {
    width: '100%',
    alignItems: 'stretch',
    justifyContent: 'center',
    position: 'relative'
  },
  subtitleCardWrapperShorts: {
    alignItems: 'stretch'
  },
  subtitleDragHandleArea: {
    width: '100%',
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 3,
    marginBottom: 3
  },
  subtitleDragTouchTarget: {
    width: 60,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center'
  },
  subtitleDragPill: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.45)'
  },
  sentenceBookmarkPressable: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
    paddingHorizontal: 6,
    paddingVertical: 5,
    backgroundColor: c.playerSurface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: c.border,
    width: '100%',
    maxWidth: '100%',
    alignSelf: 'stretch',
    flexShrink: 0
  },
  sentenceBookmarkPressableShorts: {
    width: '100%',
    maxWidth: '100%',
    alignSelf: 'stretch',
    paddingHorizontal: 6,
    paddingVertical: 6,
    backgroundColor: c.playerOverlay,
    borderColor: c.border
  },
  sentenceBookmarkPressableBookmarked: {
    borderColor: 'rgba(251, 191, 36, 0.45)',
    backgroundColor: 'rgba(32, 26, 14, 0.75)'
  },
  wordToken: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.35,
    lineHeight: 24,
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.95)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4
  },
  wordTokenBookmarked: {
    color: '#fbbf24'
  },
  translationBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    paddingVertical: 4,
    backgroundColor: c.playerSurfaceElevated,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: c.borderSubtle,
    width: '100%',
    maxWidth: '100%',
    alignSelf: 'stretch',
    marginTop: 3
  },
  translationBoxShorts: {
    width: '100%',
    maxWidth: '100%',
    alignSelf: 'stretch',
    paddingHorizontal: 6,
    paddingVertical: 4,
    backgroundColor: c.playerOverlay,
    borderColor: c.borderSubtle
  },
  translationBoxBookmarked: {
    borderColor: 'rgba(251, 191, 36, 0.35)',
    backgroundColor: 'rgba(32, 26, 14, 0.65)'
  },
  translationText: {
    color: '#d1d5db',
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: -0.4,
    textAlign: 'center',
    lineHeight: 21
  },
  translationTextBookmarked: {
    color: '#fef08a'
  },
  blurredText: {
    opacity: 0.15
  },
  scrubberRow: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    gap: 6,
    marginVertical: 3,
    position: 'relative',
    zIndex: 10
  },
  scrubberLeftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2
  },
  scrubberToolBtn: {
    width: 26,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center'
  },
  scrubberRightToolBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative'
  },
  tmBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: ACCENT_COLORS.sky.primary,
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3
  },
  tmBadgeText: {
    color: '#000000',
    fontSize: 11,
    fontWeight: '800'
  },

  portraitImmersiveOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: c.playerOverlay,
    paddingVertical: 6,
    zIndex: 50,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: 1,
    borderTopColor: c.border,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 8
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 7,
    marginVertical: 4
  },
  timeVal: {
    color: '#9ca3af',
    fontSize: 12,
    fontWeight: '600',
    minWidth: 44,
    textAlign: 'center',
    fontVariant: ['tabular-nums']
  },
  timeSeek: {
    flex: 1
  },
  playbarLoopCapsule: {
    minWidth: 42,
    height: 25,
    borderRadius: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 7,
    backgroundColor: c.playerSurfaceSubtle,
    borderWidth: 1,
    borderColor: c.border
  },
  playbarFullscreenBtn: {
    padding: 3,
    alignItems: 'center',
    justifyContent: 'center'
  },
  portraitBottomControlsContainer: {
    paddingBottom: 6,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginTop: 4,
    marginBottom: 8
  },
  controlsRowSquare: {
    marginVertical: 2
  },
  controlsSide: {
    flex: 1,
    alignItems: 'flex-start',
    justifyContent: 'center'
  },
  controlsSideRight: {
    alignItems: 'flex-end'
  },
  controlsSideCol: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 44
  },
  controlsSideColRight: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 44
  },
  speedSubDisplay: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    paddingHorizontal: 0,
    paddingVertical: 0,
    marginTop: 3,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 36,
    height: 20
  },
  speedSubBtn: {
    backgroundColor: c.playerSurfaceSubtle,
    borderWidth: 1,
    borderColor: c.border,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    marginTop: 3,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 44,
    height: 26
  },
  speedSubBtnActive: {
    backgroundColor: 'rgba(56, 189, 248, 0.16)',
    borderColor: 'rgba(56, 189, 248, 0.5)'
  },
  speedSubText: {
    color: '#cbd5e1',
    fontSize: 13,
    fontWeight: '700'
  },
  speedSubTextActive: {
    color: '#38bdf8',
    fontWeight: '800'
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 26
  },
  transportRowAdvanced: {
    gap: 8
  },
  advPlayPauseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  advStepBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative'
  },
  trackmarkStepBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative'
  },
  ctrlAbBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative'
  },
  ctrlAbActive: {
    transform: [{ scale: 1.05 }]
  },
  ctrlTrackmarkBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative'
  },
  ctrlTrackmarkBtnActive: {
    transform: [{ scale: 1.05 }]
  },
  abText: {
    fontSize: 20,
    fontWeight: '800'
  },
  abTextInactive: {
    color: '#e4e4e7'
  },
  abTextActive: {
    color: ACCENT_COLORS.sky.primary
  },
  abTextActiveWhite: {
    color: ACCENT_COLORS.emerald.success,
    fontWeight: '800'
  },
  abTextInactiveWhite: {
    color: '#e4e4e7',
    fontWeight: '800'
  },
  abTextDotWhite: {
    color: 'rgba(228, 228, 231, 0.85)'
  },
  abTextDot: {
    color: 'rgba(228, 228, 231, 0.45)'
  },
  abBadgeCircle: {
    position: 'absolute',
    top: -4,
    right: -6,
    backgroundColor: ACCENT_COLORS.sky.primary,
    paddingHorizontal: 3,
    height: 18,
    minWidth: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center'
  },
  abBadgeCircleActive: {
    backgroundColor: ACCENT_COLORS.emerald.success
  },
  abBadgeText: {
    color: '#000000',
    fontSize: 11,
    fontWeight: '800'
  },
  stepBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative'
  },
  fixedSecondsBadge: {
    position: 'absolute',
    bottom: -6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: 'rgba(245, 158, 11, 0.20)',
  },
  fixedSecondsText: {
    color: '#f59e0b',
    fontSize: 11,
    fontWeight: '800',
    includeFontPadding: false,
  },
  playPauseBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loopBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative'
  },
  loopBtnActive: {
    // ⭐️ 사용자 요청: 구간반복 활성화 시 바깥 테두리 및 배경색 제거 (아이콘 자체 색상만 유지)
  },
  repeatCountSubDisplay: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    paddingHorizontal: 0,
    paddingVertical: 0,
    marginTop: 2,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 36,
    height: 20
  },
  repeatCountSubBtn: {
    backgroundColor: 'transparent',
    paddingHorizontal: 4,
    paddingVertical: 2,
    marginTop: 2,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 36
  },
  repeatCountSubBtnDisabled: {
    opacity: 0.5
  },
  repeatCountSubBtnActive: {
    backgroundColor: 'transparent'
  },
  repeatCountSubText: {
    color: '#e4e4e7',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.2
  },
  repeatCountSubTextDisabled: {
    color: '#6b7280'
  },
  repeatCountSubTextActive: {
    color: '#e4e4e7',
    fontWeight: '800'
  },
  repeatCountBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.playerSurfaceSubtle,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: c.border
  },
  repeatCountLabel: {
    color: '#9ca3af',
    fontSize: 13,
    fontWeight: '600',
    marginRight: 2
  },
  repeatCountValue: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '800'
  },
  bottomTools: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 4,
    paddingBottom: 4,
    position: 'relative'
  },
  bottomToolsSquare: {
    paddingTop: 2,
    paddingBottom: 4
  },
  bottomToolsSideLeftCol: {
    flex: 1
  },
  bottomToolsSideLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 6,
    zIndex: 1
  },
  toolsUnderTranslationSlot: {
    height: 18,
    marginTop: 4,
    paddingHorizontal: 2,
    justifyContent: 'center',
    alignItems: 'flex-start'
  },
  toolsUnderTranslationRow: {
    marginTop: 5,
    paddingLeft: 2
  },
  toolsUnderTranslationText: {
    color: '#9ca3af',
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: -0.2
  },
  scriptToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 38,
    minWidth: 44,
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    paddingHorizontal: 8,
    borderRadius: 8
  },
  scriptTag: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.1)'
  },
  scriptTagActive: {
    backgroundColor: 'rgba(14, 165, 233, 0.22)'
  },
  scriptTagText: {
    color: '#9ca3af',
    fontSize: 13,
    fontWeight: '700'
  },
  scriptTagTextActive: {
    color: '#38bdf8',
    fontWeight: '800'
  },
  exportQuickBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  bottomSettingsBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8
  },
  toolBtnDisabled: {
    opacity: 0.38
  },
  subModeTagDisabled: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)'
  },
  noSubtitlesContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
    paddingHorizontal: 20
  },
  noSubtitlesText: {
    color: '#d1d5db',
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
    textAlign: 'center'
  },
  noSubtitlesSub: {
    color: '#6b7280',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18
  },
  noSubtitlesNoticeWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    zIndex: 40
  },
  noSubtitlesNoticePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(24, 25, 30, 0.88)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 4
  },
  noSubtitlesNoticeText: {
    color: '#e5e7eb',
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: -0.2,
    textAlign: 'center'
  },
  // ⭐️ 자막이 없을 때 컨트롤바 바로 위에 컴팩트하게 배치되는 자막 생성 버튼 (비디오 가림 원천 차단)
  compactNoSubtitlesCtaWrap: {
    position: 'absolute',
    bottom: 8,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 42,
    pointerEvents: 'box-none'
  },
  compactGenerateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(24, 25, 30, 0.78)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
    elevation: 3
  },
  compactGenerateBtnText: {
    color: '#e4e4e7',
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: -0.2
  },
  compactGeneratingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(24, 25, 30, 0.85)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)'
  },
  compactGeneratingText: {
    color: '#93c5fd',
    fontSize: 13,
    fontWeight: '600'
  },
  noSubtitlesCtaContainer: {
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%'
  },
  generateSubtitlesCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0A84FF',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
    shadowColor: '#0A84FF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 5,
    elevation: 4
  },
  generateSubtitlesCtaBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2
  },
  generateSubtitlesHint: {
    color: '#9ca3af',
    fontSize: 13,
    marginTop: 8,
    textAlign: 'center'
  },
  generatingSubtitlesBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(10, 132, 255, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.35)',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 18
  },
  generatingSubtitlesText: {
    color: '#0A84FF',
    fontSize: 13,
    fontWeight: '600'
  },
  retrySubtitlesBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 14,
    marginTop: 10
  },
  retrySubtitlesBtnText: {
    color: '#38bdf8',
    fontSize: 13,
    fontWeight: '700'
  },
  stalledWarningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    marginBottom: 8,
    alignSelf: 'center'
  },
  stalledWarningText: {
    color: '#f59e0b',
    fontSize: 12,
    fontWeight: '700'
  },
  pendingKoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 8,
    marginTop: 4,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)'
  },
  pendingKoBoxShorts: {
    width: '100%',
    maxWidth: '100%',
    alignSelf: 'stretch'
  },
  pendingKoText: {
    color: '#9ca3af',
    fontSize: 13,
    fontWeight: '600'
  },
  captionQualityTagRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: 8
  },
  captionQualityTagPill: {
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 6,
    borderWidth: 1,
  },
  captionQualityTagPillText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.2
  },
  capTagManual: {
    backgroundColor: 'rgba(34, 197, 94, 0.18)',
    borderColor: 'rgba(34, 197, 94, 0.55)'
  },
  capTagTextManual: {
    color: '#4ade80'
  },
  capTagAsrPunc: {
    backgroundColor: 'rgba(14, 165, 233, 0.18)',
    borderColor: 'rgba(56, 189, 248, 0.55)'
  },
  capTagTextAsrPunc: {
    color: '#38bdf8'
  },
  capTagAsrNoPunc: {
    backgroundColor: 'rgba(249, 115, 22, 0.18)',
    borderColor: 'rgba(249, 115, 22, 0.55)'
  },
  capTagTextAsrNoPunc: {
    color: '#fb923c'
  },
  bottomToolsCenter: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2
  },
  subToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 38,
    minWidth: 44,
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    paddingHorizontal: 8,
    borderRadius: 8
  },
  subModeTag: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4
  },
  subModeTagText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700'
  },
  controlModePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 16
  },
  controlModePillAdvanced: {
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    borderColor: 'rgba(56, 189, 248, 0.4)'
  },
  controlModePillText: {
    color: '#9ca3af',
    fontSize: 13,
    fontWeight: '700'
  },
  controlModePillTextAdvanced: {
    color: '#38bdf8',
    fontSize: 13,
    fontWeight: '800'
  },
  controlModeActiveDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#38bdf8'
  }
});
