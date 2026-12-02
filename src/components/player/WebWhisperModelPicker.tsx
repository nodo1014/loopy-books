import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  WEB_WHISPER_MODELS,
  WEB_WHISPER_STANDARD_MODELS,
  detectWebGpuSupportAsync,
  getCachedWebWhisperModelsAsync,
  getWebWhisperModelId,
  setWebWhisperModelId,
  subscribeWebWhisperModelChange,
  type WebWhisperModelId,
} from '../../services/webWhisperConfig';
import type { ThemeColors } from './types';

interface WebWhisperModelPickerProps {
  colors: ThemeColors;
  isDark?: boolean;
}

export const WebWhisperModelPicker = React.memo(function WebWhisperModelPicker({
  colors,
  isDark = false,
}: WebWhisperModelPickerProps) {
  const [hasWebGpu, setHasWebGpu] = useState(false);
  const [selectedId, setSelectedId] = useState<WebWhisperModelId>(() =>
    getWebWhisperModelId(false)
  );
  const [cachedModels, setCachedModels] = useState<Set<WebWhisperModelId>>(
    () => new Set()
  );

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    let mounted = true;
    void detectWebGpuSupportAsync().then((supported) => {
      if (mounted) {
        setHasWebGpu(supported);
        setSelectedId(getWebWhisperModelId(supported));
      }
    });
    void getCachedWebWhisperModelsAsync().then((models) => {
      if (mounted) {
        setCachedModels(models);
      }
    });
    const unsub = subscribeWebWhisperModelChange(() => {
      setSelectedId(getWebWhisperModelId(hasWebGpu));
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, [hasWebGpu]);

  if (Platform.OS !== 'web') return null;

  const activeBg = isDark ? '#F9FAFB' : '#111827';
  const activeText = isDark ? '#111827' : '#FFFFFF';

  const visibleModels =
    selectedId === 'large-v3-turbo'
      ? WEB_WHISPER_MODELS
      : WEB_WHISPER_STANDARD_MODELS;

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: colors.textSecondary }]}>
        모델 선택 (기본 최대 Small · Turbo는 설정에서 선택)
      </Text>
      <View style={styles.row}>
        {visibleModels.map((opt) => {
          const active = opt.id === selectedId;
          const isCached = cachedModels.has(opt.id);
          return (
            <Pressable
              key={opt.id}
              onPress={() => setWebWhisperModelId(opt.id)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? activeBg : colors.bgElevated,
                  borderColor: active ? activeBg : colors.borderSubtle,
                },
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${opt.label} (${opt.sizeLabel})${isCached ? ' 캐시됨' : ''}`}
            >
              <Text
                style={[
                  styles.chipTitle,
                  { color: active ? activeText : colors.textPrimary },
                ]}
              >
                {opt.shortLabel}
              </Text>
              <Text
                style={[
                  styles.chipSize,
                  { color: active ? activeText : colors.textSecondary },
                ]}
              >
                {opt.sizeLabel}{isCached ? ' · 저장됨' : ''}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    marginTop: 12,
    gap: 6,
  },
  label: {
    fontSize: 11,
    fontWeight: '500',
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  chipSize: {
    fontSize: 11,
    fontWeight: '500',
  },
});
