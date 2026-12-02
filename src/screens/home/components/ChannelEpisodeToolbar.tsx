import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronDown, Download, Play } from 'lucide-react-native';
import { usePro } from '../../../context/ProContext';
import { useTheme } from '../../../context/ThemeContext';
import { EpisodeSortOrder } from '../../../db/storage';
import { YearCount } from '../../../services/rssParser';
import { TYPOGRAPHY } from '../../../theme/tokens';

interface ChannelEpisodeToolbarProps {
  subscribed: boolean;
  episodesCount: number;
  epYears: YearCount[];
  epYear: string;
  epSort: EpisodeSortOrder;
  onToggleSubscribe: () => void;
  onPlayQueue: () => void;
  onOpenYearPicker: () => void;
  onApplySort: (sort: EpisodeSortOrder) => void;
  onOpenBatchMenu: () => void;
}

export function ChannelEpisodeToolbar({
  subscribed,
  episodesCount,
  epYears,
  epYear,
  epSort,
  onToggleSubscribe,
  onPlayQueue,
  onOpenYearPicker,
  onApplySort,
  onOpenBatchMenu,
}: ChannelEpisodeToolbarProps) {
  const { colors } = useTheme();
  const { isPro } = usePro();

  return (
    <View style={styles.epToolbar}>
      <View style={styles.epToolbarLeft}>
        <Pressable
          onPress={onToggleSubscribe}
          style={[
            styles.subToggle,
            {
              backgroundColor: subscribed
                ? colors.bgGrouped
                : colors.brandAccent,
            },
          ]}
        >
          <Text
            style={[
              TYPOGRAPHY.subhead,
              {
                fontWeight: '600',
                color: subscribed ? colors.textPrimary : '#FFFFFF',
              },
            ]}
          >
            {subscribed ? '구독 중' : '구독'}
          </Text>
        </Pressable>

        {episodesCount > 0 ? (
          <Pressable
            onPress={onPlayQueue}
            style={[
              styles.filterBtn,
              { backgroundColor: colors.bgGrouped },
            ]}
          >
            <Play
              size={11}
              color={colors.brandAccent}
              fill={colors.brandAccent}
            />
            <Text
              style={[
                TYPOGRAPHY.caption,
                { color: colors.brandAccent },
              ]}
            >
              순서대로 재생
            </Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.epToolbarRight}>
        {epYears.length > 1 ? (
          <Pressable
            onPress={onOpenYearPicker}
            style={[
              styles.filterBtn,
              { backgroundColor: colors.bgGrouped },
            ]}
          >
            <Text
              style={[TYPOGRAPHY.caption, { color: colors.textPrimary }]}
            >
              {epYear ? `${epYear}년` : '연도'}
            </Text>
            <ChevronDown size={12} color={colors.textSecondary} />
          </Pressable>
        ) : null}
        <View
          style={[
            styles.sortSegment,
            { backgroundColor: colors.bgGrouped, paddingHorizontal: 10, paddingVertical: 6 },
          ]}
        >
          <Text
            style={[
              TYPOGRAPHY.caption,
              { color: colors.textSecondary, fontWeight: '700' },
            ]}
          >
            정주행 모드
          </Text>
        </View>
        <Pressable
          onPress={onOpenBatchMenu}
          style={[
            styles.filterBtn,
            { backgroundColor: colors.bgGrouped },
          ]}
          accessibilityLabel="일괄 다운로드 메뉴"
        >
          <Download size={12} color={colors.textPrimary} />
          {!isPro && (
            <View style={[styles.proBadge, { backgroundColor: colors.brandAccent }]}>
              <Text style={styles.proBadgeText}>PRO</Text>
            </View>
          )}
          <ChevronDown size={12} color={colors.textSecondary} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  epToolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  epToolbarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  epToolbarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  subToggle: {
    paddingHorizontal: 16,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 18,
  },
  sortSegment: {
    flexDirection: 'row',
    padding: 2,
    borderRadius: 18,
  },
  sortSegmentBtn: {
    paddingHorizontal: 10,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  proBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  proBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
});
