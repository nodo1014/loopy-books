import React, { useMemo } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../theme';
import type { ExplorerSortBy } from './LibraryScreen';

interface LibrarySortModalProps {
  visible: boolean;
  sortBy: ExplorerSortBy;
  onClose: () => void;
  onSelect: (sortBy: ExplorerSortBy) => void;
  onToggleAllExpand?: () => void;
  isAllExpanded?: boolean;
}

const SORT_OPTIONS: { id: ExplorerSortBy; label: string }[] = [
  { id: 'newest', label: '최신 생성순 (기본)' },
  { id: 'oldest', label: '오래된 순' },
  { id: 'name', label: '파일 이름순 (A-Z, 가나다)' },
  { id: 'size', label: '파일 크기순 (큰 순서)' },
];

export function LibrarySortModal({
  visible,
  sortBy,
  onClose,
  onSelect,
  onToggleAllExpand,
  isAllExpanded,
}: LibrarySortModalProps) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => getStyles(colors, isDark), [colors, isDark]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={onClose}>
        <View style={styles.sortDialog} onStartShouldSetResponder={() => true}>
          {/* iOS Sheet Drag Handle */}
          <View style={styles.handleWrap}>
            <View style={styles.dragPill} />
          </View>

          <View style={styles.sortDialogHeader}>
            <Ionicons name="swap-vertical" size={18} color={colors.textSecondary} />
            <Text style={styles.sortDialogTitle}>정렬 및 보기 설정</Text>
          </View>

          {SORT_OPTIONS.map(option => {
            const isSelected = sortBy === option.id;
            return (
              <TouchableOpacity
                key={option.id}
                style={[styles.sortOptionRow, isSelected && styles.sortOptionRowSelected]}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  onSelect(option.id);
                  onClose();
                }}
                activeOpacity={0.7}
              >
                <Text style={[styles.sortOptionText, isSelected && styles.sortOptionTextSelected]}>
                  {option.label}
                </Text>
                {isSelected && <Ionicons name="checkmark" size={20} color={colors.tabBarActive} />}
              </TouchableOpacity>
            );
          })}

          {onToggleAllExpand && (
            <View style={styles.dividerWrap}>
              <TouchableOpacity
                style={styles.sortOptionRow}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  onToggleAllExpand();
                  onClose();
                }}
                activeOpacity={0.7}
              >
                <View style={styles.toggleRowInner}>
                  <Ionicons name={isAllExpanded ? 'chevron-up-circle-outline' : 'chevron-down-circle-outline'} size={18} color={colors.textSecondary} />
                  <Text style={[styles.sortOptionText, styles.toggleText]}>
                    {isAllExpanded ? '모든 폴더 접기' : '모든 폴더 펼치기'}
                  </Text>
                </View>
              </TouchableOpacity>
            </View>
          )}

          <TouchableOpacity style={styles.cancelBtn} onPress={onClose} activeOpacity={0.8}>
            <Text style={styles.cancelBtnText}>취소</Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    </Modal>
  );
}

const getStyles = (colors: ReturnType<typeof useTheme>['colors'], isDark: boolean) => StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  sortDialog: {
    width: '100%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  handleWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 16,
    marginBottom: 6,
  },
  dragPill: {
    width: 36,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: colors.border,
    opacity: 0.8,
  },
  sortDialogHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  sortDialogTitle: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  sortOptionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  sortOptionRowSelected: {
    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.04)',
  },
  sortOptionText: {
    fontSize: 16,
    lineHeight: 22,
    color: colors.textSecondary,
  },
  sortOptionTextSelected: {
    color: colors.textPrimary,
    fontWeight: '700',
  },
  dividerWrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    marginTop: 8,
    paddingTop: 8,
  },
  toggleRowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toggleText: {
    color: colors.textPrimary,
    fontWeight: '600',
  },
  cancelBtn: {
    marginTop: 12,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.04)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 17,
    fontWeight: '600',
    color: colors.textPrimary,
  },
});
