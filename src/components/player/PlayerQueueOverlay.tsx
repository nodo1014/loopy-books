import React, { useMemo } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Headphones, ListMusic, ListPlus, Pause, Play, Trash2, X } from 'lucide-react-native';
import { HIT_SLOP_44, TYPOGRAPHY } from '../../theme/tokens';
import { formatTime } from '../../utils/formatTime';
import { showPlatformConfirm } from '../../utils/platformAlert';
import type { PlayerQueueOverlayProps } from './types';

export const PlayerQueueOverlay = React.memo(function PlayerQueueOverlay({
  visible,
  currentEpisode,
  queue,
  queueIndex,
  isPlaying,
  dockHeight,
  bottomControlsHeight,
  insetsTop,
  insetsBottom,
  colors,
  isDark,
  onClose,
  onPlayQueueItem,
  onRemoveFromQueue,
  onClearQueue,
  onTogglePlayPause,
}: PlayerQueueOverlayProps) {
  // Items queued up next after the currently playing track
  const upNextEpisodes = useMemo(() => {
    if (!queue || queue.length === 0) return [];
    return queue.slice(queueIndex + 1);
  }, [queue, queueIndex]);

  if (!visible) return null;

  const resolvedBottomHeight =
    bottomControlsHeight ?? (dockHeight ?? 130) + 56;
  const hasUpNext = upNextEpisodes.length > 0;

  const handleClearWithConfirm = () => {
    showPlatformConfirm({
      title: '대기열 비우기',
      message: '재생 대기 중인 에피소드를 모두 삭제하시겠습니까?',
      confirmLabel: '비우기',
      destructive: true,
      onConfirm: onClearQueue,
    });
  };

  return (
    <View
      style={[
        styles.overlayContainer,
        {
          top: Math.max(insetsTop, 8) + 46,
          bottom: Math.max(insetsBottom, 6) + resolvedBottomHeight + 8,
          backgroundColor: colors.bgElevated,
          borderColor: colors.borderSubtle,
        },
      ]}
    >
      {/* 1. 최상단 헤더 바 */}
      <View
        style={[
          styles.overlayHeader,
          { borderBottomColor: colors.borderSubtle },
        ]}
      >
        <View style={styles.headerLeft}>
          <ListMusic size={18} color={colors.brandAccent} />
          <Text
            style={[
              TYPOGRAPHY.subhead,
              styles.headerTitle,
              { color: colors.textPrimary },
            ]}
            numberOfLines={1}
          >
            재생 대기열
          </Text>
          {hasUpNext ? (
            <View
              style={[
                styles.countBadge,
                { backgroundColor: colors.bgGrouped },
              ]}
            >
              <Text style={[TYPOGRAPHY.caption, { color: colors.brandAccent, fontWeight: '700' }]}>
                {upNextEpisodes.length}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.headerRight}>
          {hasUpNext ? (
            <Pressable
              onPress={handleClearWithConfirm}
              hitSlop={HIT_SLOP_44}
              style={styles.clearBtn}
              accessibilityLabel="대기열 비우기"
            >
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  { color: colors.textSecondary, fontWeight: '600' },
                ]}
              >
                비우기
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={onClose}
            hitSlop={HIT_SLOP_44}
            style={styles.closeBtn}
            accessibilityLabel="대기열 닫기"
          >
            <X size={18} color={colors.textSecondary} />
          </Pressable>
        </View>
      </View>

      {/* 2. 상단 고정: 지금 재생 중 (Now Playing) */}
      <View style={[styles.pinnedNowPlayingSection, { borderBottomColor: colors.borderSubtle }]}>
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
            지금 재생 중
          </Text>
        </View>

        <Pressable
          onPress={onTogglePlayPause}
          style={({ pressed }) => [
            styles.nowPlayingCard,
            {
              backgroundColor: isDark
                ? 'rgba(255, 107, 0, 0.12)'
                : 'rgba(255, 107, 0, 0.08)',
              borderColor: isDark
                ? 'rgba(255, 107, 0, 0.3)'
                : 'rgba(255, 107, 0, 0.2)',
            },
            pressed && { opacity: 0.8 },
          ]}
          accessibilityLabel={`지금 재생 중: ${currentEpisode.title}. 탭하여 재생 또는 일시정지`}
        >
          {currentEpisode.artworkUrl ? (
            <Image
              source={{ uri: currentEpisode.artworkUrl }}
              style={[
                styles.episodeThumb,
                { backgroundColor: colors.bgGrouped },
              ]}
            />
          ) : (
            <View
              style={[
                styles.episodeThumb,
                styles.placeholderThumb,
                { backgroundColor: colors.bgGrouped },
              ]}
            >
              <Headphones size={18} color={colors.brandAccent} />
            </View>
          )}

          <View style={styles.cardInfo}>
            <Text
              style={[
                styles.cardTitle,
                { color: colors.brandAccent },
              ]}
              numberOfLines={1}
            >
              {currentEpisode.title}
            </Text>
            <Text
              style={[
                styles.cardSubtitle,
                { color: colors.textSecondary },
              ]}
              numberOfLines={1}
            >
              {currentEpisode.channelTitle || '교재 MP3'}
            </Text>
          </View>

          <View
            style={[
              styles.playStatusPill,
              { backgroundColor: colors.brandAccent },
            ]}
          >
            {isPlaying ? (
              <Pause size={12} color="#FFFFFF" />
            ) : (
              <Play size={12} color="#FFFFFF" />
            )}
            <Text style={styles.playStatusText}>
              {isPlaying ? '재생 중' : '일시정지'}
            </Text>
          </View>
        </Pressable>
      </View>

      {/* 3. 다음에 재생 서브 헤더 */}
      <View style={styles.upNextHeaderRow}>
        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
          다음에 재생
        </Text>
        {hasUpNext ? (
          <Text style={[styles.upNextSubhead, { color: colors.textSecondary }]}>
            {upNextEpisodes.length}개 대기 중
          </Text>
        ) : null}
      </View>

      {/* 4. 스크롤 가능한 대기열 리스트 */}
      <FlatList
        data={upNextEpisodes}
        keyExtractor={(item, index) => `${item.id}::${index}`}
        initialNumToRender={12}
        contentContainerStyle={styles.listContent}
        renderItem={({ item, index }) => {
          const actualQueueIndex = queueIndex + 1 + index;
          return (
            <Pressable
              onPress={() => onPlayQueueItem(actualQueueIndex)}
              style={({ pressed }) => [
                styles.queueItemRow,
                { borderBottomColor: colors.borderSubtle },
                pressed && {
                  backgroundColor: isDark
                    ? 'rgba(255, 255, 255, 0.05)'
                    : 'rgba(0, 0, 0, 0.03)',
                },
              ]}
              accessibilityLabel={`${index + 1}번째 대기 에피소드: ${item.title}`}
            >
              <Text
                style={[
                  styles.queueItemIndex,
                  { color: colors.textSecondary },
                ]}
              >
                {index + 1}
              </Text>

              {item.artworkUrl ? (
                <Image
                  source={{ uri: item.artworkUrl }}
                  style={[
                    styles.queueThumb,
                    { backgroundColor: colors.bgGrouped },
                  ]}
                />
              ) : (
                <View
                  style={[
                    styles.queueThumb,
                    styles.placeholderThumb,
                    { backgroundColor: colors.bgGrouped },
                  ]}
                >
                  <Headphones size={14} color={colors.textSecondary} />
                </View>
              )}

              <View style={styles.queueItemInfo}>
                <Text
                  style={[styles.queueItemTitle, { color: colors.textPrimary }]}
                  numberOfLines={2}
                >
                  {item.title}
                </Text>
                <Text
                  style={[styles.queueItemMeta, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {[
                    item.channelTitle,
                    item.durationSec > 0 ? formatTime(item.durationSec) : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>

              <Pressable
                onPress={() => onRemoveFromQueue(item.id)}
                hitSlop={HIT_SLOP_44}
                style={styles.deleteBtn}
                accessibilityLabel="대기열에서 삭제"
              >
                <Trash2 size={16} color={colors.textSecondary} />
              </Pressable>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <View
              style={[
                styles.emptyIconCircle,
                {
                  backgroundColor: isDark
                    ? 'rgba(255, 255, 255, 0.06)'
                    : 'rgba(0, 0, 0, 0.04)',
                },
              ]}
            >
              <ListPlus size={28} color={colors.textSecondary} />
            </View>
            <Text
              style={[
                styles.emptyTitle,
                { color: colors.textPrimary },
              ]}
            >
              대기 중인 에피소드가 없습니다
            </Text>
            <Text
              style={[
                styles.emptyTip,
                { color: colors.textSecondary },
              ]}
            >
              에피소드 메뉴(⋯)에서 &apos;다음에 재생&apos;을 누르면 이곳에 대기열이 추가됩니다.
            </Text>
          </View>
        }
      />
    </View>
  );
});

const styles = StyleSheet.create({
  overlayContainer: {
    position: 'absolute',
    left: 12,
    right: 12,
    borderWidth: 1,
    borderRadius: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 10,
    overflow: 'hidden',
    zIndex: 50,
  },
  overlayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    height: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 8,
  },
  headerTitle: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  countBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  clearBtn: {
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  closeBtn: {
    padding: 4,
  },
  pinnedNowPlayingSection: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sectionHeaderRow: {
    marginBottom: 6,
  },
  upNextHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: -0.2,
    textTransform: 'uppercase',
  },
  upNextSubhead: {
    fontSize: 12,
    fontWeight: '500',
  },
  nowPlayingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 10,
  },
  episodeThumb: {
    width: 42,
    height: 42,
    borderRadius: 8,
  },
  placeholderThumb: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardInfo: {
    flex: 1,
    gap: 2,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  cardSubtitle: {
    fontSize: 12,
    fontWeight: '500',
  },
  playStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 4,
  },
  playStatusText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  listContent: {
    paddingBottom: 16,
  },
  queueItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  queueItemIndex: {
    width: 18,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '600',
  },
  queueThumb: {
    width: 38,
    height: 38,
    borderRadius: 6,
  },
  queueItemInfo: {
    flex: 1,
    gap: 2,
  },
  queueItemTitle: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 18,
    letterSpacing: -0.2,
  },
  queueItemMeta: {
    fontSize: 12,
    fontWeight: '500',
  },
  deleteBtn: {
    padding: 6,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    paddingHorizontal: 24,
    gap: 8,
  },
  emptyIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
    textAlign: 'center',
  },
  emptyTip: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
});
