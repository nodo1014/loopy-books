import React, { useEffect, useState, useCallback } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../../theme';
import { ACCENT_COLORS } from '../../theme/tokens';
import { ALL_MODAL_ORIENTATIONS } from '../../core/fullscreenNotchMetrics';
import {
  registerActionSheetHandler,
  type ActionSheetRequest,
} from './actionSheetHelper';

/**
 * Android / Web 공용 액션 시트 호스트.
 * Android의 Alert.alert가 3버튼을 초과하면 옵션 및 취소 버튼을 잘라내는 한계를 대체합니다.
 */
export const ActionSheetHost: React.FC = () => {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const [request, setRequest] = useState<ActionSheetRequest<any> | null>(null);

  useEffect(() => {
    return registerActionSheetHandler((next) => {
      setRequest(next);
    });
  }, []);

  const handleClose = useCallback(() => {
    setRequest(null);
  }, []);

  const handleSelectOption = useCallback(
    (value: any) => {
      const cb = request?.onSelect;
      setRequest(null);
      if (cb) {
        void Haptics.selectionAsync().catch(() => {});
        cb(value);
      }
    },
    [request]
  );

  if (!request) return null;

  const cardBg = isDark ? '#1C1C1E' : '#FFFFFF';
  const separatorColor = isDark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(0, 0, 0, 0.08)';
  const hasHeader = Boolean(request.title || request.message);
  const maxListHeight = Math.max(220, Math.round(windowHeight * 0.58));

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      supportedOrientations={ALL_MODAL_ORIENTATIONS}
      onRequestClose={handleClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />

        <View
          style={[
            styles.container,
            { paddingBottom: Math.max(insets.bottom, 12) + 4 },
          ]}
        >
          {/* 옵션 카드 */}
          <View style={[styles.card, { backgroundColor: cardBg }]}>
            {hasHeader && (
              <View style={[styles.header, { borderBottomColor: separatorColor }]}>
                {Boolean(request.title) && (
                  <Text
                    style={[styles.title, { color: colors.textSecondary }]}
                    numberOfLines={2}
                  >
                    {request.title}
                  </Text>
                )}
                {Boolean(request.message) && (
                  <Text
                    style={[styles.message, { color: colors.textTertiary || colors.textSecondary }]}
                    numberOfLines={4}
                  >
                    {request.message}
                  </Text>
                )}
              </View>
            )}

            <ScrollView
              key={request.id}
              bounces={false}
              showsVerticalScrollIndicator={false}
              style={{ maxHeight: maxListHeight }}
            >
              {request.options.map((opt, idx) => {
                const isSelected = request.currentValue !== undefined && opt.value === request.currentValue;
                const labelText = isSelected ? `✓ ${opt.label}` : opt.label;
                const textColor = opt.destructive
                  ? ACCENT_COLORS.rose.primary
                  : isSelected
                    ? ACCENT_COLORS.sky.primary
                    : colors.textPrimary;

                return (
                  <React.Fragment key={`${idx}-${opt.label}`}>
                    {(idx > 0 || hasHeader) && (
                      <View style={[styles.separator, { backgroundColor: separatorColor }]} />
                    )}
                    <TouchableOpacity
                      style={styles.optionBtn}
                      activeOpacity={0.65}
                      onPress={() => handleSelectOption(opt.value)}
                      accessibilityRole="button"
                      accessibilityLabel={opt.label}
                    >
                      <Text
                        style={[
                          styles.optionText,
                          { color: textColor },
                          isSelected && styles.optionTextSelected,
                        ]}
                        numberOfLines={2}
                      >
                        {labelText}
                      </Text>
                    </TouchableOpacity>
                  </React.Fragment>
                );
              })}
            </ScrollView>
          </View>

          {/* 분리된 하단 취소 버튼 */}
          <TouchableOpacity
            style={[styles.cancelCard, { backgroundColor: cardBg }]}
            activeOpacity={0.7}
            onPress={handleClose}
            accessibilityRole="button"
            accessibilityLabel={request.cancelLabel || '취소'}
          >
            <Text style={[styles.cancelText, { color: colors.textPrimary }]}>
              {request.cancelLabel || '취소'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

ActionSheetHost.displayName = 'ActionSheetHost';

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  container: {
    width: '100%',
    maxWidth: 500,
    gap: 8,
  },
  card: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    alignItems: 'center',
    gap: 4,
  },
  title: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  message: {
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
  },
  separator: {
    height: StyleSheet.hairlineWidth,
  },
  optionBtn: {
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionText: {
    fontSize: 17,
    fontWeight: '400',
    textAlign: 'center',
  },
  optionTextSelected: {
    fontWeight: '600',
  },
  cancelCard: {
    borderRadius: 16,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
  },
});
