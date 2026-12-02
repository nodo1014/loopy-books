import React from 'react';
import { View, Text, ScrollView, TouchableOpacity, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../../theme';
import { ExportedFileItem, FolderItem } from '../../types';
import { FlatChunk } from '../../hooks/useLibraryTreeState';
import {
  getFormatMeta,
  FlatFileNode,
  FlatFolderNode,
  FlatTreeNode,
  formatBytes,
  getFileDuration,
  getEffectiveFileThumbnail,
} from '../libraryUtils';
import { ExplorerViewMode } from './LibraryHeader';
import { LibraryGridFileCard } from './LibraryGridFileCard';
import { SwipeableRow } from './SwipeableRow';
import { formatTimeAgo } from './libraryComponentHelpers';
import { getStyles } from '../LibraryScreen.styles';

type LibraryStyles = ReturnType<typeof getStyles>;
type ThemeColors = ReturnType<typeof useTheme>['colors'];

interface LibraryFolderTreeRowProps {
  node: FlatFolderNode;
  originalFolder?: FolderItem;
  isExpanded: boolean;
  isSelected: boolean;
  isSelectMode: boolean;
  isSwiped: boolean;
  styles: LibraryStyles;
  colors: ThemeColors;
  isDark: boolean;
  onOpenSwipe: () => void;
  onCloseSwipe: () => void;
  onToggleSelect: (id: string) => void;
  onToggleFolder: (id: string) => void;
  onOptions: (folder: FolderItem) => void;
  onDelete: (folder: FolderItem) => void;
  onAddFilesToFolder: (folderId: string) => void;
}

const LibraryFolderTreeRow: React.FC<LibraryFolderTreeRowProps> = React.memo(({
  node,
  originalFolder,
  isExpanded,
  isSelected,
  isSelectMode,
  isSwiped,
  styles,
  colors,
  isDark,
  onOpenSwipe,
  onCloseSwipe,
  onToggleSelect,
  onToggleFolder,
  onOptions,
  onDelete,
  onAddFilesToFolder,
}) => {
  const indentPadding = node.depth * 18;
  const totalChildrenCount = node.childFolderCount + node.childFileCount;

  return (
    <View style={styles.treeFolderBlock}>
      <SwipeableRow
        id={`folder-${node.id}`}
        isOpen={isSwiped}
        onOpen={onOpenSwipe}
        onClose={onCloseSwipe}
        disabled={isSelectMode}
        onOptions={() => {
          if (originalFolder) onOptions(originalFolder);
        }}
        onDelete={() => {
          if (originalFolder) onDelete(originalFolder);
        }}
      >
        <TouchableOpacity
          style={[
            styles.treeFolderRow,
            isSelected && styles.treeFolderRowSelected,
            node.depth > 0 && { paddingLeft: indentPadding },
          ]}
          onPress={() => {
            if (isSelectMode) {
              onToggleSelect(node.id);
            } else {
              onToggleFolder(node.id);
            }
          }}
          onLongPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            if (!isSelectMode && originalFolder) onOptions(originalFolder);
          }}
          activeOpacity={0.7}
        >
          {isSelectMode && (
            <TouchableOpacity
              style={styles.checkboxTouch}
              onPress={() => onToggleSelect(node.id)}
            >
              <Ionicons
                name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                size={18}
                color={isSelected ? colors.tabBarActive : '#52525b'}
              />
            </TouchableOpacity>
          )}

          <View style={styles.treeFolderIconBox}>
            <Ionicons
              name={isExpanded ? 'folder-open' : 'folder'}
              size={26}
              color={isDark ? '#cbd5e1' : '#64748b'}
            />
          </View>

          <View style={styles.treeFolderTitleCol}>
            <Text style={styles.treeFolderTitle} numberOfLines={1}>
              {node.name}
            </Text>
            <Text style={styles.treeFolderCountText}>
              {totalChildrenCount}개 항목
            </Text>
          </View>

          {!isSelectMode && (
            <View style={styles.folderRightActions}>
              <TouchableOpacity
                style={styles.treeFolderChevronRight}
                onPress={() => onToggleFolder(node.id)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons
                  name={isExpanded ? 'chevron-down' : 'chevron-forward'}
                  size={16}
                  color={colors.textMuted}
                />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.folderActionMoreBtn}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  if (originalFolder) onOptions(originalFolder);
                }}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="ellipsis-horizontal" size={15} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
          )}
        </TouchableOpacity>
      </SwipeableRow>

      {isExpanded && totalChildrenCount === 0 && (
        <View style={[styles.treeEmptyChildBox, { marginLeft: 24 }]}>
          <Text style={styles.treeEmptyChildText}>↳ (비어 있는 폴더)</Text>
          <TouchableOpacity
            style={styles.treeEmptyChildAddBtn}
            onPress={() => onAddFilesToFolder(node.id)}
          >
            <Text style={styles.treeEmptyChildAddBtnText}>+ 추가</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
});

LibraryFolderTreeRow.displayName = 'LibraryFolderTreeRow';

interface LibraryListFileRowProps {
  node: FlatFileNode;
  isSelected: boolean;
  isSelectMode: boolean;
  isSwiped: boolean;
  videoThumbUri?: string;
  styles: LibraryStyles;
  colors: ThemeColors;
  isDark: boolean;
  onOpenSwipe: () => void;
  onCloseSwipe: () => void;
  onToggleSelect: (id: string) => void;
  onPress: (file: ExportedFileItem) => void;
  onLongPress: (file: ExportedFileItem) => void;
  onOptions: (file: ExportedFileItem) => void;
  onDelete: (file: ExportedFileItem) => void;
}

const LibraryListFileRow: React.FC<LibraryListFileRowProps> = React.memo(({
  node,
  isSelected,
  isSelectMode,
  isSwiped,
  videoThumbUri,
  styles,
  colors,
  isDark,
  onOpenSwipe,
  onCloseSwipe,
  onToggleSelect,
  onPress,
  onLongPress,
  onOptions,
  onDelete,
}) => {
  const file = node.file;
  const indentPadding = node.depth * 18;
  const meta = getFormatMeta(file.format);
  const isVideo = file.format === 'video' || file.mediaType === 'video';
  const isAudio = file.format === 'audio' || file.mediaType === 'audio';
  const durationText = getFileDuration(file);
  const [thumbError, setThumbError] = React.useState(false);

  React.useEffect(() => {
    setThumbError(false);
  }, [file.id, file.thumb, videoThumbUri]);

  const effectiveThumbUri = !thumbError ? getEffectiveFileThumbnail(file, videoThumbUri) : undefined;

  return (
    <View style={styles.treeFolderBlock}>
      <SwipeableRow
        id={`file-${file.id}`}
        isOpen={isSwiped}
        onOpen={onOpenSwipe}
        onClose={onCloseSwipe}
        disabled={isSelectMode}
        onOptions={() => onOptions(file)}
        onDelete={() => onDelete(file)}
      >
        <TouchableOpacity
          style={[
            styles.fileRow,
            isSelected && styles.fileRowSelected,
            node.depth > 0 && { paddingLeft: indentPadding },
          ]}
          onPress={() => {
            if (isSelectMode) {
              onToggleSelect(file.id);
            } else {
              onPress(file);
            }
          }}
          onLongPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            onLongPress(file);
          }}
          activeOpacity={0.75}
        >
          {isSelectMode && (
            <TouchableOpacity
              style={styles.checkboxTouch}
              onPress={() => onToggleSelect(file.id)}
            >
              <Ionicons
                name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                size={18}
                color={isSelected ? colors.tabBarActive : '#52525b'}
              />
            </TouchableOpacity>
          )}

          <View style={styles.fileIconSlot}>
            {effectiveThumbUri ? (
              <View style={styles.videoThumbContainer}>
                <Image
                  source={{ uri: effectiveThumbUri }}
                  style={styles.videoThumbImage}
                  resizeMode="cover"
                  onError={() => setThumbError(true)}
                />
                {durationText ? (
                  <View style={styles.videoDurationBadge}>
                    <Text style={styles.videoDurationText}>
                      {durationText}
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : isVideo ? (
              <View style={styles.videoThumbContainer}>
                <View style={styles.videoThumbPlaceholder}>
                  <Ionicons name="videocam" size={20} color="#ffffff" />
                </View>
                {durationText ? (
                  <View style={styles.videoDurationBadge}>
                    <Text style={styles.videoDurationText}>
                      {durationText}
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : (
              <View style={[styles.iosDocIconWrap, { backgroundColor: isDark ? '#26282c' : '#f0f1f4' }]}>
                <Ionicons
                  name={
                    isAudio
                      ? 'musical-notes'
                      : file.format === 'srt' || file.format === 'smi'
                      ? 'chatbubble-ellipses'
                      : file.format === 'pdf'
                      ? 'document-text'
                      : file.format === 'csv'
                      ? 'grid'
                      : file.format === 'epub'
                      ? 'book'
                      : meta.iconName
                  }
                  size={20}
                  color={colors.textSecondary}
                />
              </View>
            )}
          </View>

          <View style={styles.fileInfoCol}>
            <Text
              style={[styles.fileMainName, isSelected && { color: colors.textPrimary, fontWeight: '700' }]}
              numberOfLines={1}
              ellipsizeMode="middle"
            >
              {file.fileName}
            </Text>

            <View style={styles.fileMetaSubRow}>
              <Text style={styles.fileMetaSubText}>
                {file.fileSize || '크기 미상'}
              </Text>
              <Text style={styles.fileMetaDot}>•</Text>
              <Text style={styles.fileMetaSubText}>
                {formatTimeAgo(file.createdAt)}
              </Text>

              {file.pairedSubtitleId && (
                <>
                  <Text style={styles.fileMetaDot}>•</Text>
                  <Text style={[styles.fileMetaSubText, { color: colors.textSecondary, fontWeight: '600' }]}>
                    💬 자막
                  </Text>
                </>
              )}
            </View>
          </View>
        </TouchableOpacity>
      </SwipeableRow>
    </View>
  );
});

LibraryListFileRow.displayName = 'LibraryListFileRow';

export interface LibraryExplorerTreeViewProps {
  chunks: FlatChunk[];
  flatNodes: FlatTreeNode[];
  folders: FolderItem[];
  exportedFiles: ExportedFileItem[];
  totalStorageBytes: number;
  viewMode: ExplorerViewMode;
  searchQuery: string;
  expandedFolderIds: Set<string>;
  selectedFolderIds: Set<string>;
  selectedFileIds: Set<string>;
  isSelectMode: boolean;
  swipedRowId: string | null;
  videoThumbnails: Record<string, string>;
  onSetSwipedRowId: (id: string | null) => void;
  onResetSearch: () => void;
  onCreateFolderPress: () => void;
  onImportPress: () => void;
  onToggleSelectFolder: (folderId: string) => void;
  onToggleSelectFile: (fileId: string) => void;
  onToggleFolder: (folderId: string) => void;
  onOptionsFolder: (folder: FolderItem) => void;
  onDeleteFolder: (folder: FolderItem) => void;
  onAddFilesToFolder: (folderId: string) => void;
  onOpenFile: (file: ExportedFileItem) => void;
  onDetailsFile: (file: ExportedFileItem) => void;
  onDeleteFile: (file: ExportedFileItem) => void;
}

export const LibraryExplorerTreeView: React.FC<LibraryExplorerTreeViewProps> = React.memo(({
  chunks,
  flatNodes,
  folders,
  exportedFiles,
  totalStorageBytes,
  viewMode,
  searchQuery,
  expandedFolderIds,
  selectedFolderIds,
  selectedFileIds,
  isSelectMode,
  swipedRowId,
  videoThumbnails,
  onSetSwipedRowId,
  onResetSearch,
  onCreateFolderPress,
  onImportPress,
  onToggleSelectFolder,
  onToggleSelectFile,
  onToggleFolder,
  onOptionsFolder,
  onDeleteFolder,
  onAddFilesToFolder,
  onOpenFile,
  onDetailsFile,
  onDeleteFile,
}) => {
  const { colors, isDark } = useTheme();
  const styles = React.useMemo(() => getStyles(colors, isDark), [colors, isDark]);

  return (
    <ScrollView
      contentContainerStyle={[
        styles.contentScroll,
        isSelectMode && { paddingBottom: 90 },
      ]}
      showsVerticalScrollIndicator={false}
      directionalLockEnabled={true}
      scrollEventThrottle={16}
      onScrollBeginDrag={() => onSetSwipedRowId(null)}
    >
      {flatNodes.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Ionicons
            name={searchQuery ? 'search-outline' : 'folder-open-outline'}
            size={54}
            color={searchQuery ? colors.textMuted : colors.primary}
          />
          <Text style={styles.emptyTitle}>
            {searchQuery ? '검색 결과가 없습니다' : '파일함이 비어있습니다'}
          </Text>
          <Text style={styles.emptySubtitle}>
            {searchQuery
              ? `'${searchQuery}'에 일치하는 폴더 또는 파일을 찾을 수 없습니다.`
              : '새 폴더를 만들어 분류하거나, iCloud Drive/내 iPhone에서\n영상, 음원, 자막 파일을 가져와 학습할 수 있습니다.'}
          </Text>

          {searchQuery.length > 0 ? (
            <TouchableOpacity
              style={styles.emptyResetBtn}
              onPress={onResetSearch}
            >
              <Text style={styles.emptyResetBtnText}>검색 초기화</Text>
            </TouchableOpacity>
          ) : (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                style={[
                  styles.emptyImportCtaBtn,
                  { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border },
                ]}
                onPress={onCreateFolderPress}
                activeOpacity={0.8}
              >
                <Ionicons name="folder-outline" size={18} color={colors.textPrimary} style={{ marginRight: 6 }} />
                <Text style={[styles.emptyImportCtaText, { color: colors.textPrimary }]}>+ 새 폴더 만들기</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.emptyImportCtaBtn}
                onPress={onImportPress}
                activeOpacity={0.8}
              >
                <Ionicons name="add-circle" size={19} color="#ffffff" style={{ marginRight: 6 }} />
                <Text style={styles.emptyImportCtaText}>파일 가져오기</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      ) : (
        <View>
          {chunks.map((chunk, chunkIdx) => {
            if (chunk.type === 'folder') {
              const node = chunk.node;
              const originalFolder = folders.find((f) => f.id === node.id);

              return (
                <LibraryFolderTreeRow
                  key={`folder-block-${node.id}`}
                  node={node}
                  originalFolder={originalFolder}
                  isExpanded={expandedFolderIds.has(node.id) || Boolean(searchQuery.trim())}
                  isSelected={selectedFolderIds.has(node.id)}
                  isSelectMode={isSelectMode}
                  isSwiped={swipedRowId === `folder-${node.id}`}
                  styles={styles}
                  colors={colors}
                  isDark={isDark}
                  onOpenSwipe={() => onSetSwipedRowId(`folder-${node.id}`)}
                  onCloseSwipe={() => {
                    if (swipedRowId === `folder-${node.id}`) onSetSwipedRowId(null);
                  }}
                  onToggleSelect={onToggleSelectFolder}
                  onToggleFolder={onToggleFolder}
                  onOptions={onOptionsFolder}
                  onDelete={onDeleteFolder}
                  onAddFilesToFolder={onAddFilesToFolder}
                />
              );
            }

            if (viewMode === 'grid') {
              return (
                <View key={`file-grid-chunk-${chunkIdx}`} style={styles.gridFilesContainer}>
                  {chunk.files.map((fileNode: FlatFileNode) => (
                    <LibraryGridFileCard
                      key={`grid-file-${fileNode.file.id}`}
                      node={fileNode}
                      isSelected={selectedFileIds.has(fileNode.file.id)}
                      isSelectMode={isSelectMode}
                      videoThumbUri={getEffectiveFileThumbnail(fileNode.file, videoThumbnails[fileNode.file.id])}
                      onToggleSelect={onToggleSelectFile}
                      onPress={(file) => {
                        const isMedia =
                          file.format === 'video' ||
                          file.format === 'audio' ||
                          file.mediaType === 'video' ||
                          file.mediaType === 'audio';
                        if (isMedia) onDetailsFile(file);
                        else onOpenFile(file);
                      }}
                      onLongPress={onDetailsFile}
                    />
                  ))}
                </View>
              );
            }

            return (
              <View key={`file-list-chunk-${chunkIdx}`}>
                {chunk.files.map((fileNode: FlatFileNode) => (
                  <LibraryListFileRow
                    key={`file-block-${fileNode.file.id}`}
                    node={fileNode}
                    isSelected={selectedFileIds.has(fileNode.file.id)}
                    isSelectMode={isSelectMode}
                    isSwiped={swipedRowId === `file-${fileNode.file.id}`}
                    videoThumbUri={getEffectiveFileThumbnail(fileNode.file, videoThumbnails[fileNode.file.id])}
                    styles={styles}
                    colors={colors}
                    isDark={isDark}
                    onOpenSwipe={() => onSetSwipedRowId(`file-${fileNode.file.id}`)}
                    onCloseSwipe={() => {
                      if (swipedRowId === `file-${fileNode.file.id}`) onSetSwipedRowId(null);
                    }}
                    onToggleSelect={onToggleSelectFile}
                    onPress={(file) => {
                      const isMedia =
                        file.format === 'video' ||
                        file.format === 'audio' ||
                        file.mediaType === 'video' ||
                        file.mediaType === 'audio';
                      if (isMedia) onDetailsFile(file);
                      else onOpenFile(file);
                    }}
                    onLongPress={onDetailsFile}
                    onOptions={onDetailsFile}
                    onDelete={onDeleteFile}
                  />
                ))}
              </View>
            );
          })}

          <View style={styles.appleFooterWrap}>
            <Text style={styles.appleFooterText}>
              {folders.length > 0 ? `${folders.length}개 폴더 • ` : ''}
              {exportedFiles.length}개 항목
              {totalStorageBytes > 0 ? ` • ${formatBytes(totalStorageBytes)}` : ''}
            </Text>
          </View>
        </View>
      )}
    </ScrollView>
  );
});

LibraryExplorerTreeView.displayName = 'LibraryExplorerTreeView';
