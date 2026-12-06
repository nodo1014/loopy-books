import React, { useCallback } from 'react';
import {
  Alert,
  FlatList,
  Platform,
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
import { MyHomeChannelCard } from './MyHomeChannelCard';

interface RecentChannelsSectionProps {
  recentChannels: PodcastChannel[];
  onOpenChannel: (channel: PodcastChannel) => void;
  onRemoveChannel?: (channel: PodcastChannel) => void;
}

export const RecentChannelsSection = React.memo(
  function RecentChannelsSection({
    recentChannels,
    onOpenChannel,
    onRemoveChannel,
  }: RecentChannelsSectionProps) {
    const { colors } = useTheme();
    const { width: screenWidth } = useWindowDimensions();
    const cardWidth = getCarouselCardWidth(screenWidth);
    const itemLength = cardWidth + CAROUSEL_GAP;

    const handleLongPress = useCallback(
      (ch: PodcastChannel) => {
        if (!onRemoveChannel) return;
        const message = `"${ch.title}" 교재의 최근 학습 기록을 삭제할까요?`;
        if (Platform.OS === 'web') {
          if (typeof window !== 'undefined' && window.confirm(message)) {
            onRemoveChannel(ch);
          }
          return;
        }
        Alert.alert('최근 학습 기록 삭제', message, [
          { text: '취소', style: 'cancel' },
          {
            text: '삭제',
            style: 'destructive',
            onPress: () => onRemoveChannel(ch),
          },
        ]);
      },
      [onRemoveChannel]
    );

    const renderItem = useCallback(
      ({ item: ch }: { item: PodcastChannel }) => (
        <MyHomeChannelCard
          channel={ch}
          cardWidth={cardWidth}
          onPress={() => onOpenChannel(ch)}
          onLongPress={onRemoveChannel ? () => handleLongPress(ch) : undefined}
        />
      ),
      [cardWidth, onOpenChannel, onRemoveChannel, handleLongPress]
    );

    const keyExtractor = useCallback(
      (item: PodcastChannel) => item.id || item.title,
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

    if (recentChannels.length === 0) return null;

    return (
      <View style={styles.section}>
        <Text
          style={[
            TYPOGRAPHY.title2,
            styles.sectionTitle,
            { color: colors.textPrimary },
          ]}
        >
          최근 학습한 교재
        </Text>
        <FlatList
          horizontal
          data={recentChannels}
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
  sectionTitle: {
    paddingHorizontal: SPACING.screenPadding,
  },
  hList: {
    gap: CAROUSEL_GAP,
    paddingHorizontal: SPACING.screenPadding,
  },
});
