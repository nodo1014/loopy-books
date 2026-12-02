import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronDown, Languages, Plus, Search, X } from 'lucide-react-native';
import { useTheme } from '../../../context/ThemeContext';
import { useI18n } from '../../../i18n';
import { getStudyRegionOption } from '../../../constants/languages';
import { HIT_SLOP_44, SPACING, TYPOGRAPHY } from '../../../theme/tokens';

interface HomeTopBarProps {
  region: string;
  searchOpen: boolean;
  onToggleSearch: () => void;
  onOpenRss: () => void;
  onOpenCountryPicker?: () => void;
  showListTranslateBtn?: boolean;
  showListTranslation?: boolean;
  listTranslating?: boolean;
  onToggleListTranslation?: () => void;
}

export function HomeTopBar({
  region,
  searchOpen,
  onToggleSearch,
  onOpenRss,
  onOpenCountryPicker,
  showListTranslateBtn = false,
  showListTranslation = false,
  listTranslating = false,
  onToggleListTranslation,
}: HomeTopBarProps) {
  const { colors } = useTheme();
  const { t } = useI18n();

  const studyRegion = getStudyRegionOption(region);
  const activeLabel = `${studyRegion.flag} ${studyRegion.name}`;

  // 검색창이 열려 있을 때는 현재 선택된 국가/탭 이름을 타이틀로 표시
  const displayTitle = searchOpen ? activeLabel : t('home.titleVoice');

  return (
    <View style={styles.topBar}>
      <View style={styles.titleWithCountry}>
        <Text style={[TYPOGRAPHY.largeTitle, { color: colors.textPrimary }]}>
          {displayTitle}
        </Text>
        {onOpenCountryPicker && !searchOpen ? (
          <Pressable
            onPress={onOpenCountryPicker}
            hitSlop={HIT_SLOP_44}
            style={[
              styles.countryPickerPill,
              {
                backgroundColor: colors.bgGrouped,
                borderColor: colors.borderSubtle,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel={`학습 언어 선택: ${activeLabel}`}
          >
            <Text
              style={[
                TYPOGRAPHY.footnote,
                { color: colors.textPrimary, fontWeight: '600' },
              ]}
              numberOfLines={1}
            >
              {activeLabel}
            </Text>
            <ChevronDown size={15} color={colors.textSecondary} />
          </Pressable>
        ) : null}
        {showListTranslateBtn && onToggleListTranslation && !searchOpen ? (
          <Pressable
            onPress={onToggleListTranslation}
            hitSlop={HIT_SLOP_44}
            style={({ pressed }) => [
              styles.translatePill,
              {
                backgroundColor: showListTranslation
                  ? colors.accentLoop
                  : colors.bgGrouped,
                borderColor: showListTranslation
                  ? colors.accentLoop
                  : colors.borderSubtle,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel="목록 번역 전환"
          >
            {listTranslating ? (
              <ActivityIndicator
                size="small"
                color={showListTranslation ? '#FFFFFF' : colors.accentLoop}
              />
            ) : (
              <Languages
                size={15}
                color={showListTranslation ? '#FFFFFF' : colors.textPrimary}
              />
            )}
            <Text
              style={[
                TYPOGRAPHY.footnote,
                {
                  color: showListTranslation ? '#FFFFFF' : colors.textPrimary,
                  fontWeight: '600',
                },
              ]}
              numberOfLines={1}
            >
              {showListTranslation ? t('common.original') : t('common.translated')}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.topActions}>
        <Pressable
          onPress={onToggleSearch}
          hitSlop={HIT_SLOP_44}
          style={styles.iconBtn}
          accessibilityLabel="검색"
        >
          {searchOpen ? (
            <X size={24} color={colors.textPrimary} />
          ) : (
            <Search size={24} color={colors.textPrimary} />
          )}
        </Pressable>
        <Pressable
          onPress={onOpenRss}
          hitSlop={HIT_SLOP_44}
          style={styles.iconBtn}
          accessibilityLabel="RSS 추가"
        >
          <Plus size={24} color={colors.textPrimary} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.screenPadding,
    marginBottom: 10,
  },
  titleWithCountry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  countryPickerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
  },
  translatePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
  },
  topActions: {
    flexDirection: 'row',
    gap: 2,
  },
  iconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
