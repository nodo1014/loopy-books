import React, { useMemo, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Download,
  Folder,
  Trash2,
} from 'lucide-react-native';
import { RetryImage } from '../../../components/RetryImage';
import { useTheme } from '../../../context/ThemeContext';
import { DownloadedEpisode } from '../../../db/storage';
import { DownloadQueueItem } from '../../../services/downloadService';
import { FONTS, HIT_SLOP_44, TYPOGRAPHY } from '../../../theme/tokens';
import { formatApplePodcastDate } from '../../library/utils/libraryDates';
import { SwipeableLibraryRow } from './SwipeableLibraryRow';

export interface ChannelDownloadGroup {
  channelTitle: string;
  artworkUrl?: string;
  queueItems: DownloadQueueItem[];
  savedItems: DownloadedEpisode[];
}

interface ChannelDownloadFolderProps {
  group: ChannelDownloadGroup;
  defaultExpanded?: boolean;
  selectMode: boolean;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onToggleSelectChannel?: (group: ChannelDownloadGroup) => void;
  onDeleteChannel?: (channelTitle: string) => void;
  onPlayEpisode: (episode: DownloadedEpisode) => void;
  onDeleteSavedEpisode: (episode: DownloadedEpisode) => void;
  onCancelQueueItem: (episodeId: string) => void;
  onRetryQueueItem: (episodeId: string) => void;
  onPauseQueue: () => void;
  onResumeQueue: () => void;
}

export function ChannelDownloadFolder({
  group,
  defaultExpanded = false,
  selectMode,
  selectedIds,
  onToggleSelect,
  onToggleSelectChannel,
  onDeleteChannel,
  onPlayEpisode,
  onDeleteSavedEpisode,
  onCancelQueueItem,
  onRetryQueueItem,
  onPauseQueue,
  onResumeQueue,
}: ChannelDownloadFolderProps) {
  const { colors } = useTheme();
  // If there are actively downloading, paused, or failed items, keep expanded by default
  const hasActiveDownloads = group.queueItems.some(
    (q) => q.status === 'downloading' || q.status === 'paused' || q.status === 'failed'
  );
  const [isExpanded, setIsExpanded] = useState(
    defaultExpanded || hasActiveDownloads
  );

  const totalCount = group.queueItems.length + group.savedItems.length;
  const activeCount = group.queueItems.filter(
    (q) => q.status === 'downloading' || q.status === 'queued'
  ).length;

  const groupIds = useMemo(
    () => [
      ...group.queueItems.map((q) => q.episode.id),
      ...group.savedItems.map((s) => s.episodeId),
    ],
    [group]
  );
  const isChannelAllSelected =
    groupIds.length > 0 && groupIds.every((id) => selectedIds.has(id));

  const handleDeleteFolder = () => {
    const label = group.channelTitle || '선택한 쇼';
    const message = `"${label}"의 모든 다운로드 파일 및 대기열을 삭제하시겠습니까?\n(총 ${totalCount}개)`;

    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(message)) {
        onDeleteChannel?.(group.channelTitle);
      }
      return;
    }

    Alert.alert('쇼 다운로드 전체 삭제', message, [
      { text: '취소', style: 'cancel' },
      {
        text: '전체 삭제',
        style: 'destructive',
        onPress: () => onDeleteChannel?.(group.channelTitle),
      },
    ]);
  };

  return (
    <View
      style={[
        styles.folderCard,
        {
          backgroundColor: colors.bgElevated,
          borderColor: colors.borderSubtle,
        },
      ]}
    >
      {/* Folder Header */}
      <Pressable
        onPress={() => setIsExpanded((prev) => !prev)}
        style={[
          styles.folderHeader,
          isExpanded && {
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: colors.borderSubtle,
          },
        ]}
      >
        <View style={styles.headerLeft}>
          {selectMode ? (
            <Pressable
              onPress={(e) => {
                e.stopPropagation?.();
                onToggleSelectChannel?.(group);
              }}
              hitSlop={HIT_SLOP_44}
              style={styles.folderSelectBtn}
              accessibilityLabel={
                isChannelAllSelected
                  ? `${group.channelTitle} 전체 선택 해제`
                  : `${group.channelTitle} 전체 선택`
              }
            >
              {isChannelAllSelected ? (
                <CheckCircle2
                  size={22}
                  color={colors.brandAccent}
                  fill={colors.brandAccent}
                />
              ) : (
                <Circle size={22} color={colors.textSecondary} />
              )}
            </Pressable>
          ) : null}

          {group.artworkUrl ? (
            <RetryImage
              uri={group.artworkUrl}
              style={[styles.artwork, { backgroundColor: colors.bgGrouped }]}
            />
          ) : (
            <View
              style={[
                styles.artwork,
                styles.fallbackIcon,
                { backgroundColor: colors.bgGrouped },
              ]}
            >
              <Folder size={22} color={colors.brandAccent} />
            </View>
          )}

          <View style={styles.headerMeta}>
            <Text
              style={[
                TYPOGRAPHY.subhead,
                styles.channelTitle,
                { color: colors.textPrimary },
              ]}
              numberOfLines={1}
            >
              {group.channelTitle || '기타 팟캐스트'}
            </Text>

            <View style={styles.badgeRow}>
              {activeCount > 0 ? (
                <View
                  style={[
                    styles.activeBadge,
                    { backgroundColor: colors.brandAccent },
                  ]}
                >
                  <Download size={10} color="#FFFFFF" />
                  <Text style={styles.activeBadgeText}>
                    다운로드 중 {activeCount}개
                  </Text>
                </View>
              ) : null}

              <Text
                style={[
                  TYPOGRAPHY.caption,
                  { color: colors.textSecondary },
                ]}
              >
                {group.savedItems.length > 0
                  ? `저장됨 ${group.savedItems.length}화`
                  : ''}
                {group.savedItems.length > 0 && group.queueItems.length > 0
                  ? ' · '
                  : ''}
                {group.queueItems.length > 0
                  ? `대기열 ${group.queueItems.length}화`
                  : ''}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.headerRight}>
          {!selectMode && totalCount > 0 ? (
            <Pressable
              onPress={(e) => {
                e.stopPropagation?.();
                handleDeleteFolder();
              }}
              hitSlop={HIT_SLOP_44}
              style={styles.trashBtn}
              accessibilityLabel={`${group.channelTitle} 전체 삭제`}
            >
              <Trash2 size={16} color={colors.textSecondary} />
            </Pressable>
          ) : null}

          <Text
            style={[
              TYPOGRAPHY.caption,
              { color: colors.textSecondary, marginRight: 4, marginLeft: 8 },
            ]}
          >
            {totalCount}개
          </Text>
          {isExpanded ? (
            <ChevronDown size={18} color={colors.textSecondary} />
          ) : (
            <ChevronRight size={18} color={colors.textSecondary} />
          )}
        </View>
      </Pressable>

      {/* Expanded Episodes List */}
      {isExpanded ? (
        <View style={styles.episodesList}>
          {/* 1. Queue Items (downloading, queued, paused, failed) */}
          {group.queueItems.map((qItem) => {
            const ep = qItem.episode;
            const isSelected = selectedIds.has(ep.id);

            return (
              <SwipeableLibraryRow
                key={`q_${ep.id}`}
                id={ep.id}
                title={ep.title ?? ''}
                channelTitle={ep.channelTitle ?? ''}
                artworkUrl={ep.artworkUrl}
                durationSec={ep.durationSec}
                downloadState={{
                  status: qItem.status,
                  progress: qItem.progress,
                  bytesWritten: qItem.bytesWritten,
                  totalBytes: qItem.totalBytes,
                  speedBps: qItem.speedBps,
                  error: qItem.error,
                }}
                selectMode={selectMode}
                isSelected={isSelected}
                onPress={() => {
                  if (selectMode) {
                    onToggleSelect(ep.id);
                  } else if (qItem.status === 'failed') {
                    onRetryQueueItem(ep.id);
                  } else if (qItem.status === 'downloading') {
                    onPauseQueue();
                  } else if (qItem.status === 'paused') {
                    onResumeQueue();
                  }
                }}
                onDelete={() => {
                  onCancelQueueItem(ep.id);
                }}
              />
            );
          })}

          {/* 2. Completed Saved Items */}
          {group.savedItems.map((saved) => {
            const isSelected = selectedIds.has(saved.episodeId);
            const dateLabel = formatApplePodcastDate(saved.publishedAt);
            const badgeParts = [
              dateLabel,
              saved.archivedFromFeed ? '피드 종료' : '',
            ].filter(Boolean);

            return (
              <SwipeableLibraryRow
                key={`s_${saved.episodeId}`}
                id={saved.episodeId}
                title={saved.title ?? ''}
                channelTitle={saved.channelTitle ?? ''}
                artworkUrl={saved.artworkUrl}
                durationSec={saved.durationSec}
                badgeText={badgeParts.length > 0 ? badgeParts.join(' · ') : undefined}
                selectMode={selectMode}
                isSelected={isSelected}
                onPress={() => {
                  if (selectMode) {
                    onToggleSelect(saved.episodeId);
                  } else {
                    onPlayEpisode(saved);
                  }
                }}
                onDelete={() => {
                  onDeleteSavedEpisode(saved);
                }}
              />
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  folderCard: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 12,
    overflow: 'hidden',
  },
  folderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  folderSelectBtn: {
    marginRight: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  trashBtn: {
    padding: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  artwork: {
    width: 44,
    height: 44,
    borderRadius: 8,
  },
  fallbackIcon: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerMeta: {
    flex: 1,
    marginLeft: 12,
    justifyContent: 'center',
  },
  channelTitle: {
    fontWeight: '700',
    fontSize: 16,
    lineHeight: 21,
    fontFamily: FONTS.bold,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 6,
  },
  activeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    gap: 3,
  },
  activeBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    fontFamily: FONTS.bold,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  episodesList: {
    paddingLeft: 4,
  },
});
