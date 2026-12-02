import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ArrowUpDown, LayoutGrid, List } from 'lucide-react-native';
import { useTheme } from '../../../context/ThemeContext';
import { HIT_SLOP_44, TYPOGRAPHY } from '../../../theme/tokens';
import { ShowsSortOption, ShowsViewMode } from '../types';

interface LibrarySortBarProps {
  sortOption: ShowsSortOption;
  viewMode: ShowsViewMode;
  onCycleSort: () => void;
  onToggleViewMode: () => void;
}

const SORT_LABELS: Record<ShowsSortOption, string> = {
  updated: '최근 업데이트순',
  title: '이름순',
  followed: '팔로우한 순',
};

export function LibrarySortBar({
  sortOption,
  viewMode,
  onCycleSort,
  onToggleViewMode,
}: LibrarySortBarProps) {
  const { colors } = useTheme();

  return (
    <View style={styles.bar}>
      {/* Sort Option Trigger Button */}
      <Pressable
        onPress={onCycleSort}
        hitSlop={HIT_SLOP_44}
        style={[
          styles.sortButton,
          { backgroundColor: colors.bgGrouped, borderColor: colors.borderSubtle },
        ]}
      >
        <ArrowUpDown size={15} color={colors.textSecondary} />
        <Text style={[TYPOGRAPHY.footnote, { color: colors.textPrimary, fontWeight: '600' }]}>
          {SORT_LABELS[sortOption]}
        </Text>
      </Pressable>

      {/* Grid / List View Toggle */}
      <Pressable
        onPress={onToggleViewMode}
        hitSlop={HIT_SLOP_44}
        style={[
          styles.viewButton,
          { backgroundColor: colors.bgGrouped, borderColor: colors.borderSubtle },
        ]}
        accessibilityLabel={viewMode === 'grid' ? '리스트 보기로 전환' : '그리드 보기로 전환'}
      >
        {viewMode === 'grid' ? (
          <List size={18} color={colors.textPrimary} />
        ) : (
          <LayoutGrid size={18} color={colors.textPrimary} />
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  sortButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    height: 38,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  viewButton: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
