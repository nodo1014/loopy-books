import React, { useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  ScrollView,
  Image,
  StatusBar,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ExportedFileItem } from '../../types';
import { useTheme } from '../../theme';
import { getStyles } from './LibraryPlaylistsView.styles';
import { getEffectiveFileThumbnail } from '../libraryUtils';

export interface LocalPlaylistDetailData {
  id: string;
  name: string;
  isSystem: boolean;
  files: ExportedFileItem[];
  totalSecs: number;
}

interface LibraryLocalPlaylistDetailModalProps {
  activeDetail: LocalPlaylistDetailData | null;
  safeTop: number;
  safeBottom: number;
  onClose: () => void;
  onPlayFiles: (files: ExportedFileItem[], startIndex?: number, playlistName?: string) => void;
  onRemoveFileFromPlaylist?: (playlistId: string, fileId: string) => Promise<void>;
  onReorderPlaylistFiles?: (playlistId: string, fileIds: string[]) => Promise<void>;
}

function formatDurationSeconds(totalSecs: number): string {
  if (totalSecs <= 0) return '0분';
  const hours = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  if (hours > 0) return `${hours}시간 ${mins}분`;
  return `${mins}분`;
}

function getFileDurationText(file: ExportedFileItem): string {
  if (file.duration && file.duration.trim()) return file.duration;
  if (file.durationSeconds && file.durationSeconds > 0) {
    const m = Math.floor(file.durationSeconds / 60);
    const s = String(file.durationSeconds % 60).padStart(2, '0');
    return `${m}:${s}`;
  }
  return '';
}

export const LibraryLocalPlaylistDetailModal: React.FC<LibraryLocalPlaylistDetailModalProps> = ({
  activeDetail,
  safeTop,
  safeBottom,
  onClose,
  onPlayFiles,
  onRemoveFileFromPlaylist,
  onReorderPlaylistFiles,
}) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => getStyles(colors, isDark), [colors, isDark]);

  if (!activeDetail) return null;

  const handlePlayAll = (startIndex = 0) => {
    if (activeDetail.files.length === 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onClose();
    onPlayFiles(activeDetail.files, startIndex, activeDetail.name);
  };

  const handleShufflePlay = () => {
    if (activeDetail.files.length === 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const shuffled = [...activeDetail.files].sort(() => Math.random() - 0.5);
    onClose();
    onPlayFiles(shuffled, 0, `${activeDetail.name} (셔플)`);
  };

  const handleMoveFileOrder = (index: number, direction: -1 | 1) => {
    if (activeDetail.isSystem || !onReorderPlaylistFiles) return;
    const currentFileIds = activeDetail.files.map((f) => f.id);
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= currentFileIds.length) return;

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const updated = [...currentFileIds];
    const [moved] = updated.splice(index, 1);
    updated.splice(targetIndex, 0, moved);
    onReorderPlaylistFiles(activeDetail.id, updated);
  };

  return (
    <Modal visible={activeDetail !== null} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.detailContainer, { paddingTop: safeTop, paddingBottom: safeBottom }]}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

        {/* 모달 헤더 */}
        <View style={styles.detailHeader}>
          <TouchableOpacity
            onPress={onClose}
            style={styles.detailBackBtn}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityLabel="닫기"
          >
            <Ionicons name="chevron-down" size={26} color={colors.textPrimary} />
          </TouchableOpacity>

          <View style={styles.detailHeaderCenter}>
            <Text style={styles.detailHeaderTitle} numberOfLines={1}>
              {activeDetail.name}
            </Text>
            <Text style={styles.detailHeaderSub}>
              {activeDetail.files.length}개 항목 • {formatDurationSeconds(activeDetail.totalSecs)}
            </Text>
          </View>

          <View style={{ width: 32 }} />
        </View>

        {/* 재생 툴바 */}
        <View style={styles.detailActionToolbar}>
          <TouchableOpacity
            style={[styles.detailMainPlayBtn, activeDetail.files.length === 0 && styles.heroBtnDisabled]}
            disabled={activeDetail.files.length === 0}
            onPress={() => handlePlayAll(0)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="전체 재생"
          >
            <Ionicons name="play" size={16} color={isDark ? '#f4f4f5' : '#18181b'} style={{ marginRight: 6 }} />
            <Text style={styles.detailMainPlayText}>전체 재생</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.detailShuffleBtn, activeDetail.files.length === 0 && styles.heroBtnDisabled]}
            disabled={activeDetail.files.length === 0}
            onPress={handleShufflePlay}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="셔플 재생"
          >
            <Ionicons name="shuffle" size={16} color={colors.textSecondary} style={{ marginRight: 6 }} />
            <Text style={styles.detailShuffleText}>셔플</Text>
          </TouchableOpacity>
        </View>

        {/* 곡 목록 */}
        <ScrollView style={styles.detailListScroll} contentContainerStyle={{ paddingBottom: 40 }}>
          {activeDetail.files.length === 0 ? (
            <View style={styles.detailEmptyWrap}>
              <Ionicons name="folder-open-outline" size={44} color={colors.textMuted} style={{ marginBottom: 10 }} />
              <Text style={styles.emptyPlaylistTitle}>목록이 비어 있습니다</Text>
              <Text style={styles.emptyPlaylistDesc}>
                탐색기 탭에서 파일의 [···] 메뉴를 누르고 플레이리스트에 추가해 보세요.
              </Text>
            </View>
          ) : (
            activeDetail.files.map((file, index) => {
              const duration = getFileDurationText(file);
              const thumb = getEffectiveFileThumbnail(file);

              return (
                <View key={`pl-item-${file.id}-${index}`} style={styles.detailItemRow}>
                  {/* 순서 번호 */}
                  <Text style={styles.detailItemIndex}>{index + 1}</Text>

                  {/* 썸네일 */}
                  <TouchableOpacity
                    style={styles.detailItemThumbWrap}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      onClose();
                      onPlayFiles(activeDetail.files, index, activeDetail.name);
                    }}
                  >
                    {thumb ? (
                      <Image source={{ uri: thumb }} style={styles.detailItemThumb} resizeMode="cover" />
                    ) : (
                      <View style={styles.detailItemThumbPlaceholder}>
                        <Ionicons
                          name={file.format === 'audio' || file.mediaType === 'audio' ? 'musical-notes' : 'videocam'}
                          size={16}
                          color={colors.textSecondary}
                        />
                      </View>
                    )}
                  </TouchableOpacity>

                  {/* 곡 정보 */}
                  <TouchableOpacity
                    style={styles.detailItemInfo}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      onClose();
                      onPlayFiles(activeDetail.files, index, activeDetail.name);
                    }}
                  >
                    <Text style={styles.detailItemTitle} numberOfLines={1}>
                      {file.fileName}
                    </Text>
                    {duration ? <Text style={styles.detailItemMeta}>{duration}</Text> : null}
                  </TouchableOpacity>

                  {/* 순서 변경 및 제거 (커스텀 플레이리스트 전용) */}
                  {!activeDetail.isSystem && (
                    <View style={styles.detailItemActions}>
                      {index > 0 && onReorderPlaylistFiles && (
                        <TouchableOpacity
                          style={styles.orderBtn}
                          onPress={() => handleMoveFileOrder(index, -1)}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          accessibilityLabel="위로 이동"
                        >
                          <Ionicons name="chevron-up" size={16} color={colors.textMuted} />
                        </TouchableOpacity>
                      )}
                      {index < activeDetail.files.length - 1 && onReorderPlaylistFiles && (
                        <TouchableOpacity
                          style={styles.orderBtn}
                          onPress={() => handleMoveFileOrder(index, 1)}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          accessibilityLabel="아래로 이동"
                        >
                          <Ionicons name="chevron-down" size={16} color={colors.textMuted} />
                        </TouchableOpacity>
                      )}
                      {onRemoveFileFromPlaylist && (
                        <TouchableOpacity
                          style={styles.removeFileBtn}
                          onPress={() => {
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                            onRemoveFileFromPlaylist(activeDetail.id, file.id);
                          }}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          accessibilityLabel="플레이리스트에서 제거"
                        >
                          <Ionicons name="close-circle-outline" size={18} color={isDark ? '#f87171' : '#dc2626'} />
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                </View>
              );
            })
          )}
        </ScrollView>
      </View>
    </Modal>
  );
};
