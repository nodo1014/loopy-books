import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  AudioLines,
  Calendar,
  Crown,
  FileText,
  Languages,
  Repeat,
  Sparkles,
  Users,
} from 'lucide-react-native';
import { useTheme } from '../../../context/ThemeContext';
import { SPACING, TYPOGRAPHY } from '../../../theme/tokens';
import {
  ONBOARDING_FEATURES,
  PRO_FEATURES,
  type OnboardingFeature,
} from '../types';

interface MyHomeFeatureCardProps {
  feature: OnboardingFeature;
}

export function MyHomeFeatureCard({ feature }: MyHomeFeatureCardProps) {
  const { colors } = useTheme();

  const renderIcon = (icon: OnboardingFeature['icon'], color: string) => {
    switch (icon) {
      case 'calendar':
        return <Calendar size={18} color={color} />;
      case 'users':
        return <Users size={18} color={color} />;
      case 'sparkles':
        return <Sparkles size={18} color={color} />;
      case 'script':
        return <FileText size={18} color={color} />;
      case 'waveform':
        return <AudioLines size={18} color={color} />;
      case 'repeat':
        return <Repeat size={18} color={color} />;
      case 'languages':
        return <Languages size={18} color={color} />;
    }
  };

  return (
    <View
      style={[
        styles.featureCard,
        {
          backgroundColor: colors.bgElevated,
          borderColor: colors.borderSubtle,
        },
      ]}
    >
      <View
        style={[
          styles.featureIconBadge,
          { backgroundColor: `${feature.accent}1A` },
        ]}
      >
        {renderIcon(feature.icon, feature.accent)}
      </View>
      <View style={styles.featureBody}>
        <View style={styles.titleRow}>
          <Text
            style={[
              TYPOGRAPHY.bodyMedium,
              { color: colors.textPrimary, fontWeight: '600' },
            ]}
          >
            {feature.title}
          </Text>
          {feature.isPro ? (
            <View
              style={[
                styles.proBadge,
                { backgroundColor: `${feature.accent}20` },
              ]}
            >
              <Text style={[styles.proBadgeText, { color: feature.accent }]}>
                PRO
              </Text>
            </View>
          ) : null}
        </View>
        <Text
          style={[
            TYPOGRAPHY.subhead,
            styles.featureDesc,
            { color: colors.textSecondary },
          ]}
        >
          {feature.desc}
        </Text>
      </View>
    </View>
  );
}

export function MyHomeFeatureGuideContent() {
  const { colors } = useTheme();

  return (
    <View style={styles.sectionStack}>
      <View style={styles.featureList}>
        {ONBOARDING_FEATURES.map((feat) => (
          <MyHomeFeatureCard key={feat.key} feature={feat} />
        ))}
      </View>

      <View style={styles.proSection}>
        <View style={styles.proHeader}>
          <Crown size={14} color={colors.accentLoop} />
          <Text
            style={[
              TYPOGRAPHY.caption,
              { color: colors.textSecondary, fontWeight: '700' },
            ]}
          >
            Podcast Books Pro 기능
          </Text>
        </View>
        <View style={styles.featureList}>
          {PRO_FEATURES.map((feat) => (
            <MyHomeFeatureCard key={feat.key} feature={feat} />
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionStack: {
    gap: 14,
  },
  featureList: {
    gap: 10,
  },
  proSection: {
    gap: 8,
    marginTop: 2,
  },
  proHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 4,
  },
  featureCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 14,
    borderRadius: SPACING.cardRadius,
    borderWidth: 1,
    gap: 12,
  },
  featureIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  featureBody: {
    flex: 1,
    gap: 3,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  proBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  proBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  featureDesc: {
    lineHeight: 19,
  },
});
