import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../../theme';
import { ACCENT_COLORS } from '../../theme/tokens';
import { AudioLanguageCode } from '../../types';
import { showActionSheet } from './actionSheetHelper';
import {
  ALL_AUDIO_LANGUAGES,
  getAudioLanguageDefinition,
} from './audioLanguageConstants';

export {
  ALL_AUDIO_LANGUAGES,
  getAudioLanguageDefinition,
  formatAudioLanguageOrderSummary,
} from './audioLanguageConstants';

export interface AudioLanguageOrderModalProps {
  visible: boolean;
  onClose: () => void;
  currentOrder?: AudioLanguageCode[];
  onSaveOrder: (newOrder: AudioLanguageCode[]) => void;
}

export const AudioLanguageOrderModal: React.FC<AudioLanguageOrderModalProps> = ({
  visible,
  onClose,
  currentOrder,
  onSaveOrder,
}) => {
  const { colors, isDark } = useTheme();
  const [order, setOrder] = useState<AudioLanguageCode[]>(() =>
    currentOrder && currentOrder.length > 0 ? currentOrder : ['original', 'en', 'ko', 'ja']
  );

  // ⭐️ 항목 위로 이동
  const moveUp = useCallback((index: number) => {
    if (index <= 0) return;
    Haptics.selectionAsync().catch(() => {});
    setOrder((prev) => {
      const copy = [...prev];
      const temp = copy[index - 1];
      copy[index - 1] = copy[index];
      copy[index] = temp;
      return copy;
    });
  }, []);

  // ⭐️ 항목 아래로 이동
  const moveDown = useCallback((index: number) => {
    setOrder((prev) => {
      if (index >= prev.length - 1) return prev;
      Haptics.selectionAsync().catch(() => {});
      const copy = [...prev];
      const temp = copy[index + 1];
      copy[index + 1] = copy[index];
      copy[index] = temp;
      return copy;
    });
  }, []);

  // ⭐️ 항목 삭제
  const handleDelete = useCallback((index: number) => {
    setOrder((prev) => {
      if (prev.length <= 1) return prev;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      return prev.filter((_, i) => i !== index);
    });
  }, []);

  // ⭐️ 언어 추가 액션시트
  const handleAddLanguage = useCallback(() => {
    const unadded = ALL_AUDIO_LANGUAGES.filter(
      (item) => !order.includes(item.code)
    );

    if (unadded.length === 0) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    showActionSheet<AudioLanguageCode>({
      title: '추가할 오디오 언어 선택',
      options: unadded.map((item) => ({
        label: `${item.label} (${item.subLabel})`,
        value: item.code,
      })),
      onSelect: (code) => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setOrder((prev) => [...prev, code]);
      },
    });
  }, [order]);

  // ⭐️ 완료 닫기 및 저장
  const handleDone = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onSaveOrder(order);
    onClose();
  }, [order, onSaveOrder, onClose]);

  const sheetBg = isDark ? '#1c1c1e' : '#f2f2f7';
  const cardBg = isDark ? '#2c2c2e' : '#ffffff';
  const textColor = isDark ? '#ffffff' : '#000000';
  const subTextColor = isDark ? '#8e8e93' : '#6c6c70';
  const dividerColor = isDark ? '#3a3a3c' : '#e5e5ea';
  const grabberColor = isDark ? '#545458' : '#d1d1d6';

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="slide"
      onRequestClose={handleDone}
    >
      <View style={styles.modalBackdrop}>
        <View style={[styles.sheetContainer, { backgroundColor: sheetBg }]}>
          {/* iOS Grabber */}
          <View style={styles.grabberRow}>
            <View style={[styles.grabber, { backgroundColor: grabberColor }]} />
          </View>

          {/* Header */}
          <View style={styles.headerRow}>
            <View style={styles.headerSide} />
            <Text style={[styles.headerTitle, { color: textColor }]}>오디오 언어 순서</Text>
            <TouchableOpacity
              style={styles.headerSide}
              onPress={handleDone}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Text style={styles.doneBtnText}>완료</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.scrollArea}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* iOS Section Header */}
            <Text style={[styles.sectionHeader, { color: subTextColor }]}>
              선호하는 오디오 언어 순서
            </Text>

            {/* iOS Grouped Card */}
            <View style={[styles.card, { backgroundColor: cardBg }]}>
              {order.map((code, index) => {
                const def = getAudioLanguageDefinition(code);
                const isFirst = index === 0;
                const isLast = index === order.length - 1;
                const canDelete = order.length > 1;
                return (
                  <View key={code} style={styles.rowWrap}>
                    <View style={styles.row}>
                      {/* Left: Delete Button */}
                      {canDelete ? (
                        <TouchableOpacity
                          style={styles.deleteBtn}
                          onPress={() => handleDelete(index)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          accessibilityLabel={`${def.label} 목록에서 삭제`}
                        >
                          <Ionicons name="remove-circle" size={22} color={ACCENT_COLORS.rose.primary} />
                        </TouchableOpacity>
                      ) : (
                        <View style={styles.deletePlaceholder} />
                      )}

                      {/* Rank & Language Info */}
                      <View style={styles.textCol}>
                        <View style={styles.titleRow}>
                          <Text style={[styles.langTitle, { color: textColor }]}>
                            {def.label}
                          </Text>
                          {isFirst && (
                            <View style={styles.primaryBadge}>
                              <Text style={styles.primaryBadgeText}>1순위 (기본)</Text>
                            </View>
                          )}
                        </View>
                        <Text style={[styles.langSubLabel, { color: subTextColor }]}>
                          {def.subLabel}
                        </Text>
                      </View>

                      {/* Right: iOS Quick Up/Down Reorder Buttons & Grab Icon */}
                      <View style={styles.reorderCol}>
                        <TouchableOpacity
                          disabled={isFirst}
                          onPress={() => moveUp(index)}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          style={[styles.arrowBtn, isFirst && styles.arrowDisabled]}
                          accessibilityLabel={`${def.label} 위로 이동`}
                        >
                          <Ionicons
                            name="chevron-up"
                            size={18}
                            color={isFirst ? dividerColor : colors.textSecondary}
                          />
                        </TouchableOpacity>

                        <Ionicons
                          name="reorder-three-outline"
                          size={22}
                          color={subTextColor}
                          style={styles.grabIcon}
                        />

                        <TouchableOpacity
                          disabled={isLast}
                          onPress={() => moveDown(index)}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          style={[styles.arrowBtn, isLast && styles.arrowDisabled]}
                          accessibilityLabel={`${def.label} 아래로 이동`}
                        >
                          <Ionicons
                            name="chevron-down"
                            size={18}
                            color={isLast ? dividerColor : colors.textSecondary}
                          />
                        </TouchableOpacity>
                      </View>
                    </View>

                    {/* Divider */}
                    {!isLast && <View style={[styles.rowDivider, { backgroundColor: dividerColor }]} />}
                  </View>
                );
              })}

              {/* Card Divider before Add Language */}
              <View style={[styles.rowDivider, { backgroundColor: dividerColor }]} />

              {/* + 언어 추가... Button */}
              <TouchableOpacity
                style={styles.addBtnRow}
                onPress={handleAddLanguage}
                activeOpacity={0.6}
              >
                <Ionicons name="add-circle-outline" size={20} color={ACCENT_COLORS.sky.primary} />
                <Text style={styles.addBtnText}>언어 추가...</Text>
              </TouchableOpacity>
            </View>

            {/* iOS Section Footer Note */}
            <Text style={[styles.sectionFooter, { color: subTextColor }]}>
              동영상에 제공되는 오디오 트랙 중 목록의 첫 번째 언어가 우선 재생됩니다. 해당 음성이 없으면 목록 다음 순서의 언어로 자동 폴백됩니다.
            </Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    height: '75%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 8,
    overflow: 'hidden',
  },
  grabberRow: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  grabber: {
    width: 36,
    height: 5,
    borderRadius: 2.5,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(128, 128, 128, 0.2)',
  },
  headerSide: {
    width: 50,
    alignItems: 'flex-end',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '600',
  },
  doneBtnText: {
    fontSize: 17,
    fontWeight: '600',
    color: ACCENT_COLORS.sky.primary,
  },
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 40,
  },
  sectionHeader: {
    fontSize: 13,
    fontWeight: '400',
    textTransform: 'uppercase',
    marginBottom: 8,
    marginLeft: 12,
  },
  card: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 46,
  },
  addBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 8,
  },
  addBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: ACCENT_COLORS.sky.primary,
  },
  sectionFooter: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 10,
    marginHorizontal: 12,
  },
  rowWrap: {
    width: '100%',
  },
  row: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  deleteBtn: {
    marginRight: 10,
  },
  deletePlaceholder: {
    width: 22,
    marginRight: 10,
  },
  textCol: {
    flex: 1,
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  langTitle: {
    fontSize: 17,
    fontWeight: '600',
  },
  primaryBadge: {
    backgroundColor: 'rgba(56, 189, 248, 0.15)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  primaryBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: ACCENT_COLORS.sky.primary,
  },
  langSubLabel: {
    fontSize: 13,
    marginTop: 2,
  },
  reorderCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginLeft: 8,
  },
  arrowBtn: {
    padding: 4,
  },
  arrowDisabled: {
    opacity: 0.2,
  },
  grabIcon: {
    marginHorizontal: 2,
  },
});
