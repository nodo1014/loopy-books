import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ACCENT_COLORS } from '../../theme/tokens';

export interface RepeatLoopIconProps {
  size?: number;
  isRepeatOn?: boolean;
  repeatCount?: number;
  inactiveColor?: string;
  activeColor?: string;
}

/**
 * 정원형 구간 반복(`sync`) 아이콘 내부 정중앙에 반복 횟수(`∞` 또는 숫자)를 함께 표시합니다.
 */
export const RepeatLoopIcon: React.FC<RepeatLoopIconProps> = React.memo(({
  size = 32,
  isRepeatOn = false,
  repeatCount = 0,
  inactiveColor = '#e4e4e7',
  activeColor = ACCENT_COLORS.rose.primary,
}) => {
  const color = isRepeatOn ? activeColor : inactiveColor;
  const isInfinity = repeatCount === 0;
  const isTwoDigits = repeatCount >= 10;

  const fontSize = isInfinity
    ? Math.max(9, Math.round(size * 0.375))
    : isTwoDigits
    ? Math.max(8, Math.round(size * 0.28))
    : Math.max(9, Math.round(size * 0.33));
  const lineHeight = fontSize + 2;

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name="sync" size={size} color={color} />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, localStyles.labelOverlay]}>
        <Text
          style={[
            localStyles.labelText,
            {
              color,
              fontSize,
              lineHeight,
            },
          ]}
        >
          {isInfinity ? '∞' : `${repeatCount}`}
        </Text>
      </View>
    </View>
  );
});

RepeatLoopIcon.displayName = 'RepeatLoopIcon';

const localStyles = StyleSheet.create({
  labelOverlay: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelText: {
    fontWeight: '800',
    letterSpacing: -0.3,
    textAlign: 'center',
    includeFontPadding: false,
  },
});
