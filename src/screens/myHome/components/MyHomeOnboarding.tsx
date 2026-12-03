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
          Podcast Books 오디오북 스튜디오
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
          탐색 탭에서 교재나 오디오북을 재생하면, Podcast Books가 최근 이어듣기와 구독 채널을 자동으로 정리해 드립니다.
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
