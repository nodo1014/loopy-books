import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { FolderItem } from '../../types';
import { useTheme, typography } from '../../theme';

interface FolderOptionsModalProps {
  visible: boolean;
  folder: FolderItem | null;
  childCount?: number;
  onClose: () => void;
  onRename: (folder: FolderItem) => void;
  onNewSubFolder: (folder: FolderItem) => void;
  onMove: (folder: FolderItem) => void;
  onAddFiles: (folder: FolderItem) => void;
  onDelete: (folder: FolderItem) => void;
}

export const FolderOptionsModal: React.FC<FolderOptionsModalProps> = ({
  visible,
  folder,
  childCount = 0,
  onClose,
  onRename,
  onNewSubFolder,
  onMove,
  onAddFiles,
  onDelete,
}) => {
  const { colors, isDark } = useTheme();

  if (!folder) return null;

  const handleDeletePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onClose();
    onDelete(folder);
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
          <View style={styles.handleBar} />

          {/* 폴더 정보 헤더 */}
          <View style={styles.folderHeader}>
            <View
              style={[
                styles.iconBox,
                {
                  backgroundColor: isDark ? '#2b2d31' : '#f0f1f4',
                  borderWidth: 1,
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e5e7eb',
                },
              ]}
            >
              <Ionicons name="folder" size={24} color={colors.textSecondary} />
            </View>
            <View style={styles.folderMetaCol}>
              <Text style={[styles.folderName, { color: colors.textPrimary }]} numberOfLines={1}>
                {folder.name}
              </Text>
              <Text style={[styles.folderSub, { color: colors.textSecondary }]}>
                항목 {childCount}개
              </Text>
            </View>
          </View>

          {/* 옵션 리스트 */}
          <View style={styles.menuList}>
            {/* 1. 하위 폴더 생성 */}
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onClose();
                onNewSubFolder(folder);
              }}
              activeOpacity={0.7}
            >
              <Ionicons name="folder-outline" size={20} color={colors.textSecondary} style={styles.menuIcon} />
              <Text style={[styles.menuText, { color: colors.textPrimary }]}>
                하위 새 폴더 생성
              </Text>
            </TouchableOpacity>

            {/* 2. 여기에 파일 추가 */}
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onClose();
                onAddFiles(folder);
              }}
              activeOpacity={0.7}
            >
              <Ionicons name="add-circle-outline" size={20} color={colors.textSecondary} style={styles.menuIcon} />
              <Text style={[styles.menuText, { color: colors.textPrimary }]}>
                이 폴더에 파일 추가
              </Text>
            </TouchableOpacity>

            {/* 3. 이름 변경 */}
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onClose();
                onRename(folder);
              }}
              activeOpacity={0.7}
            >
              <Ionicons name="pencil-outline" size={20} color={colors.textSecondary} style={styles.menuIcon} />
              <Text style={[styles.menuText, { color: colors.textPrimary }]}>
                폴더 이름 변경
              </Text>
            </TouchableOpacity>

            {/* 4. 다른 폴더로 이동 */}
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onClose();
                onMove(folder);
              }}
              activeOpacity={0.7}
            >
              <Ionicons name="arrow-redo-outline" size={20} color={colors.textSecondary} style={styles.menuIcon} />
              <Text style={[styles.menuText, { color: colors.textPrimary }]}>
                다른 폴더로 이동
              </Text>
            </TouchableOpacity>

            {/* 5. 삭제 (빨간색) */}
            <TouchableOpacity
              style={[styles.menuItem, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(128, 128, 128, 0.2)' }]}
              onPress={handleDeletePress}
              activeOpacity={0.7}
            >
              <Ionicons name="trash-outline" size={20} color={isDark ? '#f87171' : '#dc2626'} style={styles.menuIcon} />
              <Text style={[styles.menuText, { color: isDark ? '#f87171' : '#dc2626', fontWeight: '600' }]}>
                폴더 삭제
              </Text>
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
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingTop: 10,
    paddingBottom: 32,
    paddingHorizontal: 16,
  },
  handleBar: {
    width: 36,
    height: 4.5,
    borderRadius: 3,
    backgroundColor: 'rgba(128, 128, 128, 0.4)',
    alignSelf: 'center',
    marginBottom: 12,
  },
  folderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
    marginBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(128, 128, 128, 0.2)',
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  folderMetaCol: {
    flex: 1,
  },
  folderName: {
    ...typography.headlineBold,
  },
  folderSub: {
    ...typography.caption1,
    marginTop: 2,
  },
  menuList: {
    paddingVertical: 4,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 8,
  },
  menuIcon: {
    width: 28,
  },
  menuText: {
    ...typography.subheadlineSemibold,
  },
});
