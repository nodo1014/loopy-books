import React from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CheckCircle2,
  ChevronRight,
  Circle,
  Download,
  Folder,
  Trash2,
} from 'lucide-react-native';
import { RetryImage } from '../../../components/RetryImage';
import { useTheme } from '../../../context/ThemeContext';
import { FONTS, HIT_SLOP_44, TYPOGRAPHY } from '../../../theme/tokens';
import type { ChannelDownloadGroup } from '../../bookmarks/components/ChannelDownloadFolder';

interface ChannelDownloadRowProps {
  group: ChannelDownloadGroup;
  selectMode: boolean;
  isSelected: boolean;
  onPress: () => void;
  onDeleteChannel: (channelTitle: string) => void;
  onRequestDeleteChannel?: (group: ChannelDownloadGroup) => void;
}

/**
 * Top-level channel row for hierarchical drill-down navigation in LibraryDownloadsScreen.
 */
export function ChannelDownloadRow({
  group,
  selectMode,
  isSelected,
  onPress,
  onDeleteChannel,
  onRequestDeleteChannel,
}: ChannelDownloadRowProps) {
  const { colors, isDark } = useTheme();

  const totalCount = group.queueItems.length + group.savedItems.length;
  const activeCount = group.queueItems.filter(
    (q) => q.status === 'downloading' || q.status === 'queued'
  ).length;
  const failedCount = group.queueItems.filter(
    (q) => q.status === 'failed'
  ).length;

  const handleDeleteFolder = () => {
    if (onRequestDeleteChannel) {
      onRequestDeleteChannel(group);
      return;
    }

    const folderLabel = group.channelTitle || '선택한 폴더';
    const message =
      totalCount > 0
        ? `"${folderLabel}"의 모든 다운로드 파일 및 대기열을 삭제하시겠습니까?\n(총 ${totalCount}개)`
        : `"${folderLabel}" 빈 폴더를 삭제하시겠습니까?`;

    if (Platform.OS === 'web') {
      const confirmed =
        typeof window !== 'undefined' && typeof window.confirm === 'function'
          ? window.confirm(message)
          : true;
      if (confirmed) {
        onDeleteChannel(group.channelTitle);
      }
      return;
    }

    Alert.alert('폴더 삭제', message, [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: () => onDeleteChannel(group.channelTitle),
      },
    ]);
  };

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.rowCard,
        {
          backgroundColor: isSelected
            ? isDark
              ? '#1E293B'
              : '#F1F5F9'
            : colors.bgElevated,
          borderColor: isSelected ? colors.brandAccent : colors.borderSubtle,
        },
        pressed && { opacity: 0.85 },
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${group.channelTitle || '기타 팟캐스트'} ${totalCount}개`}
    >
      <View style={styles.left}>
        {selectMode ? (
          <View style={styles.selectBox}>
            {isSelected ? (
              <CheckCircle2
                size={22}
                color={colors.brandAccent}
                fill={colors.brandAccent}
              />
            ) : (
              <Circle size={22} color={colors.textSecondary} />
            )}
          </View>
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

        <View style={styles.meta}>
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

            {failedCount > 0 ? (
              <View
                style={[
                  styles.activeBadge,
                  { backgroundColor: '#EF4444' },
                ]}
              >
                <Text style={styles.activeBadgeText}>
                  실패 {failedCount}개
                </Text>
              </View>
            ) : null}

            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
              {group.savedItems.length === 0 && group.queueItems.length === 0
                ? '빈 폴더'
                : `${group.savedItems.length > 0 ? `저장됨 ${group.savedItems.length}화` : ''}${group.savedItems.length > 0 && group.queueItems.length > 0 ? ' · ' : ''}${group.queueItems.length > 0 ? `대기열 ${group.queueItems.length}화` : ''}`}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.right}>
        {!selectMode ? (
          <Pressable
            onPress={(e) => {
              e.stopPropagation?.();
              handleDeleteFolder();
            }}
            hitSlop={HIT_SLOP_44}
            style={styles.trashBtn}
            accessibilityLabel={`${group.channelTitle} 삭제`}
          >
            <Trash2 size={16} color={colors.textSecondary} />
          </Pressable>
        ) : null}

        <Text
          style={[
            TYPOGRAPHY.footnote,
            { color: colors.textSecondary, marginLeft: 8, marginRight: 4 },
          ]}
        >
          {totalCount}개
        </Text>
        <ChevronRight size={18} color={colors.textSecondary} opacity={0.7} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 10,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  selectBox: {
    marginRight: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  artwork: {
    width: 64,
    height: 64,
    borderRadius: 12,
  },
  fallbackIcon: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: {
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
    fontSize: 11.5,
    fontWeight: '700',
    fontFamily: FONTS.bold,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  trashBtn: {
    padding: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
