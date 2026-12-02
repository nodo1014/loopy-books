import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { PodnyangiLogo } from '../../../components/PodnyangiLogo';
import { useTheme } from '../../../context/ThemeContext';
import { SPACING, TYPOGRAPHY } from '../../../theme/tokens';
import { MyHomeFeatureGuideContent } from './MyHomeFeatureCard';

interface MyHomeOnboardingProps {
  onStartVoiceTab: () => void;
}

export function MyHomeOnboarding({ onStartVoiceTab }: MyHomeOnboardingProps) {
  const { colors } = useTheme();

  return (
    <View style={styles.onboardingWrap}>
      <View
        style={[
          styles.emptyCard,
          {
            backgroundColor: colors.bgElevated,
            borderColor: colors.borderSubtle,
          },
        ]}
      >
        <View style={styles.heroIconWrap}>
          <PodnyangiLogo size={52} variant="icon" />
        </View>
        <Text
          style={[
            TYPOGRAPHY.title2,
            { color: colors.textPrimary, textAlign: 'center' },
          ]}
        >
          영리하고 편안한 팟캐스트, 팟냥이 🐾
        </Text>
        <Text
          style={[
            TYPOGRAPHY.subhead,
            {
              color: colors.textSecondary,
              textAlign: 'center',
              lineHeight: 20,
            },
          ]}
        >
          글로벌 순위 탭에서 인기 방송을 재생하면, 팟냥이가 최근 이어듣기와 구독 채널을 차곡차곡 챙겨둔다냥!
        </Text>
      </View>

      <MyHomeFeatureGuideContent />

      <Pressable
        onPress={onStartVoiceTab}
        style={[styles.ctaBtn, { backgroundColor: colors.brandAccent }]}
      >
        <Text
          style={[
            TYPOGRAPHY.bodyMedium,
            { color: '#FFFFFF', fontWeight: '600' },
          ]}
        >
          인기 팟캐스트 탐색 시작하기
        </Text>
        <ChevronRight size={18} color="#FFFFFF" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  onboardingWrap: {
    paddingHorizontal: SPACING.screenPadding,
    gap: 12,
  },
  emptyCard: {
    padding: 20,
    borderRadius: SPACING.cardRadius,
    borderWidth: 1,
    alignItems: 'center',
    gap: 8,
  },
  heroIconWrap: {
    marginBottom: 4,
  },
  ctaBtn: {
    marginTop: 4,
    height: 48,
    paddingHorizontal: 20,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
});
