import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { RefreshCw } from 'lucide-react-native';
import { useTheme } from '../../../context/ThemeContext';
import { ChannelSettings, EpisodeSortOrder } from '../../../db/storage';
import { HIT_SLOP_44 } from '../../../theme/tokens';
import {
  HostFormat,
  PodcastChannel,
  VoiceAge,
  VoiceGender,
} from '../../../types/podcast';

interface ChannelSettingsOverlayProps {
  channel: PodcastChannel;
  channelCfg: ChannelSettings | null;
  epSort: EpisodeSortOrder;
  subscribed: boolean;
  feedRefreshing: boolean;
  onClose: () => void;
  onApplySort: (sort: EpisodeSortOrder) => void;
  onToggleContinuousPlay: (continuous: boolean) => void;
  onSetPlaybackRate?: (rate: number | null) => void;
  onSetSkipIntro?: (sec: number | null) => void;
  onRefreshFeed: () => void;
  onToggleSubscribe: () => void;
  onUpdateTag?: (patch: {
    voiceGender?: VoiceGender | null;
    voiceAge?: VoiceAge | null;
    hostFormat?: HostFormat | null;
    mood?: string | null;
    isKids?: boolean;
    isLegend?: boolean;
    isEnded?: boolean;
  }) => void;
  enrichChannelWithTags?: (channel: PodcastChannel) => PodcastChannel;
}

export function ChannelSettingsOverlay({
  channel,
  channelCfg,
  epSort,
  subscribed,
  feedRefreshing,
  onClose,
  onApplySort,
  onToggleContinuousPlay,
  onRefreshFeed,
  onToggleSubscribe,
}: ChannelSettingsOverlayProps) {
  const { colors } = useTheme();

  const isOldestFirst = (channelCfg?.sortOrder ?? epSort) === 'oldest';
  const continuousPlay = channelCfg?.continuousPlay ?? true;

  const handleToggleSort = (enableOldest: boolean) => {
    onApplySort(enableOldest ? 'oldest' : 'newest');
  };

  return (
    <View style={styles.overlayBackdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      <View
        style={[
          styles.sheetCard,
          { backgroundColor: colors.bgElevated },
        ]}
      >
        {/* iOS Grabber */}
        <View style={styles.grabberHandle} />

        {/* iOS Navigation Header */}
        <View style={styles.navBar}>
          <View style={styles.navSideSlot} />
          <View style={styles.navTitleContainer}>
            <Text
              style={[styles.navTitle, { color: colors.textPrimary }]}
              numberOfLines={1}
            >
              팟캐스트 설정
            </Text>
            {channel.title ? (
              <Text
                style={[styles.navSubtitle, { color: colors.textSecondary }]}
                numberOfLines={1}
              >
                {channel.title}
              </Text>
            ) : null}
          </View>
          <Pressable
            onPress={onClose}
            hitSlop={HIT_SLOP_44}
            style={styles.navSideSlot}
          >
            <Text
              style={[styles.doneButtonText, { color: colors.brandAccent }]}
            >
              완료
            </Text>
          </Pressable>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          bounces={false}
        >
          {/* SECTION 1: 재생 */}
          <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>
            재생
          </Text>
          <View
            style={[
              styles.groupedCard,
              {
                backgroundColor: colors.bgGrouped,
                borderColor: colors.borderSubtle,
              },
            ]}
          >
            {/* Row 1: 순차 재생 */}
            <View style={styles.row}>
              <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                1화부터 순차 재생
              </Text>
              <Switch
                value={isOldestFirst}
                onValueChange={handleToggleSort}
                trackColor={{
                  false: colors.borderSubtle,
                  true: colors.brandAccent,
                }}
                thumbColor="#FFFFFF"
              />
            </View>

            <View
              style={[
                styles.rowDivider,
                { backgroundColor: colors.borderSubtle },
              ]}
            />

            {/* Row 2: 연속 재생 */}
            <View style={styles.row}>
              <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                연속 재생
              </Text>
              <Switch
                value={continuousPlay}
                onValueChange={onToggleContinuousPlay}
                trackColor={{
                  false: colors.borderSubtle,
                  true: colors.brandAccent,
                }}
                thumbColor="#FFFFFF"
              />
            </View>
          </View>

          {/* SECTION 2: 보관함 및 피드 */}
          <Text style={[styles.sectionHeader, { color: colors.textSecondary, marginTop: 24 }]}>
            보관함 및 피드
          </Text>
          <View
            style={[
              styles.groupedCard,
              {
                backgroundColor: colors.bgGrouped,
                borderColor: colors.borderSubtle,
              },
            ]}
          >
            {/* Row 1: 구독 On/Off */}
            <View style={styles.row}>
              <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                팟캐스트 구독
              </Text>
              <Switch
                value={subscribed}
                onValueChange={onToggleSubscribe}
                trackColor={{
                  false: colors.borderSubtle,
                  true: colors.brandAccent,
                }}
                thumbColor="#FFFFFF"
              />
            </View>

            <View
              style={[
                styles.rowDivider,
                { backgroundColor: colors.borderSubtle },
              ]}
            />

            {/* Row 2: 피드 새로고침 */}
            <Pressable
              onPress={onRefreshFeed}
              disabled={feedRefreshing}
              style={({ pressed }) => [
                styles.row,
                pressed && { opacity: 0.6 },
              ]}
            >
              <Text
                style={[
                  styles.rowTitle,
                  { color: feedRefreshing ? colors.textSecondary : colors.textPrimary },
                ]}
              >
                트랙 목록 새로고침
              </Text>
              {feedRefreshing ? (
                <ActivityIndicator size="small" color={colors.brandAccent} />
              ) : (
                <RefreshCw size={19} color={colors.brandAccent} />
              )}
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlayBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
    zIndex: 999,
  },
  sheetCard: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: 36,
  },
  grabberHandle: {
    width: 36,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: 'rgba(150,150,150,0.4)',
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 6,
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(150,150,150,0.18)',
  },
  navSideSlot: {
    minWidth: 44,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  navTitleContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  navTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  navSubtitle: {
    fontSize: 13,
    fontWeight: '500',
    marginTop: 2,
    letterSpacing: -0.2,
  },
  doneButtonText: {
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.4,
  },
  scrollContent: {
    paddingTop: 18,
    paddingBottom: 12,
  },
  sectionHeader: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: -0.1,
    paddingHorizontal: 22,
    marginBottom: 8,
  },
  groupedCard: {
    marginHorizontal: 16,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    height: 56,
  },
  rowTitle: {
    fontSize: 17,
    fontWeight: '500',
    letterSpacing: -0.4,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
  },
});
