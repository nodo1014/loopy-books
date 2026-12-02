import React from 'react';
import { View, Text, Switch, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../../theme';

export interface SettingsRowProps {
  title: string;
  subtitle?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  iconColor?: string;
  value?: string;
  badge?: string;
  badgeColor?: string;
  chevron?: boolean;
  toggle?: {
    value: boolean;
    onChange: (val: boolean) => void;
    disabled?: boolean;
  };
  destructive?: boolean;
  last?: boolean;
  disabled?: boolean;
  onPress?: () => void;
}

/**
 * ⭐️ iOS Inset Grouped Row (설정 앱 표준 1줄 행)
 * - 좌측: 30×30pt 스퀘어 아이콘 (코너 7pt)
 * - 중앙: 17pt 본문 타이틀 (단 1줄 원칙)
 * - 우측: 17pt 회색값 + 14pt 쉐브론 또는 순정 초록 스위치 (#34C759)
 * - 인셋 구분선: 아이콘 뒤(좌측 58pt)부터 시작하는 0.5pt hairline
 */
export const SettingsRow: React.FC<SettingsRowProps> = ({
  title,
  subtitle,
  icon,
  iconColor,
  value,
  badge,
  badgeColor = '#0A84FF',
  chevron,
  toggle,
  destructive,
  last,
  disabled,
  onPress,
}) => {
  const { isDark } = useTheme();

  const handlePress = () => {
    if (disabled || !onPress) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onPress();
  };

  const content = (
    <View style={[styles.row, disabled && styles.rowDisabled]}>
      {/* 30x30pt 컬러 스퀘어 아이콘 */}
      {Boolean(icon) && (
        <View style={[styles.iconWrap, { backgroundColor: iconColor || '#0A84FF' }]}>
          <Ionicons name={icon as any} size={17} color="#FFFFFF" />
        </View>
      )}

      {/* 중앙 타이틀 & 옵셔널 1줄 서브타이틀 */}
      <View
        style={[
          styles.body,
          !last && [styles.bodyBorder, isDark ? styles.bodyBorderDark : styles.bodyBorderLight],
        ]}
      >
        <View style={styles.titleWrap}>
          <View style={styles.titleRow}>
            <Text
              style={[
                styles.titleText,
                isDark && styles.titleTextDark,
                destructive && styles.titleDestructive,
              ]}
              numberOfLines={1}
            >
              {title}
            </Text>
            {Boolean(badge) && (
              <View style={[styles.badgeWrap, { backgroundColor: badgeColor }]}>
                <Text style={styles.badgeText}>{badge}</Text>
              </View>
            )}
          </View>
          {Boolean(subtitle) && (
            <Text style={[styles.subtitleText, isDark && styles.subtitleTextDark]} numberOfLines={1}>
              {subtitle}
            </Text>
          )}
        </View>

        {/* 우측 조작계: 값 + 쉐브론 또는 토글 스위치 */}
        <View style={styles.rightWrap}>
          {Boolean(value) && (
            <Text style={[styles.valueText, isDark && styles.valueTextDark]}>
              {value}
            </Text>
          )}

          {Boolean(toggle) && (
            <Switch
              value={toggle!.value}
              onValueChange={(val) => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                toggle!.onChange(val);
              }}
              disabled={toggle!.disabled || disabled}
              trackColor={{ false: isDark ? '#39393d' : '#e9e9ea', true: '#34c759' }}
              thumbColor="#FFFFFF"
              ios_backgroundColor={isDark ? '#39393d' : '#e9e9ea'}
            />
          )}

          {Boolean(chevron && !toggle) && (
            <Ionicons
              name="chevron-forward"
              size={15}
              color={isDark ? 'rgba(235, 235, 245, 0.3)' : 'rgba(60, 60, 67, 0.3)'}
            />
          )}
        </View>
      </View>
    </View>
  );

  if (onPress && !toggle) {
    return (
      <TouchableOpacity onPress={handlePress} activeOpacity={0.6} disabled={disabled}>
        {content}
      </TouchableOpacity>
    );
  }

  return content;
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingLeft: 16,
  },
  rowDisabled: {
    opacity: 0.5,
  },
  iconWrap: {
    width: 30,
    height: 30,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  body: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingRight: 16,
    paddingVertical: 10,
  },
  bodyBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  bodyBorderLight: {
    borderBottomColor: 'rgba(60, 60, 67, 0.2)',
  },
  bodyBorderDark: {
    borderBottomColor: 'rgba(84, 84, 88, 0.55)',
  },
  titleWrap: {
    flex: 1,
    paddingRight: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  titleText: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '400',
    color: '#000000',
    letterSpacing: -0.2,
  },
  titleTextDark: {
    color: '#FFFFFF',
  },
  titleDestructive: {
    color: '#FF3B30',
  },
  subtitleText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: 'rgba(60, 60, 67, 0.6)',
    marginTop: 2,
    letterSpacing: -0.1,
  },
  subtitleTextDark: {
    color: 'rgba(235, 235, 245, 0.5)',
  },
  rightWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  valueText: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '400',
    color: 'rgba(60, 60, 67, 0.6)',
    letterSpacing: -0.2,
  },
  valueTextDark: {
    color: 'rgba(235, 235, 245, 0.55)',
  },
  badgeWrap: {
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
});
