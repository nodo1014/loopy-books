import React, { useCallback } from 'react';
import {
  FlatList,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Sparkles } from 'lucide-react-native';
import { useTheme } from '../../../context/ThemeContext';
import {
  CAROUSEL_GAP,
  getCarouselCardWidth,
  SPACING,
  TYPOGRAPHY,
} from '../../../theme/tokens';
import { PodcastChannel } from '../../../types/podcast';
import { MyHomeChannelCard } from './MyHomeChannelCard';

interface RecommendedChannelsSectionProps {
  recommendedChannels: PodcastChannel[];
  onOpenChannel: (channel: PodcastChannel) => void;
}

export const RecommendedChannelsSection = React.memo(
  function RecommendedChannelsSection({
    recommendedChannels,
    onOpenChannel,
  }: RecommendedChannelsSectionProps) {
    const { colors } = useTheme();
    const { width: screenWidth } = useWindowDimensions();
    const cardWidth = getCarouselCardWidth(screenWidth);
    const itemLength = cardWidth + CAROUSEL_GAP;

    const renderItem = useCallback(
      ({ item: ch }: { item: PodcastChannel }) => (
        <MyHomeChannelCard
          channel={ch}
          cardWidth={cardWidth}
          onPress={() => onOpenChannel(ch)}
        />
      ),
      [cardWidth, onOpenChannel]
    );

    const keyExtractor = useCallback(
      (item: PodcastChannel) => item.id,
      []
    );

    const getItemLayout = useCallback(
      (_: any, index: number) => ({
        length: itemLength,
        offset: itemLength * index,
        index,
      }),
      [itemLength]
    );

    if (recommendedChannels.length === 0) return null;

    return (
      <View style={styles.section}>
        <View style={styles.sectionHeaderRow}>
          <View style={styles.sectionTitleGroup}>
            <Sparkles size={16} color={colors.brandAccent} />
            <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary }]}>
              취향 맞춤 추천
            </Text>
          </View>
        </View>
        <FlatList
          horizontal
          data={recommendedChannels}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          getItemLayout={getItemLayout}
          showsHorizontalScrollIndicator={false}
          snapToInterval={itemLength}
          snapToAlignment="start"
          decelerationRate="fast"
          contentContainerStyle={styles.hList}
          initialNumToRender={5}
          maxToRenderPerBatch={6}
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
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.screenPadding,
  },
  sectionTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  hList: {
    gap: CAROUSEL_GAP,
    paddingHorizontal: SPACING.screenPadding,
  },
});
