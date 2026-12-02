import React, { useEffect } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Languages, Settings } from 'lucide-react-native';
import { AuthProModal } from '../../../components/AuthProModal';
import { BatchDownloadSheet } from '../../../components/BatchDownloadSheet';
import { BottomSheet } from '../../../components/BottomSheet';
import { usePlayer } from '../../../context/PlayerContext';
import { usePro } from '../../../context/ProContext';
import { useTheme } from '../../../context/ThemeContext';
import { useI18n } from '../../../i18n';
import { needsTranslation } from '../../../services/summaryApi';
import { HIT_SLOP_44, TYPOGRAPHY } from '../../../theme/tokens';
import { PodcastChannel } from '../../../types/podcast';
import { ChannelDetailHook } from '../hooks/useChannelDetail';
import { ChannelEpisodeList } from './ChannelEpisodeList';
import { ChannelEpisodeToolbar } from './ChannelEpisodeToolbar';
import { ChannelSettingsOverlay } from './ChannelSettingsOverlay';

interface ChannelDetailBottomSheetProps {
  detail: ChannelDetailHook;
  enrichChannelWithTags: (channel: PodcastChannel) => PodcastChannel;
}

export function ChannelDetailBottomSheet({
  detail,
  enrichChannelWithTags,
}: ChannelDetailBottomSheetProps) {
  const { colors } = useTheme();
  const { learnerLang, t } = useI18n();
  const { setPlayerExpanded, playQueue } = usePlayer();
  const { registerInlineAuthHost, authProModalProps } = usePro();

  const channel = detail.selectedChannel;

  useEffect(() => {
    if (!channel || Platform.OS !== 'ios') return;
    return registerInlineAuthHost();
  }, [channel, registerInlineAuthHost]);

  const handleClose = () => {
    if (detail.channelSettingsOpen) {
      detail.setChannelSettingsOpen(false);
      return;
    }
    // eslint-disable-next-line react-hooks/immutability
    detail.activeChannelFeedRef.current = '';
    detail.setSelectedChannel(null);
  };

  const handlePlayQueueFromTop = () => {
    if (!channel) return;
    const ch = channel;
    detail.setSelectedChannel(null);
    setPlayerExpanded(true);
    void playQueue(detail.episodes, 0, ch);
  };

  const handlePlayEpisode = (index: number) => {
    if (!channel) return;
    const ch = channel;
    detail.setSelectedChannel(null);
    setPlayerExpanded(true);
    void playQueue(detail.episodes, index, ch);
  };

  const handleLoadPage = (page: number) => {
    if (!channel) return;
    void detail.loadChannelPage(
      channel,
      page,
      detail.epSort,
      detail.epQuery,
      detail.epYear
    );
  };

  const handleSearchQueryChange = (query: string) => {
    if (!channel) return;
    detail.setEpQuery(query);
    void detail.loadChannelPage(
      channel,
      0,
      detail.epSort,
      query,
      detail.epYear
    );
  };

  return (
    <BottomSheet
      visible={Boolean(channel)}
      title={
        channel
          ? (detail.showTitleTranslation &&
              detail.getTranslatedTitle(channel.title)) ||
            channel.title
          : ''
      }
      subtitle={
        channel &&
        detail.showTitleTranslation &&
        detail.getTranslatedTitle(channel.title) &&
        detail.getTranslatedTitle(channel.title) !== channel.title
          ? channel.title
          : undefined
      }
      tall
      headerRight={
        channel ? (
          <View style={styles.sheetHeaderActions}>
            {needsTranslation(
              channel.title,
              learnerLang,
              channel.language
            ) ||
            detail.episodes.some((e) =>
              needsTranslation(e.title, learnerLang, channel.language)
            ) ? (
              <Pressable
                onPress={() => {
                  const next = !detail.showTitleTranslation;
                  detail.setShowTitleTranslation(next);
                  if (next) {
                    void detail.runTitleTranslation(channel, detail.episodes);
                  }
                }}
                hitSlop={HIT_SLOP_44}
                style={[
                  styles.channelSettingsBtn,
                  {
                    backgroundColor: detail.showTitleTranslation
                      ? colors.accentLoop
                      : colors.bgGrouped,
                  },
                ]}
              >
                {detail.titleTranslating ? (
                  <ActivityIndicator
                    size="small"
                    color={detail.showTitleTranslation ? '#FFFFFF' : colors.accentLoop}
                  />
                ) : (
                  <Languages
                    size={14}
                    color={
                      detail.showTitleTranslation ? '#FFFFFF' : colors.textPrimary
                    }
                  />
                )}
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    {
                      color: detail.showTitleTranslation
                        ? '#FFFFFF'
                        : colors.textPrimary,
                      fontWeight: '600',
                    },
                  ]}
                >
                  {detail.showTitleTranslation ? t('common.original') : t('common.translated')}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => detail.setChannelSettingsOpen(true)}
              hitSlop={HIT_SLOP_44}
              style={[
                styles.channelSettingsBtn,
                { backgroundColor: colors.bgGrouped },
              ]}
            >
              <Settings size={15} color={colors.textPrimary} />
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  { color: colors.textPrimary, fontWeight: '600' },
                ]}
              >
                설정
              </Text>
            </Pressable>
          </View>
        ) : null
      }
      overlay={
        Platform.OS === 'ios' && authProModalProps.visible ? (
          <AuthProModal inline {...authProModalProps} />
        ) : detail.channelSettingsOpen && channel ? (
          <ChannelSettingsOverlay
            channel={channel}
            channelCfg={detail.channelCfg}
            epSort={detail.epSort}
            subscribed={detail.subscribed}
            feedRefreshing={detail.feedRefreshing}
            onClose={() => detail.setChannelSettingsOpen(false)}
            onApplySort={detail.applyChannelSort}
            onToggleContinuousPlay={detail.toggleChannelContinuousPlay}
            onSetPlaybackRate={detail.setChannelRatePref}
            onSetSkipIntro={detail.setChannelSkipIntro}
            onRefreshFeed={() => void detail.handleRefreshChannelFeed()}
            onToggleSubscribe={detail.toggleSubscribe}
            onUpdateTag={detail.updateSelectedChannelTag}
            enrichChannelWithTags={enrichChannelWithTags}
          />
        ) : null
      }
      onClose={handleClose}
    >
      {channel ? (
        <View style={{ flex: 1, gap: 10 }}>
          <ChannelEpisodeToolbar
            subscribed={detail.subscribed}
            episodesCount={detail.episodes.length}
            epYears={detail.epYears}
            epYear={detail.epYear}
            epSort={detail.epSort}
            onToggleSubscribe={detail.toggleSubscribe}
            onPlayQueue={handlePlayQueueFromTop}
            onOpenYearPicker={detail.openYearPicker}
            onApplySort={detail.applyChannelSort}
            onOpenBatchMenu={detail.openBatchMenu}
          />

          <ChannelEpisodeList
            episodes={detail.episodes}
            episodesLoading={detail.episodesLoading}
            epPage={detail.epPage}
            epTotal={detail.epTotal}
            epSort={detail.epSort}
            epQuery={detail.epQuery}
            epYear={detail.epYear}
            pageSize={detail.PAGE_SIZE}
            showTitleTranslation={detail.showTitleTranslation}
            getTranslatedTitle={detail.getTranslatedTitle}
            favIds={detail.favIds}
            downloadedIds={detail.downloadedIds}
            downloadingIds={detail.downloadingIds}
            savedPositions={detail.savedPositions}
            selectMode={detail.selectMode}
            selectedEpIds={detail.selectedEpIds}
            onSelectModeChange={detail.setSelectMode}
            onSelectEpIdsChange={detail.setSelectedEpIds}
            onLoadPage={handleLoadPage}
            onSearchQueryChange={handleSearchQueryChange}
            onPlayEpisode={handlePlayEpisode}
            onBatchDownload={(targets, onSuccess) =>
              void detail.runBatchDownload(targets, {
                fromBatchAction: true,
                onStarted: onSuccess,
              })
            }
            refreshEpisodeBadges={detail.refreshEpisodeBadges}
            setDownloadingIds={detail.setDownloadingIds}
          />

          <BatchDownloadSheet {...detail.batchSheetProps} />
        </View>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheetHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  channelSettingsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    height: 30,
    borderRadius: 8,
  },
});
