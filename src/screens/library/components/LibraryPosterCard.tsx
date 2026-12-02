import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { RetryImage } from '../../../components/RetryImage';
import { useTheme } from '../../../context/ThemeContext';
import { HIT_SLOP_44, TYPOGRAPHY } from '../../../theme/tokens';
import { PodcastChannel } from '../../../types/podcast';

interface LibraryPosterCardProps {
  channel: PodcastChannel;
  updateText?: string;
  onPress: (channel: PodcastChannel) => void;
  width?: number;
}

const DEFAULT_CARD_WIDTH = 160;

export function LibraryPosterCard({
  channel,
  updateText,
  onPress,
  width = DEFAULT_CARD_WIDTH,
}: LibraryPosterCardProps) {
  const { colors } = useTheme();

  return (
    <Pressable
      onPress={() => onPress(channel)}
      hitSlop={HIT_SLOP_44}
      style={({ pressed }) => [
        styles.card,
        { width },
        pressed && { opacity: 0.82, transform: [{ scale: 0.98 }] },
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${channel.title}, ${updateText || ''}`}
    >
      {/* Square Podcast Artwork with rounded corners */}
      <View
        style={[
          styles.imageContainer,
          {
            width,
            height: width,
            backgroundColor: colors.bgGrouped,
            borderColor: colors.borderSubtle,
          },
        ]}
      >
        <RetryImage
          uri={channel.artworkUrl}
          style={[styles.image, { borderRadius: 12 }]}
        />
      </View>

      {/* Podcast Details */}
      <View style={styles.textContainer}>
        <Text
          numberOfLines={2}
          style={[
            TYPOGRAPHY.subhead,
            styles.title,
            { color: colors.textPrimary },
          ]}
        >
          {channel.title}
        </Text>

        {updateText ? (
          <Text
            numberOfLines={1}
            style={[
              TYPOGRAPHY.caption,
              styles.subtitle,
              { color: colors.textSecondary },
            ]}
          >
            {updateText}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: 16,
  },
  imageContainer: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  textContainer: {
    marginTop: 8,
    paddingHorizontal: 2,
  },
  title: {
    fontWeight: '600',
    lineHeight: 18,
  },
  subtitle: {
    marginTop: 3,
    fontWeight: '500',
  },
});
