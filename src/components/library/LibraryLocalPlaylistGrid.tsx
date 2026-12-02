import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, Image, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ExportedFileItem, LocalPlaylist } from '../../types';
import { useTheme } from '../../theme';
import { getStyles } from './LibraryPlaylistsView.styles';
import { getEffectiveFileThumbnail } from '../libraryUtils';

interface LibraryLocalPlaylistGridProps {
  playlists: LocalPlaylist[];
  exportedFiles: ExportedFileItem[];
  onSelectPlaylist: (id: string) => void;
  onPlayPlaylist: (files: ExportedFileItem[], playlistName: string) => void;
  onEditPlaylist: (playlist: LocalPlaylist) => void;
  onDeletePlaylist: (playlist: LocalPlaylist) => void;
  onCreatePlaylist: () => void;
}

export const LibraryLocalPlaylistGrid: React.FC<LibraryLocalPlaylistGridProps> = ({
  playlists,
  exportedFiles,
  onSelectPlaylist,
  onPlayPlaylist,
  onEditPlaylist,
  onDeletePlaylist,
  onCreatePlaylist,
}) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => getStyles(colors, isDark), [colors, isDark]);

  if (playlists.length === 0) {
    return (
      <View style={styles.emptyPlaylistWrap}>
        <Ionicons name="musical-notes-outline" size={44} color={colors.textMuted} style={{ marginBottom: 10 }} />
        <Text style={styles.emptyPlaylistTitle}>생성된 플레이리스트가 없습니다</Text>
        <Text style={styles.emptyPlaylistDesc}>
          반복 청취할 동영상이나 오디오를 묶어서 플레이리스트를 만들어 보세요.
        </Text>
        <TouchableOpacity
          style={styles.emptyCreateBtn}
          onPress={onCreatePlaylist}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="플레이리스트 만들기"
        >
          <Ionicons name="add" size={16} color={isDark ? '#f4f4f5' : '#18181b'} style={{ marginRight: 6 }} />
          <Text style={styles.emptyCreateBtnText}>플레이리스트 만들기</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.playlistGrid}>
      {playlists.map((playlist) => {
        const firstFile = exportedFiles.find((f) => playlist.fileIds.includes(f.id));
        const thumbUri = getEffectiveFileThumbnail(firstFile);

        const playlistFiles = playlist.fileIds
          .map((id) => exportedFiles.find((f) => f.id === id))
          .filter((f): f is ExportedFileItem => Boolean(f));

        return (
          <TouchableOpacity
            key={playlist.id}
            style={styles.playlistCard}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onSelectPlaylist(playlist.id);
            }}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={`${playlist.name}, ${playlist.fileIds.length}개 미디어`}
          >
            {/* 썸네일 커버 */}
            <View style={styles.playlistCoverSlot}>
              {thumbUri ? (
                <Image source={{ uri: thumbUri }} style={styles.playlistCoverImage} resizeMode="cover" />
              ) : (
                <View style={styles.playlistCoverPlaceholder}>
                  <Ionicons name="list" size={22} color={colors.textSecondary} />
                </View>
              )}
              <View style={styles.playlistItemCountBadge}>
                <Text style={styles.playlistItemCountText}>{playlist.fileIds.length}</Text>
              </View>
            </View>

            {/* 정보 */}
            <View style={styles.playlistCardInfo}>
              <Text style={styles.playlistCardTitle} numberOfLines={1}>
                {playlist.name}
              </Text>
              <Text style={styles.playlistCardSub} numberOfLines={1}>
                {playlist.fileIds.length}개 미디어
              </Text>
            </View>

            {/* 즉시 재생 버튼 */}
            <TouchableOpacity
              style={[styles.playlistCardPlayBtn, playlistFiles.length === 0 && { opacity: 0.3 }]}
              disabled={playlistFiles.length === 0}
              onPress={(e) => {
                e.stopPropagation();
                onPlayPlaylist(playlistFiles, playlist.name);
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={`${playlist.name} 즉시 재생`}
            >
              <Ionicons name="play-circle-outline" size={26} color={colors.textPrimary} />
            </TouchableOpacity>

            {/* 액션 메뉴 */}
            <TouchableOpacity
              style={styles.playlistCardMoreBtn}
              onPress={(e) => {
                e.stopPropagation();
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                Alert.alert(playlist.name, '플레이리스트 옵션', [
                  {
                    text: '이름 변경',
                    onPress: () => onEditPlaylist(playlist),
                  },
                  {
                    text: '삭제',
                    style: 'destructive',
                    onPress: () => onDeletePlaylist(playlist),
                  },
                  { text: '취소', style: 'cancel' },
                ]);
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="플레이리스트 추가 옵션"
            >
              <Ionicons name="ellipsis-vertical" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};
