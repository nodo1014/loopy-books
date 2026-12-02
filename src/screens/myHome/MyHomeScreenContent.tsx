import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { ContinueListeningSection } from './components/ContinueListeningSection';
import { MyHomeGuideFooter } from './components/MyHomeGuideFooter';
import { MyHomeHeader } from './components/MyHomeHeader';
import { MyHomeOnboarding } from './components/MyHomeOnboarding';
import { RecentChannelsSection } from './components/RecentChannelsSection';
import { RecommendedChannelsSection } from './components/RecommendedChannelsSection';
import { SubscribedChannelsSection } from './components/SubscribedChannelsSection';
import { useMyHomeData } from './hooks/useMyHomeData';

export function MyHomeScreenContent() {
  const { colors } = useTheme();
  const {
    inbox,
    continueListening,
    recommendations,
    guideExpanded,
    setGuideExpanded,
    openVoiceTab,
    reload,
  } = useMyHomeData();

  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    reload(true);
    setTimeout(() => setRefreshing(false), 500);
  }, [reload]);

  const isEmpty =
    continueListening.recentPlays.length === 0 && inbox.subs.length === 0;

  return (
    <View style={[styles.root, { backgroundColor: colors.bgPrimary }]}>
      <MyHomeHeader />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.brandAccent}
            colors={[colors.brandAccent]}
          />
        }
      >
        {isEmpty ? (
          <MyHomeOnboarding onStartVoiceTab={() => openVoiceTab()} />
        ) : null}

        <ContinueListeningSection
          recentPlays={continueListening.recentPlays}
          savedPositions={continueListening.savedPositions}
          resolveChannel={continueListening.resolveChannel}
          onDismiss={continueListening.handleRemoveRecentPlay}
        />

        <RecentChannelsSection
          recentChannels={continueListening.recentChannels}
          onOpenChannel={openVoiceTab}
          onRemoveChannel={continueListening.handleRemoveRecentChannel}
        />

        <SubscribedChannelsSection
          subs={inbox.subs}
          unreadByChannel={inbox.unreadByChannel}
          curatedMap={recommendations.curatedMap}
          onOpenChannel={openVoiceTab}
        />

        <RecommendedChannelsSection
          recommendedChannels={recommendations.recommendedChannels}
          onOpenChannel={openVoiceTab}
        />

        {!isEmpty ? (
          <MyHomeGuideFooter
            expanded={guideExpanded}
            onToggleExpanded={() => setGuideExpanded((v) => !v)}
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingTop: 12,
  },
  scrollContent: {
    paddingBottom: 110,
    gap: 24,
  },
});
