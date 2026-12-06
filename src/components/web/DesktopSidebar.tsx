import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  AudioLines,
  Crown,
  Home,
  Library,
  Settings,
  User,
} from 'lucide-react-native';
import { usePro } from '../../context/ProContext';
import { useTheme } from '../../context/ThemeContext';
import { useI18n } from '../../i18n';
import { DESKTOP_SIDEBAR_WIDTH } from '../../hooks/useDesktopLayout';
import { FONTS, RADIUS, TYPOGRAPHY } from '../../theme/tokens';
import { PodnyangiLogo } from '../PodnyangiLogo';

export type DesktopTabKey = 'Home' | 'Voice' | 'Bookmarks' | 'Settings';

interface DesktopSidebarProps {
  activeTab: DesktopTabKey;
  downloadBadgeCount: number;
  onSelectTab: (tab: DesktopTabKey) => void;
}

const NAV_ITEMS: {
  key: DesktopTabKey;
  titleKey: 'tabs.home' | 'tabs.voice' | 'tabs.bookmarks' | 'tabs.settings';
  Icon: React.ComponentType<{ size: number; color: string; strokeWidth?: number }>;
}[] = [
  { key: 'Home', titleKey: 'tabs.home', Icon: Home },
  { key: 'Voice', titleKey: 'tabs.voice', Icon: AudioLines },
  { key: 'Bookmarks', titleKey: 'tabs.bookmarks', Icon: Library },
  { key: 'Settings', titleKey: 'tabs.settings', Icon: Settings },
];

export function DesktopSidebar({
  activeTab,
  downloadBadgeCount,
  onSelectTab,
}: DesktopSidebarProps) {
  const { colors, isDark } = useTheme();
  const { t } = useI18n();
  const { isPro, isAuthenticated, user, openAuthModal, openProGate } = usePro();

  const hoverBg = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(17,24,39,0.05)';
  const activeBg = `${colors.brandAccent}16`;

  return (
    <View
      style={[
        styles.sidebar,
        {
          width: DESKTOP_SIDEBAR_WIDTH,
          backgroundColor: colors.bgGrouped,
          borderRightColor: colors.borderSubtle,
        },
      ]}
    >
      <Pressable
        onPress={() => onSelectTab('Home')}
        style={styles.brandHeader}
        accessibilityRole="button"
        accessibilityLabel="Podcast Books 홈으로 이동"
      >
        <PodnyangiLogo size={34} />
      </Pressable>

      <View style={styles.navSection}>
        {NAV_ITEMS.map(({ key, titleKey, Icon }) => {
          const active = activeTab === key;
          const badge = key === 'Bookmarks' && downloadBadgeCount > 0 ? downloadBadgeCount : 0;

          return (
            <Pressable
              key={key}
              onPress={() => onSelectTab(key)}
              style={(state) => {
                const hovered = Boolean((state as { hovered?: boolean }).hovered);
                return [
                  styles.navItem,
                  {
                    backgroundColor: active
                      ? activeBg
                      : hovered || state.pressed
                        ? hoverBg
                        : 'transparent',
                  },
                ];
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Icon
                size={19}
                color={active ? colors.brandAccent : colors.textSecondary}
                strokeWidth={active ? 2.4 : 2}
              />
              <Text
                style={[
                  TYPOGRAPHY.subhead,
                  styles.navLabel,
                  {
                    color: active ? colors.brandAccent : colors.textPrimary,
                    fontWeight: active ? '700' : '600',
                  },
                ]}
                numberOfLines={1}
              >
                {t(titleKey)}
              </Text>
              {badge > 0 ? (
                <View
                  style={[
                    styles.badge,
                    { backgroundColor: colors.brandAccent },
                  ]}
                >
                  <Text style={styles.badgeText}>{badge}</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      <View style={styles.footer}>
        <Pressable
          onPress={() => {
            if (isPro) {
              openAuthModal();
            } else {
              openProGate(
                'Podcast Books Pro 멤버십',
                '집중모드(반복 문장 파형 분석·제스처), 이북 정독 리더, 일괄 다운로드를 사용할 수 있습니다.'
              );
            }
          }}
          style={({ pressed }) => [
            styles.accountCard,
            {
              backgroundColor: colors.bgElevated,
              borderColor: isPro ? `${colors.accentLoop}55` : colors.borderSubtle,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
          accessibilityRole="button"
        >
          <View
            style={[
              styles.accountIcon,
              {
                backgroundColor: isPro
                  ? `${colors.accentLoop}1E`
                  : `${colors.brandAccent}18`,
              },
            ]}
          >
            {isPro ? (
              <Crown size={16} color={colors.accentLoop} />
            ) : (
              <User size={16} color={colors.brandAccent} />
            )}
          </View>
          <View style={styles.accountMeta}>
            <Text
              style={[
                TYPOGRAPHY.footnote,
                { color: colors.textPrimary, fontWeight: '700' },
              ]}
              numberOfLines={1}
            >
              {isPro ? 'Podcast Books Pro' : '무료 플랜'}
            </Text>
            <Text
              style={[
                TYPOGRAPHY.caption,
                { color: colors.textSecondary, fontWeight: '500' },
              ]}
              numberOfLines={1}
            >
              {isAuthenticated && user?.email
                ? user.email
                : isPro
                  ? '집중모드 · 이북 활성'
                  : 'Pro · 계정 관리'}
            </Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sidebar: {
    height: '100%',
    borderRightWidth: 1,
    paddingHorizontal: 14,
    paddingTop: 18,
    paddingBottom: 16,
    justifyContent: 'space-between',
  },
  brandHeader: {
    paddingHorizontal: 6,
    paddingBottom: 18,
  },
  navSection: {
    flex: 1,
    gap: 6,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: RADIUS.md,
  },
  navLabel: {
    flex: 1,
    fontFamily: FONTS.semiBold,
  },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  footer: {
    paddingTop: 12,
  },
  accountCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
  },
  accountIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountMeta: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
});
