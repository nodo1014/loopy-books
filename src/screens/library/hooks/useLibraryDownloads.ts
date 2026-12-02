import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActionSheetIOS, Platform } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useDownload } from '../../../context/DownloadContext';
import {
  addCustomDownloadFolder,
  DownloadedEpisode,
  DownloadSortOrder,
  getCustomDownloadFolders,
  getDownloads,
  getSettingString,
  setSettingString,
  sortDownloadedEpisodes,
  subscribeDownloadsChange,
} from '../../../db/storage';
import {
  deleteDownloadedEpisode,
  deleteDownloadedEpisodesBatch,
  deleteFolderDownloads,
  deleteLegacyEmptyChannelDownloads,
  downloadEpisode,
  DownloadQueueItem,
  moveDownloadedEpisodesToFolder,
  recoverDownloadMetadataFromDiskCache,
  renameDownloadFolderWithFiles,
} from '../../../services/downloadService';
import {
  type CachedTempAudioItem,
  clearAllTempAudioCache,
  clearTempLocalAudioCache,
  listCachedTempAudioItems,
  subscribeTempAudioCacheChange,
} from '../../../services/vadAudioCache';
import {
  exportDownloadedEpisodesToDeviceFolder,
  type ExportMode,
  type ExportProgress,
  type ExportResult,
} from '../../../services/downloadExportService';
import { getWebStorageEstimate } from '../../../services/webDownloadStorage';
import type { ChannelDownloadGroup } from '../../bookmarks/components/ChannelDownloadFolder';

const DOWNLOAD_SORT_STORAGE_KEY = 'downloads_sort_order';
const DEFAULT_FOLDER_LABEL = '기타 팟캐스트';

export const DOWNLOAD_SORT_OPTIONS: { key: DownloadSortOrder; label: string }[] = [
  { key: 'oldest', label: '정주행순 (1강부터)' },
  { key: 'downloaded_newest', label: '최근 다운로드순' },
  { key: 'title', label: '이름순' },
];

export const DOWNLOAD_SORT_LABELS: Record<DownloadSortOrder, string> = {
  oldest: '정주행순 (1강부터)',
  newest: '정주행순 (1강부터)',
  downloaded_newest: '최근 다운로드순',
  title: '이름순',
};

function parseDownloadSortOrder(raw: string): DownloadSortOrder {
  if (
    raw === 'oldest' ||
    raw === 'downloaded_newest' ||
    raw === 'title'
  ) {
    return raw;
  }
  return 'oldest';
}

function getEffectiveDownloadFolder(item: DownloadedEpisode): string {
  return (
    (item.folderName && item.folderName.trim()) ||
    item.channelTitle ||
    DEFAULT_FOLDER_LABEL
  );
}

function sortQueueItems(
  items: DownloadQueueItem[],
  sortOrder: DownloadSortOrder
): DownloadQueueItem[] {
  if (items.length <= 1 || sortOrder === 'downloaded_newest') return items;

  const downloading = items.filter((i) => i.status === 'downloading');
  const rest = items.filter((i) => i.status !== 'downloading');

  rest.sort((a, b) => {
    const epA = a.episode;
    const epB = b.episode;

    if (sortOrder === 'title') {
      return (epA.title || '').localeCompare(epB.title || '', 'ko', {
        numeric: true,
      });
    }

    const dir = sortOrder === 'newest' ? -1 : 1;
    const msA = epA.publishedAt ? Date.parse(epA.publishedAt) : NaN;
    const msB = epB.publishedAt ? Date.parse(epB.publishedAt) : NaN;
    const validA = Number.isFinite(msA);
    const validB = Number.isFinite(msB);

    if (validA && validB && msA !== msB) {
      return (msA - msB) * dir;
    }
    if (validA !== validB) {
      return validA ? -1 : 1;
    }
    if (
      epA.episodeNumber != null &&
      epB.episodeNumber != null &&
      epA.episodeNumber !== epB.episodeNumber
    ) {
      return (epA.episodeNumber - epB.episodeNumber) * dir;
    }
    return (
      (epA.title || '').localeCompare(epB.title || '', 'ko', {
        numeric: true,
      }) * dir
    );
  });

  return [...downloading, ...rest];
}

export interface UseLibraryDownloadsOptions {
  onRequestCreateFolder?: () => void;
}

/**
 * State, sorting, custom folder management, batch selection, and device export controller
 * for LibraryDownloadsScreen.
 */
export function useLibraryDownloads(
  activeChannelTitle?: string,
  options?: UseLibraryDownloadsOptions
) {
  const {
    queue,
    isPaused,
    pauseQueue,
    resumeQueue,
    cancelItem,
    retryItem,
    retryAllFailed,
    clearCompleted,
  } = useDownload();

  const [sortOrder, setSortOrder] = useState<DownloadSortOrder>(() =>
    parseDownloadSortOrder(getSettingString(DOWNLOAD_SORT_STORAGE_KEY, 'oldest'))
  );
  const [downloads, setDownloads] = useState<DownloadedEpisode[]>(() =>
    getDownloads(
      parseDownloadSortOrder(
        getSettingString(DOWNLOAD_SORT_STORAGE_KEY, 'oldest')
      )
    )
  );
  const [customFolders, setCustomFolders] = useState<string[]>(() =>
    getCustomDownloadFolders()
  );
  const [webStorageEstimate, setWebStorageEstimate] = useState<{
    usageBytes: number;
    quotaBytes: number;
  } | null>(null);
  const [tempCachedItems, setTempCachedItems] = useState<CachedTempAudioItem[]>([]);
  const [promotingTempIds, setPromotingTempIds] = useState<Set<string>>(new Set());
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [menuVisible, setMenuVisible] = useState(false);
  const diskBackfillCheckedRef = useRef(false);

  const refreshWebStorage = useCallback(() => {
    if (Platform.OS !== 'web') return;
    void getWebStorageEstimate().then((estimate) => {
      if (estimate) setWebStorageEstimate(estimate);
    });
  }, []);

  const refreshTempCache = useCallback(() => {
    if (activeChannelTitle) return;
    void listCachedTempAudioItems().then((items) => {
      setTempCachedItems(items);
    });
  }, [activeChannelTitle]);

  const reload = useCallback(
    (order: DownloadSortOrder = sortOrder) => {
      setDownloads(getDownloads(order));
      setCustomFolders(getCustomDownloadFolders());
      refreshWebStorage();
      refreshTempCache();
    },
    [sortOrder, refreshWebStorage, refreshTempCache]
  );

  const applySortOrder = useCallback((nextSort: DownloadSortOrder) => {
    setSortOrder(nextSort);
    setSettingString(DOWNLOAD_SORT_STORAGE_KEY, nextSort);
    setDownloads((prev) => sortDownloadedEpisodes(prev, nextSort));
  }, []);

  const completedCount = queue.filter((i) => i.status === 'completed').length;
  useEffect(() => {
    if (completedCount > 0) {
      clearCompleted();
    }
    const timer = setTimeout(() => {
      reload();
    }, 0);
    return () => clearTimeout(timer);
  }, [completedCount, reload, clearCompleted]);

  useEffect(() => {
    return subscribeDownloadsChange(() => {
      reload();
    });
  }, [reload]);

  useEffect(() => {
    return subscribeTempAudioCacheChange(() => {
      refreshTempCache();
      refreshWebStorage();
    });
  }, [refreshTempCache, refreshWebStorage]);

  useFocusEffect(
    useCallback(() => {
      const savedSort = parseDownloadSortOrder(
        getSettingString(DOWNLOAD_SORT_STORAGE_KEY, 'oldest')
      );
      setSortOrder(savedSort);
      const fresh = getDownloads(savedSort);
      setDownloads(fresh);
      setCustomFolders(getCustomDownloadFolders());
      refreshWebStorage();
      refreshTempCache();

      if (!diskBackfillCheckedRef.current && fresh.some((d) => !d.publishedAt)) {
        diskBackfillCheckedRef.current = true;
        void recoverDownloadMetadataFromDiskCache(fresh).then((updated) => {
          if (updated) {
            setDownloads(getDownloads(savedSort));
          }
        });
      }
    }, [refreshWebStorage, refreshTempCache])
  );

  const activeQueueItems = useMemo(
    () => queue.filter((i) => i.status !== 'completed'),
    [queue]
  );

  const channelGroups = useMemo(() => {
    const map = new Map<string, ChannelDownloadGroup>();

    for (const q of activeQueueItems) {
      const folder = q.episode?.channelTitle || DEFAULT_FOLDER_LABEL;
      let group = map.get(folder);
      if (!group) {
        group = {
          channelTitle: folder,
          artworkUrl: q.episode?.artworkUrl,
          queueItems: [],
          savedItems: [],
        };
        map.set(folder, group);
      }
      group.queueItems.push(q);
    }

    for (const s of downloads) {
      const folder = getEffectiveDownloadFolder(s);
      let group = map.get(folder);
      if (!group) {
        group = {
          channelTitle: folder,
          artworkUrl: s.artworkUrl,
          queueItems: [],
          savedItems: [],
        };
        map.set(folder, group);
      }
      if (!group.artworkUrl && s.artworkUrl) {
        group.artworkUrl = s.artworkUrl;
      }
      group.savedItems.push(s);
    }

    for (const customFolder of customFolders) {
      const trimmed = customFolder.trim();
      if (!trimmed || map.has(trimmed)) continue;
      map.set(trimmed, {
        channelTitle: trimmed,
        artworkUrl: undefined,
        queueItems: [],
        savedItems: [],
      });
    }

    const groups = Array.from(map.values()).map((group) => ({
      ...group,
      queueItems: sortQueueItems(group.queueItems, sortOrder),
      savedItems: sortDownloadedEpisodes(group.savedItems, sortOrder),
    }));

    groups.sort((a, b) => {
      const aActive = a.queueItems.length > 0 ? 1 : 0;
      const bActive = b.queueItems.length > 0 ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;

      if (sortOrder === 'title') {
        return a.channelTitle.localeCompare(b.channelTitle, 'ko', {
          numeric: true,
        });
      }

      const maxCreatedA = a.savedItems.reduce(
        (max, item) => Math.max(max, item.createdAt),
        0
      );
      const maxCreatedB = b.savedItems.reduce(
        (max, item) => Math.max(max, item.createdAt),
        0
      );
      if (maxCreatedA !== maxCreatedB) return maxCreatedB - maxCreatedA;
      return a.channelTitle.localeCompare(b.channelTitle, 'ko', {
        numeric: true,
      });
    });

    return groups;
  }, [activeQueueItems, downloads, customFolders, sortOrder]);

  const allFolderNames = useMemo(() => {
    const names = new Set<string>();
    for (const group of channelGroups) {
      if (group.channelTitle.trim()) {
        names.add(group.channelTitle.trim());
      }
    }
    for (const folder of customFolders) {
      if (folder.trim()) {
        names.add(folder.trim());
      }
    }
    return Array.from(names);
  }, [channelGroups, customFolders]);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleSelectChannel = useCallback((group: ChannelDownloadGroup) => {
    const groupIds = [
      ...group.queueItems.map((q) => q.episode.id),
      ...group.savedItems.map((s) => s.episodeId),
    ];
    if (groupIds.length === 0) return;

    setSelectedIds((prev) => {
      const next = new Set(prev);
      const allSelected = groupIds.every((id) => next.has(id));
      if (allSelected) {
        for (const id of groupIds) next.delete(id);
      } else {
        for (const id of groupIds) next.add(id);
      }
      return next;
    });
  }, []);

  const handleDeleteChannelFolder = useCallback(
    (folderName: string) => {
      const targetLabel = folderName || DEFAULT_FOLDER_LABEL;
      const queueToCancel = activeQueueItems.filter(
        (q) => (q.episode.channelTitle || DEFAULT_FOLDER_LABEL) === targetLabel
      );
      for (const q of queueToCancel) {
        cancelItem(q.episode.id);
      }
      if (folderName.trim()) {
        deleteFolderDownloads(folderName);
      }
      if (!folderName.trim() || folderName === DEFAULT_FOLDER_LABEL) {
        deleteLegacyEmptyChannelDownloads();
      }
      reload();
    },
    [activeQueueItems, cancelItem, reload]
  );

  const createFolder = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      addCustomDownloadFolder(trimmed);
      reload();
    },
    [reload]
  );

  const renameFolder = useCallback(
    async (oldName: string, newName: string) => {
      const cleanOld = oldName.trim();
      const cleanNew = newName.trim();
      if (!cleanOld || !cleanNew || cleanOld === cleanNew) return;

      if (cleanOld === DEFAULT_FOLDER_LABEL) {
        const legacyFallbackIds = downloads
          .filter((d) => !(d.folderName && d.folderName.trim()) && !d.channelTitle)
          .map((d) => d.episodeId);
        if (legacyFallbackIds.length > 0) {
          await moveDownloadedEpisodesToFolder(legacyFallbackIds, cleanNew);
        }
      }

      await renameDownloadFolderWithFiles(cleanOld, cleanNew);
      reload();
    },
    [downloads, reload]
  );

  const selectedSavedItems = useMemo(
    () => downloads.filter((d) => selectedIds.has(d.episodeId)),
    [downloads, selectedIds]
  );

  const moveSelectedToFolder = useCallback(
    async (targetFolder: string) => {
      const cleanTarget = targetFolder.trim();
      if (!cleanTarget) return;
      const savedIds = selectedSavedItems.map((item) => item.episodeId);
      if (savedIds.length === 0) return;

      addCustomDownloadFolder(cleanTarget);
      await moveDownloadedEpisodesToFolder(savedIds, cleanTarget);
      setSelectedIds(new Set());
      setSelectMode(false);
      reload();
    },
    [selectedSavedItems, reload]
  );

  const exportSelectedToDevice = useCallback(
    async (
      mode: ExportMode,
      onProgress?: (p: ExportProgress) => void,
      signal?: AbortSignal
    ): Promise<ExportResult> => {
      const result = await exportDownloadedEpisodesToDeviceFolder(
        selectedSavedItems,
        {
          mode,
          groupByFolder: true,
          onProgress,
          signal,
          deleteAfterExport: (ids) => deleteDownloadedEpisodesBatch(ids),
        }
      );
      if (!result.canceled && result.exportedCount > 0) {
        setSelectedIds(new Set());
        setSelectMode(false);
      }
      reload();
      return result;
    },
    [selectedSavedItems, reload]
  );

  const exportFolderToDevice = useCallback(
    async (
      folderName: string,
      mode: ExportMode,
      onProgress?: (p: ExportProgress) => void,
      signal?: AbortSignal
    ): Promise<ExportResult> => {
      const group = channelGroups.find((g) => g.channelTitle === folderName);
      const targetItems = group?.savedItems ?? [];
      const result = await exportDownloadedEpisodesToDeviceFolder(targetItems, {
        mode,
        groupByFolder: true,
        onProgress,
        signal,
        deleteAfterExport: (ids) => deleteDownloadedEpisodesBatch(ids),
      });
      reload();
      return result;
    },
    [channelGroups, reload]
  );

  const deleteSelectedItems = useCallback(() => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    for (const id of ids) {
      cancelItem(id);
    }
    deleteDownloadedEpisodesBatch(ids);
    setSelectedIds(new Set());
    setSelectMode(false);
    reload();
  }, [selectedIds, cancelItem, reload]);

  const deleteSingleSavedEpisode = useCallback(
    (episodeId: string) => {
      deleteDownloadedEpisode(episodeId);
      reload();
    },
    [reload]
  );

  const activeGroup = useMemo(() => {
    if (!activeChannelTitle) return null;
    return (
      channelGroups.find((g) => g.channelTitle === activeChannelTitle) ?? null
    );
  }, [activeChannelTitle, channelGroups]);

  const allUniqueIds = useMemo(() => {
    if (activeChannelTitle) {
      if (!activeGroup) return [];
      return Array.from(
        new Set([
          ...activeGroup.queueItems.map((q) => q.episode.id),
          ...activeGroup.savedItems.map((s) => s.episodeId),
        ])
      );
    }
    return Array.from(
      new Set([
        ...activeQueueItems.map((q) => q.episode.id),
        ...downloads.map((d) => d.episodeId),
      ])
    );
  }, [activeChannelTitle, activeGroup, activeQueueItems, downloads]);

  const totalCount = allUniqueIds.length;
  const isSelectionActive = selectMode && totalCount > 0;
  const isAllSelected =
    totalCount > 0 && allUniqueIds.every((id) => selectedIds.has(id));
  const selectMenuActionLabel = activeChannelTitle
    ? '에피소드 선택'
    : '폴더/항목 선택';

  const toggleSelectAll = useCallback(() => {
    if (isAllSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(allUniqueIds));
    }
  }, [isAllSelected, allUniqueIds]);

  const openSelectOrSortMenu = useCallback(() => {
    if (selectMode) {
      setSelectMode(false);
      setSelectedIds(new Set());
      return;
    }

    if (Platform.OS === 'ios') {
      const hasCreateAction = Boolean(options?.onRequestCreateFolder);
      const sheetOptions = [
        selectMenuActionLabel,
        ...(hasCreateAction ? ['새 폴더 만들기'] : []),
        ...DOWNLOAD_SORT_OPTIONS.map(
          (opt) => `${opt.label}${sortOrder === opt.key ? ' ✓' : ''}`
        ),
        '취소',
      ];
      const cancelIndex = sheetOptions.length - 1;
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: '다운로드 목록 관리',
          options: sheetOptions,
          cancelButtonIndex: cancelIndex,
        },
        (idx) => {
          if (idx === 0) {
            setSelectMode(true);
            setSelectedIds(new Set());
            return;
          }
          if (hasCreateAction && idx === 1) {
            options?.onRequestCreateFolder?.();
            return;
          }
          const sortOffset = hasCreateAction ? 2 : 1;
          const sortIdx = idx - sortOffset;
          if (sortIdx >= 0 && sortIdx < DOWNLOAD_SORT_OPTIONS.length) {
            applySortOrder(DOWNLOAD_SORT_OPTIONS[sortIdx].key);
          }
        }
      );
    } else {
      setMenuVisible(true);
    }
  }, [applySortOrder, options, selectMenuActionLabel, selectMode, sortOrder]);

  const promoteTempItem = useCallback(
    async (item: CachedTempAudioItem) => {
      const epId = item.episode.id;
      setPromotingTempIds((prev) => {
        const next = new Set(prev);
        next.add(epId);
        return next;
      });
      try {
        await downloadEpisode(item.episode);
        reload();
      } finally {
        setPromotingTempIds((prev) => {
          const next = new Set(prev);
          next.delete(epId);
          return next;
        });
      }
    },
    [reload]
  );

  const promoteAllTempItems = useCallback(async () => {
    if (tempCachedItems.length === 0) return;
    const ids = tempCachedItems.map((t) => t.episode.id);
    setPromotingTempIds((prev) => new Set([...prev, ...ids]));
    try {
      for (const item of tempCachedItems) {
        await downloadEpisode(item.episode).catch(() => {});
      }
      reload();
    } finally {
      setPromotingTempIds((prev) => {
        const next = new Set(prev);
        for (const id of ids) next.delete(id);
        return next;
      });
    }
  }, [reload, tempCachedItems]);

  const deleteTempItem = useCallback(
    (item: CachedTempAudioItem) => {
      clearTempLocalAudioCache(item.episode);
      refreshTempCache();
      refreshWebStorage();
    },
    [refreshTempCache, refreshWebStorage]
  );

  const clearAllTempItems = useCallback(async () => {
    await clearAllTempAudioCache();
    refreshTempCache();
    refreshWebStorage();
  }, [refreshTempCache, refreshWebStorage]);

  return {
    downloads,
    customFolders,
    allFolderNames,
    webStorageEstimate,
    tempCachedItems,
    promotingTempIds,
    sortOrder,
    applySortOrder,
    activeQueueItems,
    channelGroups,
    activeGroup,
    selectMenuActionLabel,
    totalCount,
    selectMode,
    setSelectMode,
    selectedIds,
    setSelectedIds,
    selectedSavedItems,
    isSelectionActive,
    isAllSelected,
    menuVisible,
    setMenuVisible,
    isPaused,
    pauseQueue,
    resumeQueue,
    cancelItem,
    retryItem,
    retryAllFailed,
    reload,
    toggleSelect,
    toggleSelectChannel,
    toggleSelectAll,
    handleDeleteChannelFolder,
    createFolder,
    renameFolder,
    moveSelectedToFolder,
    exportSelectedToDevice,
    exportFolderToDevice,
    deleteSelectedItems,
    deleteSingleSavedEpisode,
    promoteTempItem,
    promoteAllTempItems,
    deleteTempItem,
    clearAllTempItems,
    openSelectOrSortMenu,
  };
}
