import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { BookEpisode, StudyProgressRecord } from '../../types/feed';
import { formatEpisodeMinutes, useBooksPalette } from './booksTheme';

export interface EpisodeRowProps {
  episode: BookEpisode;
  progress?: StudyProgressRecord;
  isActive?: boolean;
  isPlaying?: boolean;
  onPressPlay: (episode: BookEpisode) => void;
  onPressPdf?: (episode: BookEpisode) => void;
  isDownloaded?: boolean;
  isDownloading?: boolean;
  hasOfflineSubtitle?: boolean;
  onPressDownload?: (episode: BookEpisode) => void;
  isBookmarked?: boolean;
  onPressBookmark?: (episode: BookEpisode) => void;
  showSeparator?: boolean;
}

export const EpisodeRow: React.FC<EpisodeRowProps> = React.memo(({
  episode,
  progress,
  isActive = false,
  isPlaying = false,
  onPressPlay,
  onPressPdf,
  isDownloaded = false,
  isDownloading = false,
  hasOfflineSubtitle = false,
  onPressDownload,
  isBookmarked = false,
  onPressBookmark,
  showSeparator = true,
}) => {
  const p = useBooksPalette();

  const durationText = formatEpisodeMinutes(episode.durationSeconds);
  const completed = Boolean(progress?.completed);
  const playCount = progress?.playCount ?? 0;

  const metaParts: string[] = [durationText];
  if (episode.subtitleUri) {
    metaParts.push('로컬 자막');
  } else if (hasOfflineSubtitle && episode.sourceType !== 'youtube') {
    metaParts.push('오프라인 자막');
  }
  if (isDownloaded && episode.sourceType !== 'youtube') {
    metaParts.push('오프라인 저장됨');
  }
  if (isBookmarked) {
    metaParts.push('북마크됨');
  }
  if (completed && playCount > 1) {
    metaParts.push(`${playCount}회독`);
  } else if (completed) {
    metaParts.push('완료');
  }

  const ratio =
    progress && progress.durationSec > 0 && !completed
      ? Math.min(1, Math.max(0, progress.lastPositionSec / progress.durationSec))
      : 0;

  return (
    <View>
      <Pressable
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          onPressPlay(episode);
        }}
        style={({ pressed }) => [
          styles.row,
          { opacity: pressed ? 0.72 : 1 },
        ]}
        accessibilityRole="button"
        accessibilityLabel={`${episode.title}, ${metaParts.join(' · ')}`}
      >
        <View style={styles.textCol}>
          <Text
            style={[
              styles.title,
              { color: isActive ? p.accent : p.textPrimary },
            ]}
            numberOfLines={2}
          >
            {episode.title}
          </Text>

          <View style={styles.metaRow}>
            {completed && (
              <Ionicons
                name="checkmark-circle"
                size={15}
                color={p.mint}
                style={styles.completedIcon}
              />
            )}
            {isBookmarked && !completed && (
              <Ionicons
                name="bookmark"
                size={13}
                color={p.amber}
                style={styles.completedIcon}
              />
            )}
            {isDownloaded && episode.sourceType !== 'youtube' && !completed && !isBookmarked && (
              <Ionicons
                name="cloud-done-outline"
                size={14}
                color={p.blue}
                style={styles.completedIcon}
              />
            )}
            <Text style={[styles.metaText, { color: p.textSecondary }]} numberOfLines={1}>
              {metaParts.join(' · ')}
            </Text>
          </View>

          {ratio > 0 && (
            <View style={[styles.progressTrack, { backgroundColor: p.bgSearch }]}>
              <View
                style={[
                  styles.progressFill,
                  { backgroundColor: p.accent, width: `${Math.round(ratio * 100)}%` },
                ]}
              />
            </View>
          )}
        </View>

        <View style={styles.actionsCol}>
          {Boolean(episode.pdf && onPressPdf) && (
            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                onPressPdf?.(episode);
              }}
              style={[
                styles.pdfBtn,
                { backgroundColor: p.bgSearch },
              ]}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`${episode.title} PDF 열기`}
            >
              <Ionicons name="document-text-outline" size={16} color={p.textPrimary} />
              <Text style={[styles.pdfBtnText, { color: p.textPrimary }]}>PDF</Text>
            </Pressable>
          )}

          {Boolean(onPressBookmark) && (
            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                onPressBookmark?.(episode);
              }}
              style={styles.iconActionBtn}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={isBookmarked ? '북마크 해제' : '에피소드 북마크'}
              accessibilityState={{ selected: isBookmarked }}
            >
              <Ionicons
                name={isBookmarked ? 'bookmark' : 'bookmark-outline'}
                size={20}
                color={isBookmarked ? p.amber : p.textSecondary}
              />
            </Pressable>
          )}

          {Boolean(onPressDownload) && (
            <Pressable
              onPress={() => {
                if (isDownloading) return;
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                onPressDownload?.(episode);
              }}
              style={styles.iconActionBtn}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={
                isDownloading
                  ? '다운로드 중'
                  : isDownloaded
                  ? '오프라인 다운로드 삭제'
                  : '오프라인 다운로드'
              }
            >
              {isDownloading ? (
                <ActivityIndicator size="small" color={p.accent} />
              ) : (
                <Ionicons
                  name={isDownloaded ? 'checkmark-circle' : 'cloud-download-outline'}
                  size={20}
                  color={isDownloaded ? p.mint : p.textSecondary}
                />
              )}
            </Pressable>
          )}

          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              onPressPlay(episode);
            }}
            style={[
              styles.playCircleBtn,
              { backgroundColor: isActive ? p.accent : p.bgSearch },
            ]}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={isActive && isPlaying ? '일시정지' : '재생'}
          >
            <Ionicons
              name={isActive && isPlaying ? 'pause' : 'play'}
              size={18}
              color={isActive ? '#FFFFFF' : p.accent}
            />
          </Pressable>
        </View>
      </Pressable>

      {showSeparator && (
        <View style={[styles.separator, { backgroundColor: p.separator }]} />
      )}
    </View>
  );
});

EpisodeRow.displayName = 'EpisodeRow';

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 20,
    minHeight: 68,
  },
  textCol: {
    flex: 1,
    paddingRight: 12,
  },
  title: {
    fontSize: 17,
    fontWeight: '600',
    lineHeight: 22,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  completedIcon: {
    marginRight: 4,
  },
  metaText: {
    fontSize: 13,
    fontWeight: '400',
  },
  progressTrack: {
    marginTop: 8,
    height: 3,
    borderRadius: 2,
    overflow: 'hidden',
    width: '68%',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
  actionsCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pdfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    height: 32,
    borderRadius: 8,
  },
  pdfBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  iconActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playCircleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 20,
  },
});
