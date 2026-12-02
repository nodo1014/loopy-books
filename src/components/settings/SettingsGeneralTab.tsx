import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import * as Haptics from 'expo-haptics';
import { ThemeMode } from '../../types';
import { useTheme } from '../../theme';
import { SettingsGeneralTabProps } from './types';
import { SettingsSection } from './SettingsSection';
import { SettingsRow } from './SettingsRow';
import { showActionSheet } from './actionSheetHelper';
import { RemoteConfigService, RemoteAppVersionInfo } from '../../services/remoteConfigService';
import {
  APP_VERSION,
  APP_VERSION_DISPLAY,
  compareVersions,
} from '../../constants/appVersion';
import { VersionHistoryModal } from './VersionHistoryModal';

export const SettingsGeneralTab: React.FC<SettingsGeneralTabProps> = React.memo(({
  onUpdateSettings,
}) => {
  const { themeMode, setThemeMode, isDark } = useTheme();
  const [remoteVersionInfo, setRemoteVersionInfo] = useState<RemoteAppVersionInfo | null>(null);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState<boolean>(false);
  const [isVersionModalVisible, setIsVersionModalVisible] = useState<boolean>(false);

  useEffect(() => {
    RemoteConfigService.getVersionInfo().then((info) => {
      if (info) setRemoteVersionInfo(info);
    }).catch(() => {});
  }, []);

  const handleCheckUpdate = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setIsCheckingUpdate(true);
    try {
      const info = await RemoteConfigService.checkLatestVersion();
      if (info) setRemoteVersionInfo(info);
    } finally {
      setIsCheckingUpdate(false);
    }
  }, []);

  const hasUpdate = Boolean(
    remoteVersionInfo?.latestVersion &&
      compareVersions(remoteVersionInfo.latestVersion, APP_VERSION) > 0
  );

  const handleSelectTheme = () => {
    showActionSheet({
      title: '화면 테마',
      options: [
        { label: '시스템 설정에 맞춤', value: 'system' as ThemeMode },
        { label: '라이트 모드', value: 'light' as ThemeMode },
        { label: '다크 모드', value: 'dark' as ThemeMode },
      ],
      currentValue: themeMode,
      onSelect: (val) => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        setThemeMode(val);
        onUpdateSettings({ themeMode: val });
      },
    });
  };

  const themeLabel =
    themeMode === 'system'
      ? '시스템 설정'
      : themeMode === 'light'
      ? '라이트 모드'
      : '다크 모드';

  return (
    <View style={styles.tabContent}>
      {/* 섹션 1: 화면 디스플레이 */}
      <SettingsSection header="화면">
        <SettingsRow
          icon="moon"
          iconColor="#5E5CE6"
          title="화면 모드"
          value={themeLabel}
          chevron
          last
          onPress={handleSelectTheme}
        />
      </SettingsSection>

      {/* 섹션 2: 앱 정보 & 버전 */}
      <SettingsSection header="앱 정보">
        <SettingsRow
          icon="information-circle"
          iconColor="#0A84FF"
          title="현재 버전"
          value={isCheckingUpdate ? '확인 중...' : APP_VERSION_DISPLAY}
          badge={hasUpdate ? 'NEW' : undefined}
          badgeColor="#34C759"
          onPress={handleCheckUpdate}
        />
        <SettingsRow
          icon="sparkles"
          iconColor="#AF52DE"
          title="업데이트 내역"
          value={`v${APP_VERSION}`}
          chevron
          last
          onPress={() => setIsVersionModalVisible(true)}
        />
      </SettingsSection>

      {/* 앱 버전 정보 푸터 */}
      <View style={styles.footerWrap}>
        <Text style={[styles.footerVersion, isDark && styles.footerTextDark]}>
          Loopy Web Media Player {APP_VERSION_DISPLAY}
        </Text>
        <Text style={[styles.footerDesc, isDark && styles.footerTextDark]}>
          스마트 웹 미디어 감지 및 범용 플레이리스트 루퍼
        </Text>
      </View>

      <VersionHistoryModal
        visible={isVersionModalVisible}
        onClose={() => setIsVersionModalVisible(false)}
        remoteVersionInfo={remoteVersionInfo}
        isCheckingUpdate={isCheckingUpdate}
        onCheckUpdate={handleCheckUpdate}
      />
    </View>
  );
});

SettingsGeneralTab.displayName = 'SettingsGeneralTab';

const styles = StyleSheet.create({
  tabContent: {
    paddingBottom: 24,
  },
  footerWrap: {
    alignItems: 'center',
    paddingVertical: 20,
    gap: 4,
  },
  footerVersion: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(60, 60, 67, 0.6)',
  },
  footerDesc: {
    fontSize: 11,
    color: 'rgba(60, 60, 67, 0.45)',
  },
  footerTextDark: {
    color: 'rgba(235, 235, 245, 0.45)',
  },
});
