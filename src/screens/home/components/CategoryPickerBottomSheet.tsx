import React, { useMemo } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Check from 'lucide-react-native/icons/check';
import { BottomSheet, BottomSheetScrollView } from '../../../components/BottomSheet';
import { useTheme } from '../../../context/ThemeContext';
import {
  ALL_BOOK_CATEGORY_ID,
  ALL_BOOK_CATEGORY_OPTION,
  type BookCategoryOption,
} from '../../../services/bookCategories';
import { TYPOGRAPHY } from '../../../theme/tokens';
import { filterNonEmptyBookCategoryOptions } from '../homeUtils';

interface CategoryPickerBottomSheetProps {
  visible: boolean;
  activeGenreId: string;
  primaryOptions: BookCategoryOption[];
  subOptions: BookCategoryOption[];
  totalCount: number;
  onSelectGenre: (genreId: string) => void;
  onClose: () => void;
}

export function CategoryPickerBottomSheet({
  visible,
  activeGenreId,
  primaryOptions,
  subOptions,
  totalCount,
  onSelectGenre,
  onClose,
}: CategoryPickerBottomSheetProps) {
  const { colors } = useTheme();
  const { height: screenHeight } = useWindowDimensions();

  const visiblePrimaryOptions = useMemo(
    () => filterNonEmptyBookCategoryOptions(primaryOptions),
    [primaryOptions]
  );
  const visibleSubOptions = useMemo(
    () => filterNonEmptyBookCategoryOptions(subOptions),
    [subOptions]
  );

  const effectiveActiveGenreId = useMemo(() => {
    if (activeGenreId === ALL_BOOK_CATEGORY_ID) return ALL_BOOK_CATEGORY_ID;
    const isVisible =
      visiblePrimaryOptions.some((opt) => opt.id === activeGenreId) ||
      visibleSubOptions.some((opt) => opt.id === activeGenreId);
    return isVisible ? activeGenreId : ALL_BOOK_CATEGORY_ID;
  }, [activeGenreId, visiblePrimaryOptions, visibleSubOptions]);

  const sections = useMemo(() => {
    const primaryTiles: BookCategoryOption[] = [
      { ...ALL_BOOK_CATEGORY_OPTION, count: totalCount },
      ...visiblePrimaryOptions,
    ];
    return [
      { key: 'primary', title: '분야별 분류', items: primaryTiles },
      ...(visibleSubOptions.length > 0
        ? [{ key: 'sub', title: '학습 주제별 분류', items: visibleSubOptions }]
        : []),
    ];
  }, [totalCount, visiblePrimaryOptions, visibleSubOptions]);

  return (
    <BottomSheet
      visible={visible}
      title="교재 카테고리"
      subtitle="학습 목적과 분야에 맞는 교재를 선택하세요"
      onClose={onClose}
    >
      <BottomSheetScrollView
        style={{ maxHeight: Math.round(screenHeight * 0.68) }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {sections.map((section) => (
          <View key={section.key} style={styles.sectionBlock}>
            <Text
              style={[
                TYPOGRAPHY.caption,
                styles.sectionTitle,
                { color: colors.textSecondary },
              ]}
            >
              {section.title}
            </Text>
            <View style={styles.grid}>
              {section.items.map((item) => {
                const active = effectiveActiveGenreId === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => {
                      onSelectGenre(item.id);
                      onClose();
                    }}
                    style={({ pressed }) => [
                      styles.tile,
                      {
                        backgroundColor: active
                          ? `${item.accent}18`
                          : colors.bgGrouped,
                        borderColor: active ? item.accent : colors.borderSubtle,
                        opacity: pressed ? 0.85 : 1,
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.label} 카테고리`}
                  >
                    <View
                      style={[
                        styles.iconBadge,
                        { backgroundColor: `${item.accent}22` },
                      ]}
                    >
                      <Text style={styles.emoji}>{item.emoji}</Text>
                    </View>
                    <View style={styles.labelWrap}>
                      <Text
                        style={[
                          TYPOGRAPHY.subhead,
                          styles.tileLabel,
                          {
                            color: active ? item.accent : colors.textPrimary,
                            fontWeight: active ? '700' : '600',
                          },
                        ]}
                        numberOfLines={2}
                      >
                        {item.label}
                      </Text>
                      {typeof item.count === 'number' ? (
                        <Text
                          style={[
                            TYPOGRAPHY.caption,
                            { color: colors.textSecondary },
                          ]}
                        >
                          {`${item.count}권`}
                        </Text>
                      ) : null}
                    </View>
                    {active ? (
                      <Check size={16} color={item.accent} strokeWidth={2.5} />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </BottomSheetScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    gap: 18,
    paddingBottom: 24,
  },
  sectionBlock: {
    gap: 8,
  },
  sectionTitle: {
    paddingHorizontal: 2,
    fontWeight: '600',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  tile: {
    width: '48.5%',
    minHeight: 64,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: {
    fontSize: 18,
  },
  labelWrap: {
    flex: 1,
    gap: 2,
  },
  tileLabel: {
    lineHeight: 19,
  },
});
