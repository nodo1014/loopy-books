import React from 'react';
import { View, Text, TouchableOpacity, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../../theme';
import { getStyles } from '../LibraryScreen.styles';
import { formatBytes } from '../libraryUtils';

export type ExplorerViewMode = 'grid' | 'list';

export interface LibraryHeaderProps {
  activeLibraryTab: 'explorer' | 'playlists';
  onSelectTab: (tab: 'explorer' | 'playlists') => void;
  viewMode: ExplorerViewMode;
  onToggleViewMode: () => void;
  fileCount: number;
  folderCount: number;
  playlistCount: number;
  totalStorageBytes: number;
  favoriteCount: number;
  showFavoritesOnly: boolean;
  onToggleFavoritesOnly: () => void;
  isSelectMode: boolean;
  onToggleSelectMode: () => void;
  onCreateFolderPress: () => void;
  onAddFilePress: () => void;
  onOpenSortModal: () => void;
  searchQuery: string;
  onSearchChange: (text: string) => void;
}

export const LibraryHeader: React.FC<LibraryHeaderProps> = React.memo(({
  activeLibraryTab,
  onSelectTab,
  viewMode,
  onToggleViewMode,
  fileCount,
  folderCount,
  playlistCount,
  totalStorageBytes,
  favoriteCount,
  showFavoritesOnly,
  onToggleFavoritesOnly,
  isSelectMode,
  onToggleSelectMode,
  onCreateFolderPress,
  onAddFilePress,
  onOpenSortModal,
  searchQuery,
  onSearchChange,
}) => {
  const { colors, isDark } = useTheme();
  const styles = React.useMemo(() => getStyles(colors, isDark), [colors, isDark]);

  return (
    <>
      {/* 1. 미니멀 순정 헤더 */}
      <View style={styles.appleLargeTitleRow}>
        <View style={styles.appleTitleWrap}>
          <Text style={styles.appleLargeTitle}>파일</Text>
          <View style={styles.appleCountBadge}>
            <Text style={styles.appleCountBadgeText}>{fileCount}개</Text>
          </View>
        </View>

        <View style={styles.appleHeaderActions}>
          {activeLibraryTab === 'explorer' && (
            <TouchableOpacity
              style={styles.appleHeaderIconBtn}
              onPress={onToggleViewMode}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              accessibilityLabel={viewMode === 'grid' ? '기본 목록형 뷰로 전환' : '그리드 뷰(추가 뷰)로 전환'}
            >
              <Ionicons
                name={viewMode === 'grid' ? 'list-outline' : 'grid-outline'}
                size={19}
                color={colors.textPrimary}
              />
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.appleHeaderIconBtn}
            onPress={onCreateFolderPress}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            accessibilityLabel="새 폴더 생성"
          >
            <Ionicons name="folder-outline" size={19} color={colors.textPrimary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.appleHeaderIconBtn}
            onPress={onAddFilePress}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            accessibilityLabel="파일 추가"
          >
            <Ionicons name="add" size={23} color={colors.textPrimary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.appleHeaderIconBtn}
            onPress={onOpenSortModal}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            accessibilityLabel="정렬 및 옵션"
          >
            <Ionicons name="ellipsis-horizontal" size={19} color={colors.textPrimary} />
          </TouchableOpacity>

          {(fileCount > 0 || folderCount > 0) && (
            <TouchableOpacity
              style={[
                styles.appleSelectTextBtn,
                isSelectMode && { backgroundColor: isDark ? 'rgba(10, 132, 255, 0.2)' : '#e0f2fe' },
              ]}
              onPress={onToggleSelectMode}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            >
              <Text style={[styles.appleSelectText, isSelectMode && { color: colors.textPrimary, fontWeight: '700' }]}>
                {isSelectMode ? '완료' : '선택'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* 1-A. 상단 세그먼트 컨트롤 ([📁 탐색기] | [📑 플레이리스트]) */}
      <View style={styles.segmentContainer}>
        <TouchableOpacity
          style={[styles.segmentBtn, activeLibraryTab === 'explorer' && styles.segmentBtnActive]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            onSelectTab('explorer');
          }}
          activeOpacity={0.8}
        >
          <Ionicons
            name="folder-outline"
            size={15}
            color={activeLibraryTab === 'explorer' ? colors.tabBarActive : colors.textMuted}
            style={{ marginRight: 6 }}
          />
          <Text style={[styles.segmentText, activeLibraryTab === 'explorer' && styles.segmentTextActive]}>
            탐색기
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.segmentBtn, activeLibraryTab === 'playlists' && styles.segmentBtnActive]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            onSelectTab('playlists');
          }}
          activeOpacity={0.8}
        >
          <Ionicons
            name="musical-notes-outline"
            size={15}
            color={activeLibraryTab === 'playlists' ? colors.tabBarActive : colors.textMuted}
            style={{ marginRight: 6 }}
          />
          <Text style={[styles.segmentText, activeLibraryTab === 'playlists' && styles.segmentTextActive]}>
            플레이리스트
          </Text>
          {playlistCount > 0 && (
            <View style={styles.segmentBadge}>
              <Text style={styles.segmentBadgeText}>
                {playlistCount}
              </Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {activeLibraryTab === 'explorer' && (
        <>
          {/* 2. 슬림 검색창 */}
          <View style={styles.appleSearchRow}>
            <View style={styles.appleSearchContainer}>
              <Ionicons name="search" size={14} color={colors.textMuted} style={styles.appleSearchIcon} />
              <TextInput
                style={styles.appleSearchInput}
                placeholder="파일 및 폴더 검색"
                placeholderTextColor={colors.textMuted}
                value={searchQuery}
                onChangeText={onSearchChange}
                returnKeyType="search"
                clearButtonMode="while-editing"
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity
                  onPress={() => onSearchChange('')}
                  style={styles.searchClearBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close-circle" size={15} color={colors.textMuted} />
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* 2-A. 즐겨찾기만 보기 퀵 필터 칩 */}
          <View style={styles.filterChipRow}>
            <TouchableOpacity
              style={[styles.favFilterChip, showFavoritesOnly && styles.favFilterChipActive]}
              onPress={onToggleFavoritesOnly}
              activeOpacity={0.7}
            >
              <Ionicons
                name={showFavoritesOnly ? 'star' : 'star-outline'}
                size={13}
                color={showFavoritesOnly ? '#d4af37' : colors.textMuted}
                style={{ marginRight: 5 }}
              />
              <Text style={[styles.favFilterChipText, showFavoritesOnly && styles.favFilterChipTextActive]}>
                ⭐️ 즐겨찾기만 보기 {favoriteCount > 0 ? `(${favoriteCount})` : ''}
              </Text>
            </TouchableOpacity>
          </View>

          {/* 2-B. 위치 및 상태 서브 텍스트 */}
          <View style={styles.appleMetaRow}>
            <Text style={styles.appleMetaStats} numberOfLines={1}>
              iCloud Drive • 내 iPhone • {folderCount}개 폴더 • {fileCount}개 파일 • {formatBytes(totalStorageBytes)}
            </Text>
          </View>
        </>
      )}
    </>
  );
});

LibraryHeader.displayName = 'LibraryHeader';
