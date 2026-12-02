import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Headphones, ListMusic, X } from 'lucide-react-native';
import { getDownloads, subscribeDownloadsChange } from '../../db/storage';
import { HIT_SLOP_44, TYPOGRAPHY } from '../../theme/tokens';
import { formatTime } from '../../utils/formatTime';
import type { PlayerEpisodeListOverlayProps } from './types';

export const PlayerEpisodeListOverlay = React.memo(function PlayerEpisodeListOverlay({
  isEpisodeListOpen,
  currentEpisode,
  channelEpisodes,
  channelEpisodesLoading,
  isPlaying,
  dockHeight,
  bottomControlsHeight,
  insetsTop,
  insetsBottom,
  colors,
  isDark,
  onToggleEpisodeList,
  onSelectEpisode,
  onTogglePlayPause,
}: PlayerEpisodeListOverlayProps) {
  const [downloadedIdSet, setDownloadedIdSet] = useState<Set<string>>(
    () => new Set(getDownloads().map((d) => d.episodeId))
  );

  useEffect(() => {
    const sync = () => {
      setDownloadedIdSet(new Set(getDownloads().map((d) => d.episodeId)));
    };
    sync();
    return subscribeDownloadsChange(sync);
  }, [channelEpisodes]);

  if (!isEpisodeListOpen) return null;

  const resolvedBottomHeight =
    bottomControlsHeight ?? (dockHeight ?? 130) + 56;

  return (
    <View
      style={[
        styles.episodeListOverlay,
        {
          top: Math.max(insetsTop, 8) + 46,
          bottom: Math.max(insetsBottom, 6) + resolvedBottomHeight + 8,
          backgroundColor: colors.bgElevated,
          borderColor: colors.borderSubtle,
        },
      ]}
    >
      <View
        style={[
          styles.overlayHeader,
          { borderBottomColor: colors.borderSubtle },
        ]}
      >
        <View style={styles.overlayHeaderLeft}>
          <ListMusic size={18} color={colors.brandAccent} />
          <Text
            style={[
              TYPOGRAPHY.subhead,
              styles.overlayTitle,
              { color: colors.textPrimary },
            ]}
            numberOfLines={1}
          >
            {currentEpisode.channelTitle || '에피소드 목록'}
          </Text>
          {channelEpisodes.length > 0 ? (
            <View
              style={[
                styles.overlayCountBadge,
                { backgroundColor: colors.bgGrouped },
              ]}
            >
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  { color: colors.textSecondary },
                ]}
              >
                {channelEpisodes.length}
              </Text>
            </View>
          ) : null}
        </View>

        <Pressable
          onPress={onToggleEpisodeList}
          hitSlop={HIT_SLOP_44}
          style={styles.overlayCloseBtn}
          accessibilityLabel="목록 닫기"
        >
          <X size={18} color={colors.textSecondary} />
        </Pressable>
      </View>

      {channelEpisodesLoading && channelEpisodes.length === 0 ? (
        <View style={styles.overlayLoading}>
          <ActivityIndicator color={colors.brandAccent} />
          <Text
            style={[
              TYPOGRAPHY.caption,
              { color: colors.textSecondary, marginTop: 8 },
            ]}
          >
            에피소드 불러오는 중...
          </Text>
        </View>
      ) : (
        <FlatList
          data={channelEpisodes}
          keyExtractor={(item) => item.id}
          initialNumToRender={15}
          maxToRenderPerBatch={15}
          windowSize={5}
          contentContainerStyle={styles.overlayListContent}
          renderItem={({ item }) => {
            const isCurrent = item.id === currentEpisode.id;
            const isOffline = downloadedIdSet.has(item.id);
            return (
              <Pressable
                onPress={() => {
                  if (isCurrent) {
                    if (!isPlaying) {
                      onTogglePlayPause();
                    }
                    return;
                  }
                  onSelectEpisode(item);
                }}
                style={[
                  styles.overlayItemRow,
                  {
                    borderBottomColor: colors.borderSubtle,
                    backgroundColor: isCurrent
                      ? isDark
                        ? 'rgba(255, 107, 0, 0.14)'
                        : 'rgba(255, 107, 0, 0.08)'
                      : 'transparent',
                  },
                ]}
              >
                <View style={styles.overlayItemMain}>
                  <View style={styles.overlayItemTopRow}>
                    {isCurrent ? (
                      <View
                        style={[
                          styles.overlayItemBadge,
                          { backgroundColor: colors.brandAccent },
                        ]}
                      >
                        <Headphones size={10} color="#FFFFFF" />
                        <Text style={styles.overlayItemBadgeText}>
                          {isPlaying ? '재생 중' : '선택됨'}
                        </Text>
                      </View>
                    ) : null}
                    <Text
                      style={[
                        styles.overlayItemTitle,
                        {
                          color: isCurrent
                            ? colors.brandAccent
                            : colors.textPrimary,
                          fontWeight: isCurrent ? '700' : '600',
                        },
                      ]}
                      numberOfLines={2}
                    >
                      {item.title}
                    </Text>
                  </View>

                  <View style={styles.overlayItemMetaRow}>
                    <Text
                      style={[
                        styles.overlayItemMetaText,
                        { color: colors.textSecondary },
                      ]}
                    >
                      {[
                        item.publishedAt ? item.publishedAt.slice(0, 10) : '',
                        item.durationSec > 0 ? formatTime(item.durationSec) : '',
                        isOffline ? '오프라인' : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                </View>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  episodeListOverlay: {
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
  overlayHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 8,
  },
  overlayTitle: {
    flex: 1,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  overlayCountBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  overlayCloseBtn: {
    padding: 4,
    marginLeft: 8,
  },
  overlayLoading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  overlayListContent: {
    paddingVertical: 4,
  },
  overlayItemRow: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  overlayItemMain: {
    flex: 1,
    gap: 4,
  },
  overlayItemTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  overlayItemBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    gap: 3,
    marginTop: 2,
  },
  overlayItemBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  overlayItemTitle: {
    flex: 1,
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: -0.3,
  },
  overlayItemMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  overlayItemMetaText: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '500',
    letterSpacing: -0.2,
  },
});
