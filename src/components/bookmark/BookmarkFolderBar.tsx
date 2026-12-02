import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { BookmarkFolderItem } from '../../types';
import { useTheme } from '../../theme';

export interface BookmarkFolderBarProps {
  bookmarkFolders?: BookmarkFolderItem[];
  selectedFolderId: string | null;
  onSelectFolder: (folderId: string | null) => void;
  onCreateFolder?: () => void;
  onDeleteFolder?: (id: string) => void;
  getFolderCount: (folderId: string) => number;
}

export const BookmarkFolderBar: React.FC<BookmarkFolderBarProps> = React.memo(({
  bookmarkFolders,
  selectedFolderId,
  onSelectFolder,
  onCreateFolder,
  onDeleteFolder,
  getFolderCount,
}) => {
  const { colors } = useTheme();

  if ((!bookmarkFolders || bookmarkFolders.length === 0) && !onCreateFolder) {
    return null;
  }

  return (
    <View style={styles.folderChipRow}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.folderChipScroll}>
        <TouchableOpacity
          style={[
            styles.folderChip,
            {
              backgroundColor: selectedFolderId === null ? colors.primary : colors.surfaceSecondary,
              borderColor: colors.border,
            },
          ]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            onSelectFolder(null);
          }}
        >
          <Text style={[styles.folderChipText, { color: selectedFolderId === null ? '#ffffff' : colors.textSecondary }]}>
            전체
          </Text>
        </TouchableOpacity>

        {(bookmarkFolders || []).map((folder) => {
          const count = getFolderCount(folder.id);
          const isSelected = selectedFolderId === folder.id;
          return (
            <TouchableOpacity
              key={folder.id}
              style={[
                styles.folderChip,
                {
                  backgroundColor: isSelected ? colors.primary : colors.surfaceSecondary,
                  borderColor: colors.border,
                },
              ]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onSelectFolder(isSelected ? null : folder.id);
              }}
              onLongPress={() => {
                if (onDeleteFolder) {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                  onDeleteFolder(folder.id);
                }
              }}
            >
              <Ionicons
                name="folder-outline"
                size={13}
                color={isSelected ? '#ffffff' : colors.textSecondary}
                style={{ marginRight: 4 }}
              />
              <Text style={[styles.folderChipText, { color: isSelected ? '#ffffff' : colors.textPrimary }]}>
                {folder.name}
              </Text>
              {count > 0 && (
                <Text style={[styles.folderChipCount, { color: isSelected ? 'rgba(255,255,255,0.8)' : colors.textMuted }]}>
                  {count}
                </Text>
              )}
            </TouchableOpacity>
          );
        })}

        {onCreateFolder && (
          <TouchableOpacity
            style={[styles.folderChip, styles.newFolderChip, { borderColor: colors.border, backgroundColor: 'transparent' }]}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onCreateFolder();
            }}
          >
            <Ionicons name="add" size={14} color={colors.primary} />
            <Text style={[styles.folderChipText, { color: colors.primary }]}>새 폴더</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </View>
  );
});

BookmarkFolderBar.displayName = 'BookmarkFolderBar';

const styles = StyleSheet.create({
  folderChipRow: {
    paddingVertical: 6,
  },
  folderChipScroll: {
    paddingHorizontal: 16,
    gap: 8,
    alignItems: 'center',
  },
  folderChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
  },
  newFolderChip: {
    borderStyle: 'dashed',
    gap: 2,
  },
  folderChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  folderChipCount: {
    fontSize: 10.5,
    fontWeight: '700',
    marginLeft: 4,
  },
});
