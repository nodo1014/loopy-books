import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Image,
  Platform,
  StatusBar,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import {
  ExportedFileItem,
  LocalPlaylist,
  FolderItem,
  VideoData,
  PlayerQueueState,
} from '../../types';
import { useTheme } from '../../theme';
import { FolderNameModal } from './FolderNameModal';
import { getStyles } from './LibraryPlaylistsView.styles';
import { LibraryLocalPlaylistGrid } from './LibraryLocalPlaylistGrid';
import {
  LibraryLocalPlaylistDetailModal,
  LocalPlaylistDetailData,
} from './LibraryLocalPlaylistDetailModal';

interface LibraryPlaylistsViewProps {
  exportedFiles: ExportedFileItem[];
  playlists: LocalPlaylist[];
  folders?: FolderItem[];
  currentVideo?: VideoData;
  localQueue?: PlayerQueueState | null;
  onPlayMedia: (file: ExportedFileItem) => void;
  onPlayPlaylistQueue?: (files: ExportedFileItem[], startIndex?: number, playlistName?: string) => void;
  onCreatePlaylist: (name: string) => Promise<LocalPlaylist | null>;
  onUpdatePlaylist: (id: string, updates: Partial<LocalPlaylist>) => Promise<void>;
  onDeletePlaylist: (id: string) => Promise<void>;
  onRemoveFileFromPlaylist: (playlistId: string, fileId: string) => Promise<void>;
  onReorderPlaylistFiles: (playlistId: string, fileIds: string[]) => Promise<void>;
}

function formatDurationSeconds(totalSecs: number): string {
  if (totalSecs <= 0) return '0분';
  const hours = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  if (hours > 0) return `${hours}시간 ${mins}분`;
  return `${mins}분`;
}

export const LibraryPlaylistsView: React.FC<LibraryPlaylistsViewProps> = ({
  exportedFiles,
  playlists,
  folders = [],
  currentVideo,
  localQueue,
  onPlayMedia,
  onPlayPlaylistQueue,
  onCreatePlaylist,
  onUpdatePlaylist,
  onDeletePlaylist,
  onRemoveFileFromPlaylist,
  onReorderPlaylistFiles,
}) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => getStyles(colors, isDark), [colors, isDark]);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  const safeTop = Math.max(
    insets.top,
    Platform.OS === 'ios' ? (isLandscape ? 12 : 50) : (StatusBar.currentHeight || 28)
  );
  const safeBottom = Math.max(insets.bottom, Platform.OS === 'ios' ? 24 : 16);

  // ⭐️ 1. 즐겨찾기(Favorites) 파일 목록 (시스템 스마트 플레이리스트: 재생 가능한 미디어 파일 전용)
  const favoriteFiles = useMemo(() => {
    return exportedFiles.filter(
      (f) =>
        Boolean(f.isFavorite) &&
        (f.format === 'video' || f.format === 'audio' || f.mediaType === 'video' || f.mediaType === 'audio')
    );
  }, [exportedFiles]);

  const favoriteTotalSecs = useMemo(() => {
    return favoriteFiles.reduce((acc, f) => acc + (f.durationSeconds || 0), 0);
  }, [favoriteFiles]);

  // ⭐️ 2. 자동으로 생성되는 현재 로컬 플레이리스트 (현재 재생 중인 파일/폴더 큐, 또는 보관함 전체 미디어 - 항상 표시)
  const currentLocalPlaylist = useMemo(() => {
    const mediaFiles = exportedFiles.filter(
      (f) => f.format === 'video' || f.format === 'audio' || f.mediaType === 'video' || f.mediaType === 'audio'
    );

    const activeLocalId = currentVideo?.isLocalMedia
      ? currentVideo.id || (currentVideo.localUri ? exportedFiles.find((f) => f.fileUri === currentVideo.localUri)?.id : undefined)
      : undefined;

    const currentFile = activeLocalId ? exportedFiles.find((f) => f.id === activeLocalId) : undefined;

    // A. 현재 재생 중인 로컬 큐가 존재하는 경우
    if (localQueue && localQueue.items && localQueue.items.length > 0) {
      const fileMap = new Map<string, ExportedFileItem>(exportedFiles.map((f) => [f.id, f]));
      const uriMap = new Map<string, ExportedFileItem>(
        exportedFiles.filter((f) => Boolean(f.fileUri)).map((f) => [f.fileUri!, f])
      );

      const matched: ExportedFileItem[] = [];
      localQueue.items.forEach((it) => {
        const found = (it.localId ? fileMap.get(it.localId) : undefined) || (it.localUri ? uriMap.get(it.localUri) : undefined);
        if (found) {
          matched.push(found);
        } else if (it.localUri || it.localId) {
          matched.push({
            id: it.localId || `local-${matched.length}`,
            fileName: it.title || '미디어',
            videoTitle: it.title || '미디어',
            sentenceCount: 0,
            format: 'video',
            fileUri: it.localUri || '',
            createdAt: 0,
            duration: it.duration,
            thumb: it.thumb,
          });
        }
      });

      if (matched.length > 0) {
        const totalSecs = matched.reduce((acc, f) => acc + (f.durationSeconds || 0), 0);
        return {
          title: localQueue.name || '현재 로컬 재생목록',
          files: matched,
          totalSecs,
          currentPlayingId: activeLocalId,
        };
      }
    }

    // B. 현재 재생 파일이 소속된 폴더 기반 재생목록
    if (currentFile) {
      const folderId = currentFile.folderId || null;
      const folderFiles = mediaFiles.filter((f) => (f.folderId || null) === folderId);
      const targetFiles = folderFiles.length > 0 ? folderFiles : [currentFile];
      const folderObj = folders.find((f) => f.id === folderId);
      const title = folderObj?.name || (folderId ? '폴더 재생목록' : '보관함 미디어');
      const totalSecs = targetFiles.reduce((acc, f) => acc + (f.durationSeconds || 0), 0);
      return {
        title,
        files: targetFiles,
        totalSecs,
        currentPlayingId: activeLocalId,
      };
    }

    // C. 기본 자동 생성 로컬 플레이리스트: 보관함 전체 미디어 (항상 표시)
    const totalSecs = mediaFiles.reduce((acc, f) => acc + (f.durationSeconds || 0), 0);
    return {
      title: '보관함 전체 미디어',
      files: mediaFiles,
      totalSecs,
      currentPlayingId: undefined,
    };
  }, [exportedFiles, currentVideo, localQueue, folders]);

  const currentLocalThumb = useMemo(() => {
    const files = currentLocalPlaylist.files;
    if (files.length === 0) return undefined;
    if (currentLocalPlaylist.currentPlayingId) {
      const active = files.find((f) => f.id === currentLocalPlaylist.currentPlayingId);
      if (active?.thumb) return active.thumb;
      if (active?.youtubeId) return `https://img.youtube.com/vi/${active.youtubeId}/hqdefault.jpg`;
    }
    const first = files[0];
    return first.thumb || (first.youtubeId ? `https://img.youtube.com/vi/${first.youtubeId}/hqdefault.jpg` : undefined);
  }, [currentLocalPlaylist]);

  // ── 상세 모달 열기 상태 ──
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);

  // ── 플레이리스트 생성 및 이름 수정 모달 상태 ──
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingPlaylist, setEditingPlaylist] = useState<LocalPlaylist | null>(null);

  // 현재 로컬/시스템 상세 모달 대상 계산
  const activeDetail: LocalPlaylistDetailData | null = useMemo(() => {
    if (!selectedPlaylistId) return null;
    if (selectedPlaylistId === 'current-local-playlist') {
      return {
        id: 'current-local-playlist',
        name: `🎵 ${currentLocalPlaylist.title}`,
        isSystem: true,
        files: currentLocalPlaylist.files,
        totalSecs: currentLocalPlaylist.totalSecs,
      };
    }
    if (selectedPlaylistId === 'system-favorites') {
      return {
        id: 'system-favorites',
        name: '⭐️ 즐겨찾기',
        isSystem: true,
        files: favoriteFiles,
        totalSecs: favoriteTotalSecs,
      };
    }
    const found = playlists.find((p) => p.id === selectedPlaylistId);
    if (!found) return null;
    const fileMap = new Map<string, ExportedFileItem>(exportedFiles.map((f) => [f.id, f]));
    const matchedFiles: ExportedFileItem[] = [];
    found.fileIds.forEach((fId) => {
      const f = fileMap.get(fId);
      if (f) matchedFiles.push(f);
    });
    const totalSecs = matchedFiles.reduce((acc, f) => acc + (f.durationSeconds || 0), 0);
    return {
      id: found.id,
      name: found.name,
      isSystem: false,
      files: matchedFiles,
      totalSecs,
    };
  }, [selectedPlaylistId, currentLocalPlaylist, playlists, exportedFiles, favoriteFiles, favoriteTotalSecs]);

  // ── 전체 연속 재생 핸들러 ──
  const handlePlayFiles = (files: ExportedFileItem[], startIndex = 0, name?: string) => {
    if (files.length === 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (onPlayPlaylistQueue) {
      onPlayPlaylistQueue(files, startIndex, name);
    } else {
      onPlayMedia(files[startIndex]);
    }
  };

  // ── 플레이리스트 삭제 핸들러 ──
  const handleDeletePlaylistPrompt = (playlist: LocalPlaylist) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onDeletePlaylist(playlist.id);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentScroll} showsVerticalScrollIndicator={false}>
      {/* ──────────────── 1. 자동으로 생성되는 현재 로컬 플레이리스트 (스마트 재생목록 위, 항상 표시) ──────────────── */}
      <View style={{ marginBottom: 16 }}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleRow}>
            <Text style={styles.sectionTitle}>현재 로컬 재생목록</Text>
            <Text style={styles.sectionCountText}>{currentLocalPlaylist.files.length}개</Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.heroCard}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setSelectedPlaylistId('current-local-playlist');
          }}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={`${currentLocalPlaylist.title}, ${currentLocalPlaylist.files.length}개 항목`}
        >
          <View style={styles.heroLeft}>
            <View style={styles.heroBadge}>
              {currentLocalThumb ? (
                <Image source={{ uri: currentLocalThumb }} style={styles.heroBadgeImage} resizeMode="cover" />
              ) : (
                <Ionicons name="musical-notes" size={22} color={colors.textSecondary} />
              )}
            </View>

            <View style={styles.heroInfo}>
              <Text style={styles.heroTitle} numberOfLines={1}>
                🎵 {currentLocalPlaylist.title}
              </Text>
              <Text style={styles.heroMeta} numberOfLines={1}>
                {currentLocalPlaylist.files.length === 0
                  ? '보관함에 미디어 파일이 없습니다'
                  : `${currentLocalPlaylist.files.length}개 미디어 • ${formatDurationSeconds(currentLocalPlaylist.totalSecs)}`}
              </Text>
            </View>
          </View>

          <View style={styles.heroActions}>
            <TouchableOpacity
              style={[styles.heroPlayBtn, currentLocalPlaylist.files.length === 0 && styles.heroBtnDisabled]}
              disabled={currentLocalPlaylist.files.length === 0}
              onPress={(e) => {
                e.stopPropagation();
                handlePlayFiles(currentLocalPlaylist.files, 0, currentLocalPlaylist.title);
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={`${currentLocalPlaylist.title} 전체 재생`}
            >
              <Ionicons name="play" size={15} color={isDark ? '#f4f4f5' : '#18181b'} />
              <Text style={styles.heroPlayBtnText}>전체 재생</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </View>

      {/* ──────────────── 2. 스마트 재생목록 (⭐️ 즐겨찾기 카드) ──────────────── */}
      <View style={[styles.sectionHeader, { marginTop: 6 }]}>
        <Text style={styles.sectionTitle}>스마트 재생목록</Text>
      </View>

      <TouchableOpacity
        style={styles.heroCard}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          setSelectedPlaylistId('system-favorites');
        }}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={`즐겨찾기, ${favoriteFiles.length}개 항목`}
      >
        <View style={styles.heroLeft}>
          <View style={styles.heroBadge}>
            <Ionicons name="star" size={22} color={isDark ? '#fbbf24' : '#d97706'} />
          </View>
          <View style={styles.heroInfo}>
            <Text style={styles.heroTitle}>⭐️ 즐겨찾기</Text>
            <Text style={styles.heroMeta} numberOfLines={1}>
              {favoriteFiles.length}개 항목 • {formatDurationSeconds(favoriteTotalSecs)}
            </Text>
          </View>
        </View>

        <View style={styles.heroActions}>
          <TouchableOpacity
            style={[styles.heroPlayBtn, favoriteFiles.length === 0 && styles.heroBtnDisabled]}
            disabled={favoriteFiles.length === 0}
            onPress={(e) => {
              e.stopPropagation();
              handlePlayFiles(favoriteFiles, 0, '⭐️ 즐겨찾기');
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="즐겨찾기 전체 재생"
          >
            <Ionicons name="play" size={15} color={isDark ? '#f4f4f5' : '#18181b'} />
            <Text style={styles.heroPlayBtnText}>전체 재생</Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>

      {/* ──────────────── 4. 내 로컬 플레이리스트 섹션 ──────────────── */}
      <View style={[styles.sectionHeader, { marginTop: 24 }]}>
        <View style={styles.sectionTitleRow}>
          <Text style={styles.sectionTitle}>내 플레이리스트</Text>
          <Text style={styles.sectionCountText}>{playlists.length}개</Text>
        </View>

        <TouchableOpacity
          style={styles.createPlaylistBtn}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setIsCreateModalOpen(true);
          }}
          hitSlop={{ top: 6, bottom: 6, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel="새 재생목록 생성"
        >
          <Ionicons name="add" size={16} color={colors.textSecondary} style={{ marginRight: 3 }} />
          <Text style={styles.createPlaylistBtnText}>새 재생목록</Text>
        </TouchableOpacity>
      </View>

      <LibraryLocalPlaylistGrid
        playlists={playlists}
        exportedFiles={exportedFiles}
        onSelectPlaylist={(id) => setSelectedPlaylistId(id)}
        onPlayPlaylist={(files, name) => handlePlayFiles(files, 0, name)}
        onEditPlaylist={(playlist) => setEditingPlaylist(playlist)}
        onDeletePlaylist={(playlist) => handleDeletePlaylistPrompt(playlist)}
        onCreatePlaylist={() => setIsCreateModalOpen(true)}
      />

      {/* ──────────────── 4. 로컬 플레이리스트 상세 모달 (현재 로컬 플레이리스트 & 즐겨찾기 & 커스텀 플레이리스트 공용) ──────────────── */}
      <LibraryLocalPlaylistDetailModal
        activeDetail={activeDetail}
        safeTop={safeTop}
        safeBottom={safeBottom}
        onClose={() => setSelectedPlaylistId(null)}
        onPlayFiles={handlePlayFiles}
        onRemoveFileFromPlaylist={onRemoveFileFromPlaylist}
        onReorderPlaylistFiles={onReorderPlaylistFiles}
      />

      {/* ── 플레이리스트 생성 모달 ── */}
      <FolderNameModal
        visible={isCreateModalOpen}
        title="새 플레이리스트"
        initialName=""
        isEditing={false}
        onClose={() => setIsCreateModalOpen(false)}
        onSubmit={async (name: string) => {
          setIsCreateModalOpen(false);
          await onCreatePlaylist(name);
        }}
      />

      {/* ── 플레이리스트 이름 수정 모달 ── */}
      <FolderNameModal
        visible={editingPlaylist !== null}
        title="플레이리스트 이름 변경"
        initialName={editingPlaylist?.name || ''}
        isEditing={true}
        onClose={() => setEditingPlaylist(null)}
        onSubmit={async (name: string) => {
          if (editingPlaylist) {
            await onUpdatePlaylist(editingPlaylist.id, { name });
            setEditingPlaylist(null);
          }
        }}
      />
    </ScrollView>
  );
};
