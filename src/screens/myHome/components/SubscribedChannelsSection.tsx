import React, { useCallback } from 'react';
import {
  FlatList,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import {
  CAROUSEL_GAP,
  getCarouselCardWidth,
  SPACING,
  TYPOGRAPHY,
} from '../../../theme/tokens';
import { PodcastChannel } from '../../../types/podcast';
import { MyHomeSubCard } from './MyHomeSubCard';

interface SubscribedChannelsSectionProps {
  subs: PodcastChannel[];
  unreadByChannel: Map<string, number>;
  curatedMap: Map<string, PodcastChannel>;
  onOpenChannel: (channel: PodcastChannel) => void;
}

export const SubscribedChannelsSection = React.memo(
  function SubscribedChannelsSection({
    subs,
    unreadByChannel,
    curatedMap,
    onOpenChannel,
  }: SubscribedChannelsSectionProps) {
    const { colors } = useTheme();
    const { width: screenWidth } = useWindowDimensions();
    const cardWidth = getCarouselCardWidth(screenWidth);
    const itemLength = cardWidth + CAROUSEL_GAP;

    const renderItem = useCallback(
      ({ item: ch }: { item: PodcastChannel }) => {
        const unreadCount = unreadByChannel.get(ch.id) ?? 0;
        return (
          <MyHomeSubCard
            channel={ch}
            cardWidth={cardWidth}
            unreadCount={unreadCount}
            fallbackArtworkUrl={curatedMap.get(ch.id)?.artworkUrl}
            onPress={() => onOpenChannel(ch)}
          />
        );
      },
      [cardWidth, curatedMap, onOpenChannel, unreadByChannel]
    );

    const keyExtractor = useCallback((item: PodcastChannel) => item.id, []);

    const getItemLayout = useCallback(
      (_: any, index: number) => ({
        length: itemLength,
        offset: itemLength * index,
        index,
      }),
      [itemLength]
    );

    if (subs.length === 0) return null;

    return (
      <View style={styles.section}>
        <Text
          style={[
            TYPOGRAPHY.title2,
            styles.sectionTitle,
            { color: colors.textPrimary },
          ]}
        >
          학습 중인 교재
        </Text>
        <FlatList
          horizontal
          data={subs}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          getItemLayout={getItemLayout}
          showsHorizontalScrollIndicator={false}
          snapToInterval={itemLength}
          snapToAlignment="start"
          decelerationRate="fast"
          contentContainerStyle={styles.hList}
          initialNumToRender={6}
          maxToRenderPerBatch={8}
          windowSize={5}
        />
      </View>
    );
  }
);

const styles = StyleSheet.create({
  section: {
    gap: 12,
  },
  sectionTitle: {
    paddingHorizontal: SPACING.screenPadding,
  },
  hList: {
    gap: CAROUSEL_GAP,
    paddingHorizontal: SPACING.screenPadding,
  },
});
