import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Check, RefreshCw, RotateCcw } from 'lucide-react-native';
import { BottomSheet, BottomSheetScrollView } from './BottomSheet';
import { useTheme } from '../context/ThemeContext';
import { subscribeCurationUpdates } from '../db/storage';
import {
  checkAndUpdateCurationPlugin,
  CurationPluginStatus,
  DEFAULT_CURATION_PLUGIN_URL,
  getCurationPluginStatus,
  resetCurationPlugin,
  setCurationAutoUpdateEnabled,
  setCurationPluginUrl,
} from '../services/summaryApi';
import { RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';

export interface CurationPluginSheetProps {
  visible: boolean;
  onClose: () => void;
  onStatusChange?: (status: CurationPluginStatus) => void;
}

function formatTimestamp(ms: number | null): string {
  if (!ms) return '-';
  const d = new Date(ms);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
}

function notifyDialog(title: string, message: string): void {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.alert === 'function') {
    window.alert(`${title}\n\n${message}`);
    return;
  }
  Alert.alert(title, message);
}

export function CurationPluginSheet({
  visible,
  onClose,
  onStatusChange,
}: CurationPluginSheetProps) {
  const { colors, isDark } = useTheme();
  const { height: screenHeight } = useWindowDimensions();

  const [status, setStatus] = useState<CurationPluginStatus>(() =>
    getCurationPluginStatus()
  );
  const [urlInput, setUrlInput] = useState(() => getCurationPluginStatus().sourceUrl);
  const [checking, setChecking] = useState(false);
  const [editingUrl, setEditingUrl] = useState(false);

  useEffect(() => {
    if (!visible) return;
    return subscribeCurationUpdates(() => {
      const updated = getCurationPluginStatus();
      setStatus(updated);
      onStatusChange?.(updated);
    });
  }, [visible, onStatusChange]);

  const handleCheckUpdate = async () => {
    if (checking) return;
    if (editingUrl && urlInput.trim() !== status.sourceUrl) {
      setCurationPluginUrl(urlInput);
      setEditingUrl(false);
    }
    setChecking(true);
    try {
      const result = await checkAndUpdateCurationPlugin({ force: true });
      setStatus(result.pluginStatus);
      onStatusChange?.(result.pluginStatus);

      if (result.status === 'updated') {
        notifyDialog(
          '카탈로그 업데이트 완료',
          `버전 ${result.pluginStatus.version} 적용 완료\n🍯 꿀보이스 ${result.pluginStatus.honeyCount}개 · 💾 소장용 ${result.pluginStatus.archivalCount}개`
        );
      } else if (result.status === 'up-to-date') {
        notifyDialog(
          '최신 상태',
          `이미 최신 카탈로그(${result.pluginStatus.version})를 사용 중입니다.`
        );
      } else if (result.status === 'error') {
        notifyDialog(
          '업데이트 확인 실패',
          result.errorMessage || '원격 카탈로그를 가져오지 못했습니다.'
        );
      }
    } finally {
      setChecking(false);
    }
  };

  const handleToggleAutoUpdate = (next: boolean) => {
    setCurationAutoUpdateEnabled(next);
    const updated = getCurationPluginStatus();
    setStatus(updated);
    onStatusChange?.(updated);
  };

  const handleSaveUrl = () => {
    const saved = setCurationPluginUrl(urlInput);
    setUrlInput(saved);
    setEditingUrl(false);
    const updated = getCurationPluginStatus();
    setStatus(updated);
    onStatusChange?.(updated);
  };

  const handleReset = () => {
    const title = '내장 기본 카탈로그로 초기화';
    const message = '다운로드한 원격 플러그인 캐시를 삭제하고 앱 내장 기본 목록으로 되돌립니다.';
    const applyReset = () => {
      const next = resetCurationPlugin();
      setStatus(next);
      onStatusChange?.(next);
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (window.confirm(`${title}\n\n${message}`)) {
        applyReset();
      }
      return;
    }

    Alert.alert(title, message, [
      { text: '취소', style: 'cancel' },
      {
        text: '초기화',
        style: 'destructive',
        onPress: applyReset,
      },
    ]);
  };

  return (
    <BottomSheet
      visible={visible}
      title="꿀보이스 · 소장용 카탈로그"
      subtitle="앱 재빌드 없이 Git 원격 JSON으로 추천 목록을 자동 업데이트합니다"
      onClose={onClose}
    >
      <BottomSheetScrollView
        style={{ maxHeight: Math.round(screenHeight * 0.65) }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <View
          style={[
            styles.card,
            {
              backgroundColor: isDark ? '#1E1E22' : '#F8FAFC',
              borderColor: colors.borderSubtle,
            },
          ]}
        >
          <View style={styles.cardHeader}>
            <Text style={[TYPOGRAPHY.subhead, { color: colors.textPrimary, fontWeight: '700' }]}>
              {status.source === 'plugin' ? '원격 Git 플러그인 적용 중' : '내장 기본 카탈로그'}
            </Text>
            <View
              style={[
                styles.badge,
                {
                  backgroundColor:
                    status.source === 'plugin'
                      ? isDark
                        ? 'rgba(52, 211, 153, 0.16)'
                        : 'rgba(16, 185, 129, 0.14)'
                      : isDark
                        ? 'rgba(255, 255, 255, 0.08)'
                        : 'rgba(15, 23, 42, 0.06)',
                },
              ]}
            >
              {status.source === 'plugin' ? (
                <Check size={12} color={colors.accentSuccess} />
              ) : null}
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  {
                    color: status.source === 'plugin' ? colors.accentSuccess : colors.textSecondary,
                  },
                ]}
              >
                {status.version}
              </Text>
            </View>
          </View>

          <Text style={[TYPOGRAPHY.footnote, { color: colors.textSecondary }]}>
            전체 {status.totalChannels}개 · 🍯 꿀보이스 {status.honeyCount}개 · 💾 소장용{' '}
            {status.archivalCount}개
          </Text>
          <Text style={[TYPOGRAPHY.footnote, { color: colors.textSecondary }]}>
            마지막 확인: {formatTimestamp(status.lastCheckedAt)}
          </Text>
          {status.lastError ? (
            <Text style={[TYPOGRAPHY.footnote, { color: colors.brandAccent }]}>
              최근 오류: {status.lastError}
            </Text>
          ) : null}
        </View>

        <Pressable
          onPress={() => void handleCheckUpdate()}
          disabled={checking}
          style={[
            styles.primaryBtn,
            { backgroundColor: colors.brandAccent, opacity: checking ? 0.7 : 1 },
          ]}
        >
          {checking ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <RefreshCw size={17} color="#FFFFFF" />
          )}
          <Text style={[TYPOGRAPHY.subhead, { color: '#FFFFFF', fontWeight: '700' }]}>
            {checking ? '업데이트 확인 중...' : '지금 업데이트 확인'}
          </Text>
        </Pressable>

        <View
          style={[
            styles.settingRow,
            {
              backgroundColor: isDark ? '#1E1E22' : '#F8FAFC',
              borderColor: colors.borderSubtle,
            },
          ]}
        >
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={[TYPOGRAPHY.subhead, { color: colors.textPrimary }]}>
              자동 업데이트
            </Text>
            <Text style={[TYPOGRAPHY.footnote, { color: colors.textSecondary }]}>
              앱 실행 시 백그라운드에서 6시간 주기로 확인
            </Text>
          </View>
          <Switch
            value={status.autoUpdateEnabled}
            onValueChange={handleToggleAutoUpdate}
            trackColor={{ true: colors.accentSuccess }}
          />
        </View>

        <View
          style={[
            styles.card,
            {
              backgroundColor: isDark ? '#1E1E22' : '#F8FAFC',
              borderColor: colors.borderSubtle,
            },
          ]}
        >
          <View style={styles.cardHeader}>
            <Text style={[TYPOGRAPHY.subhead, { color: colors.textPrimary }]}>
              Git 소스 URL
            </Text>
            <Pressable
              onPress={() => {
                setEditingUrl((v) => {
                  const next = !v;
                  if (next) setUrlInput(status.sourceUrl);
                  return next;
                });
              }}
            >
              <Text style={[TYPOGRAPHY.caption, { color: colors.accentLoop }]}>
                {editingUrl ? '닫기' : '변경'}
              </Text>
            </Pressable>
          </View>

          {editingUrl ? (
            <View style={{ gap: 8 }}>
              <TextInput
                value={urlInput}
                onChangeText={setUrlInput}
                placeholder={DEFAULT_CURATION_PLUGIN_URL}
                placeholderTextColor={colors.textSecondary}
                autoCapitalize="none"
                autoCorrect={false}
                style={[
                  styles.urlInput,
                  {
                    color: colors.textPrimary,
                    borderColor: colors.borderSubtle,
                    backgroundColor: colors.bgPrimary,
                  },
                ]}
              />
              <View style={styles.urlActionRow}>
                <Pressable
                  onPress={() => setUrlInput(DEFAULT_CURATION_PLUGIN_URL)}
                  style={[styles.smallBtn, { borderColor: colors.borderSubtle }]}
                >
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    기본 URL
                  </Text>
                </Pressable>
                <Pressable
                  onPress={handleSaveUrl}
                  style={[styles.smallBtn, { backgroundColor: colors.accentLoop, borderColor: colors.accentLoop }]}
                >
                  <Text style={[TYPOGRAPHY.caption, { color: '#FFFFFF' }]}>저장</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <Text
              style={[TYPOGRAPHY.footnote, { color: colors.textSecondary }]}
              numberOfLines={2}
            >
              {status.sourceUrl}
            </Text>
          )}
        </View>

        {status.source === 'plugin' ? (
          <Pressable
            onPress={handleReset}
            style={[styles.resetBtn, { borderColor: colors.borderSubtle }]}
          >
            <RotateCcw size={15} color={colors.textSecondary} />
            <Text style={[TYPOGRAPHY.subhead, { color: colors.textSecondary }]}>
              내장 기본 카탈로그로 되돌리기
            </Text>
          </Pressable>
        ) : null}
      </BottomSheetScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: 12,
    paddingBottom: 24,
  },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADIUS.lg,
    padding: 14,
    gap: 6,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  primaryBtn: {
    height: SPACING.minTouchTarget + 4,
    borderRadius: RADIUS.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  settingRow: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADIUS.lg,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  urlInput: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADIUS.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
  },
  urlActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  smallBtn: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  resetBtn: {
    height: SPACING.minTouchTarget,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADIUS.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
});
