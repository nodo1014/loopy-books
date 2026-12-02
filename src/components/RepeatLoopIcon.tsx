import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

interface RepeatLoopIconProps {
  isRepeatOn: boolean;
  repeatCount?: number;
  size?: number;
  inactiveColor: string;
  activeColor?: string;
}

const CIRCULAR_ARROW_PATH =
  'M 19.90 28.92 A 2.75 2.75 0 0 1 15.39 25.77 A 42.25 42.25 0 0 1 92.09 46.32 L 99.31 45.69 L 90.61 61.00 L 79.39 47.43 L 86.61 46.80 A 36.75 36.75 0 0 0 19.90 28.92 Z';

export function RepeatLoopIcon({
  isRepeatOn,
  repeatCount = 0,
  size = 34,
  inactiveColor,
  activeColor = '#0EA5E9',
}: RepeatLoopIconProps) {
  const color = isRepeatOn ? activeColor : inactiveColor;
  const isInfinity = repeatCount <= 0;
  const isTwoDigits = repeatCount >= 10;
  const fontSize = isInfinity
    ? Math.max(10, Math.round(size * 0.375))
    : isTwoDigits
      ? Math.max(8, Math.round(size * 0.28))
      : Math.max(9, Math.round(size * 0.33));

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Path
          d={CIRCULAR_ARROW_PATH}
          fill={color}
          stroke={color}
          strokeWidth={3}
          strokeLinejoin="round"
        />
        <G transform="rotate(180 50 50)">
          <Path
            d={CIRCULAR_ARROW_PATH}
            fill={color}
            stroke={color}
            strokeWidth={3}
            strokeLinejoin="round"
          />
        </G>
      </Svg>
      <Text
        style={[
          styles.label,
          {
            color,
            fontSize,
            lineHeight: fontSize + 2,
            fontWeight: '900',
          },
        ]}
        numberOfLines={1}
      >
        {isInfinity ? '∞' : String(repeatCount)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  label: {
    position: 'absolute',
    fontWeight: '800',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
});
