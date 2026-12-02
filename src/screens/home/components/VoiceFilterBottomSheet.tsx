import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { RotateCcw } from 'lucide-react-native';
import { BottomSheet, BottomSheetScrollView } from '../../../components/BottomSheet';
import { useTheme } from '../../../context/ThemeContext';
import { TYPOGRAPHY } from '../../../theme/tokens';
import { VoiceFiltersHook } from '../hooks/useVoiceFilters';
import { VOICE_FILTERS } from '../types';

interface VoiceFilterBottomSheetProps {
  visible: boolean;
  filters: VoiceFiltersHook;
  unifiedCount: number;
  onClose: () => void;
}

export function VoiceFilterBottomSheet({
  visible,
  filters,
  unifiedCount,
  onClose,
}: VoiceFilterBottomSheetProps) {
  const { colors } = useTheme();
  const { height: screenHeight } = useWindowDimensions();

  return (
    <BottomSheet
      visible={visible}
      title="보이스 필터 설정"
      onClose={onClose}
    >
      <View
        style={[
          styles.filterSheetBody,
          { maxHeight: Math.round(screenHeight * 0.64) },
        ]}
      >
        <BottomSheetScrollView
          style={styles.filterSheetScrollWrap}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.filterSheetScroll}
        >
          <View style={styles.filterGroupBlock}>
            <Text
              style={[
                TYPOGRAPHY.subhead,
                { color: colors.textPrimary, fontWeight: '600' },
              ]}
            >
              성별
            </Text>
            <View style={styles.filterSheetPills}>
              {VOICE_FILTERS.map((g) => {
                const active = filters.genderFilter === g;
                return (
                  <Pressable
                    key={g}
                    onPress={() => filters.setGenderFilter(g)}
                    style={[
                      styles.filterSheetPill,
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
                          fontWeight: active ? '600' : '500',
                          color: active ? '#FFFFFF' : colors.textPrimary,
                        },
                      ]}
                    >
                      {g}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </BottomSheetScrollView>

        <View
          style={[
            styles.filterSheetFooter,
            { borderTopColor: colors.borderSubtle },
          ]}
        >
          <Pressable
            onPress={filters.resetAllVoiceFilters}
            style={[
              styles.filterResetBtn,
              { backgroundColor: colors.bgGrouped },
            ]}
          >
            <RotateCcw size={15} color={colors.textPrimary} />
            <Text
              style={[
                TYPOGRAPHY.bodyMedium,
                { color: colors.textPrimary, fontWeight: '600' },
              ]}
            >
              초기화
            </Text>
          </Pressable>

          <Pressable
            onPress={onClose}
            style={[
              styles.filterApplyBtn,
              { backgroundColor: colors.brandAccent },
            ]}
          >
            <Text
              style={[
                TYPOGRAPHY.bodyMedium,
                { color: '#FFFFFF', fontWeight: '600' },
              ]}
            >
              {`${unifiedCount}개 보이스 보기`}
            </Text>
          </Pressable>
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  filterSheetBody: {
    gap: 16,
  },
  filterSheetScrollWrap: {
    flexGrow: 0,
  },
  filterSheetScroll: {
    gap: 18,
    paddingBottom: 8,
  },
  filterGroupBlock: {
    gap: 8,
  },
  filterSheetPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterSheetPill: {
    paddingHorizontal: 14,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterSheetFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  filterResetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    height: 48,
    borderRadius: 24,
  },
  filterApplyBtn: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
