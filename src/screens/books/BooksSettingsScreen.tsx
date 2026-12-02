import React, { useCallback } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getStudyRegionOption } from '../../constants/languages';
import { GOAL_PRESETS, LEVEL_LABELS } from '../../constants/taxonomy';
import { useBooks } from '../../context/BooksContext';
import { useOfflineDownloads } from '../../services/offlineDownloadService';
import { useEpisodeBookmarks } from '../../services/episodeBookmarkService';
import { SettingsContent } from '../../components/SettingsContent';
import { useBooksPalette } from '../../components/books/booksTheme';

export const BooksSettingsScreen: React.FC = () => {
  const p = useBooksPalette();
  const insets = useSafeAreaInsets();
  const {
    profile,
    selectedRegion,
    openGoalModal,
    openCountryPicker,
    settings,
    onUpdateSettings,
    sleepTimerMinutes,
    sleepTimerRemainingSeconds,
    onSetSleepTimer,
  } = useBooks();

  const { completedDownloads, totalBytes, clearAllDownloads, formatBytes } =
    useOfflineDownloads();
  const {
    bookmarks: episodeBookmarks,
    clearAllEpisodeBookmarks,
  } = useEpisodeBookmarks();

  const audioDownloadsCount = completedDownloads.filter((d) =>
    Boolean(d.audioLocalUri)
  ).length;

  const regionOption = getStudyRegionOption(selectedRegion);

  const firstGoalTitle =
    GOAL_PRESETS.find((g) => profile.selectedGoalIds.includes(g.id))?.title ??
    LEVEL_LABELS[profile.level];

  const handleClearAll = useCallback(() => {
    if (completedDownloads.length === 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (Platform.OS === 'web') {
      void clearAllDownloads();
      return;
    }
    Alert.alert(
      '전체 다운로드 삭제',
      `오프라인 저장된 ${completedDownloads.length}개 에피소드(${formatBytes(totalBytes)})를 모두 삭제할까요?`,
      [
        { text: '취소', style: 'cancel' },
        {
          text: '모두 삭제',
          style: 'destructive',
          onPress: () => {
            void clearAllDownloads();
          },
        },
      ]
    );
  }, [clearAllDownloads, completedDownloads.length, formatBytes, totalBytes]);

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: p.bgGrouped, paddingTop: Math.max(insets.top, 12) + 8 },
      ]}
    >
      <Text style={[styles.largeTitle, { color: p.textPrimary }]}>설정</Text>

      <Pressable
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          openCountryPicker();
        }}
        style={({ pressed }) => [
          styles.goalCard,
          { backgroundColor: p.bgCard, opacity: pressed ? 0.78 : 1 },
        ]}
        accessibilityRole="button"
        accessibilityLabel="학습 언어 선택"
      >
        <Text style={[styles.goalLabel, { color: p.textPrimary }]}>
          학습 언어
        </Text>
        <View style={styles.goalRight}>
          <Text
            style={[styles.goalValue, { color: p.textSecondary }]}
            numberOfLines={1}
          >
            {`${regionOption.flag} ${regionOption.name}`}
          </Text>
          <Ionicons name="chevron-forward" size={18} color={p.textTertiary} />
        </View>
      </Pressable>

      <Pressable
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          openGoalModal();
        }}
        style={({ pressed }) => [
          styles.goalCard,
          { backgroundColor: p.bgCard, opacity: pressed ? 0.78 : 1 },
        ]}
        accessibilityRole="button"
        accessibilityLabel="학습 목표 및 난이도 재설정"
      >
        <Text style={[styles.goalLabel, { color: p.textPrimary }]}>
          학습 목표
        </Text>
        <View style={styles.goalRight}>
          <Text
            style={[styles.goalValue, { color: p.textSecondary }]}
            numberOfLines={1}
          >
            {`${LEVEL_LABELS[profile.level]} · ${firstGoalTitle}`}
          </Text>
          <Ionicons name="chevron-forward" size={18} color={p.textTertiary} />
        </View>
      </Pressable>

      {/* 에피소드 북마크 관리 카드 */}
      <View style={[styles.storageCard, { backgroundColor: p.bgCard }]}>
        <View style={styles.storageInfo}>
          <Text style={[styles.goalLabel, { color: p.textPrimary }]}>
            에피소드 북마크
          </Text>
          <Text style={[styles.storageSub, { color: p.textSecondary }]}>
            {episodeBookmarks.length}개 저장됨
          </Text>
        </View>

        <Pressable
          onPress={() => {
            if (episodeBookmarks.length === 0) return;
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            if (Platform.OS === 'web') {
              void clearAllEpisodeBookmarks();
              return;
            }
            Alert.alert(
              '북마크 모두 삭제',
              `저장된 에피소드 북마크 ${episodeBookmarks.length}개를 모두 삭제할까요?`,
              [
                { text: '취소', style: 'cancel' },
                {
                  text: '모두 삭제',
                  style: 'destructive',
                  onPress: () => {
                    void clearAllEpisodeBookmarks();
                  },
                },
              ]
            );
          }}
          disabled={episodeBookmarks.length === 0}
          style={({ pressed }) => [
            styles.clearBtn,
            {
              backgroundColor:
                episodeBookmarks.length > 0 ? p.accentTint : p.bgSearch,
              opacity: pressed ? 0.75 : 1,
            },
          ]}
          accessibilityRole="button"
          accessibilityState={{ disabled: episodeBookmarks.length === 0 }}
        >
          <Text
            style={[
              styles.clearBtnText,
              {
                color:
                  episodeBookmarks.length > 0 ? p.accent : p.textTertiary,
              },
            ]}
          >
            모두 삭제
          </Text>
        </Pressable>
      </View>

      {/* P1 #7: Offline Download Storage Summary Card (shown only when real audio files exist) */}
      {(audioDownloadsCount > 0 || totalBytes > 0) && (
      <View style={[styles.storageCard, { backgroundColor: p.bgCard }]}>
        <View style={styles.storageInfo}>
          <Text style={[styles.goalLabel, { color: p.textPrimary }]}>
            오프라인 저장 공간
          </Text>
          <Text style={[styles.storageSub, { color: p.textSecondary }]}>
            {completedDownloads.length}개 에피소드 · {formatBytes(totalBytes)}
          </Text>
        </View>

        <Pressable
          onPress={handleClearAll}
          disabled={completedDownloads.length === 0}
          style={({ pressed }) => [
            styles.clearBtn,
            {
              backgroundColor:
                completedDownloads.length > 0 ? p.accentTint : p.bgSearch,
              opacity: pressed ? 0.75 : 1,
            },
          ]}
          accessibilityRole="button"
          accessibilityState={{ disabled: completedDownloads.length === 0 }}
        >
          <Text
            style={[
              styles.clearBtnText,
              {
                color:
                  completedDownloads.length > 0 ? p.accent : p.textTertiary,
              },
            ]}
          >
            모두 삭제
          </Text>
        </Pressable>
      </View>
      )}

      <View style={styles.settingsBody}>
        <SettingsContent
          settings={settings}
          onUpdateSettings={onUpdateSettings}
          sleepTimerMinutes={sleepTimerMinutes}
          sleepTimerRemainingSeconds={sleepTimerRemainingSeconds}
          onSetSleepTimer={onSetSleepTimer}
          isActiveScreen={true}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  largeTitle: {
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -0.4,
    paddingHorizontal: 20,
    marginBottom: 14,
  },
  goalCard: {
    marginHorizontal: 16,
    marginBottom: 12,
    paddingHorizontal: 16,
    minHeight: 52,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  goalLabel: {
    fontSize: 17,
    fontWeight: '500',
    marginRight: 12,
  },
  goalRight: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  goalValue: {
    fontSize: 15,
    flexShrink: 1,
    textAlign: 'right',
  },
  storageCard: {
    marginHorizontal: 16,
    marginBottom: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 58,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  storageInfo: {
    flex: 1,
    paddingRight: 10,
  },
  storageSub: {
    marginTop: 2,
    fontSize: 13,
  },
  clearBtn: {
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  settingsBody: {
    flex: 1,
  },
});
