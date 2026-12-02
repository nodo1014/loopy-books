import React from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  ChevronRight,
  Moon,
  Pause,
  Play,
  Radio,
  Sparkles,
} from 'lucide-react-native';
import { useTheme } from '../../../context/ThemeContext';
import {
  CAROUSEL_GAP,
  getCarouselCardWidth,
  SPACING,
  TYPOGRAPHY,
} from '../../../theme/tokens';
import { PodcastChannel } from '../../../types/podcast';

interface HomeSectionCarouselProps {
  title: string;
  subtitle?: string;
  iconType?: 'radio' | 'moon' | 'sparkles';
  badgeText?: string;
  badgeColor?: string;
  channels: PodcastChannel[];
  onSeeAll?: () => void;
  onOpenChannel: (ch: PodcastChannel) => void;
  onQuickPlay: (ch: PodcastChannel) => void;
  quickPlayingId?: string | null;
}

export function HomeSectionCarousel({
  title,
  subtitle,
  iconType,
  badgeText,
  badgeColor = '#F59E0B',
  channels,
  onSeeAll,
  onOpenChannel,
  onQuickPlay,
  quickPlayingId,
}: HomeSectionCarouselProps) {
  const { colors, isDark } = useTheme();
  const { width: screenWidth } = useWindowDimensions();
  const cardWidth = getCarouselCardWidth(screenWidth);

  if (channels.length === 0) return null;

  return (
    <View style={styles.sectionContainer}>
      {/* Section Header */}
      <View style={styles.headerRow}>
        <View style={styles.titleColumn}>
          <View style={styles.titleLine}>
            {iconType === 'radio' ? (
              <Radio size={18} color={badgeColor} />
            ) : iconType === 'moon' ? (
              <Moon size={18} color={badgeColor} />
            ) : iconType === 'sparkles' ? (
              <Sparkles size={18} color={badgeColor} />
            ) : null}
            <Text
              numberOfLines={1}
              style={[TYPOGRAPHY.title2, styles.sectionTitle, { color: colors.textPrimary }]}
            >
              {title}
            </Text>
            {badgeText ? (
              <View style={[styles.badgePill, { backgroundColor: `${badgeColor}18` }]}>
                <Text style={[styles.badgePillText, { color: badgeColor }]}>
                  {badgeText}
                </Text>
              </View>
            ) : null}
          </View>
          {subtitle ? (
            <Text
              numberOfLines={1}
              style={[styles.sectionSubtitle, { color: colors.textSecondary }]}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>

        {onSeeAll ? (
          <Pressable
            onPress={onSeeAll}
            hitSlop={10}
            style={({ pressed }) => [
              styles.seeAllBtn,
              { opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <Text style={[styles.seeAllText, { color: colors.brandAccent }]}>
              전체보기
            </Text>
            <ChevronRight size={16} color={colors.brandAccent} />
          </Pressable>
        ) : null}
      </View>

      {/* Horizontal Carousel */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={cardWidth + CAROUSEL_GAP}
        snapToAlignment="start"
        decelerationRate="fast"
        contentContainerStyle={styles.carouselContent}
      >
        {channels.map((ch, idx) => {
          const isPlaying = quickPlayingId === ch.id;

          return (
            <Pressable
              key={`${ch.id || ch.feedUrl}:${idx}`}
              onPress={() => onOpenChannel(ch)}
              style={({ pressed }) => [
                styles.card,
                {
                  width: cardWidth,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              {/* Poster Artwork with Play Overlay */}
              <View
                style={[
                  styles.artworkWrapper,
                  {
                    width: cardWidth,
                    height: cardWidth,
                    backgroundColor: colors.bgGrouped,
                    borderColor: colors.borderSubtle,
                  },
                ]}
              >
                <Image
                  source={{ uri: ch.artworkUrl }}
                  style={styles.artwork}
                  resizeMode="cover"
                />
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    onQuickPlay(ch);
                  }}
                  hitSlop={10}
                  style={[
                    styles.playOverlayBtn,
                    { backgroundColor: isPlaying ? '#EF4444' : '#000000BA' },
                  ]}
                >
                  {isPlaying ? (
                    <Pause size={16} color="#FFFFFF" fill="#FFFFFF" />
                  ) : (
                    <Play size={16} color="#FFFFFF" fill="#FFFFFF" style={{ marginLeft: 2 }} />
                  )}
                </Pressable>

                {ch.isEnded ? (
                  <View style={styles.cornerTag}>
                    <Text style={styles.cornerTagText}>종영</Text>
                  </View>
                ) : ch.isLegend ? (
                  <View style={[styles.cornerTag, { backgroundColor: '#F59E0B' }]}>
                    <Text style={styles.cornerTagText}>레전드</Text>
                  </View>
                ) : null}
              </View>

              {/* Title & Author */}
              <View style={styles.cardInfo}>
                <Text
                  numberOfLines={2}
                  style={[styles.cardTitle, { color: colors.textPrimary }]}
                >
                  {ch.title}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.cardAuthor, { color: colors.textSecondary }]}
                >
                  {ch.author || '-'}
                </Text>

                {/* Optional Voice Description summary */}
                {ch.voiceDescription ? (
                  <Text
                    numberOfLines={2}
                    style={[
                      styles.cardDescription,
                      { color: isDark ? '#D1D5DB' : '#78350F' },
                    ]}
                  >
                    {ch.voiceDescription}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionContainer: {
    gap: 12,
  },
  headerRow: {
    paddingHorizontal: SPACING.screenPadding,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  titleColumn: {
    flex: 1,
    gap: 2,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    fontWeight: '700',
    flexShrink: 1,
  },
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 7,
  },
  badgePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sectionSubtitle: {
    fontSize: 14,
    fontWeight: '400',
    lineHeight: 19,
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingBottom: 2,
  },
  seeAllText: {
    fontSize: 15,
    fontWeight: '600',
  },
  carouselContent: {
    paddingHorizontal: SPACING.screenPadding,
    gap: CAROUSEL_GAP,
  },
  card: {
    width: 168,
    gap: 8,
  },
  artworkWrapper: {
    position: 'relative',
    width: 168,
    height: 168,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  artwork: {
    width: '100%',
    height: '100%',
  },
  playOverlayBtn: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cornerTag: {
    position: 'absolute',
    left: 8,
    top: 8,
    backgroundColor: '#374151E6',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  cornerTagText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  cardInfo: {
    gap: 3,
    paddingHorizontal: 2,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
    letterSpacing: -0.2,
  },
  cardAuthor: {
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 17,
  },
  cardDescription: {
    marginTop: 2,
    fontSize: 12,
    fontStyle: 'italic',
    lineHeight: 16,
  },
});
