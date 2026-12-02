import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { DESKTOP_SIDEBAR_WIDTH } from '../../hooks/useDesktopLayout';
import { BooksTabParamList } from '../../types/navigation';
import { useBooksPalette } from './booksTheme';

export type SidebarTabKey = keyof BooksTabParamList;

interface DesktopBooksSidebarProps {
  activeTab: SidebarTabKey;
  onSelectTab: (tab: SidebarTabKey) => void;
}

const SIDEBAR_ITEMS: {
  key: SidebarTabKey;
  label: string;
  activeIcon: keyof typeof Ionicons.glyphMap;
  inactiveIcon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    key: 'HomeTab',
    label: '홈',
    activeIcon: 'home',
    inactiveIcon: 'home-outline',
  },
  {
    key: 'DiscoverTab',
    label: '탐색',
    activeIcon: 'compass',
    inactiveIcon: 'compass-outline',
  },
  {
    key: 'LibraryTab',
    label: '보관함',
    activeIcon: 'library',
    inactiveIcon: 'library-outline',
  },
  {
    key: 'SettingsTab',
    label: '설정',
    activeIcon: 'settings',
    inactiveIcon: 'settings-outline',
  },
];

export const DesktopBooksSidebar: React.FC<DesktopBooksSidebarProps> = React.memo(({
  activeTab,
  onSelectTab,
}) => {
  const p = useBooksPalette();

  return (
    <View
      style={[
        styles.sidebar,
        {
          width: DESKTOP_SIDEBAR_WIDTH,
          backgroundColor: p.bgGrouped,
          borderRightColor: p.separator,
        },
      ]}
    >
      <Pressable
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          onSelectTab('HomeTab');
        }}
        style={styles.brandHeader}
        accessibilityRole="button"
        accessibilityLabel="Loopy Books 홈"
      >
        <View style={[styles.brandMark, { backgroundColor: p.accent }]}>
          <Ionicons name="headset" size={18} color="#FFFFFF" />
        </View>
        <Text style={[styles.brandTitle, { color: p.textPrimary }]} numberOfLines={1}>
          Loopy Books
        </Text>
      </Pressable>

      <View style={styles.navList}>
        {SIDEBAR_ITEMS.map((item) => {
          const isActive = activeTab === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                onSelectTab(item.key);
              }}
              style={(state) => {
                const hovered = Boolean((state as { hovered?: boolean }).hovered);
                return [
                  styles.navItem,
                  {
                    backgroundColor: isActive
                      ? p.accentTint
                      : hovered || state.pressed
                        ? p.bgSearch
                        : 'transparent',
                  },
                ];
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
            >
              <Ionicons
                name={isActive ? item.activeIcon : item.inactiveIcon}
                size={21}
                color={isActive ? p.accent : p.textSecondary}
              />
              <Text
                style={[
                  styles.navLabel,
                  {
                    color: isActive ? p.accent : p.textPrimary,
                    fontWeight: isActive ? '700' : '500',
                  },
                ]}
                numberOfLines={1}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
});

DesktopBooksSidebar.displayName = 'DesktopBooksSidebar';

const styles = StyleSheet.create({
  sidebar: {
    borderRightWidth: StyleSheet.hairlineWidth,
    paddingTop: 20,
    paddingHorizontal: 14,
    paddingBottom: 20,
  },
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    marginBottom: 16,
    minHeight: 44,
  },
  brandMark: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  navList: {
    gap: 4,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 46,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  navLabel: {
    fontSize: 16,
  },
});
