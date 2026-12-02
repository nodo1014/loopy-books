import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import * as Haptics from 'expo-haptics';
import { ThemeTokens } from '../../theme';
import { SettingsTab, SettingsTabItem } from './types';

export const SETTINGS_TABS: SettingsTabItem[] = [
  { key: 'general', label: '일반', icon: 'options-outline', activeIcon: 'options' },
  { key: 'playback', label: '플레이어 및 제스처', icon: 'play-circle-outline', activeIcon: 'play-circle' },
  { key: 'subtitles', label: '자막·언어', icon: 'chatbubble-ellipses-outline', activeIcon: 'chatbubble-ellipses' },
];

interface Props {
  activeTab: SettingsTab;
  onSelectTab: (tab: SettingsTab) => void;
  colors: ThemeTokens;
  isDark: boolean;
}

/**
 * ⭐️ iOS 순정 Segmented Control 스타일 탭바
 * - 가로 스크롤 대신 한눈에 들어오는 4분할 세그먼트 컨트롤
 * - 비활성: 은은한 회색 라벨 / 활성: 화이트·다크 그레이 솔리드 필
 */
export const SettingsTabBar: React.FC<Props> = React.memo(({
  activeTab,
  onSelectTab,
  isDark,
}) => {
  return (
    <View style={styles.container}>
      <View style={[styles.segmentedTrack, isDark ? styles.segmentedTrackDark : styles.segmentedTrackLight]}>
        {SETTINGS_TABS.map((tab) => {
          const isActive = tab.key === activeTab;
          return (
            <TouchableOpacity
              key={tab.key}
              style={[
                styles.segmentItem,
                isActive && (isDark ? styles.segmentItemActiveDark : styles.segmentItemActiveLight),
              ]}
              onPress={() => {
                Haptics.selectionAsync();
                onSelectTab(tab.key);
              }}
              activeOpacity={0.7}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              accessibilityLabel={`${tab.label} 설정`}
            >
              <Text
                style={[
                  styles.segmentLabel,
                  isDark ? styles.segmentLabelDark : styles.segmentLabelLight,
                  isActive && (isDark ? styles.segmentLabelActiveDark : styles.segmentLabelActiveLight),
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
});

SettingsTabBar.displayName = 'SettingsTabBar';

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 6,
  },
  segmentedTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 9,
    padding: 2,
    minHeight: 34,
  },
  segmentedTrackLight: {
    backgroundColor: 'rgba(120, 120, 128, 0.16)',
  },
  segmentedTrackDark: {
    backgroundColor: 'rgba(120, 120, 128, 0.26)',
  },
  segmentItem: {
    flex: 1,
    paddingVertical: 6,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 7,
  },
  segmentItemActiveLight: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.15,
    shadowRadius: 2.5,
    elevation: 2,
  },
  segmentItemActiveDark: {
    backgroundColor: '#636366',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.35,
    shadowRadius: 2.5,
    elevation: 2,
  },
  segmentLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    letterSpacing: -0.2,
  },
  segmentLabelLight: {
    color: 'rgba(60, 60, 67, 0.65)',
  },
  segmentLabelDark: {
    color: 'rgba(235, 235, 245, 0.65)',
  },
  segmentLabelActiveLight: {
    color: '#000000',
    fontWeight: '600',
  },
  segmentLabelActiveDark: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
});
