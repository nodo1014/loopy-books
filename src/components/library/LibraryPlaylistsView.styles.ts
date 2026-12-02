import { StyleSheet } from 'react-native';
import { typography } from '../../theme';

export const getStyles = (colors: any, isDark: boolean) =>
  StyleSheet.create({
    container: {
      flex: 1,
    },
    contentScroll: {
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 80,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
    },
    sectionTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    sectionTitle: {
      ...typography.subheadlineBold,
      color: colors.textPrimary,
    },
    sectionCountText: {
      ...typography.caption1Medium,
      color: colors.textMuted,
      marginLeft: 6,
    },
    createPlaylistBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceSecondary,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
    },
    createPlaylistBtnText: {
      ...typography.footnoteSemibold,
      color: colors.textPrimary,
    },
    // ⭐️ 히어로 카드 공통 (즐겨찾기 & 웹 플레이리스트)
    heroCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.surfaceSecondary,
      borderRadius: 16,
      padding: 16,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0.2 : 0.05,
      shadowRadius: 4,
      elevation: 2,
    },
    heroLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
    },
    heroBadge: {
      width: 44,
      height: 44,
      borderRadius: 12,
      backgroundColor: isDark ? '#2b2d31' : '#f0f1f4',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e5e7eb',
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 14,
      overflow: 'hidden',
    },
    heroBadgeImage: {
      width: '100%',
      height: '100%',
    },
    heroInfo: {
      flex: 1,
    },
    heroTitle: {
      ...typography.headlineBold,
      color: colors.textPrimary,
      marginBottom: 4,
    },
    heroMeta: {
      ...typography.footnoteMedium,
      color: colors.textMuted,
    },
    heroActions: {
      marginLeft: 10,
    },
    heroPlayBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: isDark ? '#35373c' : '#e4e5e9',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.14)' : '#d1d5db',
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: 20,
    },
    heroPlayBtnText: {
      ...typography.footnoteSemibold,
      color: isDark ? '#f4f4f5' : '#18181b',
      marginLeft: 4,
    },
    heroBtnDisabled: {
      opacity: 0.4,
    },
    // 내 플레이리스트 그리드/리스트
    playlistGrid: {
      gap: 10,
    },
    playlistCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: 12,
      padding: 10,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    playlistCoverSlot: {
      width: 52,
      height: 52,
      borderRadius: 8,
      overflow: 'hidden',
      position: 'relative',
      marginRight: 12,
      backgroundColor: isDark ? '#26282c' : '#f0f1f4',
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    playlistCoverImage: {
      width: '100%',
      height: '100%',
    },
    playlistCoverPlaceholder: {
      width: '100%',
      height: '100%',
      backgroundColor: isDark ? '#26282c' : '#f0f1f4',
      alignItems: 'center',
      justifyContent: 'center',
    },
    playlistItemCountBadge: {
      position: 'absolute',
      bottom: 3,
      right: 3,
      backgroundColor: 'rgba(0, 0, 0, 0.65)',
      paddingHorizontal: 5,
      paddingVertical: 1.5,
      borderRadius: 4,
    },
    playlistItemCountText: {
      ...typography.badge,
      color: '#f4f4f5',
      fontVariant: ['tabular-nums'],
    },
    playlistCardInfo: {
      flex: 1,
    },
    playlistCardTitle: {
      ...typography.subheadlineSemibold,
      color: colors.textPrimary,
      marginBottom: 3,
    },
    playlistCardSub: {
      ...typography.caption1,
      color: colors.textMuted,
    },
    playlistCardPlayBtn: {
      padding: 8,
      marginRight: 2,
    },
    playlistCardMoreBtn: {
      padding: 8,
    },
    emptyPlaylistWrap: {
      paddingVertical: 40,
      alignItems: 'center',
      paddingHorizontal: 20,
    },
    emptyPlaylistTitle: {
      ...typography.subheadlineBold,
      color: colors.textPrimary,
      marginBottom: 6,
    },
    emptyPlaylistDesc: {
      ...typography.footnote,
      color: colors.textMuted,
      textAlign: 'center',
      marginBottom: 16,
      lineHeight: 18,
    },
    emptyCreateBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: isDark ? '#35373c' : '#e4e5e9',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.14)' : '#d1d5db',
      paddingVertical: 9,
      paddingHorizontal: 16,
      borderRadius: 18,
    },
    emptyCreateBtnText: {
      ...typography.subheadlineSemibold,
      color: isDark ? '#f4f4f5' : '#18181b',
    },
    // 상세 모달 공통
    detailContainer: {
      flex: 1,
      backgroundColor: colors.background,
    },
    detailHeader: {
      height: 54,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.borderSubtle,
    },
    detailBackBtn: {
      padding: 4,
    },
    detailHeaderCenter: {
      flex: 1,
      alignItems: 'center',
    },
    detailHeaderTitle: {
      ...typography.headlineBold,
      color: colors.textPrimary,
      marginBottom: 2,
    },
    detailHeaderSub: {
      ...typography.caption1,
      color: colors.textMuted,
    },
    detailActionToolbar: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 12,
      gap: 10,
    },
    detailMainPlayBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? '#35373c' : '#e4e5e9',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.14)' : '#d1d5db',
      borderRadius: 11,
      paddingVertical: 11,
    },
    detailMainPlayText: {
      ...typography.subheadlineBold,
      color: isDark ? '#f4f4f5' : '#18181b',
    },
    detailShuffleBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? '#26282c' : '#f0f1f4',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e5e7eb',
      borderRadius: 11,
      paddingVertical: 11,
    },
    detailShuffleText: {
      ...typography.subheadlineSemibold,
      color: colors.textSecondary,
    },
    detailListScroll: {
      flex: 1,
      paddingHorizontal: 16,
    },
    detailEmptyWrap: {
      paddingVertical: 50,
      alignItems: 'center',
    },
    detailItemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 9,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.borderSubtle,
    },
    detailItemIndex: {
      width: 24,
      ...typography.caption1Semibold,
      color: colors.textMuted,
      textAlign: 'center',
    },
    detailItemThumbWrap: {
      width: 44,
      height: 44,
      borderRadius: 8,
      overflow: 'hidden',
      marginHorizontal: 8,
    },
    detailItemThumb: {
      width: '100%',
      height: '100%',
    },
    detailItemThumbPlaceholder: {
      width: '100%',
      height: '100%',
      backgroundColor: isDark ? '#26282c' : '#f0f1f4',
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    detailItemInfo: {
      flex: 1,
    },
    detailItemTitle: {
      ...typography.subheadlineSemibold,
      color: colors.textPrimary,
      marginBottom: 2,
    },
    detailItemMeta: {
      ...typography.caption2,
      color: colors.textMuted,
      fontVariant: ['tabular-nums'],
    },
    detailItemActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
    },
    orderBtn: {
      padding: 4,
    },
    removeFileBtn: {
      padding: 4,
      marginLeft: 4,
    },
  });
