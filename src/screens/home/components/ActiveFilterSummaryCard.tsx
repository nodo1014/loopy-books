import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { X } from 'lucide-react-native';
import { useTheme } from '../../../context/ThemeContext';
import { SPACING, TYPOGRAPHY } from '../../../theme/tokens';
import {
  VoiceGenderFilter,
  VoiceHostFilter,
} from '../types';

interface ActiveFilterSummaryCardProps {
  activeFilterCount: number;
  onOpenFilterModal: () => void;
  genderFilter: VoiceGenderFilter;
  setGenderFilter: (val: VoiceGenderFilter) => void;
  hostFilter?: VoiceHostFilter;
  setHostFilter?: (val: VoiceHostFilter) => void;
}

export function ActiveFilterSummaryCard({
  activeFilterCount,
  onOpenFilterModal,
  genderFilter,
  setGenderFilter,
}: ActiveFilterSummaryCardProps) {
  const { colors } = useTheme();

  if (activeFilterCount === 0 || genderFilter === '전체') return null;

  return (
    <Pressable
      onPress={onOpenFilterModal}
      style={[
        styles.filterSummaryCard,
        {
          backgroundColor: colors.bgElevated,
          borderColor: colors.brandAccent,
        },
      ]}
    >
      <View style={styles.activeChipWrap}>
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            setGenderFilter('전체');
          }}
          style={[styles.activeChip, { backgroundColor: `${colors.brandAccent}18` }]}
        >
          <Text style={[TYPOGRAPHY.caption, { color: colors.brandAccent, fontWeight: '600' }]}>
            {`성별: ${genderFilter}`}
          </Text>
          <X size={12} color={colors.brandAccent} />
        </Pressable>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  filterSummaryCard: {
    marginHorizontal: SPACING.screenPadding,
    padding: 10,
    borderRadius: SPACING.cardRadius,
    borderWidth: 1,
  },
  activeChipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  activeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    height: 24,
    borderRadius: 12,
  },
});
