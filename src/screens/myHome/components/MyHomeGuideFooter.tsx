import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronDown, ChevronUp, Compass } from 'lucide-react-native';
import { useTheme } from '../../../context/ThemeContext';
import { SPACING, TYPOGRAPHY } from '../../../theme/tokens';
import { MyHomeFeatureGuideContent } from './MyHomeFeatureCard';

interface MyHomeGuideFooterProps {
  expanded: boolean;
  onToggleExpanded: () => void;
}

export function MyHomeGuideFooter({
  expanded,
  onToggleExpanded,
}: MyHomeGuideFooterProps) {
  const { colors } = useTheme();

  return (
    <View style={styles.guideFooterWrap}>
      <Pressable
        onPress={onToggleExpanded}
        style={[
          styles.guideToggleRow,
          {
            backgroundColor: colors.bgElevated,
            borderColor: colors.borderSubtle,
          },
        ]}
      >
        <View style={styles.guideToggleLeft}>
          <Compass size={17} color={colors.brandAccent} />
          <Text
            style={[
              TYPOGRAPHY.subhead,
              { color: colors.textPrimary, fontWeight: '600' },
            ]}
          >
            Podcast Books 학습 기능 안내
          </Text>
        </View>
        {expanded ? (
          <ChevronUp size={18} color={colors.textSecondary} />
        ) : (
          <ChevronDown size={18} color={colors.textSecondary} />
        )}
      </Pressable>
      {expanded ? <MyHomeFeatureGuideContent /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  guideFooterWrap: {
    paddingHorizontal: SPACING.screenPadding,
    gap: 10,
  },
  guideToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: SPACING.cardRadius,
    borderWidth: 1,
  },
  guideToggleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
