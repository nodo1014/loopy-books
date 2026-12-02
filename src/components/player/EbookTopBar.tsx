import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  ALargeSmall,
  Check,
  ChevronDown,
  Copy,
  Languages,
  MoreHorizontal,
  Printer,
  TextSelect,
} from 'lucide-react-native';
import { FONTS, HIT_SLOP_44 } from '../../theme/tokens';

export type EbookViewMode = 'bilingual' | 'original' | 'translate';

export interface EbookTopBarProps {
  title: string;
  subtitle?: string;
  viewMode: EbookViewMode;
  isSameLanguage: boolean;
  translating?: boolean;
  selectionMode?: boolean;
  scriptLargeFont?: boolean;
  scriptCopied?: boolean;
  printing?: boolean;
  readerBarBg: string;
  readerBorder: string;
  readerInk: string;
  readerMuted: string;
  accentColor: string;
  isDark: boolean;
  onClose: () => void;
  onSelectMode: (mode: EbookViewMode) => void;
  onToggleSelectionMode: () => void;
  onToggleFontSize: () => void;
  onPrint: () => void;
  onCopy: () => void;
}

export const EbookTopBar = React.memo(function EbookTopBar({
  title,
  subtitle,
  viewMode,
  isSameLanguage,
  translating = false,
  selectionMode = false,
  scriptLargeFont = false,
  scriptCopied = false,
  printing = false,
  readerBarBg,
  readerBorder,
  readerInk,
  readerMuted,
  accentColor,
  isDark,
  onClose,
  onSelectMode,
  onToggleSelectionMode,
  onToggleFontSize,
  onPrint,
  onCopy,
}: EbookTopBarProps) {
  const [showMenu, setShowMenu] = useState(false);

  const pillBg = isDark ? '#2A2A30' : '#FFFFFF';
  const activeMode = isSameLanguage ? 'original' : viewMode;
  const isBilingual = activeMode === 'bilingual';

  const handleToggleBilingual = () => {
    onSelectMode(isBilingual ? 'original' : 'bilingual');
  };

  return (
    <View>
      {/* Minimal hifi-player style header */}
      <View
        style={[
          styles.ebookHeader,
          {
            backgroundColor: readerBarBg,
            borderBottomColor: readerBorder,
          },
        ]}
      >
        <Pressable
          onPress={onClose}
          hitSlop={HIT_SLOP_44}
          style={styles.headerIconBtn}
          accessibilityRole="button"
          accessibilityLabel="이북 보기 닫기"
        >
          <ChevronDown size={24} color={readerInk} />
        </Pressable>

        <View style={styles.headerMeta}>
          <Text
            style={[styles.headerTitle, { color: readerInk }]}
            numberOfLines={1}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              style={[styles.headerSub, { color: readerMuted }]}
              numberOfLines={1}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>

        <View style={styles.headerRight}>
          {!isSameLanguage ? (
            <Pressable
              onPress={handleToggleBilingual}
              hitSlop={6}
              style={({ pressed }) => [
                styles.bilingualBtn,
                {
                  borderColor: isBilingual ? accentColor : readerBorder,
                  backgroundColor: isBilingual ? accentColor : pillBg,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: isBilingual }}
              accessibilityLabel={
                isBilingual ? '원문 전체 화면으로 전환' : '이중언어 분할 보기'
              }
            >
              {translating ? (
                <ActivityIndicator
                  size="small"
                  color={isBilingual ? '#FFFFFF' : readerInk}
                  style={{ transform: [{ scale: 0.72 }] }}
                />
              ) : (
                <Languages
                  size={14}
                  color={isBilingual ? '#FFFFFF' : readerInk}
                />
              )}
              <Text
                style={[
                  styles.bilingualBtnText,
                  { color: isBilingual ? '#FFFFFF' : readerInk },
                ]}
              >
                {activeMode === 'bilingual'
                  ? '이중언어'
                  : activeMode === 'translate'
                    ? '번역'
                    : '원문'}
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={() => setShowMenu((v) => !v)}
            hitSlop={8}
            style={styles.headerIconBtn}
            accessibilityRole="button"
            accessibilityLabel="이북 도구 메뉴"
          >
            <MoreHorizontal
              size={20}
              color={showMenu ? readerInk : readerMuted}
            />
          </Pressable>
        </View>
      </View>

      {/* Collapsible Minimal Tools Strip (Hidden by default) */}
      {showMenu ? (
        <View
          style={[
            styles.toolbar,
            {
              backgroundColor: readerBarBg,
              borderBottomColor: readerBorder,
            },
          ]}
        >
          {!isSameLanguage ? (
            <View style={styles.toolbarRow}>
              {(
                [
                  { key: 'bilingual', label: '이중언어' },
                  { key: 'original', label: '원문만' },
                  { key: 'translate', label: '번역만' },
                ] as { key: EbookViewMode; label: string }[]
              ).map((m) => {
                const selected = activeMode === m.key;
                return (
                  <Pressable
                    key={m.key}
                    onPress={() => onSelectMode(m.key)}
                    style={[
                      styles.toolBtn,
                      {
                        borderColor: selected ? accentColor : readerBorder,
                        backgroundColor: selected ? accentColor : pillBg,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.toolBtnText,
                        { color: selected ? '#FFFFFF' : readerInk },
                      ]}
                    >
                      {m.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          <View style={styles.toolbarRow}>
            <Pressable
              onPress={onToggleSelectionMode}
              style={[
                styles.toolBtn,
                {
                  borderColor: selectionMode ? readerInk : readerBorder,
                  backgroundColor: selectionMode ? readerInk : pillBg,
                },
              ]}
              accessibilityLabel="범위 선택 모드 전환"
            >
              <TextSelect
                size={13}
                color={selectionMode ? readerBarBg : readerInk}
              />
              <Text
                style={[
                  styles.toolBtnText,
                  { color: selectionMode ? readerBarBg : readerInk },
                ]}
              >
                {selectionMode ? '선택 중' : '선택'}
              </Text>
            </Pressable>

            <Pressable
              onPress={onToggleFontSize}
              style={[
                styles.toolBtn,
                {
                  borderColor: scriptLargeFont ? readerInk : readerBorder,
                  backgroundColor: scriptLargeFont ? readerInk : pillBg,
                },
              ]}
              accessibilityLabel="글씨 크기 전환"
            >
              <ALargeSmall
                size={14}
                color={scriptLargeFont ? readerBarBg : readerInk}
              />
              <Text
                style={[
                  styles.toolBtnText,
                  { color: scriptLargeFont ? readerBarBg : readerInk },
                ]}
              >
                {scriptLargeFont ? '크게' : '보통'}
              </Text>
            </Pressable>

            <Pressable
              onPress={onPrint}
              style={[
                styles.toolBtn,
                { borderColor: readerBorder, backgroundColor: pillBg },
              ]}
              accessibilityLabel="프린트"
            >
              {printing ? (
                <ActivityIndicator size="small" color={readerInk} />
              ) : (
                <Printer size={13} color={readerInk} />
              )}
              <Text style={[styles.toolBtnText, { color: readerInk }]}>
                프린트
              </Text>
            </Pressable>

            <Pressable
              onPress={onCopy}
              style={[
                styles.toolBtn,
                { borderColor: readerBorder, backgroundColor: pillBg },
              ]}
              accessibilityLabel="전체 복사"
            >
              {scriptCopied ? (
                <Check size={13} color="#10B981" />
              ) : (
                <Copy size={13} color={readerInk} />
              )}
              <Text
                style={[
                  styles.toolBtnText,
                  { color: scriptCopied ? '#10B981' : readerInk },
                ]}
              >
                {scriptCopied ? '복사됨' : '전체 복사'}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  ebookHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  headerIconBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerMeta: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  headerTitle: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  headerSub: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    fontWeight: '500',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  bilingualBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  bilingualBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    fontWeight: '600',
  },
  toolbar: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 30,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  toolBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    fontWeight: '600',
  },
});
