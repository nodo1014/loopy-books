import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { usePlayerBuffering } from '../../context/PlayerContext';
import { RetryImage } from '../RetryImage';
import { decodeHtmlEntities } from '../../utils/cleanHtml';
import type { MiniPlayerMetaProps } from './types';

export const MiniPlayerMeta = React.memo(function MiniPlayerMeta({
  episode,
  studyModeActive,
  segmentRepeatEnabled,
  colors,
}: MiniPlayerMetaProps) {
  const isBuffering = usePlayerBuffering();

  return (
    <>
      {/* 썸네일 커버 */}
      <RetryImage uri={episode.artworkUrl} style={styles.artwork} />

      {/* 팟캐스트 표준 2줄 메타 (1줄: 제목, 2줄: 채널명) */}
      <View style={styles.meta}>
        <View style={styles.titleRow}>
          {studyModeActive ? (
            <View
              style={[
                styles.studyBadge,
                { backgroundColor: colors.accentLoop + '1F' },
              ]}
            >
              <Text
                style={[styles.studyBadgeText, { color: colors.accentLoop }]}
              >
                어학
              </Text>
            </View>
          ) : null}
          <Text
            style={[styles.title, { color: colors.textPrimary }]}
            numberOfLines={1}
          >
            {decodeHtmlEntities(episode.title)}
          </Text>
        </View>

        <View style={styles.subtitleRow}>
          <Text
            style={[styles.channelTitle, { color: colors.textSecondary }]}
            numberOfLines={1}
          >
            {decodeHtmlEntities(episode.channelTitle)}
          </Text>
          {isBuffering ? (
            <View
              style={[
                styles.repeatBadge,
                { backgroundColor: `${colors.brandAccent}1F` },
              ]}
            >
              <Text
                style={[
                  styles.repeatBadgeText,
                  { color: colors.brandAccent },
                ]}
              >
                로딩중
              </Text>
            </View>
          ) : studyModeActive && segmentRepeatEnabled ? (
            <View
              style={[
                styles.repeatBadge,
                { backgroundColor: `${colors.accentLoop}1F` },
              ]}
            >
              <Text
                style={[
                  styles.repeatBadgeText,
                  { color: colors.accentLoop },
                ]}
              >
                반복중
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </>
  );
});

const styles = StyleSheet.create({
  artwork: {
    width: 48,
    height: 48,
    borderRadius: 10,
  },
  meta: {
    flex: 1,
    justifyContent: 'center',
    marginLeft: 12,
    marginRight: 8,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  studyBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  studyBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  title: {
    fontSize: 15.5,
    fontWeight: '600',
    lineHeight: 20,
    flex: 1,
  },
  subtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  channelTitle: {
    fontSize: 13.5,
    fontWeight: '500',
    lineHeight: 18,
    flexShrink: 1,
  },
  repeatBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  repeatBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
});
