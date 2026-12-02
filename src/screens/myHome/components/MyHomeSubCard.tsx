import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { RetryImage } from '../../../components/RetryImage';
import { useTheme } from '../../../context/ThemeContext';
import { TYPOGRAPHY } from '../../../theme/tokens';
import { PodcastChannel } from '../../../types/podcast';

interface MyHomeSubCardProps {
  channel: PodcastChannel;
  cardWidth?: number;
  unreadCount?: number;
  fallbackArtworkUrl?: string;
  onPress: () => void;
}

export function MyHomeSubCard({
  channel,
  cardWidth = 163,
  unreadCount = 0,
  fallbackArtworkUrl,
  onPress,
}: MyHomeSubCardProps) {
  const { colors } = useTheme();

  return (
    <Pressable onPress={onPress} style={[styles.subCard, { width: cardWidth }]}>
      <View style={styles.subArtWrap}>
        <RetryImage
          uri={fallbackArtworkUrl || channel.artworkUrl}
          style={[
            styles.subArt,
            {
              width: cardWidth,
              height: cardWidth,
              backgroundColor: colors.bgGrouped,
            },
          ]}
        />
        {unreadCount > 0 ? (
          <View
            style={[
              styles.unreadBadge,
              { backgroundColor: colors.brandAccent },
            ]}
          >
            <Text style={styles.unreadBadgeText}>
              {unreadCount > 99 ? '99+' : unreadCount}
            </Text>
          </View>
        ) : null}
      </View>
      <Text
        style={[TYPOGRAPHY.subhead, { color: colors.textPrimary, fontWeight: '600' }]}
        numberOfLines={2}
      >
        {channel.title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  subCard: {
    width: 163,
    gap: 8,
  },
  subArtWrap: {
    position: 'relative',
  },
  subArt: {
    width: 163,
    height: 163,
    borderRadius: 14,
  },
  unreadBadge: {
    position: 'absolute',
    right: -4,
    top: -4,
    minWidth: 24,
    height: 24,
    paddingHorizontal: 6,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
});
