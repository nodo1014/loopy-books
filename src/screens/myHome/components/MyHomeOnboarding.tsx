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
          대표 출판사 MP3 어학 학습 스튜디오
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
          검증된 대표 출판사의 고품질 교재 MP3로 흔들림 없이 집중 학습하세요. 탐색 탭에서 교재를 재생하면 학습 진도와 목록이 자동으로 이어집니다.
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
          대표 출판사 교재 탐색하기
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
