import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Modal,
  Pressable,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import {
  GestureKey,
  PlayerGestureAction,
  PlayerGestureSettings,
  EarphoneRemoteKey,
  EarphoneRemoteSettings,
  EarphonePreset,
  DEFAULT_GESTURE_SETTINGS,
  DEFAULT_EARPHONE_SETTINGS,
  ALL_GESTURE_ACTIONS,
  ACTION_METADATA,
  GESTURE_METADATA,
} from '../../types/gestures';
import { AppSettings } from '../../types';
import { useTheme } from '../../theme';
import { ACCENT_COLORS } from '../../theme/tokens';
import { SettingsSection } from './SettingsSection';
import { SettingsRow } from './SettingsRow';
import {
  setGestureAction,
  setEarphoneAction,
  getEarphonePresetSettings,
  getActionLabel,
} from '../../core/gestureSettingsHelper';

export interface SettingsGestureSectionsProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
}

interface SettingsGestureScreenProps extends SettingsGestureSectionsProps {
  onClose: () => void;
}

const ONE_FINGER_KEYS: readonly GestureKey[] = [
  'singleTap',
  'longPress',
  'swipeLeft',
  'swipeRight',
  'swipeUp',
  'swipeDown',
];

const TWO_FINGER_KEYS: readonly GestureKey[] = [
  'twoFingerTap',
  'twoFingerSwipeLeft',
  'twoFingerSwipeRight',
  'twoFingerSwipeUp',
  'twoFingerSwipeDown',
];

interface GesturePickerOption {
  label: string;
  value: string;
  icon?: string;
}

interface GesturePickerState {
  title: string;
  message?: string;
  currentValue: string;
  options: GesturePickerOption[];
  onSelect: (value: string) => void;
}

export const SettingsGestureSections: React.FC<SettingsGestureSectionsProps> = React.memo(({
  settings,
  onUpdateSettings,
}) => {
  const { colors, isDark } = useTheme();
  const [pickerState, setPickerState] = useState<GesturePickerState | null>(null);

  const gestureSettings: PlayerGestureSettings = useMemo(
    () => ({
      ...DEFAULT_GESTURE_SETTINGS,
      ...(settings.gestureSettings ?? {}),
    }),
    [settings.gestureSettings]
  );

  const earphoneSettings: EarphoneRemoteSettings = useMemo(
    () => ({
      ...DEFAULT_EARPHONE_SETTINGS,
      ...(settings.earphoneSettings ?? {}),
    }),
    [settings.earphoneSettings]
  );

  const openGestureActionPicker = (targetKey: GestureKey) => {
    const currentAction = gestureSettings[targetKey] ?? DEFAULT_GESTURE_SETTINGS[targetKey];
    const targetMeta = GESTURE_METADATA[targetKey];

    const options: GesturePickerOption[] = ALL_GESTURE_ACTIONS.map((action) => ({
      label: ACTION_METADATA[action]?.label ?? action,
      value: action,
      icon: ACTION_METADATA[action]?.icon,
    }));

    setPickerState({
      title: `${targetMeta.label} 동작 선택`,
      message: '원하는 동작을 선택하세요. 다른 제스처와 중복 등록할 수 있습니다.',
      currentValue: currentAction,
      options,
      onSelect: (selectedValue) => {
        const nextSettings = setGestureAction(
          gestureSettings,
          targetKey,
          selectedValue as PlayerGestureAction
        );
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onUpdateSettings({ gestureSettings: nextSettings });
      },
    });
  };

  const openEarphoneActionPicker = (targetKey: EarphoneRemoteKey, labelTitle: string) => {
    const currentAction = earphoneSettings[targetKey];
    const options: GesturePickerOption[] = ALL_GESTURE_ACTIONS.map((action) => ({
      label: ACTION_METADATA[action]?.label ?? action,
      value: action,
      icon: ACTION_METADATA[action]?.icon,
    }));

    setPickerState({
      title: `${labelTitle} 동작 선택`,
      message: '무선 이어폰 물리 버튼 입력 시 실행할 어학 동작입니다. (중복 등록 가능)',
      currentValue: currentAction,
      options,
      onSelect: (selectedValue) => {
        const nextSettings = setEarphoneAction(
          earphoneSettings,
          targetKey,
          selectedValue as PlayerGestureAction
        );
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onUpdateSettings({ earphoneSettings: nextSettings });
      },
    });
  };

  const openPresetPicker = () => {
    setPickerState({
      title: '무선 이어폰 리모컨 프리셋',
      message: '블루투스 이어폰(AirPods·버즈)의 버튼 동작 방식을 선택합니다.',
      currentValue: earphoneSettings.preset,
      options: [
        {
          label: '어학 문장 학습 모드 (추천: 2회=다음 문장, 3회=되감기)',
          value: 'study',
          icon: 'school-outline',
        },
        {
          label: '미디어 감상 모드 (순정: 2회=다음 곡, 3회=이전 곡)',
          value: 'media',
          icon: 'musical-notes-outline',
        },
      ],
      onSelect: (preset) => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        const nextEarphone = getEarphonePresetSettings(preset as EarphonePreset);
        onUpdateSettings({ earphoneSettings: nextEarphone });
      },
    });
  };

  const handleResetToDefault = () => {
    Alert.alert(
      '제스처 초기화',
      '화면 제스처 및 무선 이어폰 설정을 모두 기본값으로 재설정하시겠습니까?',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '초기화',
          style: 'destructive',
          onPress: () => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            onUpdateSettings({
              gestureSettings: DEFAULT_GESTURE_SETTINGS,
              earphoneSettings: DEFAULT_EARPHONE_SETTINGS,
            });
          },
        },
      ]
    );
  };

  return (
    <>
      {/* 🖐 한 손가락 제스처 */}
        <SettingsSection
          header="화면 제스처: 한 손가락"
          footer="각 제스처에 원하는 동작을 자유롭게 지정할 수 있습니다. (동일 동작 중복 등록 가능)"
        >
          {ONE_FINGER_KEYS.map((key, idx) => {
            const meta = GESTURE_METADATA[key];
            const currentAction = gestureSettings[key] ?? DEFAULT_GESTURE_SETTINGS[key];
            const defaultAction = DEFAULT_GESTURE_SETTINGS[key];
            const isDefault = currentAction === defaultAction;
            const isLast = idx === ONE_FINGER_KEYS.length - 1;

            return (
              <SettingsRow
                key={key}
                icon={meta.icon as any}
                iconColor="#0A84FF"
                title={meta.label}
                subtitle={`기본값: ${getActionLabel(defaultAction)}`}
                value={getActionLabel(currentAction)}
                badge={isDefault ? undefined : '커스텀'}
                badgeColor={ACCENT_COLORS.sky.primary}
                chevron
                last={isLast}
                onPress={() => openGestureActionPicker(key)}
              />
            );
          })}
        </SettingsSection>

        {/* ✌️ 두 손가락 제스처 */}
        <SettingsSection
          header="화면 제스처: 두 손가락"
          footer="두 손가락을 동시에 화면에 닿게 한 뒤 튕기거나 탭합니다."
        >
          {TWO_FINGER_KEYS.map((key, idx) => {
            const meta = GESTURE_METADATA[key];
            const currentAction = gestureSettings[key] ?? DEFAULT_GESTURE_SETTINGS[key];
            const defaultAction = DEFAULT_GESTURE_SETTINGS[key];
            const isDefault = currentAction === defaultAction;
            const isLast = idx === TWO_FINGER_KEYS.length - 1;

            return (
              <SettingsRow
                key={key}
                icon={meta.icon as any}
                iconColor="#30D158"
                title={meta.label}
                subtitle={`기본값: ${getActionLabel(defaultAction)}`}
                value={getActionLabel(currentAction)}
                badge={isDefault ? undefined : '커스텀'}
                badgeColor={ACCENT_COLORS.emerald.success}
                chevron
                last={isLast}
                onPress={() => openGestureActionPicker(key)}
              />
            );
          })}
        </SettingsSection>

        {/* 🎧 무선 이어폰 리모컨 (AirPods / 버즈) */}
        <SettingsSection
          header="무선 이어폰 리모컨 (AirPods · 버즈)"
          footer="화면을 보지 않고 주머니 속 에어팟 버튼으로 문장을 넘기거나 되감습니다."
        >
          <SettingsRow
            icon="headset"
            iconColor="#BF5AF2"
            title="동작 프리셋"
            value={
              earphoneSettings.preset === 'study'
                ? '어학 문장 학습 모드'
                : earphoneSettings.preset === 'media'
                ? '미디어 감상 모드'
                : '사용자 지정'
            }
            chevron
            onPress={openPresetPicker}
          />
          <SettingsRow
            icon="radio-button-on"
            iconColor="#BF5AF2"
            title="1회 클릭 (재생/정지 키)"
            subtitle="기본값: 재생 / 일시정지"
            value={getActionLabel(earphoneSettings.singleClick)}
            chevron
            onPress={() => openEarphoneActionPicker('singleClick', '1회 클릭')}
          />
          <SettingsRow
            icon="play-skip-forward"
            iconColor="#BF5AF2"
            title="2회 클릭 (다음 곡 키)"
            subtitle="기본값: 다음 구간 이동"
            value={getActionLabel(earphoneSettings.doubleClick)}
            chevron
            onPress={() => openEarphoneActionPicker('doubleClick', '2회 클릭')}
          />
          <SettingsRow
            icon="play-skip-back"
            iconColor="#BF5AF2"
            title="3회 클릭 (이전 곡 키)"
            subtitle="기본값: 자동찾기 뒤로"
            value={getActionLabel(earphoneSettings.tripleClick)}
            chevron
            last
            onPress={() => openEarphoneActionPicker('tripleClick', '3회 클릭')}
          />
        </SettingsSection>

        {/* 🔄 초기화 */}
        <SettingsSection>
          <SettingsRow
            icon="refresh"
            iconColor="#FF453A"
            title="모든 제스처 기본값으로 초기화"
            destructive
            last
            onPress={handleResetToDefault}
          />
        </SettingsSection>

      {/* ⭐️ 전체 제스처/동작 선택 시트 모달 (스크롤 + 닫기 버튼 지원) */}
      <Modal
        visible={Boolean(pickerState)}
        transparent
        animationType="slide"
        onRequestClose={() => setPickerState(null)}
      >
        <View style={styles.pickerBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setPickerState(null)} />
          <View
            style={[
              styles.pickerSheet,
              {
                backgroundColor: isDark ? '#1C1C1E' : '#FFFFFF',
                borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)',
              },
            ]}
          >
            <View
              style={[
                styles.pickerHeader,
                { borderBottomColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)' },
              ]}
            >
              <View style={styles.pickerHeaderTextWrap}>
                <Text style={[styles.pickerTitle, { color: colors.textPrimary }]}>
                  {pickerState?.title}
                </Text>
                {!!pickerState?.message && (
                  <Text style={[styles.pickerSubtitle, { color: colors.textSecondary }]}>
                    {pickerState.message}
                  </Text>
                )}
              </View>
              <TouchableOpacity
                onPress={() => setPickerState(null)}
                style={styles.pickerCloseBtn}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel="닫기"
              >
                <Text style={styles.pickerCloseText}>닫기</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.pickerScroll}
              contentContainerStyle={styles.pickerScrollContent}
              showsVerticalScrollIndicator={false}
            >
              {pickerState?.options.map((opt, idx) => {
                const isSelected = opt.value === pickerState.currentValue;
                const isLast = idx === pickerState.options.length - 1;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    style={[
                      styles.pickerOptionRow,
                      !isLast && {
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)',
                      },
                      isSelected && {
                        backgroundColor: isDark ? 'rgba(10,132,255,0.14)' : 'rgba(0,122,255,0.08)',
                      },
                    ]}
                    onPress={() => {
                      const selectHandler = pickerState.onSelect;
                      setPickerState(null);
                      selectHandler(opt.value);
                    }}
                    activeOpacity={0.7}
                  >
                    <View style={styles.pickerOptionLeft}>
                      {opt.icon && (
                        <Ionicons
                          name={opt.icon as any}
                          size={18}
                          color={isSelected ? ACCENT_COLORS.sky.primary : colors.textSecondary}
                          style={styles.pickerOptionIcon}
                        />
                      )}
                      <Text
                        style={[
                          styles.pickerOptionLabel,
                          { color: isSelected ? ACCENT_COLORS.sky.primary : colors.textPrimary },
                          isSelected && { fontWeight: '600' },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </View>
                    {isSelected && (
                      <Ionicons name="checkmark" size={20} color={ACCENT_COLORS.sky.primary} />
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
});

SettingsGestureSections.displayName = 'SettingsGestureSections';

export const SettingsGestureScreen: React.FC<SettingsGestureScreenProps> = React.memo(({
  settings,
  onUpdateSettings,
  onClose,
}) => {
  const { colors, isDark } = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: isDark ? '#000000' : colors.surfaceSubtle }]}>
      {/* 🧭 상단 내비게이션 바 */}
      <View style={[styles.navBar, { borderBottomColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)' }]}>
        <TouchableOpacity
          onPress={onClose}
          style={styles.backButton}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityRole="button"
          accessibilityLabel="뒤로가기"
        >
          <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
          <Text style={[styles.backText, { color: colors.textPrimary }]}>환경설정</Text>
        </TouchableOpacity>
        <Text style={[styles.navTitle, { color: colors.textPrimary }]}>제스처 및 리모컨</Text>
        <View style={styles.navRightSlot} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <SettingsGestureSections settings={settings} onUpdateSettings={onUpdateSettings} />
      </ScrollView>
    </View>
  );
});

SettingsGestureScreen.displayName = 'SettingsGestureScreen';

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 52,
    paddingHorizontal: 16,
    borderBottomWidth: 0.5,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 80,
  },
  backText: {
    fontSize: 17,
    marginLeft: 2,
    fontWeight: '400',
  },
  navTitle: {
    fontSize: 17,
    fontWeight: '600',
  },
  navRightSlot: {
    minWidth: 80,
  },
  scrollContent: {
    paddingBottom: 40,
  },
  pickerBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  pickerSheet: {
    maxHeight: '78%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  pickerHeaderTextWrap: {
    flex: 1,
  },
  pickerTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  pickerSubtitle: {
    fontSize: 12.5,
    marginTop: 4,
    lineHeight: 17,
  },
  pickerCloseBtn: {
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  pickerCloseText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0A84FF',
  },
  pickerScroll: {
    flexGrow: 0,
  },
  pickerScrollContent: {
    paddingBottom: 28,
  },
  pickerOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 18,
  },
  pickerOptionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  pickerOptionIcon: {
    marginRight: 12,
  },
  pickerOptionLabel: {
    fontSize: 15,
    flex: 1,
  },
});
