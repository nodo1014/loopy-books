import React, { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Check, ChevronRight } from 'lucide-react-native';
import { usePlayer } from '../context/PlayerContext';
import { useTheme } from '../context/ThemeContext';
import {
  EARPHONE_REMOTE_OPTIONS,
  KEYBOARD_ARROWS_OPTIONS,
  KEYBOARD_SECONDARY_OPTIONS,
  getEarphoneRemoteLabel,
  getKeyboardArrowsLabel,
  getKeyboardSecondaryLabel,
} from '../services/remoteControlConfig';
import { SPACING, TYPOGRAPHY } from '../theme/tokens';
import { BottomSheet } from './BottomSheet';

type PickerKind = 'earphone' | 'arrows' | 'secondary' | null;

interface PickerItem<T extends string> {
  value: T;
  label: string;
  description: string;
}

function renderPickerRows<T extends string>(
  items: PickerItem<T>[],
  selected: T,
  onSelect: (value: T) => void,
  colors: {
    brandAccent: string;
    textPrimary: string;
    textSecondary: string;
    borderSubtle: string;
  }
) {
  return items.map((item, idx) => {
    const active = item.value === selected;
    return (
      <Pressable
        key={item.value}
        onPress={() => onSelect(item.value)}
        style={[
          styles.sheetRow,
          idx > 0 && {
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: colors.borderSubtle,
          },
        ]}
      >
        <View style={styles.sheetTextWrap}>
          <Text
            style={[
              TYPOGRAPHY.body,
              {
                color: active ? colors.brandAccent : colors.textPrimary,
                fontWeight: active ? '700' : '500',
              },
            ]}
          >
            {item.label}
          </Text>
          <Text
            style={[
              TYPOGRAPHY.caption,
              { color: colors.textSecondary, marginTop: 2 },
            ]}
          >
            {item.description}
          </Text>
        </View>
        {active ? <Check size={18} color={colors.brandAccent} /> : null}
      </Pressable>
    );
  });
}

export function SettingsRemoteControlsSection() {
  const { colors } = useTheme();
  const {
    earphoneRemoteMode,
    setEarphoneRemoteMode,
    keyboardShortcutsEnabled,
    setKeyboardShortcutsEnabled,
    keyboardArrowsMode,
    setKeyboardArrowsMode,
    keyboardSecondaryMode,
    setKeyboardSecondaryMode,
  } = usePlayer();

  const [activePicker, setActivePicker] = useState<PickerKind>(null);

  return (
    <View style={styles.sectionBlock}>
      <Text
        style={[
          TYPOGRAPHY.caption,
          styles.sectionTitle,
          { color: colors.textSecondary },
        ]}
      >
        이어폰 및 키보드 제어
      </Text>

      <View style={[styles.group, { backgroundColor: colors.bgElevated }]}>
        <Pressable
          onPress={() => setActivePicker('earphone')}
          style={[
            styles.row,
            styles.rowBorder,
            { borderBottomColor: colors.borderSubtle },
          ]}
        >
          <View style={styles.rowTextWrap}>
            <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
              이어폰·잠금화면 (어학모드)
            </Text>
            <Text
              style={[
                TYPOGRAPHY.caption,
                { color: colors.textSecondary, marginTop: 2 },
              ]}
              numberOfLines={1}
            >
              에어팟 2·3번 탭 및 잠금화면 다음/이전 버튼
            </Text>
          </View>
          <View style={styles.rowRight}>
            <Text
              style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}
              numberOfLines={1}
            >
              {getEarphoneRemoteLabel(earphoneRemoteMode)}
            </Text>
            <ChevronRight size={18} color={colors.textSecondary} />
          </View>
        </Pressable>

        <View
          style={[
            styles.row,
            keyboardShortcutsEnabled && styles.rowBorder,
            keyboardShortcutsEnabled && {
              borderBottomColor: colors.borderSubtle,
            },
          ]}
        >
          <View style={styles.rowTextWrap}>
            <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
              키보드 단축키 사용
            </Text>
            <Text
              style={[
                TYPOGRAPHY.caption,
                { color: colors.textSecondary, marginTop: 2 },
              ]}
              numberOfLines={1}
            >
              Space 재생 · A/D 이전·다음 · S 반복 · ←/→ 이동
            </Text>
          </View>
          <Switch
            value={keyboardShortcutsEnabled}
            onValueChange={setKeyboardShortcutsEnabled}
            trackColor={{ true: colors.brandAccent }}
          />
        </View>

        {keyboardShortcutsEnabled ? (
          <>
            <Pressable
              onPress={() => setActivePicker('arrows')}
              style={[
                styles.row,
                styles.rowBorder,
                { borderBottomColor: colors.borderSubtle },
              ]}
            >
              <View style={styles.rowTextWrap}>
                <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
                  방향키(← / →) 동작
                </Text>
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    { color: colors.textSecondary, marginTop: 2 },
                  ]}
                  numberOfLines={1}
                >
                  A/D와 별개로 ←/→의 어학모드 동작 지정
                </Text>
              </View>
              <View style={styles.rowRight}>
                <Text
                  style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {getKeyboardArrowsLabel(keyboardArrowsMode)}
                </Text>
                <ChevronRight size={18} color={colors.textSecondary} />
              </View>
            </Pressable>

            <Pressable
              onPress={() => setActivePicker('secondary')}
              style={styles.row}
            >
              <View style={styles.rowTextWrap}>
                <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
                  S 키 동작
                </Text>
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    { color: colors.textSecondary, marginTop: 2 },
                  ]}
                  numberOfLines={1}
                >
                  어학모드 구간 반복 토글 또는 다시 듣기
                </Text>
              </View>
              <View style={styles.rowRight}>
                <Text
                  style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {getKeyboardSecondaryLabel(keyboardSecondaryMode)}
                </Text>
                <ChevronRight size={18} color={colors.textSecondary} />
              </View>
            </Pressable>
          </>
        ) : null}
      </View>

      <BottomSheet
        visible={activePicker === 'earphone'}
        title="이어폰·잠금화면 (어학모드)"
        subtitle="에어팟/블루투스 이어폰 2·3번 누르기 및 잠금화면 제어 방식"
        onClose={() => setActivePicker(null)}
      >
        {renderPickerRows(
          EARPHONE_REMOTE_OPTIONS,
          earphoneRemoteMode,
          (value) => {
            setEarphoneRemoteMode(value);
            setActivePicker(null);
          },
          colors
        )}
      </BottomSheet>

      <BottomSheet
        visible={activePicker === 'arrows'}
        title="방향키(← / →) 동작"
        subtitle="물리 키보드 좌우 화살표 키의 동작 방식을 선택합니다."
        onClose={() => setActivePicker(null)}
      >
        {renderPickerRows(
          KEYBOARD_ARROWS_OPTIONS,
          keyboardArrowsMode,
          (value) => {
            setKeyboardArrowsMode(value);
            setActivePicker(null);
          },
          colors
        )}
      </BottomSheet>

      <BottomSheet
        visible={activePicker === 'secondary'}
        title="S 키 동작"
        subtitle="물리 키보드 S 키를 눌렀을 때 실행할 동작을 선택합니다."
        onClose={() => setActivePicker(null)}
      >
        {renderPickerRows(
          KEYBOARD_SECONDARY_OPTIONS,
          keyboardSecondaryMode,
          (value) => {
            setKeyboardSecondaryMode(value);
            setActivePicker(null);
          },
          colors
        )}
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionBlock: {
    gap: 8,
  },
  sectionTitle: {
    paddingHorizontal: 4,
  },
  group: {
    borderRadius: SPACING.cardRadius,
    overflow: 'hidden',
  },
  row: {
    minHeight: 54,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '42%',
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 4,
    gap: 12,
  },
  sheetTextWrap: {
    flex: 1,
  },
});
