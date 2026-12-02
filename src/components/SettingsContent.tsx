import React, { useMemo, useState, useEffect } from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { AppSettings } from '../types';
import { useTheme, ThemeTokens } from '../theme';
import {
  SettingsTab,
  SettingsTabBar,
  SettingsGeneralTab,
  SettingsPlaybackTab,
  SettingsSubtitlesTab,
} from './settings';

export interface SettingsContentProps {
  settings: AppSettings;
  onUpdateSettings: (newSettings: Partial<AppSettings>) => void;
  /** @deprecated Paywall removed; kept optional for legacy callers */
  onOpenPaywall?: () => void;
  isInsideModal?: boolean;
  onTriggerSync50Channels?: () => void;
  sleepTimerMinutes?: number | null;
  sleepTimerRemainingSeconds?: number | null;
  onSetSleepTimer?: (minutes: number | null) => void;
  initialTab?: SettingsTab;
  initialTabNonce?: number;
  isActiveScreen?: boolean;
}

export const SettingsContent: React.FC<SettingsContentProps> = React.memo(({
  settings,
  onUpdateSettings,
  isInsideModal = false,
  onTriggerSync50Channels,
  initialTab = 'general',
  initialTabNonce,
  isActiveScreen = true,
}) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => getSettingsSharedStyles(colors, isDark), [colors, isDark]);
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab, initialTabNonce]);

  const playerViewMode: 'all' | 'immersive' =
    settings.landscapeViewMode === 'all' || settings.landscapeViewMode === 'no-playbar'
      ? 'all'
      : 'immersive';

  return (
    <View style={[styles.container, isInsideModal && styles.containerInsideModal]}>
      {/* 🧭 고대비 탭 네비게이션 바 */}
      <SettingsTabBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        colors={colors}
        isDark={isDark}
      />

      <ScrollView
        contentContainerStyle={[styles.list, isInsideModal && styles.listInsideModal]}
        showsVerticalScrollIndicator={false}
      >
        {activeTab === 'general' && (
          <SettingsGeneralTab
            settings={settings}
            onUpdateSettings={onUpdateSettings}
            styles={styles}
            colors={colors}
            isDark={isDark}
            isActiveScreen={isActiveScreen}
          />
        )}

        {activeTab === 'playback' && (
          <SettingsPlaybackTab
            settings={settings}
            onUpdateSettings={onUpdateSettings}
            styles={styles}
            colors={colors}
            isDark={isDark}
            playerViewMode={playerViewMode}
          />
        )}

        {activeTab === 'subtitles' && (
          <SettingsSubtitlesTab
            settings={settings}
            onUpdateSettings={onUpdateSettings}
            styles={styles}
            colors={colors}
            isDark={isDark}
          />
        )}
      </ScrollView>
    </View>
  );
});

SettingsContent.displayName = 'SettingsContent';

const getSettingsSharedStyles = (colors: ThemeTokens, isDark: boolean) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    containerInsideModal: {
      backgroundColor: 'transparent',
    },
    list: {
      paddingHorizontal: 0,
      paddingTop: 8,
      paddingBottom: 48,
    },
    listInsideModal: {
      paddingHorizontal: 0,
      paddingTop: 4,
      paddingBottom: 24,
    },
    /* ⭐️ iOS Grouped 카드 스타일 */
    card: {
      backgroundColor: isDark ? colors.surface : '#ffffff',
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: 16,
      overflow: 'hidden',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0.25 : 0.04,
      shadowRadius: 8,
      elevation: 2,
    },
    cardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingTop: 16,
      paddingBottom: 12,
    },
    cardHeaderIconWrap: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 10,
    },
    cardHeaderTitle: {
      color: colors.textPrimary,
      fontSize: 18,
      lineHeight: 24,
      fontWeight: '700',
      letterSpacing: -0.4,
    },
    cardBodyPadding: {
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    cardDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
      marginHorizontal: 16,
    },
    settingsRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 13,
      minHeight: 52,
    },
    actionRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 14,
      minHeight: 52,
    },
    actionRowRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    actionRowValue: {
      color: colors.textSecondary,
      fontSize: 17,
      lineHeight: 22,
      fontWeight: '400',
      letterSpacing: -0.2,
    },
    labelCol: {
      flex: 1,
      paddingRight: 14,
    },
    columnHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 4,
    },
    settingLabel: {
      color: colors.textPrimary,
      fontSize: 17,
      lineHeight: 22,
      fontWeight: '500',
      letterSpacing: -0.3,
    },
    statusValueText: {
      color: colors.textSecondary,
      fontSize: 17,
      lineHeight: 22,
      fontWeight: '400',
      letterSpacing: -0.2,
    },
    settingSubLabel: {
      color: colors.textSecondary,
      fontSize: 13,
      lineHeight: 18,
      fontWeight: '400',
      marginTop: 3,
    },
    chipsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 10,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 14,
      paddingVertical: 10,
      minHeight: 44,
      borderRadius: 22,
      backgroundColor: colors.surfaceSecondary,
      borderWidth: 1,
      borderColor: colors.border,
    },
    chipActive: {
      backgroundColor: isDark ? '#ffffff' : '#0f172a',
      borderColor: isDark ? '#ffffff' : '#0f172a',
    },
    chipText: {
      color: colors.textSecondary,
      fontSize: 14,
      lineHeight: 18,
      fontWeight: '500',
      letterSpacing: -0.2,
    },
    chipTextActive: {
      color: isDark ? '#0f0f0f' : '#ffffff',
      fontWeight: '700',
    },
    proCard: {
      padding: 16,
      backgroundColor: isDark ? 'rgba(56, 189, 248, 0.08)' : '#f0f9ff',
      borderColor: isDark ? 'rgba(56, 189, 248, 0.3)' : '#bae6fd',
    },
    proHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 8,
    },
    proBadge: {
      backgroundColor: isDark ? '#38bdf8' : '#0284c7',
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
    },
    proBadgeText: {
      color: '#ffffff',
      fontSize: 13,
      fontWeight: '800',
    },
    proTitle: {
      color: colors.textPrimary,
      fontSize: 18,
      lineHeight: 24,
      fontWeight: '700',
      letterSpacing: -0.4,
    },
    proSub: {
      color: colors.textSecondary,
      fontSize: 13,
      lineHeight: 19,
      marginBottom: 14,
    },
    proCtaBtn: {
      alignSelf: 'flex-start',
      backgroundColor: isDark ? '#38bdf8' : '#0284c7',
      paddingHorizontal: 18,
      paddingVertical: 11,
      minHeight: 44,
      justifyContent: 'center',
      alignItems: 'center',
      borderRadius: 22,
    },
    proCtaText: {
      color: '#ffffff',
      fontSize: 14,
      fontWeight: '700',
    },
    footerWrap: {
      alignItems: 'center',
      paddingVertical: 20,
      gap: 6,
    },
    footerVersion: {
      color: colors.textMuted,
      fontSize: 13,
      lineHeight: 18,
      fontWeight: '600',
    },
    footerDesc: {
      color: colors.textMuted,
      fontSize: 13,
      lineHeight: 18,
    },
  });
