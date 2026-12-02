import React from 'react';
import { Text, TextProps, View, StyleSheet, StyleProp, TextStyle } from 'react-native';

export interface MovieOutlineTextProps extends TextProps {
  children: React.ReactNode;
  isOutline?: boolean;
  outlineWidth?: number;
  outlineColor?: string;
  style?: StyleProp<TextStyle>;
}

// 8 cardinal & diagonal outline directions for 360° crisp text stroke
const OUTLINE_OFFSETS = [
  { x: 0, y: -1.3 },
  { x: 1.3, y: -1.3 },
  { x: 1.3, y: 0 },
  { x: 1.3, y: 1.3 },
  { x: 0, y: 1.3 },
  { x: -1.3, y: 1.3 },
  { x: -1.3, y: 0 },
  { x: -1.3, y: -1.3 },
];

/**
 * ⭐️ 영화 자막 외곽선 텍스트 컴포넌트
 * - 배경 박스 없이도 어떤 영상 화면(설원, 흰 셔츠, 밝은 배경)에서도
 *   자막이 100% 선명하게 읽히도록 360도 8방향 솔리드 블랙 아웃라인을 덧입힙니다.
 * - `isOutline: false` (박스 모드)일 때는 성능 최적화를 위해 단일 일반 Text만 렌더링합니다.
 */
export const MovieOutlineText: React.FC<MovieOutlineTextProps> = React.memo(({
  children,
  isOutline = false,
  outlineWidth = 1.3,
  outlineColor = '#000000',
  style,
  ...rest
}) => {
  if (!isOutline || !children || typeof children !== 'string' || children.trim().length === 0) {
    return (
      <Text style={style} {...rest}>
        {children}
      </Text>
    );
  }

  const flatStyle = (StyleSheet.flatten(style) || {}) as TextStyle;
  const scale = outlineWidth / 1.3;

  const outlineBaseStyle: TextStyle = {
    ...flatStyle,
    color: outlineColor,
    textShadowColor: 'transparent',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 0,
  };

  return (
    <View style={styles.container} pointerEvents="none">
      {OUTLINE_OFFSETS.map((offset, index) => (
        <Text
          key={index}
          aria-hidden={true}
          importantForAccessibility="no"
          accessibilityElementsHidden={true}
          style={[
            outlineBaseStyle,
            styles.outlineLayer,
            {
              transform: [
                { translateX: offset.x * scale },
                { translateY: offset.y * scale },
              ],
            },
          ]}
          {...rest}
        >
          {children}
        </Text>
      ))}
      <Text style={style} {...rest}>
        {children}
      </Text>
    </View>
  );
});

MovieOutlineText.displayName = 'MovieOutlineText';

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
    maxWidth: '100%',
    flexShrink: 1,
  },
  outlineLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
});
