import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { RetryImage } from '../../../components/RetryImage';
import { useTheme } from '../../../context/ThemeContext';
import { TYPOGRAPHY } from '../../../theme/tokens';
import { PodcastChannel } from '../../../types/podcast';

interface MyHomeChannelCardProps {
  channel: PodcastChannel;
  cardWidth?: number;
  onPress: () => void;
  onLongPress?: () => void;
}

export const MyHomeChannelCard = React.memo(
  function MyHomeChannelCard({
    channel,
    cardWidth = 163,
    onPress,
    onLongPress,
  }: MyHomeChannelCardProps) {
    const { colors } = useTheme();

    return (
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={350}
        style={[styles.channelCard, { width: cardWidth }]}
      >
        <RetryImage
          uri={channel.artworkUrl}
          style={[
            styles.channelArt,
            {
              width: cardWidth,
              height: cardWidth,
              backgroundColor: colors.bgGrouped,
            },
          ]}
        />
        <Text
          style={[
            TYPOGRAPHY.subhead,
            {
              color: colors.textPrimary,
              fontWeight: '600',
              marginTop: 8,
            },
          ]}
          numberOfLines={2}
        >
          {channel.title}
        </Text>
        {channel.author ? (
          <Text
            style={[TYPOGRAPHY.footnote, { color: colors.textSecondary, marginTop: 2 }]}
            numberOfLines={1}
          >
            {channel.author}
          </Text>
        ) : null}
      </Pressable>
    );
  }
);

const styles = StyleSheet.create({
  channelCard: {
    width: 163,
  },
  channelArt: {
    width: 163,
    height: 163,
    borderRadius: 14,
  },
});
