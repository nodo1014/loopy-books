import React, { useEffect } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  X,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { HIT_SLOP_44, RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';

export interface BatchSheetOption {
  id: string;
  label: string;
  description?: string;
  badge?: string;
  active?: boolean;
  destructive?: boolean;
  onPress: () => void | Promise<void>;
}

export interface BatchDownloadBanner {
  id: number;
  title: string;
  message: string;
  tone?: 'info' | 'success' | 'error';
}

export type BatchSheetState =
  | {
      kind: 'menu';
      title: string;
      message?: string;
      options: BatchSheetOption[];
    }
  | {
      kind: 'confirm';
      title: string;
      message: string;
      confirmLabel?: string;
      cancelLabel?: string;
      destructive?: boolean;
      onConfirm: () => void | Promise<void>;
    }
  | {
      kind: 'notice';
      title: string;
      message: string;
      confirmLabel?: string;
    };

export interface BatchDownloadSheetProps {
  sheetState: BatchSheetState | null;
  onDismiss: () => void;
  banner: BatchDownloadBanner | null;
  onDismissBanner: () => void;
}

const BANNER_AUTO_DISMISS_MS = 4500;

export function BatchDownloadSheet({
  sheetState,
  onDismiss,
  banner,
  onDismissBanner,
}: BatchDownloadSheetProps) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const isWide = width >= 600;

  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => {
      onDismissBanner();
    }, BANNER_AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [banner, onDismissBanner]);

  const bannerAccent =
    banner?.tone === 'error'
      ? '#EF4444'
      : banner?.tone === 'success'
        ? colors.accentSuccess
        : colors.brandAccent;

  const BannerIcon =
    banner?.tone === 'error'
      ? AlertCircle
      : banner?.tone === 'success'
        ? CheckCircle2
        : Download;

  return (
    <>
      {banner ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.bannerHost,
            {
              bottom: Math.max(16, insets.bottom + 12),
            },
          ]}
        >
          <View
            style={[
              styles.bannerCard,
              {
                backgroundColor: isDark ? colors.bgElevated : '#FFFFFF',
                borderColor: colors.borderSubtle,
                maxWidth: isWide ? 480 : undefined,
              },
            ]}
          >
            <View
              style={[
                styles.bannerIconWrap,
                { backgroundColor: `${bannerAccent}1A` },
              ]}
            >
              <BannerIcon size={16} color={bannerAccent} />
            </View>
            <View style={styles.bannerTextCol}>
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  { color: colors.textPrimary, fontWeight: '700' },
                ]}
                numberOfLines={1}
              >
                {banner.title}
              </Text>
              <Text
                style={[
                  TYPOGRAPHY.footnote,
                  { color: colors.textSecondary, marginTop: 2 },
                ]}
                numberOfLines={3}
              >
                {banner.message}
              </Text>
            </View>
            <Pressable
              onPress={onDismissBanner}
              hitSlop={HIT_SLOP_44}
              style={styles.bannerCloseBtn}
              accessibilityLabel="알림 닫기"
            >
              <X size={16} color={colors.textSecondary} />
            </Pressable>
          </View>
        </View>
      ) : null}

      <Modal
        visible={Boolean(sheetState)}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={onDismiss}
      >
        <View
          style={[
            styles.modalBackdrop,
            isWide ? styles.modalBackdropCentered : styles.modalBackdropBottom,
          ]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={onDismiss} />

          {sheetState ? (
            <View
              style={[
                styles.sheetCard,
                isWide
                  ? {
                      width: 440,
                      borderRadius: RADIUS.xl,
                      borderWidth: 1,
                    }
                  : {
                      width: '100%',
                      borderTopLeftRadius: RADIUS.xl,
                      borderTopRightRadius: RADIUS.xl,
                      borderWidth: StyleSheet.hairlineWidth,
                      paddingBottom: Math.max(insets.bottom, 16),
                    },
                {
                  backgroundColor: colors.bgElevated,
                  borderColor: colors.borderSubtle,
                  maxHeight: Math.round(height * 0.8),
                },
              ]}
            >
              <View
                style={[
                  styles.sheetHeader,
                  { borderBottomColor: colors.borderSubtle },
                ]}
              >
                <View style={styles.sheetHeaderText}>
                  <Text
                    style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}
                  >
                    {sheetState.title}
                  </Text>
                  {sheetState.message ? (
                    <Text
                      style={[
                        TYPOGRAPHY.footnote,
                        { color: colors.textSecondary, marginTop: 4 },
                      ]}
                    >
                      {sheetState.message}
                    </Text>
                  ) : null}
                </View>

                <Pressable
                  onPress={onDismiss}
                  hitSlop={HIT_SLOP_44}
                  style={[
                    styles.closeCircleBtn,
                    { backgroundColor: colors.bgGrouped },
                  ]}
                  accessibilityLabel="닫기"
                >
                  <X size={16} color={colors.textSecondary} />
                </Pressable>
              </View>

              {sheetState.kind === 'menu' ? (
                <>
                  <ScrollView
                    style={{ maxHeight: Math.round(height * 0.52) }}
                    contentContainerStyle={styles.optionsList}
                    showsVerticalScrollIndicator={false}
                  >
                    {sheetState.options.map((opt) => (
                      <Pressable
                        key={opt.id}
                        onPress={() => {
                          onDismiss();
                          void opt.onPress();
                        }}
                        style={({ pressed }) => [
                          styles.optionRow,
                          {
                            backgroundColor: opt.active
                              ? `${colors.brandAccent}14`
                              : colors.bgGrouped,
                            borderColor: opt.active
                              ? colors.brandAccent
                              : colors.borderSubtle,
                            opacity: pressed ? 0.8 : 1,
                          },
                        ]}
                      >
                        <View style={styles.optionTextWrap}>
                          <Text
                            style={[
                              TYPOGRAPHY.subhead,
                              {
                                color: opt.destructive
                                  ? '#EF4444'
                                  : opt.active
                                    ? colors.brandAccent
                                    : colors.textPrimary,
                                fontWeight: opt.active ? '700' : '600',
                              },
                            ]}
                          >
                            {opt.label}
                          </Text>
                          {opt.description ? (
                            <Text
                              style={[
                                TYPOGRAPHY.footnote,
                                { color: colors.textSecondary, marginTop: 2 },
                              ]}
                            >
                              {opt.description}
                            </Text>
                          ) : null}
                        </View>

                        {opt.badge ? (
                          <View
                            style={[
                              styles.optionBadge,
                              { backgroundColor: `${colors.brandAccent}1A` },
                            ]}
                          >
                            <Text
                              style={[
                                TYPOGRAPHY.caption,
                                { color: colors.brandAccent },
                              ]}
                            >
                              {opt.badge}
                            </Text>
                          </View>
                        ) : null}

                        {opt.active ? (
                          <Check size={16} color={colors.brandAccent} />
                        ) : null}
                      </Pressable>
                    ))}
                  </ScrollView>

                  <View style={styles.menuFooter}>
                    <Pressable
                      onPress={onDismiss}
                      style={[
                        styles.cancelBtn,
                        {
                          backgroundColor: colors.bgGrouped,
                          borderColor: colors.borderSubtle,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          TYPOGRAPHY.subhead,
                          { color: colors.textSecondary, fontWeight: '600' },
                        ]}
                      >
                        취소
                      </Text>
                    </Pressable>
                  </View>
                </>
              ) : sheetState.kind === 'confirm' ? (
                <View style={styles.dialogFooterRow}>
                  <Pressable
                    onPress={onDismiss}
                    style={[
                      styles.dialogActionBtn,
                      {
                        backgroundColor: colors.bgGrouped,
                        borderColor: colors.borderSubtle,
                        borderWidth: 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        TYPOGRAPHY.subhead,
                        { color: colors.textPrimary, fontWeight: '600' },
                      ]}
                    >
                      {sheetState.cancelLabel ?? '취소'}
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => {
                      const confirmAction = sheetState.onConfirm;
                      onDismiss();
                      void confirmAction();
                    }}
                    style={[
                      styles.dialogActionBtn,
                      {
                        backgroundColor: sheetState.destructive
                          ? '#EF4444'
                          : colors.brandAccent,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        TYPOGRAPHY.subhead,
                        { color: '#FFFFFF', fontWeight: '700' },
                      ]}
                    >
                      {sheetState.confirmLabel ?? '확인'}
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.dialogFooterRow}>
                  <Pressable
                    onPress={onDismiss}
                    style={[
                      styles.dialogActionBtn,
                      { backgroundColor: colors.brandAccent },
                    ]}
                  >
                    <Text
                      style={[
                        TYPOGRAPHY.subhead,
                        { color: '#FFFFFF', fontWeight: '700' },
                      ]}
                    >
                      {sheetState.confirmLabel ?? '확인'}
                    </Text>
                  </Pressable>
                </View>
              )}
            </View>
          ) : null}
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bannerHost: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 50,
  },
  bannerCard: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 6,
  },
  bannerIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  bannerTextCol: {
    flex: 1,
  },
  bannerCloseBtn: {
    padding: 4,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  modalBackdropCentered: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.screenPadding,
  },
  modalBackdropBottom: {
    justifyContent: 'flex-end',
  },
  sheetCard: {
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 18,
    elevation: 10,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: SPACING.screenPadding,
    paddingTop: 18,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetHeaderText: {
    flex: 1,
  },
  closeCircleBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionsList: {
    paddingHorizontal: SPACING.screenPadding,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 8,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  optionTextWrap: {
    flex: 1,
  },
  optionBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
  },
  menuFooter: {
    paddingHorizontal: SPACING.screenPadding,
    paddingTop: 8,
    paddingBottom: 8,
  },
  cancelBtn: {
    height: 44,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogFooterRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: SPACING.screenPadding,
    paddingTop: 16,
    paddingBottom: 16,
  },
  dialogActionBtn: {
    flex: 1,
    height: 44,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
