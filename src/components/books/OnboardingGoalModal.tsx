import React, { useEffect, useState } from 'react';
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
  StudyRegionFilter,
} from '../../constants/languages';
import {
  GOAL_PRESETS,
  LEVEL_LABELS,
  LevelCode,
} from '../../constants/taxonomy';
import { useBooksPalette } from './booksTheme';

const LEVELS: LevelCode[] = [
  'LV1_STARTER',
  'LV2_BASIC',
  'LV3_INTERMEDIATE',
  'LV4_ADVANCED',
];

export interface OnboardingGoalModalProps {
  visible: boolean;
  initialRegion?: StudyRegionFilter;
  initialGoalIds: string[];
  initialLevel: LevelCode;
  onClose: () => void;
  onSave: (params: {
    region?: StudyRegionFilter;
    goalIds: string[];
    level: LevelCode;
  }) => void;
}

export const OnboardingGoalModal: React.FC<OnboardingGoalModalProps> = React.memo(({
  visible,
  initialRegion = 'all',
  initialGoalIds,
  initialLevel,
  onClose,
  onSave,
}) => {
  const p = useBooksPalette();
  const insets = useSafeAreaInsets();
  const [selectedRegion, setSelectedRegion] = useState<StudyRegionFilter>(initialRegion);
  const [selectedGoalIds, setSelectedGoalIds] = useState<string[]>(initialGoalIds);
  const [selectedLevel, setSelectedLevel] = useState<LevelCode>(initialLevel);

  useEffect(() => {
    if (visible) {
      setSelectedRegion(initialRegion);
      setSelectedGoalIds(initialGoalIds);
      setSelectedLevel(initialLevel);
    }
  }, [visible, initialRegion, initialGoalIds, initialLevel]);

  if (!visible) return null;

  const toggleGoal = (goalId: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setSelectedGoalIds((prev) => {
      if (prev.includes(goalId)) {
        return prev.filter((id) => id !== goalId);
      }
      return [...prev, goalId];
    });
  };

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
              학습 목표
            </Text>
            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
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
            <Text style={[styles.sectionHeader, { color: p.textSecondary }]}>
              학습 언어
            </Text>
            <View style={[styles.segmentedBar, { backgroundColor: p.bgSearch }]}>
              {FEATURED_STUDY_REGIONS.map((opt) => {
                const active = selectedRegion === opt.code;
                return (
                  <Pressable
                    key={opt.code}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                      setSelectedRegion(opt.code);
                    }}
                    style={[
                      styles.segmentItem,
                      active && [
                        styles.segmentItemActive,
                        { backgroundColor: p.bgElevated },
                      ],
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[
                        styles.segmentLabel,
                        { color: active ? p.textPrimary : p.textSecondary },
                        active && styles.segmentLabelActive,
                      ]}
                    >
                      {`${opt.flag} ${opt.name}`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text
              style={[
                styles.sectionHeader,
                styles.sectionHeaderSpaced,
                { color: p.textSecondary },
              ]}
            >
              난이도
            </Text>
            <View style={[styles.segmentedBar, { backgroundColor: p.bgSearch }]}>
              {LEVELS.map((lvl) => {
                const active = selectedLevel === lvl;
                return (
                  <Pressable
                    key={lvl}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                      setSelectedLevel(lvl);
                    }}
                    style={[
                      styles.segmentItem,
                      active && [
                        styles.segmentItemActive,
                        { backgroundColor: p.bgElevated },
                      ],
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[
                        styles.segmentLabel,
                        { color: active ? p.textPrimary : p.textSecondary },
                        active && styles.segmentLabelActive,
                      ]}
                    >
                      {LEVEL_LABELS[lvl]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text
              style={[
                styles.sectionHeader,
                styles.sectionHeaderSpaced,
                { color: p.textSecondary },
              ]}
            >
              관심 분야
            </Text>
            <View style={[styles.groupCard, { backgroundColor: p.bgCard }]}>
              {GOAL_PRESETS.map((preset, index) => {
                const selected = selectedGoalIds.includes(preset.id);
                const isLast = index === GOAL_PRESETS.length - 1;
                return (
                  <View key={preset.id}>
                    <Pressable
                      onPress={() => toggleGoal(preset.id)}
                      style={({ pressed }) => [
                        styles.goalRow,
                        { opacity: pressed ? 0.72 : 1 },
                      ]}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: selected }}
                    >
                      <View style={styles.goalTextCol}>
                        <Text
                          style={[styles.goalTitle, { color: p.textPrimary }]}
                          numberOfLines={1}
                        >
                          {preset.title}
                        </Text>
                        <Text
                          style={[styles.goalMeta, { color: p.textSecondary }]}
                          numberOfLines={1}
                        >
                          {LEVEL_LABELS[preset.recommendedLevel]} · {preset.targetDailyMinutes}분
                        </Text>
                      </View>
                      <Ionicons
                        name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                        size={24}
                        color={selected ? p.accent : p.textTertiary}
                      />
                    </Pressable>
                    {!isLast && (
                      <View
                        style={[styles.separator, { backgroundColor: p.separator }]}
                      />
                    )}
                  </View>
                );
              })}
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <Pressable
              onPress={() => {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                onSave({
                  region: selectedRegion,
                  goalIds: selectedGoalIds,
                  level: selectedLevel,
                });
              }}
              style={({ pressed }) => [
                styles.saveBtn,
                { backgroundColor: p.accent, opacity: pressed ? 0.85 : 1 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="저장하기"
            >
              <Text style={styles.saveBtnText}>시작하기</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
});

OnboardingGoalModal.displayName = 'OnboardingGoalModal';

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },
  sheet: {
    maxHeight: '88%',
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
  sectionHeader: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
    marginLeft: 4,
  },
  sectionHeaderSpaced: {
    marginTop: 20,
  },
  segmentedBar: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 3,
  },
  segmentItem: {
    flex: 1,
    minHeight: 40,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentItemActive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  segmentLabel: {
    fontSize: 15,
    fontWeight: '500',
  },
  segmentLabelActive: {
    fontWeight: '700',
  },
  groupCard: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  goalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 58,
  },
  goalTextCol: {
    flex: 1,
    paddingRight: 12,
  },
  goalTitle: {
    fontSize: 17,
    fontWeight: '600',
  },
  goalMeta: {
    marginTop: 2,
    fontSize: 13,
    fontWeight: '400',
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  saveBtn: {
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
});
