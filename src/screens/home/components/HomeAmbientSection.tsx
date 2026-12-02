import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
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
import { AmbientCategory, PodcastChannel } from '../../../types/podcast';
import { AMBIENT_SECTIONS, AMBIENT_TABS } from '../types';
import { AmbientCard } from './AmbientCard';
import { AmbientRowCard } from './AmbientRowCard';

interface HomeAmbientSectionProps {
  curated: PodcastChannel[];
  quickPlayingId: string | null;
  onOpenChannel: (channel: PodcastChannel) => void;
  onQuickPlay: (channel: PodcastChannel) => void;
  hasChannelTranscript: (channel: PodcastChannel) => boolean;
  isChannelSubscribed: (channel: PodcastChannel) => boolean;
}

export function HomeAmbientSection({
  curated,
  quickPlayingId,
  onOpenChannel,
  onQuickPlay,
  hasChannelTranscript,
  isChannelSubscribed,
}: HomeAmbientSectionProps) {
  const { colors } = useTheme();
  const { width: screenWidth } = useWindowDimensions();
  const cardWidth = getCarouselCardWidth(screenWidth);
  const [ambientTab, setAmbientTab] = useState<'all' | AmbientCategory>('all');

  return (
    <View style={styles.section}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.ambientTabsRow}
      >
        {AMBIENT_TABS.map((tab) => {
          const active = ambientTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => setAmbientTab(tab.key)}
              hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
              style={[
                styles.ambientTabPill,
                {
                  backgroundColor: active
                    ? colors.brandAccent
                    : colors.bgGrouped,
                },
              ]}
            >
              <Text
                style={[
                  TYPOGRAPHY.subhead,
                  {
                    fontWeight: active ? '700' : '600',
                    color: active ? '#FFFFFF' : colors.textPrimary,
                  },
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {ambientTab === 'all' ? (
        AMBIENT_SECTIONS.map((group) => {
          const groupList = curated.filter((ch) => ch.mood === group.key);
          if (groupList.length === 0) return null;
          return (
            <View key={group.key} style={styles.ageSubSection}>
              <Text
                style={[
                  TYPOGRAPHY.title2,
                  styles.ageSubTitle,
                  { color: colors.textPrimary },
                ]}
              >
                {group.label}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                snapToInterval={cardWidth + CAROUSEL_GAP}
                snapToAlignment="start"
                decelerationRate="fast"
                contentContainerStyle={styles.hList}
              >
                {groupList.map((ch) => (
                  <AmbientCard
                    key={ch.id}
                    channel={ch}
                    subtitle={ch.author || ''}
                    cardWidth={cardWidth}
                    quickPlayingId={quickPlayingId}
                    hasTranscript={hasChannelTranscript(ch)}
                    isSubscribed={isChannelSubscribed(ch)}
                    onOpenChannel={() => onOpenChannel(ch)}
                    onQuickPlay={() => onQuickPlay(ch)}
                  />
                ))}
              </ScrollView>
            </View>
          );
        })
      ) : (
        <View style={styles.ambientListWrap}>
          {curated
            .filter((ch) => ch.mood === ambientTab)
            .map((ch) => (
              <AmbientRowCard
                key={ch.id}
                channel={ch}
                quickPlayingId={quickPlayingId}
                isSubscribed={isChannelSubscribed(ch)}
                onOpenChannel={() => onOpenChannel(ch)}
                onQuickPlay={() => onQuickPlay(ch)}
              />
            ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 20,
  },
  ambientTabsRow: {
    paddingHorizontal: SPACING.screenPadding,
    gap: 10,
  },
  ambientTabPill: {
    paddingHorizontal: 18,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ageSubSection: {
    gap: 12,
  },
  ageSubTitle: {
    paddingHorizontal: SPACING.screenPadding,
    fontWeight: '700',
  },
  hList: {
    gap: CAROUSEL_GAP,
    paddingHorizontal: SPACING.screenPadding,
  },
  ambientListWrap: {
    paddingHorizontal: SPACING.screenPadding,
    gap: 10,
  },
});
