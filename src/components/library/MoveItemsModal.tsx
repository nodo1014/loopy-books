import React, { useState, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { FolderItem } from '../../types';
import { useTheme, typography } from '../../theme';

interface MoveItemsModalProps {
  visible: boolean;
  folders: FolderItem[];
  movingFileIds: string[];
  movingFolderIds: string[];
  onClose: () => void;
  onConfirmMove: (targetFolderId: string | null) => void;
}

interface TreeChoiceItem {
  id: string | null;
  name: string;
  depth: number;
  disabled: boolean;
}

export const MoveItemsModal: React.FC<MoveItemsModalProps> = ({
  visible,
  folders,
  movingFileIds,
  movingFolderIds,
  onClose,
  onConfirmMove,
}) => {
  const { colors, isDark } = useTheme();
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);

  // 이동 불가능한 폴더 ID 집합 (자기 자신 및 자기 자신의 하위 폴더들)
  const invalidTargetIds = useMemo(() => {
    const set = new Set<string>(movingFolderIds);
    let added = true;
    while (added) {
      added = false;
      for (const f of folders) {
        if (f.parentId && set.has(f.parentId) && !set.has(f.id)) {
          set.add(f.id);
          added = true;
        }
      }
    }
    return set;
  }, [folders, movingFolderIds]);

  // 폴더 계층 목록 평탄화 (선택용)
  const folderChoices = useMemo(() => {
    const list: TreeChoiceItem[] = [
      {
        id: null,
        name: '내 파일 (최상위 루트)',
        depth: 0,
        disabled: false,
      },
    ];

    const childMap = new Map<string | null, FolderItem[]>();
    for (const f of folders) {
      const pId = f.parentId || null;
      if (!childMap.has(pId)) childMap.set(pId, []);
      childMap.get(pId)!.push(f);
    }

    const traverse = (parentId: string | null, depth: number) => {
      const subs = childMap.get(parentId) || [];
      subs.sort((a, b) => a.name.localeCompare(b.name));
      for (const sub of subs) {
        list.push({
          id: sub.id,
          name: sub.name,
          depth,
          disabled: invalidTargetIds.has(sub.id),
        });
        traverse(sub.id, depth + 1);
      }
    };

    traverse(null, 1);
    return list;
  }, [folders, invalidTargetIds]);

  const totalCount = movingFileIds.length + movingFolderIds.length;

  const handleConfirm = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onConfirmMove(selectedTargetId);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
        />

        <View
          style={[
            styles.sheetContainer,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          {/* 상단 드래그 인디케이터 핸들 */}
          <View style={styles.handleBar} />

          {/* 헤더 */}
          <View style={styles.header}>
            <View style={styles.titleCol}>
              <Text style={[styles.title, { color: colors.textPrimary }]}>
                항목 이동
              </Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                선택한 {totalCount}개 항목을 이동할 폴더를 선택하세요.
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.closeBtn, { backgroundColor: colors.surfaceSecondary }]}
              onPress={onClose}
            >
              <Ionicons name="close" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* 폴더 선택 목록 */}
          <ScrollView
            style={styles.folderList}
            contentContainerStyle={styles.folderListContent}
            showsVerticalScrollIndicator={false}
          >
            {folderChoices.map((choice) => {
              const isSelected = selectedTargetId === choice.id;
              return (
                <TouchableOpacity
                  key={choice.id ?? 'root'}
                  style={[
                    styles.choiceRow,
                    {
                      paddingLeft: 14 + (choice.depth * 18),
                      backgroundColor: isSelected
                        ? isDark
                          ? 'rgba(10, 132, 255, 0.18)'
                          : 'rgba(10, 132, 255, 0.1)'
                        : 'transparent',
                    },
                    choice.disabled && styles.choiceRowDisabled,
                  ]}
                  onPress={() => {
                    if (choice.disabled) return;
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setSelectedTargetId(choice.id);
                  }}
                  disabled={choice.disabled}
                  activeOpacity={0.7}
                >
                  <Ionicons
                    name={
                      choice.id === null
                        ? 'home-outline'
                        : isSelected
                        ? 'folder-open'
                        : 'folder'
                    }
                    size={20}
                    color={
                      choice.disabled
                        ? colors.textMuted
                        : choice.id === null
                        ? colors.primary
                        : '#eab308'
                    }
                    style={{ marginRight: 10 }}
                  />
                  <Text
                    style={[
                      styles.choiceName,
                      {
                        color: choice.disabled
                          ? colors.textMuted
                          : isSelected
                          ? '#0A84FF'
                          : colors.textPrimary,
                        fontWeight: isSelected ? '700' : '500',
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {choice.name}
                    {choice.disabled ? ' (현재 폴더/하위)' : ''}
                  </Text>

                  {isSelected && (
                    <Ionicons
                      name="checkmark"
                      size={18}
                      color="#0A84FF"
                      style={{ marginLeft: 'auto' }}
                    />
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* 액션 버튼 */}
          <View style={styles.actionRow}>
            <TouchableOpacity
              style={[
                styles.cancelBtn,
                { backgroundColor: colors.surfaceSecondary, borderColor: colors.border },
              ]}
              onPress={onClose}
              activeOpacity={0.7}
            >
              <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>
                취소
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.confirmBtn,
                {
                  backgroundColor: isDark ? '#35373c' : '#e4e5e9',
                  borderWidth: 1,
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.14)' : '#d1d5db',
                },
              ]}
              onPress={handleConfirm}
              activeOpacity={0.8}
            >
              <Text style={[styles.confirmBtnText, { color: isDark ? '#f4f4f5' : '#18181b' }]}>여기로 이동</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    maxHeight: '80%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingTop: 10,
    paddingBottom: 28,
  },
  handleBar: {
    width: 36,
    height: 4.5,
    borderRadius: 3,
    backgroundColor: 'rgba(128, 128, 128, 0.4)',
    alignSelf: 'center',
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(128, 128, 128, 0.2)',
  },
  titleCol: {
    flex: 1,
  },
  title: {
    ...typography.headlineBold,
  },
  subtitle: {
    ...typography.caption1,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 12,
  },
  folderList: {
    maxHeight: 340,
    paddingHorizontal: 12,
    marginTop: 8,
  },
  folderListContent: {
    paddingVertical: 4,
  },
  choiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingRight: 16,
    borderRadius: 12,
    marginVertical: 1.5,
  },
  choiceRowDisabled: {
    opacity: 0.45,
  },
  choiceName: {
    ...typography.subheadline,
    flex: 1,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(128, 128, 128, 0.2)',
  },
  cancelBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelBtnText: {
    ...typography.subheadlineSemibold,
  },
  confirmBtn: {
    flex: 1.4,
    height: 46,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  confirmBtnText: {
    ...typography.subheadlineBold,
  },
});
