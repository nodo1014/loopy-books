import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import {
  getStudyRegionOption,
  StudyRegionFilter,
} from '../../constants/languages';
import { useBooksPalette } from './booksTheme';

export interface RegionPickerPillProps {
  region: StudyRegionFilter;
  onPress: () => void;
}

/**
 * 팟캐스트 홈 상단 바 스타일의 국가/언어 선택 필 버튼
 */
export const RegionPickerPill: React.FC<RegionPickerPillProps> = React.memo(
  ({ region, onPress }) => {
    const p = useBooksPalette();
    const option = getStudyRegionOption(region);
    const label = `${option.flag} ${option.name}`;

    return (
      <Pressable
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          onPress();
        }}
        hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
        style={({ pressed }) => [
          styles.pill,
          {
            backgroundColor: p.bgGrouped,
            borderColor: p.separator,
            opacity: pressed ? 0.75 : 1,
          },
        ]}
        accessibilityRole="button"
        accessibilityLabel={`학습 언어 선택: ${label}`}
      >
        <Text style={[styles.label, { color: p.textPrimary }]} numberOfLines={1}>
          {label}
        </Text>
        <Ionicons name="chevron-down" size={14} color={p.textSecondary} />
      </Pressable>
    );
  }
);

RegionPickerPill.displayName = 'RegionPickerPill';

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    minHeight: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
  },
});
