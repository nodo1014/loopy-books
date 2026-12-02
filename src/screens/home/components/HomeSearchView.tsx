import React from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Check, Pause, Play, Plus, X } from 'lucide-react-native';
import { useTheme } from '../../../context/ThemeContext';
import { useI18n } from '../../../i18n';
import { HIT_SLOP_44, SPACING, TYPOGRAPHY } from '../../../theme/tokens';
import { PodcastChannel } from '../../../types/podcast';

interface HomeSearchViewProps {
  region: string;
  query: string;
  onChangeQuery: (query: string) => void;
  onSubmitSearch: () => void;
  searchResults: PodcastChannel[];
  isSearching?: boolean;
  quickPlayingId: string | null;
  isChannelPlaying?: (channel: PodcastChannel) => boolean;
  isChannelLoading?: (channel: PodcastChannel) => boolean;
  isChannelSubscribed?: (channel: PodcastChannel) => boolean;
  onOpenChannel: (channel: PodcastChannel) => void;
  onQuickPlay: (channel: PodcastChannel) => void;
  onToggleSubscribe?: (channel: PodcastChannel) => void;
}

export function HomeSearchView({
  region,
  query,
  onChangeQuery,
  onSubmitSearch,
  searchResults,
  isSearching = false,
  quickPlayingId,
  isChannelPlaying,
  isChannelLoading,
  isChannelSubscribed,
  onOpenChannel,
  onQuickPlay,
  onToggleSubscribe,
}: HomeSearchViewProps) {
  const { colors } = useTheme();
  const { t } = useI18n();

  return (
    <View style={styles.searchWrap}>
      <View
        style={[
          styles.searchInputRow,
          { backgroundColor: colors.bgGrouped },
        ]}
      >
        <TextInput
          value={query}
          onChangeText={onChangeQuery}
          onSubmitEditing={onSubmitSearch}
          autoFocus
          placeholder={
            region === 'ambient'
              ? t('home.searchPlaceholderAmbient')
              : t('home.searchPlaceholderVoice')
          }
          placeholderTextColor={colors.textSecondary}
          returnKeyType="search"
          style={[
            TYPOGRAPHY.body,
            styles.searchInput,
            { color: colors.textPrimary },
          ]}
        />
        {isSearching ? (
          <ActivityIndicator size="small" color={colors.brandAccent} />
        ) : null}
        {query.length > 0 ? (
          <Pressable
            onPress={() => onChangeQuery('')}
            hitSlop={HIT_SLOP_44}
            style={styles.clearBtn}
            accessibilityLabel="검색어 지우기"
          >
            <X size={16} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      <FlatList
        data={searchResults}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          query.trim().length > 0 && !isSearching ? (
            <View style={styles.emptyWrap}>
              <Text style={[TYPOGRAPHY.subhead, { color: colors.textSecondary }]}>
                검색 결과가 없습니다.
              </Text>
            </View>
          ) : undefined
        }
        renderItem={({ item }) => {
          const loading = isChannelLoading
            ? isChannelLoading(item)
            : quickPlayingId === item.id;
          const playing = Boolean(isChannelPlaying?.(item));
          const subscribed = Boolean(isChannelSubscribed?.(item));
          return (
            <Pressable
              onPress={() => onOpenChannel(item)}
              style={[
                styles.chartRow,
                { borderBottomColor: colors.borderSubtle },
              ]}
              accessibilityLabel={`${item.title} 에피소드 목록 열기`}
            >
              <Pressable
                onPress={(e) => {
                  e?.stopPropagation?.();
                  onOpenChannel(item);
                }}
                accessibilityLabel={`${item.title} 에피소드 목록 열기`}
              >
                <Image
                  source={{ uri: item.artworkUrl }}
                  style={[styles.chartArt, { backgroundColor: colors.bgGrouped }]}
                />
              </Pressable>
              <View style={styles.chartMeta}>
                <Text
                  style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}
                  numberOfLines={1}
                >
                  {item.title}
                </Text>
                <Text
                  style={[TYPOGRAPHY.subhead, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {item.author}
                </Text>
              </View>
              <View style={styles.rowActions}>
                {onToggleSubscribe ? (
                  <Pressable
                    onPress={(e) => {
                      e?.stopPropagation?.();
                      onToggleSubscribe(item);
                    }}
                    hitSlop={HIT_SLOP_44}
                    style={[
                      styles.actionCircleBtn,
                      {
                        backgroundColor: subscribed
                          ? `${colors.accentSuccess}18`
                          : colors.bgGrouped,
                      },
                    ]}
                    accessibilityLabel={
                      subscribed
                        ? `${item.title} 구독 해제`
                        : `${item.title} 구독하기`
                    }
                  >
                    {subscribed ? (
                      <Check
                        size={17}
                        color={colors.accentSuccess}
                        strokeWidth={2.5}
                      />
                    ) : (
                      <Plus
                        size={18}
                        color={colors.brandAccent}
                        strokeWidth={2.4}
                      />
                    )}
                  </Pressable>
                ) : null}

                <Pressable
                  onPress={(e) => {
                    e?.stopPropagation?.();
                    onQuickPlay(item);
                  }}
                  hitSlop={HIT_SLOP_44}
                  style={[
                    styles.actionCircleBtn,
                    {
                      backgroundColor: playing
                        ? `${colors.brandAccent}18`
                        : colors.bgGrouped,
                    },
                  ]}
                  accessibilityLabel={
                    loading
                      ? `${item.title} 불러오는 중`
                      : playing
                      ? `${item.title} 미리보기 일시정지`
                      : `${item.title} 미리보기 재생`
                  }
                >
                  {loading ? (
                    <ActivityIndicator size="small" color={colors.brandAccent} />
                  ) : playing ? (
                    <Pause
                      size={17}
                      color={colors.brandAccent}
                      fill={colors.brandAccent}
                    />
                  ) : (
                    <Play
                      size={17}
                      color={colors.brandAccent}
                      fill={colors.brandAccent}
                      style={{ marginLeft: 2 }}
                    />
                  )}
                </Pressable>
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  searchWrap: {
    flex: 1,
    paddingHorizontal: SPACING.screenPadding,
    gap: 12,
  },
  searchInputRow: {
    height: 44,
    borderRadius: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    height: '100%',
  },
  clearBtn: {
    padding: 4,
  },
  listContent: {
    paddingBottom: 110,
  },
  emptyWrap: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 14,
  },
  chartArt: {
    width: 64,
    height: 64,
    borderRadius: 12,
  },
  chartMeta: {
    flex: 1,
    gap: 3,
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
