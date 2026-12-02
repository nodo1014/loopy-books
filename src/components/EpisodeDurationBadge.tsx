import React from 'react';
import {
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { Pause, Play } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import { HIT_SLOP_44 } from '../theme/tokens';
import { formatDurationBadge } from '../utils/formatTime';

export interface EpisodeDurationBadgeProps {
  durationSec: number;
  isPlaying?: boolean;
  isCurrent?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  size?: 'small' | 'medium';
}

// Exact Apple Podcasts signature purple sampled from iOS: #7323D8
// In Dark Mode: high-contrast, luminous lilac purple: #C084FC
const PURPLE_LIGHT = '#7323D8';
const PURPLE_DARK = '#C084FC';
const BG_LIGHT = '#F2F2F7';
const BG_DARK = '#262135';

export function EpisodeDurationBadge({
  durationSec,
  isPlaying = false,
  isCurrent = false,
  onPress,
  style,
  size = 'medium',
}: EpisodeDurationBadgeProps) {
  const { isDark } = useTheme();
  const text = formatDurationBadge(durationSec);
  if (!text) return null;

  const badgeColor = isDark ? PURPLE_DARK : PURPLE_LIGHT;
  const isSmall = size === 'small';
  const iconSize = isSmall ? 10 : 11;

  const content = (
    <View
      style={[
        styles.badge,
        isSmall ? styles.badgeSmall : styles.badgeMedium,
        { backgroundColor: isDark ? BG_DARK : BG_LIGHT },
        isCurrent && (isDark ? styles.currentDark : styles.currentLight),
        style,
      ]}
      accessibilityRole="text"
      accessibilityLabel={`재생 시간 ${text}${isCurrent && isPlaying ? ', 재생 중' : ''}`}
    >
      {isCurrent && isPlaying ? (
        <Pause size={iconSize} color={badgeColor} fill={badgeColor} />
      ) : (
        <Play size={iconSize} color={badgeColor} fill={badgeColor} />
      )}
      <Text
        style={[
          styles.badgeText,
          isSmall ? styles.badgeTextSmall : styles.badgeTextMedium,
          { color: badgeColor },
        ]}
      >
        {text}
      </Text>
    </View>
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        hitSlop={HIT_SLOP_44}
        style={({ pressed }) => [{ opacity: pressed ? 0.75 : 1 }]}
        accessibilityRole="button"
      >
        {content}
      </Pressable>
    );
  }

  return content;
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 999,
  },
  badgeMedium: {
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    gap: 5,
  },
  badgeSmall: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    gap: 4,
  },
  badgeText: {
    fontWeight: '700',
    letterSpacing: -0.2,
    includeFontPadding: false,
  },
  badgeTextMedium: {
    fontSize: 13.5,
    lineHeight: 17,
  },
  badgeTextSmall: {
    fontSize: 12,
    lineHeight: 15,
  },
  currentLight: {
    backgroundColor: '#EDE5F7',
    borderWidth: 1,
    borderColor: '#7323D833',
  },
  currentDark: {
    backgroundColor: '#35224D',
    borderWidth: 1,
    borderColor: '#C084FC44',
  },
});
