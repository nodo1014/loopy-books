import React from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ChevronRight, Pause, Play, Sparkles } from 'lucide-react-native';
import { useTheme } from '../../../context/ThemeContext';
import { RADIUS, SPACING } from '../../../theme/tokens';
import { PodcastChannel } from '../../../types/podcast';

interface HomeHeroBannerProps {
  channel: PodcastChannel;
  onOpenChannel: (ch: PodcastChannel) => void;
  onQuickPlay: (ch: PodcastChannel) => void;
  quickPlayingId?: string | null;
}

export function HomeHeroBanner({
  channel,
  onOpenChannel,
  onQuickPlay,
  quickPlayingId,
}: HomeHeroBannerProps) {
  const { colors, isDark } = useTheme();
  const isPlaying = quickPlayingId === channel.id;

  return (
    <Pressable
      onPress={() => onOpenChannel(channel)}
      style={({ pressed }) => [
        styles.container,
        {
          backgroundColor: isDark ? '#1C1917' : '#FFFBEB',
          borderColor: isDark ? '#44403C' : '#FDE68A',
          opacity: pressed ? 0.95 : 1,
        },
      ]}
    >
      {/* Top Header Badge */}
      <View style={styles.badgeRow}>
        <View style={[styles.highlightBadge, { backgroundColor: '#F59E0B22' }]}>
          <Sparkles size={12} color="#D97706" />
          <Text style={styles.badgeText}>추천 학습 교재</Text>
        </View>
        {channel.isEnded ? (
          <View style={[styles.tagPill, { backgroundColor: isDark ? '#374151' : '#E5E7EB' }]}>
            <Text style={[styles.tagText, { color: isDark ? '#D1D5DB' : '#4B5563' }]}>📚 완독 추천</Text>
          </View>
        ) : channel.isLegend ? (
          <View style={[styles.tagPill, { backgroundColor: '#F59E0B20' }]}>
            <Text style={[styles.tagText, { color: '#B45309' }]}>⭐ 대표 교재</Text>
          </View>
        ) : null}
      </View>

      {/* Main Content Area */}
      <View style={styles.contentRow}>
        {/* Cover Artwork */}
        <View style={styles.artworkWrapper}>
          <Image
            source={{ uri: channel.artworkUrl }}
            style={styles.artwork}
            resizeMode="cover"
          />
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              onQuickPlay(channel);
            }}
            hitSlop={10}
            style={[
              styles.playFab,
              { backgroundColor: isPlaying ? '#EF4444' : '#F59E0B' },
            ]}
          >
            {isPlaying ? (
              <Pause size={18} color="#FFFFFF" fill="#FFFFFF" />
            ) : (
              <Play size={18} color="#FFFFFF" fill="#FFFFFF" style={{ marginLeft: 2 }} />
            )}
          </Pressable>
        </View>

        {/* Title, Author & Description */}
        <View style={styles.textColumn}>
          <Text
            numberOfLines={2}
            style={[styles.title, { color: colors.textPrimary }]}
          >
            {channel.title}
          </Text>
          <Text
            numberOfLines={1}
            style={[styles.author, { color: colors.textSecondary }]}
          >
            {channel.author || channel.publisherName || '출판사 교재'}
          </Text>

          {channel.voiceDescription ? (
            <Text
              numberOfLines={3}
              style={[
                styles.description,
                { color: isDark ? '#FBBF24' : '#92400E' },
              ]}
            >
              “{channel.voiceDescription}”
            </Text>
          ) : null}
        </View>
      </View>

      {/* Footer Navigation Cue */}
      <View style={styles.footerRow}>
        <View style={styles.voiceTagsRow}>
          {channel.voiceGender ? (
            <Text style={[styles.subBadge, { color: colors.textSecondary }]}>
              {channel.voiceGender}
            </Text>
          ) : null}
          {channel.voiceAge ? (
            <Text style={[styles.subBadge, { color: colors.textSecondary }]}>
              · {channel.voiceAge}
            </Text>
          ) : null}
          {channel.toneCategory === 'calm' ? (
            <Text style={[styles.subBadge, { color: '#6366F1' }]}>
              · 🌙 차분한 톤
            </Text>
          ) : channel.toneCategory === 'bright' ? (
            <Text style={[styles.subBadge, { color: '#F59E0B' }]}>
              · ☀️ 밝은 톤
            </Text>
          ) : null}
        </View>
        <View style={styles.detailBtn}>
          <Text style={[styles.detailBtnText, { color: '#D97706' }]}>
            둘러보기
          </Text>
          <ChevronRight size={15} color="#D97706" />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: SPACING.screenPadding,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 16,
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  highlightBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#D97706',
    letterSpacing: -0.2,
  },
  tagPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tagText: {
    fontSize: 12,
    fontWeight: '700',
  },
  contentRow: {
    flexDirection: 'row',
    gap: 16,
    alignItems: 'flex-start',
  },
  artworkWrapper: {
    position: 'relative',
    width: 124,
    height: 124,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 4,
  },
  artwork: {
    width: '100%',
    height: '100%',
  },
  playFab: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 4,
  },
  textColumn: {
    flex: 1,
    gap: 4,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
    lineHeight: 24,
  },
  author: {
    fontSize: 14,
    fontWeight: '500',
  },
  description: {
    marginTop: 4,
    fontSize: 13.5,
    fontStyle: 'italic',
    lineHeight: 19,
    fontWeight: '600',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#00000010',
  },
  voiceTagsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  subBadge: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  detailBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  detailBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
