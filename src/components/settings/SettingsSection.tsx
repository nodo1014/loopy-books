import React, { ReactNode } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../theme';

export interface SettingsSectionProps {
  header?: string;
  footer?: string;
  children: ReactNode;
}

/**
 * ⭐️ iOS Inset Grouped Section (설정 앱 표준 섹션)
 * - 상단: 13pt Footnote 회색 대문자 헤더
 * - 중앙: 모서리 12pt 인셋 그룹 카드 (#1C1C1E)
 * - 하단: 13pt Footnote 회색 설명 푸터
 */
export const SettingsSection: React.FC<SettingsSectionProps> = ({ header, footer, children }) => {
  const { isDark } = useTheme();

  return (
    <View style={styles.sectionWrap}>
      {Boolean(header) && (
        <Text style={[styles.headerText, isDark && styles.headerTextDark]}>
          {header}
        </Text>
      )}
      <View style={[styles.card, isDark ? styles.cardDark : styles.cardLight]}>
        {children}
      </View>
      {Boolean(footer) && (
        <Text style={[styles.footerText, isDark && styles.footerTextDark]}>
          {footer}
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  sectionWrap: {
    marginTop: 22,
    marginBottom: 4,
  },
  headerText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    color: 'rgba(60, 60, 67, 0.6)',
    marginLeft: 16,
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: -0.1,
  },
  headerTextDark: {
    color: 'rgba(235, 235, 245, 0.55)',
  },
  card: {
    borderRadius: 12,
    marginHorizontal: 16,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  cardLight: {
    backgroundColor: '#FFFFFF',
    borderColor: 'rgba(60, 60, 67, 0.15)',
  },
  cardDark: {
    backgroundColor: '#1C1C1E', // iOS secondarySystemGroupedBackground
    borderColor: 'rgba(84, 84, 88, 0.45)',
  },
  footerText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    color: 'rgba(60, 60, 67, 0.6)',
    marginHorizontal: 16,
    marginTop: 6,
    letterSpacing: -0.1,
  },
  footerTextDark: {
    color: 'rgba(235, 235, 245, 0.5)',
  },
});
