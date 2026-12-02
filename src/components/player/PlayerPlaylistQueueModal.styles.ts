import { StyleSheet } from 'react-native';
import { ACCENT_COLORS } from '../../theme/tokens';

export const QUEUE_TOKENS = {
  sheetBg: '#18191d',
  sheetBorder: 'rgba(255, 255, 255, 0.12)',
  dragPill: 'rgba(255, 255, 255, 0.35)',
  closeBtnBg: 'rgba(255, 255, 255, 0.12)',
  headerBorder: 'rgba(255, 255, 255, 0.08)',
  textPrimary: '#f3f4f6',
  textSecondary: 'rgba(235, 235, 245, 0.65)',
  textMuted: 'rgba(235, 235, 245, 0.4)',
  danger: ACCENT_COLORS.rose.primary,
  accent: ACCENT_COLORS.sky.primary,
  surface: '#22242a',
  border: 'rgba(255, 255, 255, 0.08)',
} as const;

export const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'transparent',
    justifyContent: 'flex-end',
    alignItems: 'stretch',
  },
  sheet: {
    width: '100%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    paddingHorizontal: 16,
    paddingTop: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 24,
    overflow: 'hidden',
  },
  // ⭐️ iOS 순정 상단 그랩 바 (Grabber)
  grabberWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    width: '100%',
    marginBottom: 2,
  },
  grabber: {
    width: 40,
    height: 5,
    borderRadius: 2.5,
  },
  // ⭐️ iOS Page Sheet 헤더 (높이 44pt 네비게이션 바)
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 4,
  },
  headerLeft: {
    minWidth: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 6,
  },
  headerCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTrackBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTrackBadgeText: {
    fontSize: 12,
    fontWeight: '500',
    color: 'rgba(235, 235, 245, 0.65)',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.2,
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  title: {
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '400',
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },
  headerRight: {
    minWidth: 44,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  headerActionText: {
    fontSize: 16,
    fontWeight: '600',
  },
  // ⭐️ iOS 서브 툴바 (편집 모드 시 표시)
  selectionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 4,
  },
  selectAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  selectAllText: {
    fontSize: 14,
    fontWeight: '500',
  },
  editActionGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  deleteSelectedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
  },
  deleteSelectedText: {
    fontSize: 14,
    fontWeight: '600',
  },
  clearAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
  },
  editBarInfoText: {
    fontSize: 13,
    fontWeight: '500',
  },
  clearAllTextBtn: {
    paddingVertical: 4,
  },
  clearAllText: {
    fontSize: 14,
    fontWeight: '600',
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingTop: 4,
    paddingBottom: 12,
  },
  emptyWrap: {
    alignItems: 'center',
    paddingVertical: 36,
    gap: 12,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 16,
  },
  emptyText: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 16,
  },
});
