import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Check, Download } from 'lucide-react-native';
import { BottomSheet, BottomSheetScrollView } from './BottomSheet';
import { useTheme } from '../context/ThemeContext';
import { LEARNER_LANGUAGES, type LearnerLanguageOption } from '../i18n/languages';
import {
  getOnDeviceTranslationStatus,
  prepareOnDeviceTranslationPack,
  type OnDeviceTranslationStatus,
} from '../services/summaryApi';
import { TYPOGRAPHY } from '../theme/tokens';

function baseLangCode(code: string): string {
  return code.trim().toLowerCase().split('-')[0] || '';
}

export interface TranslationPackSheetProps {
  visible: boolean;
  learnerLang: string;
  learnerLangOption: LearnerLanguageOption;
  onClose: () => void;
  onInstalledCountChange?: (count: number) => void;
}

export function TranslationPackSheet({
  visible,
  learnerLang,
  learnerLangOption,
  onClose,
  onInstalledCountChange,
}: TranslationPackSheetProps) {
  const { colors, isDark } = useTheme();
  const { height: screenHeight } = useWindowDimensions();

  const candidates = useMemo(() => {
    const targetBase = baseLangCode(learnerLang);
    return LEARNER_LANGUAGES.filter((item) => baseLangCode(item.code) !== targetBase);
  }, [learnerLang]);

  const [statusState, setStatusState] = useState<{
    targetLang: string;
    map: Record<string, OnDeviceTranslationStatus>;
  }>({ targetLang: learnerLang, map: {} });
  const [downloadingCode, setDownloadingCode] = useState<string | null>(null);

  const statusMap = statusState.targetLang === learnerLang ? statusState.map : {};

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void Promise.all(
      candidates.map(async (item) => {
        const status = await getOnDeviceTranslationStatus(item.code, learnerLang);
        return [item.code, status] as const;
      })
    ).then((entries) => {
      if (cancelled) return;
      const next: Record<string, OnDeviceTranslationStatus> = {};
      let installedCount = 0;
      for (const [code, status] of entries) {
        next[code] = status;
        if (status === 'installed') installedCount += 1;
      }
      setStatusState({ targetLang: learnerLang, map: next });
      onInstalledCountChange?.(installedCount);
    });
    return () => {
      cancelled = true;
    };
  }, [visible, candidates, learnerLang, onInstalledCountChange]);

  const loading = visible && Object.keys(statusMap).length === 0;

  const handlePressRow = async (item: LearnerLanguageOption) => {
    if (downloadingCode) return;
    const currentStatus = statusMap[item.code];
    if (currentStatus === 'unsupported') return;
    if (currentStatus === 'installed') {
      const manageHint =
        Platform.OS === 'ios'
          ? '언어팩 삭제는 iPhone 설정 > 앱 > 번역에서 관리할 수 있습니다.'
          : '온디바이스 번역 언어팩은 기기 저장소에 캐시되어 오프라인에서도 즉시 사용할 수 있습니다.';
      Alert.alert(
        '설치 완료',
        `${item.koLabel} ↔ ${learnerLangOption.nativeName} 언어팩이 이미 기기에 설치되어 있습니다.\n${manageHint}`
      );
      return;
    }

    setDownloadingCode(item.code);
    try {
      const updated = await prepareOnDeviceTranslationPack(item.code, learnerLang);
      setStatusState((prev) => {
        const base = prev.targetLang === learnerLang ? prev.map : {};
        const nextMap = { ...base, [item.code]: updated };
        const installedCount = Object.values(nextMap).filter((s) => s === 'installed').length;
        onInstalledCountChange?.(installedCount);
        return { targetLang: learnerLang, map: nextMap };
      });
    } catch (err: any) {
      Alert.alert(
        '언어팩 다운로드',
        String(err?.message || '언어팩을 준비하지 못했습니다.')
      );
    } finally {
      setDownloadingCode(null);
    }
  };

  return (
    <BottomSheet
      visible={visible}
      title="온디바이스 번역 언어팩"
      subtitle={`실시간 받아쓰기 중 ${learnerLangOption.nativeName} 오프라인 번역에 사용됩니다`}
      onClose={onClose}
    >
      <BottomSheetScrollView
        style={{ maxHeight: Math.round(screenHeight * 0.58) }}
        showsVerticalScrollIndicator={false}
      >
        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={colors.accentLoop} />
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginTop: 8 }]}>
              언어팩 상태 확인 중...
            </Text>
          </View>
        ) : (
          candidates.map((item, idx) => {
            const status = statusMap[item.code] ?? 'supported';
            const isDownloading = downloadingCode === item.code;
            const isInstalled = status === 'installed';
            const isUnsupported = status === 'unsupported';

            return (
              <Pressable
                key={item.code}
                onPress={() => void handlePressRow(item)}
                disabled={isUnsupported || Boolean(downloadingCode)}
                style={[
                  styles.row,
                  idx > 0 && {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: colors.borderSubtle,
                  },
                ]}
              >
                <View style={styles.leftCol}>
                  <Text
                    style={[
                      TYPOGRAPHY.body,
                      {
                        color: isUnsupported ? colors.textSecondary : colors.textPrimary,
                        fontWeight: '500',
                      },
                    ]}
                  >
                    {item.displayLabel}
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    {item.koLabel} ↔ {learnerLangOption.nativeName}
                  </Text>
                </View>

                {isDownloading ? (
                  <ActivityIndicator size="small" color={colors.brandAccent} />
                ) : isInstalled ? (
                  <View
                    style={[
                      styles.badge,
                      {
                        backgroundColor: isDark
                          ? 'rgba(52, 211, 153, 0.14)'
                          : 'rgba(16, 185, 129, 0.12)',
                      },
                    ]}
                  >
                    <Check size={13} color={colors.accentSuccess} />
                    <Text style={[styles.badgeText, { color: colors.accentSuccess }]}>
                      설치됨
                    </Text>
                  </View>
                ) : isUnsupported ? (
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    미지원
                  </Text>
                ) : (
                  <View
                    style={[
                      styles.badge,
                      {
                        backgroundColor: isDark
                          ? 'rgba(255, 255, 255, 0.08)'
                          : 'rgba(0, 0, 0, 0.06)',
                      },
                    ]}
                  >
                    <Download size={13} color={colors.textPrimary} />
                    <Text style={[styles.badgeText, { color: colors.textPrimary }]}>
                      다운로드
                    </Text>
                  </View>
                )}
              </Pressable>
            );
          })
        )}

        <Text style={[TYPOGRAPHY.caption, styles.footerNote, { color: colors.textSecondary }]}>
          {Platform.OS === 'ios'
            ? '다운로드한 언어팩은 기기 설정 → 앱 → 번역에서도 관리·삭제할 수 있습니다.'
            : '다운로드한 언어팩(Google ML Kit)은 기기에 저장되어 오프라인에서도 실시간 번역에 사용됩니다.'}
        </Text>
      </BottomSheetScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  loadingBox: {
    paddingVertical: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    minHeight: 54,
    paddingVertical: 8,
    paddingHorizontal: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  leftCol: {
    flex: 1,
    gap: 2,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  footerNote: {
    marginTop: 12,
    marginBottom: 8,
    lineHeight: 18,
  },
});
