import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { ChevronDown, LayoutGrid } from 'lucide-react-native';
import { useTheme } from '../../../context/ThemeContext';
import {
  ALL_BOOK_CATEGORY_ID,
  type BookCategoryOption,
} from '../../../services/bookCategories';
import { SPACING, TYPOGRAPHY } from '../../../theme/tokens';

const PILL_HIT_SLOP = { top: 8, bottom: 8, left: 4, right: 4 };

interface VoiceFilterBarProps {
  chartGenreId: string;
  primaryOptions: BookCategoryOption[];
  subOptions?: BookCategoryOption[];
  onSelectGenre: (genreId: string) => void;
  onOpenCategoryPicker: () => void;
}

export function VoiceFilterBar({
  chartGenreId,
  primaryOptions,
  subOptions = [],
  onSelectGenre,
  onOpenCategoryPicker,
}: VoiceFilterBarProps) {
  const { colors } = useTheme();

  const selectedSubCategory = useMemo(
    () => subOptions.find((g) => g.id === chartGenreId) ?? null,
    [chartGenreId, subOptions]
  );

  const allActive = chartGenreId === ALL_BOOK_CATEGORY_ID;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.scrollContent}
    >
      {/* 1. 전체 교재 */}
      <Pressable
        onPress={() => onSelectGenre(ALL_BOOK_CATEGORY_ID)}
        hitSlop={PILL_HIT_SLOP}
        style={({ pressed }) => [
          styles.pill,
          {
            backgroundColor: allActive ? colors.brandAccent : colors.bgGrouped,
            opacity: pressed ? 0.85 : 1,
          },
        ]}
      >
        <Text
          style={[
            TYPOGRAPHY.subhead,
            {
              color: allActive ? '#FFFFFF' : colors.textPrimary,
              fontWeight: allActive ? '700' : '600',
            },
          ]}
        >
          전체
        </Text>
      </Pressable>

      {/* 2. 교재 카테고리 ▾ */}
      <Pressable
        onPress={onOpenCategoryPicker}
        hitSlop={PILL_HIT_SLOP}
        style={({ pressed }) => [
          styles.pill,
          {
            backgroundColor: selectedSubCategory
              ? `${colors.brandAccent}18`
              : colors.bgGrouped,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: selectedSubCategory
              ? colors.brandAccent
              : colors.borderSubtle,
            opacity: pressed ? 0.85 : 1,
          },
        ]}
        accessibilityLabel="모든 교재 카테고리 선택"
      >
        <LayoutGrid
          size={16}
          color={selectedSubCategory ? colors.brandAccent : colors.textPrimary}
        />
        <Text
          style={[
            TYPOGRAPHY.subhead,
            {
              color: selectedSubCategory ? colors.brandAccent : colors.textPrimary,
              fontWeight: '600',
            },
          ]}
        >
          {selectedSubCategory ? selectedSubCategory.label : '교재 카테고리'}
        </Text>
        <ChevronDown
          size={15}
          color={selectedSubCategory ? colors.brandAccent : colors.textSecondary}
        />
      </Pressable>

      {/* 3. 교재 대분류 필터 */}
      {primaryOptions.map((pill) => {
        const active = chartGenreId === pill.id;
        return (
          <Pressable
            key={pill.id}
            onPress={() => onSelectGenre(pill.id)}
            hitSlop={PILL_HIT_SLOP}
            style={({ pressed }) => [
              styles.pill,
              {
                backgroundColor: active
                  ? colors.brandAccent
                  : colors.bgGrouped,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <Text
              style={[
                TYPOGRAPHY.subhead,
                {
                  color: active ? '#FFFFFF' : colors.textPrimary,
                  fontWeight: active ? '700' : '600',
                },
              ]}
            >
              {`${pill.emoji} ${pill.label}`}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: SPACING.screenPadding,
    gap: 10,
    alignItems: 'center',
    paddingVertical: 4,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
});
