import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { useTheme } from '../context/ThemeContext';
import { FONTS } from '../theme/tokens';

interface PodnyangiLogoProps {
  size?: number;
  variant?: 'icon' | 'full';
  showSubtitle?: boolean;
}

/**
 * 팟냥이 (Podnyangi) 공식 벡터 로고
 * - 라이트 모드: 화이트 캣 (낮잠 흰냥이) + 시그니처 오렌지 헤드폰
 * - 다크 모드: 블랙 캣 (밤마실 검냥이) + 네온 오렌지 헤드폰
 */
export function PodnyangiLogo({
  size = 40,
  variant = 'full',
  showSubtitle = false,
}: PodnyangiLogoProps) {
  const { isDark, colors } = useTheme();

  // 색상 팔레트
  const faceFill = isDark ? '#232429' : '#FFFFFF';
  const faceStroke = isDark ? '#3D3F47' : '#E5E7EB';
  const headphoneColor = isDark ? '#FF6B4A' : '#FF5A36';
  const earInnerFill = isDark ? '#FF8A65' : '#FFB29E';
  const featureColor = isDark ? '#F3F4F6' : '#1F2937';
  const blushColor = '#FF7A59';

  const iconElement = (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <G>
        {/* 헤드폰 밴드 (뒤쪽) */}
        <Path
          d="M 18 52 C 18 20 82 20 82 52"
          fill="none"
          stroke={headphoneColor}
          strokeWidth="6"
          strokeLinecap="round"
        />

        {/* 왼쪽 귀 */}
        <Path
          d="M 23 42 L 14 16 L 39 26 Z"
          fill={faceFill}
          stroke={faceStroke}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        {/* 왼쪽 귀 안쪽 */}
        <Path
          d="M 23 38 L 18 22 L 34 28 Z"
          fill={earInnerFill}
          opacity={isDark ? 0.6 : 0.45}
        />

        {/* 오른쪽 귀 */}
        <Path
          d="M 77 42 L 86 16 L 61 26 Z"
          fill={faceFill}
          stroke={faceStroke}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        {/* 오른쪽 귀 안쪽 */}
        <Path
          d="M 77 38 L 82 22 L 66 28 Z"
          fill={earInnerFill}
          opacity={isDark ? 0.6 : 0.45}
        />

        {/* 고양이 얼굴 본체 */}
        <Circle
          cx="50"
          cy="56"
          r="32"
          fill={faceFill}
          stroke={faceStroke}
          strokeWidth="2.5"
        />

        {/* 헤드폰 좌/우 이어컵 */}
        <Rect
          x="10"
          y="42"
          width="11"
          height="22"
          rx="5.5"
          fill={headphoneColor}
        />
        <Rect
          x="79"
          y="42"
          width="11"
          height="22"
          rx="5.5"
          fill={headphoneColor}
        />

        {/* 감은 눈 (행복하게 음악 듣는 ^ ^ 모양) */}
        <Path
          d="M 36 53 Q 41 48 46 53"
          fill="none"
          stroke={featureColor}
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <Path
          d="M 54 53 Q 59 48 64 53"
          fill="none"
          stroke={featureColor}
          strokeWidth="2.8"
          strokeLinecap="round"
        />

        {/* 코 (앙증맞은 미니 삼각코) */}
        <Path
          d="M 48 58.5 L 52 58.5 L 50 61 Z"
          fill={earInnerFill}
        />

        {/* 'ㅅ' 입 */}
        <Path
          d="M 45 62 Q 50 65 50 61 Q 50 65 55 62"
          fill="none"
          stroke={featureColor}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* 볼터치 */}
        <Circle cx="33" cy="59" r="4.2" fill={blushColor} opacity={0.25} />
        <Circle cx="67" cy="59" r="4.2" fill={blushColor} opacity={0.25} />

        {/* 수염 (좌/우 2가닥씩) */}
        <Path
          d="M 27 58 L 19 57 M 28 62 L 19 63"
          fill="none"
          stroke={featureColor}
          strokeWidth="1.8"
          strokeLinecap="round"
          opacity={0.7}
        />
        <Path
          d="M 73 58 L 81 57 M 72 62 L 81 63"
          fill="none"
          stroke={featureColor}
          strokeWidth="1.8"
          strokeLinecap="round"
          opacity={0.7}
        />
      </G>
    </Svg>
  );

  if (variant === 'icon') {
    return iconElement;
  }

  return (
    <View style={styles.container}>
      {iconElement}
      <View style={styles.textWrap}>
        <View style={styles.titleRow}>
          <Text
            style={[
              styles.brandTitle,
              { color: colors.textPrimary, fontFamily: FONTS.bold },
            ]}
          >
            팟냥이
          </Text>
          <Text style={[styles.brandEn, { color: colors.brandAccent }]}>
            podnyangi
          </Text>
        </View>
        {showSubtitle ? (
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            {isDark ? '밤마실 검냥이와 힐링 청취 🐈‍⬛' : '낮잠 흰냥이와 스마트 팟캐스트 🐱'}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  textWrap: {
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  brandTitle: {
    fontSize: 22,
    letterSpacing: -0.4,
  },
  brandEn: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 11,
    marginTop: 1,
  },
});
