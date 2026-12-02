import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { useI18n } from '../../../i18n';
import {
  FEATURED_CHART_COUNTRIES,
  getChartCountryOption,
} from '../../../i18n/languages';
import { SPACING, TYPOGRAPHY } from '../../../theme/tokens';

interface HomeCountryBarProps {
  region: string;
  pinnedExtraCountry: string | null;
  onSelectRegion: (code: string) => void;
  onOpenPicker: () => void;
}

export function HomeCountryBar({
  region,
  pinnedExtraCountry,
  onSelectRegion,
  onOpenPicker,
}: HomeCountryBarProps) {
  const { colors } = useTheme();
  const { t } = useI18n();

  const pinnedExtraObj =
    pinnedExtraCountry &&
    !FEATURED_CHART_COUNTRIES.some((c) => c.code === pinnedExtraCountry)
      ? getChartCountryOption(pinnedExtraCountry)
      : undefined;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.countryBar}
    >
      {FEATURED_CHART_COUNTRIES.map((c) => {
        const active = region === c.code;
        return (
          <Pressable
            key={c.code}
            onPress={() => onSelectRegion(c.code)}
            style={[
              styles.countryPill,
              {
                backgroundColor: active
                  ? colors.brandAccent
                  : colors.bgGrouped,
              },
            ]}
          >
            <Text
              style={[
                TYPOGRAPHY.subhead,
                {
                  fontWeight: active ? '700' : '500',
                  color: active ? '#FFFFFF' : colors.textPrimary,
                },
              ]}
              numberOfLines={1}
            >
              {`${c.flag} ${c.name}`}
            </Text>
          </Pressable>
        );
      })}
      {pinnedExtraObj ? (
        <Pressable
          onPress={() => onSelectRegion(pinnedExtraObj.code)}
          style={[
            styles.countryPill,
            {
              backgroundColor:
                region === pinnedExtraObj.code
                  ? colors.brandAccent
                  : colors.bgGrouped,
            },
          ]}
        >
          <Text
            style={[
              TYPOGRAPHY.subhead,
              {
                fontWeight:
                  region === pinnedExtraObj.code ? '700' : '500',
                color:
                  region === pinnedExtraObj.code
                    ? '#FFFFFF'
                    : colors.textPrimary,
              },
            ]}
            numberOfLines={1}
          >
            {`${pinnedExtraObj.flag} ${pinnedExtraObj.name}`}
          </Text>
        </Pressable>
      ) : null}
      <Pressable
        onPress={onOpenPicker}
        style={[
          styles.countryPill,
          {
            backgroundColor: colors.bgGrouped,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.borderSubtle,
          },
        ]}
      >
        <Text
          style={[
            TYPOGRAPHY.subhead,
            { fontWeight: '600', color: colors.textSecondary },
          ]}
          numberOfLines={1}
        >
          {t('home.moreCountries')}
        </Text>
      </Pressable>
      <Pressable
        onPress={() => onSelectRegion('ambient')}
        style={[
          styles.countryPill,
          {
            backgroundColor:
              region === 'ambient'
                ? colors.brandAccent
                : colors.bgGrouped,
          },
        ]}
      >
        <Text
          style={[
            TYPOGRAPHY.subhead,
            {
              fontWeight: region === 'ambient' ? '700' : '500',
              color: region === 'ambient' ? '#FFFFFF' : colors.textPrimary,
            },
          ]}
          numberOfLines={1}
        >
          {t('home.asmrTab')}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  countryBar: {
    gap: 8,
    paddingHorizontal: SPACING.screenPadding,
  },
  countryPill: {
    paddingHorizontal: 14,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
