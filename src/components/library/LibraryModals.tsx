import React from 'react';
import { View, Text, TouchableOpacity, Modal, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ExportedFileItem, FolderItem, LocalPlaylist, HistoryItem, SentenceBookmark, Trackmark } from '../../types';
import { useTheme } from '../../theme';
import { getStyles } from '../LibraryScreen.styles';
import { FolderNameModal } from './FolderNameModal';
import { FolderOptionsModal } from './FolderOptionsModal';
import { MoveItemsModal } from './MoveItemsModal';
import { LibraryFileDetailsModal } from '../LibraryFileDetailsModal';
import { LibrarySortModal } from '../LibrarySortModal';
import { FileViewerModal } from '../FileViewerModal';
import { AddToPlaylistModal } from './AddToPlaylistModal';
import { ExplorerSortBy } from '../../hooks/useLibraryTreeState';
import { getEffectiveFileThumbnail } from '../libraryUtils';

export interface LibraryModalsProps {
  // 새 폴더
  isFolderCreateModalVisible: boolean;
  createFolderParentId: string | null;
  onCloseFolderCreateModal: () => void;
  onCreateFolder?: (name: string, parentId: string | null) => void;

  // 폴더 수정
  editingFolder: FolderItem | null;
  onCloseEditingFolder: () => void;
  onUpdateFolder?: (id: string, updates: Partial<FolderItem>) => void;

  // 파일 이름 변경
  renamingFile: ExportedFileItem | null;
  renamingFileParts: { base: string; ext: string } | null;
  onCloseRenamingFile: () => void;
  onSubmitRenameFile: (name: string) => void;

  // 폴더 옵션
  optionsFolder: FolderItem | null;
  optionsFolderChildCount: number;
  onCloseOptionsFolder: () => void;
  onRenameFolderFromOptions: (folder: FolderItem) => void;
  onNewSubFolderFromOptions: (folder: FolderItem) => void;
  onMoveFolderFromOptions: (folder: FolderItem) => void;
  onAddFilesFromOptions: (folder: FolderItem) => void;
  onDeleteFolderFromOptions: (folder: FolderItem) => void;

  // 항목 이동
  isMoveModalVisible: boolean;
  folders: FolderItem[];
  movingFileIds: string[];
  movingFolderIds: string[];
  onCloseMoveModal: () => void;
  onConfirmMove: (targetFolderId: string | null) => void;

  // 파일 상세
  detailsFile: ExportedFileItem | null;
  copiedId: string | null;
  onCloseDetailsFile: () => void;
  onDeleteFile: (file: ExportedFileItem) => void;
  onShareFile: (file: ExportedFileItem) => void;
  onCopyFile: (file: ExportedFileItem) => void;
  onRenameFileClick: (file: ExportedFileItem) => void;
  onMoveSingleFile: (file: ExportedFileItem) => void;
  onOpenFile: (file: ExportedFileItem) => void;
  onPlayMedia: (file: ExportedFileItem) => void;
  onToggleFavoriteFile?: (fileId: string) => void;
  setDetailsFile: React.Dispatch<React.SetStateAction<ExportedFileItem | null>>;
  onAddToPlaylistClick: (file: ExportedFileItem) => void;
  onPairSubtitleClick: (file: ExportedFileItem) => void;
  onUnpairSubtitleClick: (file: ExportedFileItem) => void;
  watchHistory?: HistoryItem[];
  bookmarks?: SentenceBookmark[];
  trackmarks?: Trackmark[];
  exportedFiles: ExportedFileItem[];
  videoThumbnails: Record<string, string>;

  // 정렬
  showSortModal: boolean;
  sortBy: ExplorerSortBy;
  onCloseSortModal: () => void;
  onSelectSortBy: (opt: ExplorerSortBy) => void;
  onToggleAllExpand: () => void;
  isAllExpanded: boolean;

  // 뷰어
  viewerFile: ExportedFileItem | null;
  onCloseViewerFile: () => void;
  onUpdateViewerFile: (updated: ExportedFileItem) => void;

  // 서버 모달 (옵션)
  showServerModal?: boolean;
  onCloseServerModal?: () => void;
  onImportFiles?: (files: ExportedFileItem[]) => void;

  // 가져오기 액션시트
  showImportActionSheet: boolean;
  importTargetFolderId: string | null;
  onCloseImportActionSheet: () => void;
  onSelectIndividualFile: () => void;
  onOpenServerFromActionSheet?: () => void;
  runPendingImport: () => void;

  // 자막 연결
  pairingMediaFile: ExportedFileItem | null;
  onClosePairingMediaFile: () => void;
  onSelectPairSubtitle: (mediaItem: ExportedFileItem, subItem: ExportedFileItem | null) => void;

  // 플레이리스트에 담기
  addToPlaylistFileIds: string[] | null;
  localPlaylists: LocalPlaylist[];
  onCloseAddToPlaylist: () => void;
  onAddFilesToPlaylist?: (playlistId: string, fileIds: string[]) => void;
  onCreatePlaylist?: (name: string, fileIds?: string[]) => Promise<LocalPlaylist | null>;
  onClearSelection: () => void;
}

export const LibraryModals: React.FC<LibraryModalsProps> = React.memo(({
  isFolderCreateModalVisible,
  createFolderParentId,
  onCloseFolderCreateModal,
  onCreateFolder,
  editingFolder,
  onCloseEditingFolder,
  onUpdateFolder,
  renamingFile,
  renamingFileParts,
  onCloseRenamingFile,
  onSubmitRenameFile,
  optionsFolder,
  optionsFolderChildCount,
  onCloseOptionsFolder,
  onRenameFolderFromOptions,
  onNewSubFolderFromOptions,
  onMoveFolderFromOptions,
  onAddFilesFromOptions,
  onDeleteFolderFromOptions,
  isMoveModalVisible,
  folders,
  movingFileIds,
  movingFolderIds,
  onCloseMoveModal,
  onConfirmMove,
  detailsFile,
  copiedId,
  onCloseDetailsFile,
  onDeleteFile,
  onShareFile,
  onCopyFile,
  onRenameFileClick,
  onMoveSingleFile,
  onOpenFile,
  onPlayMedia,
  onToggleFavoriteFile,
  setDetailsFile,
  onAddToPlaylistClick,
  onPairSubtitleClick,
  onUnpairSubtitleClick,
  watchHistory,
  bookmarks,
  trackmarks,
  exportedFiles,
  videoThumbnails,
  showSortModal,
  sortBy,
  onCloseSortModal,
  onSelectSortBy,
  onToggleAllExpand,
  isAllExpanded,
  viewerFile,
  onCloseViewerFile,
  onUpdateViewerFile,
  showServerModal,
  onCloseServerModal,
  onImportFiles,
  showImportActionSheet,
  importTargetFolderId,
  onCloseImportActionSheet,
  onSelectIndividualFile,
  onOpenServerFromActionSheet,
  runPendingImport,
  pairingMediaFile,
  onClosePairingMediaFile,
  onSelectPairSubtitle,
  addToPlaylistFileIds,
  localPlaylists,
  onCloseAddToPlaylist,
  onAddFilesToPlaylist,
  onCreatePlaylist,
  onClearSelection,
}) => {
  const { colors, isDark } = useTheme();
  const styles = React.useMemo(() => getStyles(colors, isDark), [colors, isDark]);

  const targetFolderName = importTargetFolderId
    ? folders.find((f) => f.id === importTargetFolderId)?.name || '폴더'
    : null;

  const subtitleFiles = React.useMemo(
    () => exportedFiles.filter((f) => f.format === 'srt' || f.format === 'smi'),
    [exportedFiles]
  );

  return (
    <>
      {/* 1. 새 폴더 생성 모달 */}
      <FolderNameModal
        visible={isFolderCreateModalVisible}
        isEditing={false}
        initialName=""
        onClose={onCloseFolderCreateModal}
        onSubmit={(name) => {
          onCreateFolder?.(name, createFolderParentId);
        }}
      />

      {/* 2. 폴더 이름 변경 모달 */}
      {editingFolder && (
        <FolderNameModal
          visible={Boolean(editingFolder)}
          isEditing={true}
          initialName={editingFolder.name}
          onClose={onCloseEditingFolder}
          onSubmit={(name) => {
            onUpdateFolder?.(editingFolder.id, { name });
            onCloseEditingFolder();
          }}
        />
      )}

      {/* 3. 파일 이름 변경 모달 */}
      {renamingFile && renamingFileParts && (
        <FolderNameModal
          visible
          title={`파일 이름 변경${renamingFileParts.ext ? ` (${renamingFileParts.ext})` : ''}`}
          subtitle={
            renamingFileParts.ext
              ? `확장자(${renamingFileParts.ext})는 그대로 유지됩니다.`
              : '변경할 파일 이름을 입력해 주세요.'
          }
          placeholder="파일 이름"
          iconName="document-text-outline"
          isEditing
          initialName={renamingFileParts.base}
          onClose={onCloseRenamingFile}
          onSubmit={onSubmitRenameFile}
        />
      )}

      {/* 4. 폴더 옵션 관리 액션 시트 */}
      <FolderOptionsModal
        visible={Boolean(optionsFolder)}
        folder={optionsFolder}
        childCount={optionsFolderChildCount}
        onClose={onCloseOptionsFolder}
        onRename={onRenameFolderFromOptions}
        onNewSubFolder={onNewSubFolderFromOptions}
        onMove={onMoveFolderFromOptions}
        onAddFiles={onAddFilesFromOptions}
        onDelete={onDeleteFolderFromOptions}
      />

      {/* 5. 항목 이동 대상 폴더 선택 모달 */}
      <MoveItemsModal
        visible={isMoveModalVisible}
        folders={folders}
        movingFileIds={movingFileIds}
        movingFolderIds={movingFolderIds}
        onClose={onCloseMoveModal}
        onConfirmMove={onConfirmMove}
      />

      {/* 6. 파일 상세 정보 모달 */}
      <LibraryFileDetailsModal
        visible={Boolean(detailsFile)}
        file={detailsFile}
        copiedId={copiedId}
        onClose={onCloseDetailsFile}
        onDelete={onDeleteFile}
        onShare={onShareFile}
        onCopy={onCopyFile}
        onRename={onRenameFileClick}
        onMove={onMoveSingleFile}
        onOpen={onOpenFile}
        onPlayMedia={onPlayMedia}
        onToggleFavorite={(file) => {
          onToggleFavoriteFile?.(file.id);
          setDetailsFile((prev) => (prev ? { ...prev, isFavorite: !prev.isFavorite } : null));
        }}
        onAddToPlaylist={onAddToPlaylistClick}
        onPairSubtitle={onPairSubtitleClick}
        onUnpairSubtitle={onUnpairSubtitleClick}
        watchHistory={watchHistory}
        bookmarks={bookmarks}
        trackmarks={trackmarks}
        allFiles={exportedFiles}
        videoThumbnailUri={
          detailsFile ? getEffectiveFileThumbnail(detailsFile, videoThumbnails[detailsFile.id]) : undefined
        }
      />

      {/* 7. 정렬 모달 */}
      <LibrarySortModal
        visible={showSortModal}
        sortBy={sortBy}
        onClose={onCloseSortModal}
        onSelect={onSelectSortBy}
        onToggleAllExpand={onToggleAllExpand}
        isAllExpanded={isAllExpanded}
      />

      {/* 8. 파일 뷰어 모달 */}
      <FileViewerModal
        visible={Boolean(viewerFile)}
        file={viewerFile}
        onClose={onCloseViewerFile}
        onUpdateFile={onUpdateViewerFile}
      />

      {/* 10. 파일 가져오기 출처 선택 액션시트 */}
      <Modal
        visible={showImportActionSheet}
        transparent
        animationType="slide"
        onRequestClose={onCloseImportActionSheet}
        onDismiss={runPendingImport}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={onCloseImportActionSheet}
        >
          <View style={styles.importSheet} onStartShouldSetResponder={() => true}>
            <View style={styles.sheetHandle} />
            <Text style={styles.importSheetTitle}>
              {targetFolderName ? `'${targetFolderName}'에 파일 추가` : '파일 가져오기'}
            </Text>
            <Text style={styles.importSheetSubtitle}>
              파일 가져오기 방식을 선택하세요
            </Text>

            <TouchableOpacity
              style={styles.importOptionBtn}
              onPress={onSelectIndividualFile}
              activeOpacity={0.7}
            >
              <View style={[styles.importOptionIconWrap, { backgroundColor: isDark ? '#333539' : '#e5e7eb' }]}>
                <Ionicons name="document-text" size={20} color={colors.textPrimary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.importOptionText}>파일 선택 (다중 선택 지원)</Text>
                <Text style={styles.importOptionSubText}>iCloud Drive, 파일 앱에서 원하는 파일들 선택</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.sheetCloseBtn}
              onPress={onCloseImportActionSheet}
              activeOpacity={0.8}
            >
              <Text style={styles.sheetCloseBtnText}>취소</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* 11. 수동 자막 연결 모달 */}
      {pairingMediaFile && (
        <Modal
          visible
          transparent
          animationType="slide"
          onRequestClose={onClosePairingMediaFile}
        >
          <TouchableOpacity
            style={styles.modalOverlay}
            activeOpacity={1}
            onPress={onClosePairingMediaFile}
          >
            <View style={styles.pairSheet} onStartShouldSetResponder={() => true}>
              <View style={styles.sheetHandle} />
              <Text style={styles.pairSheetTitle}>자막 파일 연결</Text>
              <Text style={styles.pairSheetSubtitle} numberOfLines={1}>
                {`'${pairingMediaFile.fileName}'에 연결할 자막을 선택하세요`}
              </Text>

              <ScrollView style={{ maxHeight: 300 }} contentContainerStyle={{ paddingVertical: 8 }}>
                {subtitleFiles.map((sub) => {
                  const isCurrent = pairingMediaFile.pairedSubtitleId === sub.id;
                  return (
                    <TouchableOpacity
                      key={sub.id}
                      style={[
                        styles.pairSubItemRow,
                        isCurrent && styles.pairSubItemRowSelected,
                      ]}
                      onPress={() => onSelectPairSubtitle(pairingMediaFile, sub)}
                      activeOpacity={0.7}
                    >
                      <View style={[styles.pairSubIconBox, { backgroundColor: isDark ? '#26282c' : '#f0f1f4' }]}>
                        <Ionicons
                          name="book"
                          size={18}
                          color={colors.textSecondary}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[
                            styles.pairSubItemTitle,
                            isCurrent && { color: colors.textPrimary, fontWeight: '700' },
                          ]}
                          numberOfLines={1}
                        >
                          {sub.fileName}
                        </Text>
                        <Text style={styles.pairSubItemSub}>
                          {sub.sentenceCount}개 문장 • {sub.fileSize || '크기 미상'}
                        </Text>
                      </View>
                      {isCurrent && (
                        <Ionicons name="checkmark-circle" size={20} color={colors.tabBarActive} />
                      )}
                    </TouchableOpacity>
                  );
                })}

                {subtitleFiles.length === 0 && (
                  <View style={styles.emptyPairBox}>
                    <Text style={styles.emptyPairText}>
                      보관함에 등록된 SRT/SMI 자막 파일이 없습니다.
                    </Text>
                  </View>
                )}
              </ScrollView>

              {pairingMediaFile.pairedSubtitleId && (
                <TouchableOpacity
                  style={[
                    styles.sheetCloseBtn,
                    {
                      marginTop: 10,
                      borderColor: isDark ? 'rgba(239, 68, 68, 0.25)' : 'rgba(239, 68, 68, 0.20)',
                      backgroundColor: isDark ? 'rgba(239, 68, 68, 0.08)' : 'rgba(239, 68, 68, 0.06)',
                    },
                  ]}
                  onPress={() => onSelectPairSubtitle(pairingMediaFile, null)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.sheetCloseBtnText, { color: isDark ? '#f87171' : '#dc2626' }]}>
                    자막 연결 해제
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </TouchableOpacity>
        </Modal>
      )}

      {/* 12. 플레이리스트에 담기 모달 */}
      <AddToPlaylistModal
        visible={addToPlaylistFileIds !== null}
        fileIds={addToPlaylistFileIds || []}
        playlists={localPlaylists}
        onClose={onCloseAddToPlaylist}
        onAddToPlaylist={(playlistId, fileIds) => {
          onAddFilesToPlaylist?.(playlistId, fileIds);
          onClearSelection();
        }}
        onCreatePlaylist={async (name, fileIds) => {
          const created = onCreatePlaylist ? await onCreatePlaylist(name, fileIds) : null;
          onClearSelection();
          return created;
        }}
      />
    </>
  );
});

LibraryModals.displayName = 'LibraryModals';
