import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { showPlatformActionSheet, showPlatformAlert } from '../../../utils/platformAlert';
import { Check, Download, Pause, Play, X } from 'lucide-react-native';
import { EpisodeDurationBadge } from '../../../components/EpisodeDurationBadge';
import { RetryImage } from '../../../components/RetryImage';
import { usePlayer, usePlayerBuffering, usePlayerCoarsePosition } from '../../../context/PlayerContext';
import { useTheme } from '../../../context/ThemeContext';
import { PlaybackPosition } from '../../../db/storage';
import { InboxEpisodeItem } from '../../../services/rssParser';
import { HIT_SLOP_44, SPACING, TYPOGRAPHY } from '../../../theme/tokens';
import { formatShortDate } from '../utils/formatShortDate';

interface InboxEpisodeCardProps {
  item: InboxEpisodeItem;
  savedPosition?: PlaybackPosition;
  isDownloaded: boolean;
  isDownloading: boolean;
  onDismiss: () => void;
  onDownload: () => void;
}

export function InboxEpisodeCard({
  item,
  savedPosition,
  isDownloaded,
  isDownloading,
  onDismiss,
  onDownload,
}: InboxEpisodeCardProps) {
  const { colors } = useTheme();
  const {
    currentEpisode,
    isPlaying,
    durationSec,
    playEpisode,
    togglePlayPause,
    setPlayerExpanded,
    addToPlayNext,
  } = usePlayer();
  const positionSec = usePlayerCoarsePosition();

  const isBuffering = usePlayerBuffering();
  const ep = item.episode;
  const isCurrent = currentEpisode?.id === ep.id;
  const isCurrentLoading = isCurrent && isBuffering;
  const livePos = isCurrent ? positionSec : savedPosition?.positionSec ?? 0;
  const liveDur =
    isCurrent && durationSec > 0
      ? durationSec
      : savedPosition && savedPosition.durationSec > 0
        ? savedPosition.durationSec
        : ep.durationSec;
  const ratio = liveDur > 0 ? Math.min(1, Math.max(0, livePos / liveDur)) : 0;
  const dateText = formatShortDate(ep.publishedAt);

  return (
    <Pressable
      onPress={() => {
        if (isCurrent) {
          setPlayerExpanded(true);
          return;
        }
        void playEpisode(
          ep,
          livePos > 3 ? livePos : undefined,
          item.channel
        );
      }}
      onLongPress={() => {
        showPlatformActionSheet({
          title: '에피소드 옵션',
          message: ep.title,
          options: [
            {
              label: '다음에 재생 (대기열 추가)',
              onPress: () => {
                addToPlayNext(ep);
                showPlatformAlert(
                  '대기열 추가됨',
                  `"${ep.title}" 에피소드가 다음에 재생할 목록에 추가되었습니다.`
                );
              },
            },
          ],
        });
      }}
      delayLongPress={350}
      style={[
        styles.resumeCard,
        {
          backgroundColor: colors.bgElevated,
          borderColor: isCurrent
            ? colors.brandAccent
            : colors.borderSubtle,
        },
      ]}
    >
      <View style={styles.inboxArtWrap}>
        <RetryImage
          uri={ep.artworkUrl || item.channel.artworkUrl}
          style={[styles.resumeArt, { backgroundColor: colors.bgGrouped }]}
        />
        {ep.transcriptUrl ? (
          <View
            style={[
              styles.inboxScriptBadge,
              { backgroundColor: colors.accentLoop },
            ]}
          >
            <Text style={styles.inboxScriptText}>자막</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.resumeMeta}>
        <View style={styles.inboxMetaTopRow}>
          {item.isOldestNextUp ? (
            <View
              style={[
                styles.nextUpTag,
                { backgroundColor: `${colors.brandAccent}1A` },
              ]}
            >
              <Text
                style={[
                  styles.nextUpTagText,
                  { color: colors.brandAccent },
                ]}
              >
                처음부터 · 다음 화
              </Text>
            </View>
          ) : null}
          <Text
            style={[
              TYPOGRAPHY.footnote,
              { color: colors.textSecondary, flexShrink: 1 },
            ]}
            numberOfLines={1}
          >
            {[ep.channelTitle, dateText].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <Text
          style={[
            TYPOGRAPHY.headline,
            { color: colors.textPrimary, fontWeight: '600' },
          ]}
          numberOfLines={2}
        >
          {ep.title}
        </Text>
        {liveDur > 0 ? (
          <View style={styles.inboxBadgeRow}>
            <EpisodeDurationBadge
              durationSec={liveDur}
              isCurrent={isCurrent}
              isPlaying={isCurrent && isPlaying}
              size="small"
            />
          </View>
        ) : null}
        {ratio > 0.02 ? (
          <View
            style={[
              styles.progressTrack,
              { backgroundColor: colors.bgGrouped },
            ]}
          >
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.max(4, ratio * 100)}%`,
                  backgroundColor: colors.brandAccent,
                },
              ]}
            />
          </View>
        ) : null}
      </View>

      <View style={styles.inboxActionsCol}>
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            if (isCurrent) {
              void togglePlayPause();
            } else {
              void playEpisode(
                ep,
                livePos > 3 ? livePos : undefined,
                item.channel
              );
            }
          }}
          hitSlop={HIT_SLOP_44}
          style={[styles.playPill, { backgroundColor: colors.brandAccent }]}
          accessibilityLabel={
            isCurrentLoading
              ? '오디오 불러오는 중'
              : isCurrent && isPlaying
              ? '일시정지'
              : '재생'
          }
        >
          {isCurrentLoading ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : isCurrent && isPlaying ? (
            <Pause size={18} color="#FFFFFF" fill="#FFFFFF" />
          ) : (
            <Play size={18} color="#FFFFFF" fill="#FFFFFF" style={{ marginLeft: 2 }} />
          )}
        </Pressable>

        <View style={styles.inboxSubActionsRow}>
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              onDownload();
            }}
            hitSlop={HIT_SLOP_44}
            style={styles.dismissBtn}
            accessibilityLabel="오프라인 저장"
          >
            {isDownloading ? (
              <ActivityIndicator size="small" color={colors.brandAccent} />
            ) : isDownloaded ? (
              <Check size={17} color={colors.accentSuccess} />
            ) : (
              <Download size={17} color={colors.textSecondary} />
            )}
          </Pressable>

          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              onDismiss();
            }}
            hitSlop={HIT_SLOP_44}
            style={styles.dismissBtn}
            accessibilityLabel="인박스에서 치우기"
          >
            <X size={17} color={colors.textSecondary} />
          </Pressable>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  resumeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: SPACING.cardRadius,
    borderWidth: 1,
    gap: 12,
  },
  inboxArtWrap: {
    position: 'relative',
  },
  resumeArt: {
    width: 72,
    height: 72,
    borderRadius: 14,
  },
  inboxScriptBadge: {
    position: 'absolute',
    left: 4,
    top: 4,
    paddingHorizontal: 6,
    height: 20,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inboxScriptText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  resumeMeta: {
    flex: 1,
    gap: 5,
  },
  inboxMetaTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  nextUpTag: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 5,
  },
  nextUpTagText: {
    fontSize: 12,
    fontWeight: '700',
  },
  inboxBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    marginTop: 2,
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
  inboxActionsCol: {
    alignItems: 'center',
    gap: 6,
  },
  playPill: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inboxSubActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dismissBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
