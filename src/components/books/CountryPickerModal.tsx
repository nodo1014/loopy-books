import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  FEATURED_STUDY_REGIONS,
  normalizeStudyLanguageFilter,
  StudyRegionFilter,
} from '../../constants/languages';
import { useBooksPalette } from './booksTheme';

export interface CountryPickerModalProps {
  visible: boolean;
  activeRegion: StudyRegionFilter;
  onSelectRegion: (region: StudyRegionFilter) => void;
  onClose: () => void;
}

/**
 * 팟캐스트 `CountryPickerBottomSheet` 스타일의 국가/언어 선택 바텀 시트
 */
export const CountryPickerModal: React.FC<CountryPickerModalProps> = React.memo(
  ({ visible, activeRegion, onSelectRegion, onClose }) => {
    const p = useBooksPalette();
    const insets = useSafeAreaInsets();

    if (!visible) return null;

    const normalizedActive = normalizeStudyLanguageFilter(activeRegion);
    const groups = [
      {
        key: 'featured',
        label: '학습 언어',
        items: FEATURED_STUDY_REGIONS,
        spaced: false,
      },
    ];

    return (
      <Modal
        visible={visible}
        transparent
        animationType="slide"
        onRequestClose={onClose}
      >
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

          <View
            style={[
              styles.sheet,
              {
                backgroundColor: p.bgGrouped,
                paddingBottom: Math.max(insets.bottom, 20),
              },
            ]}
          >
            <View style={styles.grabberRow}>
              <View style={[styles.grabber, { backgroundColor: p.separator }]} />
            </View>

            <View style={styles.header}>
              <Text style={[styles.headerTitle, { color: p.textPrimary }]}>
                학습 언어 선택
              </Text>
              <Pressable
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
                    () => {}
                  );
                  onClose();
                }}
                style={styles.closeBtn}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="닫기"
              >
                <Text style={[styles.closeText, { color: p.blue }]}>닫기</Text>
              </Pressable>
            </View>

            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
            >
              {groups.map((group) => (
                <View
                  key={group.key}
                  style={group.spaced ? styles.groupSpaced : undefined}
                >
                  <Text
                    style={[styles.sectionHeader, { color: p.textSecondary }]}
                  >
                    {group.label}
                  </Text>
                  <View style={[styles.groupCard, { backgroundColor: p.bgCard }]}>
                    {group.items.map((item, idx) => {
                      const active = normalizedActive === item.code;
                      const isLast = idx === group.items.length - 1;
                      return (
                        <View key={item.code}>
                          <Pressable
                            onPress={() => {
                              Haptics.impactAsync(
                                Haptics.ImpactFeedbackStyle.Light
                              ).catch(() => {});
                              onSelectRegion(item.code);
                              onClose();
                            }}
                            style={({ pressed }) => [
                              styles.row,
                              { opacity: pressed ? 0.72 : 1 },
                            ]}
                            accessibilityRole="button"
                            accessibilityState={{ selected: active }}
                          >
                            <Text
                              style={[
                                styles.rowTitle,
                                {
                                  color: active ? p.accent : p.textPrimary,
                                  fontWeight: active ? '600' : '400',
                                },
                              ]}
                            >
                              {`${item.flag}  ${item.name}`}
                            </Text>
                            <View style={styles.rowRight}>
                              <Text
                                style={[
                                  styles.rowMeta,
                                  { color: p.textSecondary },
                                ]}
                                numberOfLines={1}
                              >
                                {item.langLabel}
                              </Text>
                              {active ? (
                                <Ionicons
                                  name="checkmark"
                                  size={18}
                                  color={p.accent}
                                />
                              ) : null}
                            </View>
                          </Pressable>
                          {!isLast && (
                            <View
                              style={[
                                styles.separator,
                                { backgroundColor: p.separator },
                              ]}
                            />
                          )}
                        </View>
                      );
                    })}
                  </View>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    );
  }
);

CountryPickerModal.displayName = 'CountryPickerModal';

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },
  sheet: {
    maxHeight: '80%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  grabberRow: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 4,
  },
  grabber: {
    width: 36,
    height: 5,
    borderRadius: 3,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '700',
  },
  closeBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 17,
    fontWeight: '600',
  },
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  groupSpaced: {
    marginTop: 20,
  },
  sectionHeader: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
    marginLeft: 4,
  },
  groupCard: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    minHeight: 52,
  },
  rowTitle: {
    fontSize: 17,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxWidth: '58%',
  },
  rowMeta: {
    fontSize: 14,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
  },
});
