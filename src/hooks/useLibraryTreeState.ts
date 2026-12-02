import { useState, useMemo, useCallback } from 'react';
import * as Haptics from 'expo-haptics';
import { ExportedFileItem, FolderItem, HistoryItem } from '../types';
import {
  parseSizeToBytes,
  buildHierarchicalTree,
  FlatFolderNode,
  FlatFileNode,
} from '../components/libraryUtils';
import { useLibraryMediaThumbnails } from './useLibraryMediaThumbnails';

export type ExplorerSortBy = 'newest' | 'oldest' | 'name' | 'size';

export type FlatChunk =
  | { type: 'folder'; node: FlatFolderNode }
  | { type: 'files'; files: FlatFileNode[] };

export interface UseLibraryTreeStateParams {
  folders: FolderItem[];
  exportedFiles: ExportedFileItem[];
  watchHistory?: HistoryItem[];
  onDeleteExportedFile?: (id: string) => void;
  onDeleteExportedFiles?: (ids: string[]) => void;
  onDeleteFolder?: (id: string) => void;
  onMoveItems?: (fileIds: string[], folderIds: string[], targetFolderId: string | null) => void;
}

export function useLibraryTreeState({
  folders,
  exportedFiles,
  watchHistory,
  onDeleteExportedFile,
  onDeleteExportedFiles,
  onDeleteFolder,
  onMoveItems,
}: UseLibraryTreeStateParams) {
  const [sortBy, setSortBy] = useState<ExplorerSortBy>('newest');
  const [searchQuery, setSearchQuery] = useState('');
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);

  // 폴더 펼침/접힘 상태
  const [expandedFolderIds, setExpandedFolderIds] = useState<Set<string>>(() => new Set());
  const [prevFolders, setPrevFolders] = useState(folders);

  // 폴더가 삭제되었을 때 expandedFolderIds 정리
  if (folders !== prevFolders) {
    setPrevFolders(folders);
    if (expandedFolderIds.size > 0) {
      const validFolderIdSet = new Set(folders.map((f) => f.id));
      let changed = false;
      const next = new Set<string>();
      expandedFolderIds.forEach((id) => {
        if (validFolderIdSet.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      });
      if (changed) {
        setExpandedFolderIds(next);
      }
    }
  }

  // 비디오 / 오디오 썸네일 고속 추출 및 영구 캐싱
  const { videoThumbnails } = useLibraryMediaThumbnails(exportedFiles, watchHistory);

  // 다중 선택 모드
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(new Set());
  const [selectedFolderIds, setSelectedFolderIds] = useState<Set<string>>(new Set());

  // 이동 모달 상태
  const [isMoveModalVisible, setIsMoveModalVisible] = useState(false);
  const [movingFileIds, setMovingFileIds] = useState<string[]>([]);
  const [movingFolderIds, setMovingFolderIds] = useState<string[]>([]);

  // 스토리지 계산
  const totalStorageBytes = useMemo(() => {
    return exportedFiles.reduce((acc, f) => acc + parseSizeToBytes(f), 0);
  }, [exportedFiles]);

  const favoriteCount = useMemo(() => {
    return exportedFiles.filter(
      (f) =>
        Boolean(f.isFavorite) &&
        (f.format === 'video' || f.format === 'audio' || f.mediaType === 'video' || f.mediaType === 'audio')
    ).length;
  }, [exportedFiles]);

  const effectiveFiles = useMemo(() => {
    if (showFavoritesOnly) {
      return exportedFiles.filter(
        (f) =>
          Boolean(f.isFavorite) &&
          (f.format === 'video' || f.format === 'audio' || f.mediaType === 'video' || f.mediaType === 'audio')
      );
    }
    return exportedFiles;
  }, [exportedFiles, showFavoritesOnly]);

  const { flatNodes } = useMemo(() => {
    return buildHierarchicalTree(folders, effectiveFiles, expandedFolderIds, sortBy, searchQuery);
  }, [folders, effectiveFiles, expandedFolderIds, sortBy, searchQuery]);

  const chunks = useMemo(() => {
    const list: FlatChunk[] = [];
    let currentFiles: FlatFileNode[] = [];

    for (const node of flatNodes) {
      if (node.type === 'folder') {
        if (currentFiles.length > 0) {
          list.push({ type: 'files', files: currentFiles });
          currentFiles = [];
        }
        list.push({ type: 'folder', node });
      } else {
        currentFiles.push(node);
      }
    }
    if (currentFiles.length > 0) {
      list.push({ type: 'files', files: currentFiles });
    }
    return list;
  }, [flatNodes]);

  const isAllExpanded = useMemo(() => {
    if (folders.length === 0) return false;
    return folders.every((f) => expandedFolderIds.has(f.id));
  }, [folders, expandedFolderIds]);

  const toggleAllExpand = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (isAllExpanded) {
      setExpandedFolderIds(new Set());
    } else {
      setExpandedFolderIds(new Set(folders.map((f) => f.id)));
    }
  }, [isAllExpanded, folders]);

  const toggleFolder = useCallback((folderId: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setExpandedFolderIds((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) {
        next.delete(folderId);
      } else {
        next.add(folderId);
      }
      return next;
    });
  }, []);

  const toggleSelectFile = useCallback((id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedFileIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleSelectFolder = useCallback((id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedFolderIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const selectedCount = selectedFileIds.size + selectedFolderIds.size;

  const handleToggleSelectAll = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (selectedFileIds.size === exportedFiles.length && selectedFolderIds.size === folders.length) {
      setSelectedFileIds(new Set());
      setSelectedFolderIds(new Set());
    } else {
      setSelectedFileIds(new Set(exportedFiles.map((f) => f.id)));
      setSelectedFolderIds(new Set(folders.map((f) => f.id)));
    }
  }, [selectedFileIds.size, selectedFolderIds.size, exportedFiles, folders]);

  const handleBatchDelete = useCallback(() => {
    if (selectedCount === 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (selectedFileIds.size > 0) {
      const fileIds = Array.from(selectedFileIds);
      if (onDeleteExportedFiles) {
        onDeleteExportedFiles(fileIds);
      } else {
        fileIds.forEach((id) => onDeleteExportedFile?.(id));
      }
    }
    if (selectedFolderIds.size > 0) {
      selectedFolderIds.forEach((id) => onDeleteFolder?.(id));
    }
    setSelectedFileIds(new Set());
    setSelectedFolderIds(new Set());
    setIsSelectMode(false);
  }, [selectedCount, selectedFileIds, selectedFolderIds, onDeleteExportedFiles, onDeleteExportedFile, onDeleteFolder]);

  const handleOpenMoveForSelected = useCallback(() => {
    if (selectedCount === 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setMovingFileIds(Array.from(selectedFileIds));
    setMovingFolderIds(Array.from(selectedFolderIds));
    setIsMoveModalVisible(true);
  }, [selectedCount, selectedFileIds, selectedFolderIds]);

  const handleOpenMoveSingleFile = useCallback((file: ExportedFileItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setMovingFileIds([file.id]);
    setMovingFolderIds([]);
    setIsMoveModalVisible(true);
  }, []);

  const handleOpenMoveSingleFolder = useCallback((folder: FolderItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setMovingFileIds([]);
    setMovingFolderIds([folder.id]);
    setIsMoveModalVisible(true);
  }, []);

  const handleConfirmMove = useCallback((targetFolderId: string | null) => {
    onMoveItems?.(movingFileIds, movingFolderIds, targetFolderId);
    setSelectedFileIds(new Set());
    setSelectedFolderIds(new Set());
    setIsSelectMode(false);
    setMovingFileIds([]);
    setMovingFolderIds([]);
    setIsMoveModalVisible(false);
  }, [onMoveItems, movingFileIds, movingFolderIds]);

  return {
    sortBy,
    setSortBy,
    searchQuery,
    setSearchQuery,
    showFavoritesOnly,
    setShowFavoritesOnly,
    expandedFolderIds,
    videoThumbnails,
    isSelectMode,
    setIsSelectMode,
    selectedFileIds,
    setSelectedFileIds,
    selectedFolderIds,
    setSelectedFolderIds,
    isMoveModalVisible,
    setIsMoveModalVisible,
    movingFileIds,
    movingFolderIds,
    setMovingFileIds,
    setMovingFolderIds,
    totalStorageBytes,
    favoriteCount,
    flatNodes,
    chunks,
    isAllExpanded,
    selectedCount,
    toggleAllExpand,
    toggleFolder,
    toggleSelectFile,
    toggleSelectFolder,
    handleToggleSelectAll,
    handleBatchDelete,
    handleOpenMoveForSelected,
    handleOpenMoveSingleFile,
    handleOpenMoveSingleFolder,
    handleConfirmMove,
  };
}
