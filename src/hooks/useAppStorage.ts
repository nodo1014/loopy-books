/* eslint-disable react-hooks/purity */
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import * as Haptics from 'expo-haptics';
import {
  SavedLoop,
  BookmarkItem,
  BookmarkFolderItem,
  SentenceBookmark,
  HistoryItem,
  AudiobookHistoryItem,
  ExportedFileItem,
  FolderItem,
  LocalPlaylist,
  WebLinkItem,
  WebChannelFolder,
  AppSettings,
  ControlMode,
  PlayerDisplayMode,
  VideoData,
  Sentence,
} from '../types';
import { StorageService } from '../services/storage';
import { getNextPlayerDisplayMode, resolvePlayerDisplayMode } from '../components/player/playerDisplayMode';
import { ThumbnailService } from '../services/thumbnailService';
import { YouTubeService } from '../services/youtube';
import { formatTime } from '../data/videos';
import { cleanSubtitleText } from '../core/sentenceSplitter';

interface UseAppStorageProps {
  setThemeMode: (mode: 'dark' | 'light' | 'system') => void;
  showHud: (title: string, subtitle?: string) => void;
  setStatus: (status: any) => void;
  onTargetLanguageChanged?: (newTargetLang: string) => void;
}

export function useAppStorage({
  setThemeMode,
  showHud,
  setStatus,
  onTargetLanguageChanged,
}: UseAppStorageProps) {
  const [savedLoops, setSavedLoops] = useState<SavedLoop[]>([]);
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [bookmarkFolders, setBookmarkFolders] = useState<BookmarkFolderItem[]>([]);
  const [sentenceBookmarks, setSentenceBookmarks] = useState<SentenceBookmark[]>([]);
  const [watchHistory, setWatchHistory] = useState<HistoryItem[]>([]);
  const [audiobookHistory, setAudiobookHistory] = useState<AudiobookHistoryItem[]>([]);
  const [exportedFiles, setExportedFiles] = useState<ExportedFileItem[]>([]);
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [localPlaylists, setLocalPlaylists] = useState<LocalPlaylist[]>([]);
  const [webLinks, setWebLinks] = useState<WebLinkItem[]>([]);
  const [webChannels, setWebChannels] = useState<WebChannelFolder[]>([]);

  // ⭐️ 콜백 클로저 안정성 확보 및 삭제/추가 무한 루프 차단용 Refs
  const webChannelsRef = useRef<WebChannelFolder[]>(webChannels);
  const webLinksRef = useRef<WebLinkItem[]>(webLinks);
  const deletedVideoIdsRef = useRef<Set<string>>(new Set<string>());

  useEffect(() => {
    webChannelsRef.current = webChannels;
    webLinksRef.current = webLinks;
  }, [webChannels, webLinks]);

  const [settings, setSettings] = useState<AppSettings>(() => StorageService.getDefaultSettings());
  // ⭐️ 낙관적 업데이트 시점의 최신 설정 비교용 (동일 값 재선택 → VAD 캐시 무효화 방지)
  const settingsRef = useRef<AppSettings>(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  const [controlMode, setControlMode] = useState<ControlMode>('auto');
  const [repeatCount, setRepeatCount] = useState<number>(5);
  const [squareCrop, setSquareCrop] = useState<boolean>(true);
  const [playerDisplayMode, setPlayerDisplayMode] = useState<PlayerDisplayMode>('smartfit');
  const [isSmartShadowing, setIsSmartShadowing] = useState<boolean>(true);

  // ⭐️ 24시간 이내에 보관함에 저장된 자막 파일 개수 계산 (보관함 탭 뱃지용)
  const recentExportCount = useMemo(() => {
    const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
    return exportedFiles.filter((f) => f.createdAt > oneDayAgo).length;
  }, [exportedFiles]);

  // ⭐️ 오늘 등록한 찜(북마크) 개수 계산 (오늘의 찜 투데이 카운터)
  const todayBookmarkCount = useMemo(() => {
    const now = new Date();
    const yyyy = String(now.getFullYear());
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const dotStr = `${yyyy}.${mm}.${dd}`;
    const dashStr = `${yyyy}-${mm}-${dd}`;
    return bookmarks.filter(
      (b) => b.addedAt && (b.addedAt.startsWith(dotStr) || b.addedAt.startsWith(dashStr))
    ).length;
  }, [bookmarks]);

  // ⚡️ Load all initial persistent data in a single multiGet round-trip on start
  useEffect(() => {
    StorageService.getInitialAppData().then((data) => {
      setSavedLoops(data.savedLoops);
      setBookmarks(data.bookmarks);
      setBookmarkFolders(data.bookmarkFolders || []);
      setSentenceBookmarks(data.sentenceBookmarks);
      setExportedFiles(data.exportedFiles);
      setFolders(data.folders || []);
      setLocalPlaylists(data.localPlaylists || []);
      setWatchHistory(data.history);
      setAudiobookHistory(data.audiobookHistory || []);

      // ⭐️ 1. 기존 녹음 파일 중 record 폴더가 미지정된 항목이 있다면 record 폴더로 자동 매핑
      const unassignedRecordings = (data.exportedFiles || []).filter(
        (f) => !f.folderId && f.fileUri && f.fileUri.includes('/record/')
      );
      if (unassignedRecordings.length > 0) {
        const curFolders = data.folders || [];
        let recordFolder = curFolders.find((f) => f.name.toLowerCase() === 'record');
        if (!recordFolder) {
          StorageService.saveFolder('record').then((updatedFolders) => {
            setFolders(updatedFolders);
            recordFolder = updatedFolders.find((f) => f.name.toLowerCase() === 'record');
            if (recordFolder) {
              const fileIds = unassignedRecordings.map((f) => f.id);
              StorageService.moveItems(fileIds, [], recordFolder.id).then(({ files }) => {
                setExportedFiles(files);
              });
            }
          });
        } else {
          const fileIds = unassignedRecordings.map((f) => f.id);
          StorageService.moveItems(fileIds, [], recordFolder.id).then(({ files }) => {
            setExportedFiles(files);
          });
        }
      }

      setWebLinks(data.webLinks || []);
      setWebChannels(data.webChannels || []);

      const s = data.settings;
      setSettings(s);
      if (s.themeMode) {
        setThemeMode(s.themeMode);
      }
      setRepeatCount(s.repeatCount);
      const resolvedDisplayMode = resolvePlayerDisplayMode(s.playerDisplayMode, s.squareCrop);
      setPlayerDisplayMode(resolvedDisplayMode);
      setSquareCrop(resolvedDisplayMode === 'smartfit');
      if (s.controlMode) {
        setControlMode(s.controlMode);
      }
      if (s.isSmartShadowing !== undefined) {
        setIsSmartShadowing(s.isSmartShadowing);
      }
    });
  }, [setThemeMode]);

  const onTargetLanguageChangedRef = useRef(onTargetLanguageChanged);
  useEffect(() => {
    onTargetLanguageChangedRef.current = onTargetLanguageChanged;
  }, [onTargetLanguageChanged]);

  const handleUpdateSettings = useCallback(
    (newSettings: Partial<AppSettings>) => {
      const prevSettings = settingsRef.current;

      // ⭐️ 낙관적 반영: 저장(AsyncStorage) 왕복을 기다리지 않고 즉시 UI 상태에 적용합니다.
      //    (재생 중 잦은 리렌더 상황에서 설정값이 잠시 되돌아가 보이는 현상 방지)
      setSettings((prev) => ({ ...prev, ...newSettings }));
      settingsRef.current = { ...prevSettings, ...newSettings };
      StorageService.saveSettings(newSettings).then((updated) => {
        // 동시 저장이 겹쳐 저장소 값이 오래된 경우에도 방금 요청한 값이 항상 우선되도록 병합
        setSettings((prev) => ({ ...updated, ...newSettings }));
        if (newSettings.repeatCount !== undefined) {
          setRepeatCount(newSettings.repeatCount);
        }
        if (newSettings.playerDisplayMode !== undefined) {
          const resolved = resolvePlayerDisplayMode(newSettings.playerDisplayMode);
          setPlayerDisplayMode(resolved);
          setSquareCrop(resolved === 'smartfit');
        } else if (newSettings.squareCrop !== undefined) {
          const nextMode: PlayerDisplayMode = newSettings.squareCrop ? 'smartfit' : 'original';
          setSquareCrop(newSettings.squareCrop);
          setPlayerDisplayMode(nextMode);
        }
        if (newSettings.controlMode !== undefined) {
          setControlMode(newSettings.controlMode);
        }
        if (newSettings.themeMode !== undefined) {
          setThemeMode(newSettings.themeMode);
        }
        if (newSettings.targetLanguage !== undefined) {
          onTargetLanguageChangedRef.current?.(newSettings.targetLanguage);
        }
      });
    },
    [setThemeMode]
  );

  const handleUpdateControlMode = useCallback(
    (mode: ControlMode) => {
      setControlMode(mode);
      handleUpdateSettings({ controlMode: mode });
    },
    [handleUpdateSettings]
  );

  const handleToggleSquareCrop = useCallback(() => {
    setPlayerDisplayMode((prev) => {
      const nextMode = getNextPlayerDisplayMode(prev);
      const nextSquareCrop = nextMode === 'smartfit';
      setSquareCrop(nextSquareCrop);
      setSettings((curr) => ({
        ...curr,
        playerDisplayMode: nextMode,
        squareCrop: nextSquareCrop,
      }));
      StorageService.saveSettings({
        playerDisplayMode: nextMode,
        squareCrop: nextSquareCrop,
      }).catch(() => {});
      return nextMode;
    });
  }, []);

  const handleToggleSmartShadowing = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setIsSmartShadowing((prev) => {
      const next = !prev;
      setSettings((curr) => ({ ...curr, isSmartShadowing: next }));
      StorageService.saveSettings({ isSmartShadowing: next }).catch(() => {});
      return next;
    });
  }, []);

  const handleAddBookmark = useCallback((item: Omit<BookmarkItem, 'id' | 'addedAt'>) => {
    StorageService.saveBookmark(item).then(setBookmarks).catch(() => {});
  }, []);

  const handleCreateBookmarkFolder = useCallback(async (name: string, parentId: string | null = null) => {
    try {
      const updated = await StorageService.saveBookmarkFolder(name, parentId);
      setBookmarkFolders(updated);
      showHud('📁 북마크 폴더 생성', `'${name}' 폴더가 생성되었습니다.`);
    } catch (err) {
      console.warn('Failed to create bookmark folder:', err);
    }
  }, [showHud]);

  const handleDeleteBookmarkFolder = useCallback(async (id: string) => {
    try {
      const { folders: updatedFolders, bookmarks: updatedBm } = await StorageService.removeBookmarkFolder(id);
      setBookmarkFolders(updatedFolders);
      setBookmarks(updatedBm);
      showHud('🗑️ 폴더 삭제', '북마크 폴더가 삭제되었습니다.');
    } catch (err) {
      console.warn('Failed to delete bookmark folder:', err);
    }
  }, [showHud]);

  const handleRemoveBookmark = useCallback((id: string) => {
    StorageService.removeBookmark(id).then(setBookmarks).catch(() => {});
  }, []);

  const handleToggleCurrentVideoBookmark = useCallback(
    (currentVideo: VideoData) => {
      const vidId = currentVideo.youtubeId || currentVideo.id;
      const existing = bookmarks.find((bm) => bm.youtubeId === vidId);
      if (existing) {
        handleRemoveBookmark(existing.id);
      } else {
        handleAddBookmark({
          youtubeId: vidId,
          url: `https://youtu.be/${vidId}`,
          title: currentVideo.title,
          channel: currentVideo.channel,
          category: '학습 영상',
          thumb: currentVideo.thumb,
        });
      }
    },
    [bookmarks, handleAddBookmark, handleRemoveBookmark]
  );

  const handleToggleLikedVideo = useCallback(
    async (video: any) => {
      if (!video || !video.youtubeId) return;
      const updated = await StorageService.saveBookmark({
        youtubeId: video.youtubeId,
        url: video.url || `https://youtu.be/${video.youtubeId}`,
        title: video.title || '좋아요 동영상',
        channel: video.channel || '',
        category: video.category || 'regular',
        thumb: video.thumb,
      });
      setBookmarks(updated);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setStatus({
        text: `👍 '${(video.title || '영상').slice(0, 16)}' 좋아요 보관함에 저장!`,
        level: 'success',
        autoDismissMs: 2200,
      });
    },
    [setStatus]
  );

  const handleSyncLikedVideos = useCallback(
    async (videos: any[]) => {
      if (!videos || videos.length === 0) return;
      const prevCount = bookmarks.length;
      const updated = await StorageService.syncLikedVideos(videos);
      setBookmarks(updated);
      const addedCount = updated.length - prevCount;
      if (addedCount > 0) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setStatus({
          text: `👍 좋아요 표시 동영상 ${addedCount}개 자동 동기화! (총 ${updated.length}개)`,
          level: 'success',
          autoDismissMs: 2500,
        });
      }
    },
    [bookmarks.length, setStatus]
  );

  const isSentenceBookmarked = useCallback(
    (sentence: Sentence, videoId: string) => {
      const clean = cleanSubtitleText(sentence.text);
      return sentenceBookmarks.some(
        (item) =>
          item.videoId === videoId &&
          Math.abs(item.start - sentence.start) < 0.15 &&
          (item.text === sentence.text || item.text === clean || Math.abs(item.end - sentence.end) < 0.15)
      );
    },
    [sentenceBookmarks]
  );

  const handleToggleSentenceBookmark = useCallback(
    async (sentence: Sentence, video: VideoData): Promise<boolean> => {
      const vid = video.youtubeId || video.id;
      const clean = cleanSubtitleText(sentence.text);
      const existing = sentenceBookmarks.find(
        (item) =>
          item.videoId === vid &&
          Math.abs(item.start - sentence.start) < 0.15 &&
          (item.text === sentence.text || item.text === clean || Math.abs(item.end - sentence.end) < 0.15)
      );

      if (existing) {
        const updated = await StorageService.removeSentenceBookmark(existing.id);
        setSentenceBookmarks(updated);
        return false;
      }

      const bookmarkId = `sentence-${vid}-${Date.now()}`;
      const initialThumb = YouTubeService.getTimeframeThumbnail(
        vid,
        sentence.start,
        video.durationSeconds
      );

      const bookmark: SentenceBookmark = {
        id: bookmarkId,
        videoId: vid,
        videoTitle: video.title,
        channel: video.channel,
        thumb: initialThumb,
        url: video.url,
        streamUrl: video.streamUrl,
        text: cleanSubtitleText(sentence.text),
        ko: sentence.ko ? cleanSubtitleText(sentence.ko) : undefined,
        start: sentence.start,
        end: sentence.end,
        label: `${formatTime(sentence.start)} - ${formatTime(sentence.end)}`,
        createdAt: new Date().toISOString(),
      };

      const updated = await StorageService.saveSentenceBookmark(bookmark);
      setSentenceBookmarks(updated);

      ThumbnailService.captureExactFrame(vid, sentence.start, video.durationSeconds, video.localUri || video.streamUrl)
        .then((exactThumb) => {
          if (exactThumb && exactThumb !== initialThumb) {
            StorageService.updateSentenceBookmarkThumb(bookmarkId, exactThumb).then(
              setSentenceBookmarks
            );
          }
        })
        .catch(() => {});

      return true;
    },
    [sentenceBookmarks]
  );

  const handleToggleBrowserSentenceBookmark = useCallback(
    async (
      sentence: Sentence,
      browserVideoId: string | null,
      browserTitle?: string,
      durationSeconds: number = 0,
      meta?: { url?: string; streamUrl?: string; thumb?: string; channel?: string }
    ): Promise<boolean> => {
      if (!browserVideoId) return false;
      const clean = cleanSubtitleText(sentence.text);
      const existing = sentenceBookmarks.find(
        (item) =>
          item.videoId === browserVideoId &&
          Math.abs(item.start - sentence.start) < 0.15 &&
          (item.text === sentence.text || item.text === clean || Math.abs(item.end - sentence.end) < 0.15)
      );

      if (existing) {
        const updated = await StorageService.removeSentenceBookmark(existing.id);
        setSentenceBookmarks(updated);
        return false;
      }

      const browserBookmarkId = `sentence-${browserVideoId}-${Date.now()}`;
      const browserInitialThumb =
        meta?.thumb ||
        YouTubeService.getTimeframeThumbnail(
          browserVideoId,
          sentence.start,
          durationSeconds
        );

      const bookmark: SentenceBookmark = {
        id: browserBookmarkId,
        videoId: browserVideoId,
        videoTitle: browserTitle || 'YouTube Video',
        channel: meta?.channel || '',
        thumb: browserInitialThumb,
        url: meta?.url,
        streamUrl: meta?.streamUrl,
        text: cleanSubtitleText(sentence.text),
        ko: sentence.ko ? cleanSubtitleText(sentence.ko) : undefined,
        start: sentence.start,
        end: sentence.end,
        label: `${formatTime(sentence.start)} - ${formatTime(sentence.end)}`,
        createdAt: new Date().toISOString(),
      };

      const updated = await StorageService.saveSentenceBookmark(bookmark);
      setSentenceBookmarks(updated);

      if (browserVideoId && !browserVideoId.startsWith('web-')) {
        ThumbnailService.captureExactFrame(browserVideoId, sentence.start, durationSeconds)
          .then((exactThumb) => {
            if (exactThumb && exactThumb !== browserInitialThumb) {
              StorageService.updateSentenceBookmarkThumb(browserBookmarkId, exactThumb).then(
                setSentenceBookmarks
              );
            }
          })
          .catch(() => {});
      }

      return true;
    },
    [sentenceBookmarks]
  );

  const handleRemoveSentenceBookmark = useCallback((id: string) => {
    StorageService.removeSentenceBookmark(id).then(setSentenceBookmarks).catch(() => {});
  }, []);

  const handleRemoveLoop = useCallback((id: number) => {
    StorageService.removeLoop(id).then(setSavedLoops).catch(() => {});
  }, []);

  const handleRemoveLoops = useCallback((ids: number[]) => {
    StorageService.removeLoops(ids).then(setSavedLoops).catch(() => {});
  }, []);

  const handleClearHistory = useCallback(() => {
    StorageService.clearHistory().then(() => setWatchHistory([])).catch(() => {});
  }, []);

  const handleRemoveHistoryItem = useCallback((youtubeId: string) => {
    StorageService.removeHistoryItem(youtubeId).then(setWatchHistory).catch(() => {});
  }, []);

  const handleRemoveAudiobookItem = useCallback((videoId: string) => {
    StorageService.removeAudiobookHistoryItem(videoId).then(setAudiobookHistory).catch(() => {});
  }, []);

  const handleDeleteExportedFile = useCallback((id: string) => {
    StorageService.removeExportedFile(id).then(setExportedFiles).catch(() => {});
  }, []);

  const handleDeleteExportedFiles = useCallback((ids: string[]) => {
    StorageService.removeExportedFiles(ids).then(setExportedFiles).catch(() => {});
  }, []);

  const handleUpdateExportedFile = useCallback((file: ExportedFileItem) => {
    StorageService.updateExportedFile(file.id, file).then(setExportedFiles).catch(() => {});
  }, []);

  // ── 📁 폴더 관리 핸들러 ──
  const handleCreateFolder = useCallback(async (name: string, parentId: string | null = null) => {
    try {
      const updated = await StorageService.saveFolder(name, parentId);
      setFolders(updated);
      showHud('📁 폴더 생성', `'${name}' 폴더가 생성되었습니다.`);
    } catch (err) {
      console.warn('Failed to create folder:', err);
    }
  }, [showHud]);

  const handleUpdateFolder = useCallback(async (id: string, updates: Partial<FolderItem>) => {
    try {
      const updated = await StorageService.updateFolder(id, updates);
      setFolders(updated);
    } catch (err) {
      console.warn('Failed to update folder:', err);
    }
  }, []);

  const handleDeleteFolder = useCallback(async (id: string) => {
    try {
      const { folders: updatedFolders, files: updatedFiles } = await StorageService.removeFolder(id);
      setFolders(updatedFolders);
      setExportedFiles(updatedFiles);
      showHud('🗑️ 폴더 삭제', '폴더가 삭제되었습니다.');
    } catch (err) {
      console.warn('Failed to delete folder:', err);
    }
  }, [showHud]);

  const handleMoveItemsToFolder = useCallback(
    async (fileIds: string[], folderIds: string[], targetFolderId: string | null) => {
      try {
        const { files: updatedFiles, folders: updatedFolders } = await StorageService.moveItems(
          fileIds,
          folderIds,
          targetFolderId
        );
        setExportedFiles(updatedFiles);
        setFolders(updatedFolders);
        showHud('📦 이동 완료', `${fileIds.length + folderIds.length}개 항목이 이동되었습니다.`);
      } catch (err) {
        console.warn('Failed to move items:', err);
      }
    },
    [showHud]
  );

  const handleImportLocalFiles = useCallback(
    async (newFiles: ExportedFileItem[]) => {
      let latestList: ExportedFileItem[] = exportedFiles;
      for (const f of newFiles) {
        latestList = await StorageService.saveExportedFile(f);
      }
      setExportedFiles(latestList);
      const desc = newFiles.length === 1
        ? `'${newFiles[0].fileName}' 파일이 추가되었습니다.`
        : `${newFiles.length}개 파일이 '파일'에 추가되었습니다.`;
      showHud('📂 파일 추가 완료', desc);
      setStatus({
        text: `📂 ${desc}`,
        level: 'success',
        autoDismissMs: 2500,
      });
    },
    [exportedFiles, setStatus, showHud]
  );

  // ── ⭐️ 즐겨찾기(Favorites) 토글 핸들러 (재생 가능한 미디어 파일 전용) ──
  const handleToggleFavoriteFile = useCallback(
    async (fileId: string): Promise<boolean> => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      const target = exportedFiles.find((f) => f.id === fileId);
      if (!target) return false;

      const isMedia =
        target.format === 'video' ||
        target.format === 'audio' ||
        target.mediaType === 'video' ||
        target.mediaType === 'audio';

      if (!isMedia) {
        showHud('⚠️ 즐겨찾기 불가', '동영상 또는 음원 미디어 파일만 즐겨찾기가 가능합니다.');
        return false;
      }

      const nextFavorite = !target.isFavorite;
      const updated = await StorageService.updateExportedFile(fileId, {
        isFavorite: nextFavorite,
        favoritedAt: nextFavorite ? Date.now() : undefined,
      });
      setExportedFiles(updated);
      showHud(
        nextFavorite ? '⭐️ 즐겨찾기 추가' : '⭐️ 즐겨찾기 해제',
        `'${target.fileName}'`
      );
      return nextFavorite;
    },
    [exportedFiles, showHud]
  );

  // ── 📑 로컬 미디어 플레이리스트 핸들러 ──
  const handleCreatePlaylist = useCallback(
    async (name: string, fileIds: string[] = []): Promise<LocalPlaylist | null> => {
      try {
        const updated = await StorageService.createLocalPlaylist(name, fileIds);
        setLocalPlaylists(updated);
        const created = updated[updated.length - 1];
        showHud('📑 플레이리스트 생성', `'${name}' 플레이리스트가 생성되었습니다.`);
        return created;
      } catch (err) {
        console.warn('Failed to create playlist:', err);
        return null;
      }
    },
    [showHud]
  );

  const handleUpdatePlaylist = useCallback(
    async (id: string, updates: Partial<LocalPlaylist>) => {
      try {
        const updated = await StorageService.updateLocalPlaylist(id, updates);
        setLocalPlaylists(updated);
      } catch (err) {
        console.warn('Failed to update playlist:', err);
      }
    },
    []
  );

  const handleDeletePlaylist = useCallback(
    async (id: string) => {
      try {
        const target = localPlaylists.find((p) => p.id === id);
        const updated = await StorageService.deleteLocalPlaylist(id);
        setLocalPlaylists(updated);
        showHud('🗑️ 플레이리스트 삭제', `'${target?.name || '재생목록'}'이 삭제되었습니다.`);
      } catch (err) {
        console.warn('Failed to delete playlist:', err);
      }
    },
    [localPlaylists, showHud]
  );

  const handleAddFilesToPlaylist = useCallback(
    async (playlistId: string, fileIds: string[]) => {
      try {
        const target = localPlaylists.find((p) => p.id === playlistId);
        const updated = await StorageService.addFilesToLocalPlaylist(playlistId, fileIds);
        setLocalPlaylists(updated);
        showHud(
          '📑 플레이리스트에 담기 완료',
          `'${target?.name || '재생목록'}'에 ${fileIds.length}개 항목이 추가되었습니다.`
        );
      } catch (err) {
        console.warn('Failed to add files to playlist:', err);
      }
    },
    [localPlaylists, showHud]
  );

  const handleRemoveFileFromPlaylist = useCallback(
    async (playlistId: string, fileId: string) => {
      try {
        const updated = await StorageService.removeFileFromLocalPlaylist(playlistId, fileId);
        setLocalPlaylists(updated);
      } catch (err) {
        console.warn('Failed to remove file from playlist:', err);
      }
    },
    []
  );

  const handleReorderPlaylistFiles = useCallback(
    async (playlistId: string, fileIds: string[]) => {
      try {
        const updated = localPlaylists.map((p) =>
          p.id === playlistId ? { ...p, fileIds, updatedAt: Date.now() } : p
        );
        setLocalPlaylists(updated);
        await StorageService.saveLocalPlaylists(updated);
      } catch (err) {
        console.warn('Failed to reorder playlist files:', err);
      }
    },
    [localPlaylists]
  );

  // ────────────────────────────────────────────────────────────────
  // ⭐️ 웹 링크 보관함 핸들러 (Web Links / Channels / Web Playlists)
  // ────────────────────────────────────────────────────────────────

  const handleAddWebLink = useCallback(
    async (_url: string, _customTitle?: string) => {
      return null;
    },
    []
  );

  const handleRecordPlayedVideo = useCallback(
    async (_video: {
      youtubeId?: string;
      url?: string;
      title: string;
      channel?: string;
      thumb?: string;
      duration?: string;
      durationSeconds?: number;
      lastTime?: number;
    }) => {
      return undefined;
    },
    []
  );

  const handleDeleteWebLink = useCallback(
    async (id: string) => {
      try {
        const linkToDelete = webLinksRef.current.find((l) => l.id === id);
        if (linkToDelete?.youtubeId) {
          deletedVideoIdsRef.current.add(linkToDelete.youtubeId);
        }
        const updated = await StorageService.removeWebLink(id);
        setWebLinks(updated);

        // ⭐️ 채널 내 남은 링크가 0개면 해당 채널 폴더도 자동 정리
        const nextChannels = webChannelsRef.current.filter((c) =>
          updated.some((l) => l.folderId === c.id)
        );
        if (nextChannels.length !== webChannelsRef.current.length) {
          setWebChannels(nextChannels);
          await StorageService.saveWebChannels(nextChannels);
        }

        if (linkToDelete?.youtubeId) {
          setWatchHistory((prev) => prev.filter((h) => h.youtubeId !== linkToDelete.youtubeId));
        }
        showHud('🗑️ 시청 기록 삭제 완료');
      } catch (err) {
        console.warn('Failed to delete web link:', err);
      }
    },
    [showHud, setWatchHistory]
  );

  const handleDeleteWebLinks = useCallback(
    async (ids: string[]) => {
      try {
        const linksToDelete = webLinksRef.current.filter((l) => ids.includes(l.id));
        linksToDelete.forEach((l) => {
          if (l.youtubeId) deletedVideoIdsRef.current.add(l.youtubeId);
        });
        const updated = await StorageService.removeWebLinks(ids);
        setWebLinks(updated);

        // ⭐️ 채널 내 남은 링크가 0개면 해당 채널 폴더도 자동 정리
        const nextChannels = webChannelsRef.current.filter((c) =>
          updated.some((l) => l.folderId === c.id)
        );
        if (nextChannels.length !== webChannelsRef.current.length) {
          setWebChannels(nextChannels);
          await StorageService.saveWebChannels(nextChannels);
        }

        const ytIdSet = new Set(linksToDelete.map((l) => l.youtubeId).filter((y): y is string => Boolean(y)));
        if (ytIdSet.size > 0) {
          setWatchHistory((prev) => prev.filter((h) => !ytIdSet.has(h.youtubeId)));
        }
        showHud(`🗑️ 시청 기록 ${ids.length}개 삭제 완료`);
      } catch (err) {
        console.warn('Failed to delete web links:', err);
      }
    },
    [showHud, setWatchHistory]
  );

  const handleUpdateWebLink = useCallback(
    async (link: WebLinkItem) => {
      try {
        const updated = await StorageService.updateWebLink(link.id, link);
        setWebLinks(updated);
      } catch (err) {
        console.warn('Failed to update web link:', err);
      }
    },
    []
  );

  const handleToggleFavoriteWebLink = useCallback(
    async (linkId: string): Promise<boolean> => {
      const target = webLinksRef.current.find((l) => l.id === linkId);
      if (!target) return false;
      const nextFav = !target.isFavorite;
      const updatedItem: WebLinkItem = {
        ...target,
        isFavorite: nextFav,
        favoritedAt: nextFav ? Date.now() : undefined,
      };
      await handleUpdateWebLink(updatedItem);

      showHud(nextFav ? '⭐ 즐겨찾기에 추가됨' : '즐겨찾기 해제');
      return nextFav;
    },
    [handleUpdateWebLink, showHud]
  );

  const handleDeleteWebChannel = useCallback(
    async (channelFolderId: string) => {
      try {
        const channelLinks = webLinksRef.current.filter((l) => l.folderId === channelFolderId);
        channelLinks.forEach((l) => {
          if (l.youtubeId) deletedVideoIdsRef.current.add(l.youtubeId);
        });
        const ytIdSet = new Set(channelLinks.map((l) => l.youtubeId).filter((y): y is string => Boolean(y)));
        const { channels, links } = await StorageService.removeWebChannel(channelFolderId);
        setWebChannels(channels);
        setWebLinks(links);
        if (ytIdSet.size > 0) {
          setWatchHistory((prev) => prev.filter((h) => !ytIdSet.has(h.youtubeId)));
        }
        showHud('🗑️ 채널 및 시청 기록 삭제 완료');
      } catch (err) {
        console.warn('Failed to delete web channel:', err);
      }
    },
    [showHud, setWatchHistory]
  );

  const handleTogglePinWebChannel = useCallback(
    async (channelId: string) => {
      const target = webChannelsRef.current.find((c) => c.id === channelId);
      if (!target) return false;
      const nextPinned = !target.isPinned;
      const updatedChannels = webChannelsRef.current.map((c) =>
        c.id === channelId
          ? { ...c, isPinned: nextPinned, pinnedAt: nextPinned ? Date.now() : undefined }
          : c
      );
      setWebChannels(updatedChannels);
      await StorageService.saveWebChannels(updatedChannels);
      showHud(nextPinned ? '📌 상단에 고정됨' : '고정 해제');
      return nextPinned;
    },
    [showHud]
  );

  return {
    savedLoops,
    setSavedLoops,
    bookmarks,
    setBookmarks,
    bookmarkFolders,
    setBookmarkFolders,
    handleCreateBookmarkFolder,
    handleDeleteBookmarkFolder,
    sentenceBookmarks,
    setSentenceBookmarks,
    watchHistory,
    setWatchHistory,
    audiobookHistory,
    setAudiobookHistory,
    exportedFiles,
    setExportedFiles,
    folders,
    setFolders,
    localPlaylists,
    setLocalPlaylists,
    webLinks,
    setWebLinks,
    webChannels,
    setWebChannels,
    settings,
    setSettings,
    controlMode,
    setControlMode,
    repeatCount,
    setRepeatCount,
    squareCrop,
    setSquareCrop,
    playerDisplayMode,
    setPlayerDisplayMode,
    isSmartShadowing,
    setIsSmartShadowing,
    recentExportCount,
    todayBookmarkCount,
    handleUpdateSettings,
    handleUpdateControlMode,
    handleToggleSquareCrop,
    handleToggleSmartShadowing,
    handleAddBookmark,
    handleRemoveBookmark,
    handleToggleCurrentVideoBookmark,
    handleToggleLikedVideo,
    handleSyncLikedVideos,
    isSentenceBookmarked,
    handleToggleSentenceBookmark,
    handleToggleBrowserSentenceBookmark,
    handleRemoveSentenceBookmark,
    handleRemoveLoop,
    handleRemoveLoops,
    handleClearHistory,
    handleRemoveHistoryItem,
    handleRemoveAudiobookItem,
    handleDeleteExportedFile,
    handleDeleteExportedFiles,
    handleUpdateExportedFile,
    handleCreateFolder,
    handleUpdateFolder,
    handleDeleteFolder,
    handleMoveItemsToFolder,
    handleImportLocalFiles,
    handleToggleFavoriteFile,
    handleCreatePlaylist,
    handleUpdatePlaylist,
    handleDeletePlaylist,
    handleAddFilesToPlaylist,
    handleRemoveFileFromPlaylist,
    handleReorderPlaylistFiles,
    handleAddWebLink,
    handleRecordPlayedVideo,
    handleDeleteWebLink,
    handleDeleteWebLinks,
    handleUpdateWebLink,
    handleToggleFavoriteWebLink,
    handleDeleteWebChannel,
    handleTogglePinWebChannel,
  };
}
