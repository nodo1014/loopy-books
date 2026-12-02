import React, { useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Check } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';
import {
  subscribeWebActionSheet,
  type ActionSheetConfig,
} from '../utils/platformAlert';

/**
 * Renders multi-option action sheets on web where Alert.alert / ActionSheetIOS are no-ops.
 */
export function WebActionSheetHost() {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [sheet, setSheet] = useState<ActionSheetConfig | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    return subscribeWebActionSheet((config) => {
      setSheet(config);
    });
  }, []);

  if (Platform.OS !== 'web' || !sheet) {
    return null;
  }

  const isWide = width >= 600;
  const maxListHeight = Math.max(220, Math.round(height * 0.56));
  const dividerColor = colors.borderSubtle;
  const pressedBg = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)';
  const close = () => setSheet(null);

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={close}
    >
      <View
        style={[
          styles.backdrop,
          isWide ? styles.backdropCentered : styles.backdropBottom,
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={close} />

        <View
          style={[
            styles.wrapper,
            {
              maxWidth: isWide ? 440 : undefined,
              paddingBottom: isWide ? 0 : Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.bgElevated,
                borderColor: colors.borderSubtle,
              },
            ]}
          >
            {sheet.title || sheet.message ? (
              <View
                style={[
                  styles.header,
                  { borderBottomColor: dividerColor },
                ]}
              >
                {sheet.title ? (
                  <Text
                    style={[
                      TYPOGRAPHY.headline,
                      styles.title,
                      { color: colors.textPrimary },
                    ]}
                    numberOfLines={2}
                  >
                    {sheet.title}
                  </Text>
                ) : null}
                {sheet.message ? (
                  <Text
                    style={[
                      TYPOGRAPHY.caption,
                      styles.message,
                      { color: colors.textSecondary },
                    ]}
                    numberOfLines={3}
                  >
                    {sheet.message}
                  </Text>
                ) : null}
              </View>
            ) : null}

            <ScrollView
              style={{ maxHeight: maxListHeight }}
              showsVerticalScrollIndicator={false}
            >
              {sheet.options.map((opt, idx) => (
                <Pressable
                  key={`${opt.label}:${idx}`}
                  onPress={() => {
                    close();
                    opt.onPress();
                  }}
                  style={({ pressed }) => [
                    styles.optionRow,
                    idx > 0 && {
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: dividerColor,
                    },
                    pressed && { backgroundColor: pressedBg },
                  ]}
                  accessibilityRole="button"
                >
                  <Text
                    style={[
                      TYPOGRAPHY.body,
                      {
                        color: opt.destructive
                          ? '#EF4444'
                          : opt.selected
                            ? colors.brandAccent
                            : colors.textPrimary,
                        fontWeight: opt.selected ? '700' : '500',
                        flex: 1,
                      },
                    ]}
                  >
                    {opt.label}
                  </Text>
                  {opt.selected ? (
                    <Check size={18} color={colors.brandAccent} />
                  ) : null}
                </Pressable>
              ))}
            </ScrollView>
          </View>

          <Pressable
            onPress={close}
            style={({ pressed }) => [
              styles.cancelCard,
              {
                backgroundColor: colors.bgElevated,
                borderColor: colors.borderSubtle,
              },
              pressed && { backgroundColor: pressedBg },
            ]}
            accessibilityRole="button"
          >
            <Text
              style={[
                TYPOGRAPHY.headline,
                { color: colors.brandAccent, fontWeight: '600' },
              ]}
            >
              {sheet.cancelLabel || '취소'}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.42)',
    paddingHorizontal: 16,
  },
  backdropCentered: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  backdropBottom: {
    justifyContent: 'flex-end',
  },
  wrapper: {
    width: '100%',
    gap: 8,
  },
  card: {
    borderRadius: SPACING.cardRadius,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    gap: 4,
  },
  title: {
    textAlign: 'center',
  },
  message: {
    textAlign: 'center',
    fontWeight: '400',
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 50,
    paddingHorizontal: 18,
    paddingVertical: 12,
    gap: 12,
  },
  cancelCard: {
    height: 52,
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
