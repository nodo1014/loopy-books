import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Inbox, RotateCcw } from 'lucide-react-native';
import { useTheme } from '../../../context/ThemeContext';
import { PlaybackPosition } from '../../../db/storage';
import { InboxEpisodeItem } from '../../../services/rssParser';
import { HIT_SLOP_44, SPACING, TYPOGRAPHY } from '../../../theme/tokens';
import { PodcastChannel } from '../../../types/podcast';
import { InboxFilter } from '../types';
import { InboxEpisodeCard } from './InboxEpisodeCard';

interface SubscriptionInboxSectionProps {
  subs: PodcastChannel[];
  inboxItems: InboxEpisodeItem[];
  filteredInbox: InboxEpisodeItem[];
  inboxLoading: boolean;
  inboxRefreshing: boolean;
  inboxFilter: InboxFilter;
  downloadedIds: Set<string>;
  downloadingIds: Set<string>;
  savedPositions: Map<string, PlaybackPosition>;
  onSetFilter: (filter: InboxFilter) => void;
  onRefresh: () => void;
  onDismiss: (item: InboxEpisodeItem) => void;
  onDownload: (item: InboxEpisodeItem) => void;
}

export function SubscriptionInboxSection({
  subs,
  inboxItems,
  filteredInbox,
  inboxLoading,
  inboxRefreshing,
  inboxFilter,
  downloadedIds,
  downloadingIds,
  savedPositions,
  onSetFilter,
  onRefresh,
  onDismiss,
  onDownload,
}: SubscriptionInboxSectionProps) {
  const { colors } = useTheme();

  if (subs.length === 0) return null;

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeaderRow}>
        <View style={styles.sectionTitleGroup}>
          <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary }]}>
            새 에피소드 인박스
          </Text>
          {inboxItems.length > 0 ? (
            <View
              style={[
                styles.countPill,
                { backgroundColor: `${colors.brandAccent}1A` },
              ]}
            >
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  { color: colors.brandAccent, fontWeight: '700' },
                ]}
              >
                {inboxItems.length}
              </Text>
            </View>
          ) : null}
        </View>
        <Pressable
          onPress={onRefresh}
          hitSlop={HIT_SLOP_44}
          style={[styles.refreshBtn, { backgroundColor: colors.bgGrouped }]}
          accessibilityLabel="인박스 새로고침"
        >
          {inboxRefreshing ? (
            <ActivityIndicator size="small" color={colors.brandAccent} />
          ) : (
            <>
              <RotateCcw size={12} color={colors.textSecondary} />
              <Text
                style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}
              >
                새로고침
              </Text>
            </>
          )}
        </Pressable>
      </View>

      <View style={styles.inboxFiltersRow}>
        {(
          [
            { key: 'all', label: '전체' },
            { key: 'transcript', label: '자막 있음' },
            { key: 'downloaded', label: '다운로드' },
          ] as const
        ).map((f) => {
          const active = inboxFilter === f.key;
          return (
            <Pressable
              key={f.key}
              onPress={() => onSetFilter(f.key)}
              style={[
                styles.inboxFilterPill,
                {
                  backgroundColor: active
                    ? colors.brandAccent
                    : colors.bgGrouped,
                },
              ]}
            >
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  {
                    color: active ? '#FFFFFF' : colors.textPrimary,
                    fontWeight: active ? '700' : '500',
                  },
                ]}
              >
                {f.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {inboxLoading && inboxItems.length === 0 ? (
        <ActivityIndicator
          color={colors.brandAccent}
          style={{ paddingVertical: 20 }}
        />
      ) : filteredInbox.length === 0 ? (
        <View
          style={[
            styles.inboxEmptyCard,
            {
              backgroundColor: colors.bgElevated,
              borderColor: colors.borderSubtle,
            },
          ]}
        >
          <Inbox size={20} color={colors.textSecondary} />
          <Text
            style={[
              TYPOGRAPHY.subhead,
              { color: colors.textSecondary, textAlign: 'center' },
            ]}
          >
            {inboxFilter === 'all'
              ? '모든 새 에피소드를 확인했습니다 · 당겨서 새로고침'
              : '조건에 맞는 인박스 에피소드가 없습니다.'}
          </Text>
        </View>
      ) : (
        <View style={styles.resumeList}>
          {filteredInbox.map((item) => (
            <InboxEpisodeCard
              key={`${item.channel.id}:${item.episode.id}`}
              item={item}
              savedPosition={savedPositions.get(item.episode.id)}
              isDownloaded={downloadedIds.has(item.episode.id)}
              isDownloading={downloadingIds.has(item.episode.id)}
              onDismiss={() => onDismiss(item)}
              onDownload={() => onDownload(item)}
            />
          ))}
        </View>
      )}
    </View>
  );
}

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
  countPill: {
    paddingHorizontal: 8,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 28,
    borderRadius: 14,
  },
  inboxFiltersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: SPACING.screenPadding,
  },
  inboxFilterPill: {
    height: 28,
    paddingHorizontal: 12,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inboxEmptyCard: {
    marginHorizontal: SPACING.screenPadding,
    padding: 18,
    borderRadius: SPACING.cardRadius,
    borderWidth: 1,
    alignItems: 'center',
    gap: 8,
  },
  resumeList: {
    paddingHorizontal: SPACING.screenPadding,
    gap: 10,
  },
});
