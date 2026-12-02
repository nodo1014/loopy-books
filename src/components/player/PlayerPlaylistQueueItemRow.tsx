import React from 'react';
import { View, Text, TouchableOpacity, Image, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { PlayerQueueItem } from '../../types';
import { ThemeTokens } from '../../theme';
import { ACCENT_COLORS } from '../../theme/tokens';

interface Props {
  item: PlayerQueueItem;
  index: number;
  isCurrent: boolean;
  isEditing: boolean;
  isFirst: boolean;
  isLast: boolean;
  trackmarkCount?: number;
  onPlay: (index: number) => void;
  onRemove: (index: number) => void;
  onMove: (index: number, direction: -1 | 1) => void;
  colors: ThemeTokens;
  isDark: boolean;
}

export const PlayerPlaylistQueueItemRow: React.FC<Props> = React.memo(({
  item,
  index,
  isCurrent,
  isEditing,
  isFirst,
  isLast,
  trackmarkCount = 0,
  onPlay,
  onRemove,
  onMove,
  colors,
  isDark,
}) => {
  const thumbUri =
    item.thumb ||
    (item.youtubeId ? `https://i.ytimg.com/vi/${item.youtubeId}/hqdefault.jpg` : undefined);

  return (
    <View
      style={[
        styles.row,
        isCurrent && {
          backgroundColor: isDark ? 'rgba(56, 189, 248, 0.12)' : '#f0f9ff',
          borderRadius: 12,
        },
      ]}
    >
      {/* 메인 터치 영역 (iOS 탭 시 activeOpacity 0.6 피드백) */}
      <TouchableOpacity
        style={styles.rowMain}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          onPlay(index);
        }}
        activeOpacity={0.6}
        accessibilityLabel={`${index + 1}번 ${item.title} 재생`}
      >
        {/* iOS 파일 앱 표준 44×44pt 스퀘어 썸네일 */}
        <View
          style={[
            styles.thumbWrap,
            { backgroundColor: isDark ? '#27272a' : '#e5e7eb' },
          ]}
        >
          {thumbUri ? (
            <Image source={{ uri: thumbUri }} style={styles.thumb} resizeMode="cover" />
          ) : (
            <Ionicons name="musical-notes-outline" size={20} color={colors.textMuted} />
          )}
          {/* 인덱스 또는 재생 중 뱃지 */}
          <View
            style={[
              styles.indexBadge,
              isCurrent && { backgroundColor: ACCENT_COLORS.sky.primary },
            ]}
          >
            {isCurrent ? (
              <Ionicons name="play" size={10} color="#000000" />
            ) : (
              <Text style={styles.indexBadgeText}>{index + 1}</Text>
            )}
          </View>
        </View>

        <View style={styles.rowTextWrap}>
          <Text
            style={[
              styles.rowTitle,
              {
                color: isCurrent
                  ? ACCENT_COLORS.sky.primary
                  : (isDark ? '#f3f4f6' : '#111827'),
                fontWeight: isCurrent ? '700' : '600',
              },
            ]}
            numberOfLines={1}
          >
            {item.title}
          </Text>
          <View style={styles.metaRow}>
            <Text
              style={[
                styles.rowMeta,
                {
                  color: isCurrent
                    ? (isDark ? ACCENT_COLORS.sky.light : '#0284c7')
                    : (isDark ? 'rgba(235, 235, 245, 0.6)' : '#6b7280'),
                },
              ]}
              numberOfLines={1}
            >
              {item.localId
                ? `${item.mediaType === 'audio' ? '오디오' : '비디오'}${
                    item.duration ? ` · ${item.duration}` : ''
                  }`
                : `${item.channelTitle || 'YouTube'}${
                    item.duration ? ` · ${item.duration}` : ''
                  }`}
              {isCurrent ? ' · 재생 중' : ''}
            </Text>
            {!item.localId && (
              <View style={{ marginLeft: 5, justifyContent: 'center' }} accessibilityLabel="스트리밍">
                <Ionicons
                  name="cloud-outline"
                  size={12}
                  color={isDark ? 'rgba(235, 235, 245, 0.45)' : '#9ca3af'}
                />
              </View>
            )}
            {trackmarkCount > 0 && (
              <View
                style={[
                  styles.trackmarkBadge,
                  { backgroundColor: isDark ? 'rgba(239, 68, 68, 0.18)' : 'rgba(239, 68, 68, 0.12)' },
                ]}
              >
                <Ionicons name="bookmark" size={10} color={ACCENT_COLORS.rose.primary} style={{ marginRight: 2 }} />
                <Text style={[styles.trackmarkBadgeText, { color: isDark ? '#f87171' : '#dc2626' }]}>
                  {trackmarkCount}
                </Text>
              </View>
            )}
          </View>
        </View>
      </TouchableOpacity>

      {/* 우측 액션: 편집 모드 시에만 순서 이동 및 개별 삭제 표시, 일반 모드 시에는 휴지통 없이 넓은 뷰 제공 */}
      {isEditing ? (
        <View style={styles.reorderActions}>
          <TouchableOpacity
            style={styles.reorderBtn}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onMove(index, -1);
            }}
            disabled={isFirst}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            activeOpacity={0.6}
            accessibilityLabel="위로 이동"
          >
            <Ionicons
              name="chevron-up"
              size={18}
              color={isFirst ? (isDark ? 'rgba(255, 255, 255, 0.2)' : '#d1d5db') : colors.textPrimary}
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.reorderBtn}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onMove(index, 1);
            }}
            disabled={isLast}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            activeOpacity={0.6}
            accessibilityLabel="아래로 이동"
          >
            <Ionicons
              name="chevron-down"
              size={18}
              color={isLast ? (isDark ? 'rgba(255, 255, 255, 0.2)' : '#d1d5db') : colors.textPrimary}
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.reorderBtn}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onRemove(index);
            }}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            activeOpacity={0.6}
            accessibilityLabel={`${item.title} 큐에서 삭제`}
          >
            <Ionicons name="trash-outline" size={17} color={ACCENT_COLORS.rose.primary} />
          </TouchableOpacity>
        </View>
      ) : isCurrent ? (
        <View style={styles.rightStateWrap}>
          <Ionicons name="stats-chart" size={16} color={ACCENT_COLORS.sky.primary} style={{ marginRight: 6 }} />
        </View>
      ) : null}

      {/* iOS 얇은 헤어라인 구분선 (아이콘 뒤부터 시작) */}
      {!isCurrent && (
        <View
          style={[
            styles.separator,
            { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)' },
          ]}
        />
      )}
    </View>
  );
});

PlayerPlaylistQueueItemRow.displayName = 'PlayerPlaylistQueueItemRow';

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: 8,
    paddingVertical: 6,
    position: 'relative',
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  checkboxBtn: {
    width: 32,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  thumbWrap: {
    width: 44,
    height: 44,
    borderRadius: 8,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumb: {
    width: '100%',
    height: '100%',
  },
  indexBadge: {
    position: 'absolute',
    left: 2,
    top: 2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    backgroundColor: 'rgba(21, 23, 26, 0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  indexBadgeText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  rowTextWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  rowTitle: {
    fontSize: 16,
    lineHeight: 21,
    letterSpacing: -0.3,
  },
  rowMeta: {
    fontSize: 13,
    fontWeight: '400',
    flexShrink: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  trackmarkBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  trackmarkBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  reorderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 4,
  },
  reorderBtn: {
    width: 28,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rightStateWrap: {
    minWidth: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickDeleteBtn: {
    width: 30,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  separator: {
    position: 'absolute',
    left: 64,
    right: 8,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
  },
});
