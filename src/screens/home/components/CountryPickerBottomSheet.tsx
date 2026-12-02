import React from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { BottomSheet, BottomSheetScrollView } from '../../../components/BottomSheet';
import { useTheme } from '../../../context/ThemeContext';
import { useI18n } from '../../../i18n';
import {
  normalizeStudyLanguageFilter,
  STUDY_REGIONS,
} from '../../../constants/languages';
import { TYPOGRAPHY } from '../../../theme/tokens';

interface CountryPickerBottomSheetProps {
  visible: boolean;
  activeRegion: string;
  onSelectRegion: (code: string) => void;
  onClose: () => void;
}

export function CountryPickerBottomSheet({
  visible,
  activeRegion,
  onSelectRegion,
  onClose,
}: CountryPickerBottomSheetProps) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const { height: screenHeight } = useWindowDimensions();

  const normalizedRegion = normalizeStudyLanguageFilter(activeRegion);

  return (
    <BottomSheet
      visible={visible}
      title={t('home.countryPickerTitle')}
      onClose={onClose}
    >
      <BottomSheetScrollView
        style={{ maxHeight: Math.round(screenHeight * 0.62) }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.countryPickerList}
      >
        <View style={{ gap: 8 }}>
          <Text
            style={[
              TYPOGRAPHY.caption,
              styles.countrySectionLabel,
              { color: colors.textSecondary },
            ]}
          >
            {t('home.countryPickerFeatured')}
          </Text>
          <View
            style={[
              styles.chSettingsGroup,
              {
                backgroundColor: colors.bgGrouped,
                borderColor: colors.borderSubtle,
              },
            ]}
          >
            {STUDY_REGIONS.map((c, idx) => {
              const active = normalizedRegion === c.code;
              return (
                <Pressable
                  key={c.code}
                  onPress={() => onSelectRegion(c.code)}
                  style={[
                    styles.countryPickerRow,
                    idx > 0 && {
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: colors.borderSubtle,
                    },
                  ]}
                >
                  <Text
                    style={[
                      TYPOGRAPHY.body,
                      {
                        color: active
                          ? colors.brandAccent
                          : colors.textPrimary,
                        fontWeight: active ? '600' : '400',
                      },
                    ]}
                  >
                    {`${c.flag}  ${c.name}`}
                  </Text>
                  <View style={styles.countryPickerRight}>
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        { color: colors.textSecondary },
                      ]}
                    >
                      {c.langLabel}
                    </Text>
                    {active ? (
                      <Check size={16} color={colors.brandAccent} />
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      </BottomSheetScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  countryPickerList: {
    gap: 8,
    paddingBottom: 24,
  },
  countrySectionLabel: {
    paddingHorizontal: 4,
    fontWeight: '600',
  },
  chSettingsGroup: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  countryPickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  countryPickerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
