import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Check, ChevronRight, Crown, RefreshCw, User } from 'lucide-react-native';
import {
  showPlatformActionSheet,
  showPlatformAlert,
} from '../utils/platformAlert';
import {
  BottomSheet,
  BottomSheetScrollView,
} from '../components/BottomSheet';
import { CurationPluginSheet } from '../components/CurationPluginSheet';
import { ProVadSettingsGroup } from '../components/ProVadSettingsGroup';
import { SettingsRemoteControlsSection } from '../components/SettingsRemoteControlsSection';
import { usePlayer } from '../context/PlayerContext';
import { usePro } from '../context/ProContext';
import { useTheme } from '../context/ThemeContext';
import {
  exportOpml,
  getSettingNumber,
  importOpml,
  setSettingNumber,
  subscribeCurationUpdates,
} from '../db/storage';
import {
  getKeepScreenAwakeSetting,
  setKeepScreenAwakeSetting,
} from '../utils/keepAwake';
import { useI18n } from '../i18n';
import { LEARNER_LANGUAGES } from '../i18n/languages';
import {
  STT_LANGUAGE_OPTIONS,
  getSttLanguageOption,
} from '../services/sttLanguageConfig';
import {
  CurationPluginStatus,
  getCurationPluginStatus,
} from '../services/summaryApi';
import {
  WEB_WHISPER_MODELS,
  detectWebGpuSupportAsync,
  getCachedWebWhisperModelsAsync,
  getWebWhisperModelId,
  getWebWhisperModelMeta,
  setWebWhisperModelId,
  subscribeWebWhisperModelChange,
  type WebWhisperModelId,
} from '../services/webWhisperConfig';
import { SPACING, ThemeMode, TYPOGRAPHY } from '../theme/tokens';

const THEME_LABELS: Record<ThemeMode, string> = {
  light: '낮잠 흰냥이 (라이트) 🐱',
  system: '시스템 설정 따름',
  dark: '밤마실 검냥이 (다크) 🐈‍⬛',
};

function SettingsSection({
  title,
  textSecondary,
  cardBg,
  children,
}: {
  title: string;
  textSecondary: string;
  cardBg: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.sectionBlock}>
      <Text style={[TYPOGRAPHY.caption, styles.sectionTitle, { color: textSecondary }]}>
        {title}
      </Text>
      <View style={[styles.group, { backgroundColor: cardBg }]}>{children}</View>
    </View>
  );
}

export function SettingsScreen() {
  const { colors, mode, setMode } = useTheme();
  const { learnerLang, setLearnerLang, learnerLangOption, t } = useI18n();
  const { height: screenHeight } = useWindowDimensions();
  const {
    quickLoopSec,
    skipForwardSec,
    volumeSliderVisible,
    autoTranscribeEnabled,
    autoSaveTranscribedAudio,
    sttLanguage,
    setQuickLoopSec,
    setSkipForwardSec,
    setVolumeSliderVisible,
    setAutoTranscribeEnabled,
    setAutoSaveTranscribedAudio,
    setSttLanguage,
  } = usePlayer();
  const {
    isPro,
    user,
    isAuthenticated,
    openAuthModal,
    openProGate,
    syncAccount,
  } = usePro();
  const [allowExplicit, setAllowExplicit] = useState(
    () => getSettingNumber('allowExplicitContent', 0) === 1
  );
  const [keepScreenAwake, setKeepScreenAwake] = useState(
    () => getKeepScreenAwakeSetting()
  );
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [syncStatusLabel, setSyncStatusLabel] = useState<string | null>(null);
  const [langPickerOpen, setLangPickerOpen] = useState(false);
  const [sttLangPickerOpen, setSttLangPickerOpen] = useState(false);
  const [pluginSheetOpen, setPluginSheetOpen] = useState(false);
  const [whisperPickerOpen, setWhisperPickerOpen] = useState(false);
  const [webHasGpu, setWebHasGpu] = useState(false);
  const [webWhisperModel, setWebWhisperModel] = useState<WebWhisperModelId>(() =>
    getWebWhisperModelId(false)
  );
  const [cachedWhisperModels, setCachedWhisperModels] = useState<
    Set<WebWhisperModelId>
  >(() => new Set());
  const [pluginStatus, setPluginStatus] = useState<CurationPluginStatus>(() =>
    getCurationPluginStatus()
  );

  useEffect(() => {
    return subscribeCurationUpdates(() => {
      setPluginStatus(getCurationPluginStatus());
    });
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    let mounted = true;
    void detectWebGpuSupportAsync().then((supported) => {
      if (mounted) {
        setWebHasGpu(supported);
        setWebWhisperModel(getWebWhisperModelId(supported));
      }
    });
    const unsub = subscribeWebWhisperModelChange(() => {
      setWebWhisperModel(getWebWhisperModelId(webHasGpu));
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, [webHasGpu]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !whisperPickerOpen) return;
    let mounted = true;
    void getCachedWebWhisperModelsAsync().then((models) => {
      if (mounted) {
        setCachedWhisperModels(models);
      }
    });
    return () => {
      mounted = false;
    };
  }, [whisperPickerOpen]);

  const toggleAllowExplicit = (next: boolean) => {
    setAllowExplicit(next);
    setSettingNumber('allowExplicitContent', next ? 1 : 0);
  };

  const toggleKeepScreenAwake = (next: boolean) => {
    setKeepScreenAwake(next);
    setKeepScreenAwakeSetting(next);
  };

  const pickSeconds = (
    title: string,
    options: number[],
    onSelect: (sec: number) => void
  ) => {
    showPlatformActionSheet({
      title,
      options: options.map((s) => ({
        label: `${s}초`,
        onPress: () => onSelect(s),
      })),
    });
  };

  const handleThemePress = () => {
    const modes: ThemeMode[] = ['light', 'system', 'dark'];
    showPlatformActionSheet({
      title: '화면 테마',
      options: modes.map((m) => ({
        label: THEME_LABELS[m],
        selected: m === mode,
        onPress: () => setMode(m),
      })),
    });
  };

  const handleExportOpml = async () => {
    try {
      const xml = await exportOpml();
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const blob = new Blob([xml], { type: 'text/x-opml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = 'voicecast-subscriptions.opml';
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return;
      }
      const file = new File(Paths.cache, 'voicecast-subscriptions.opml');
      file.write(xml);
      await Sharing.shareAsync(file.uri, {
        mimeType: 'text/x-opml',
        dialogTitle: 'OPML 내보내기',
      });
    } catch {
      showPlatformAlert('내보내기 실패');
    }
  };

  const handleImportOpml = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['text/xml', 'application/xml', '*/*'],
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      let xml = '';
      if (Platform.OS === 'web') {
        if (asset.file) {
          xml = await asset.file.text();
        } else {
          const response = await fetch(asset.uri);
          xml = await response.text();
        }
      } else {
        const picked = new File(asset.uri);
        xml = await picked.text();
      }
      const count = await importOpml(xml);
      showPlatformAlert('가져오기 완료', `${count}개 채널`);
    } catch {
      showPlatformAlert('가져오기 실패');
    }
  };

  const handleSyncAccount = async () => {
    if (syncingCloud) return;
    setSyncingCloud(true);
    setSyncStatusLabel(null);
    try {
      const ok = await syncAccount();
      setSyncStatusLabel(ok ? '동기화 완료' : '동기화 실패');
    } finally {
      setSyncingCloud(false);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.bgGrouped }]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <Text
          style={[
            TYPOGRAPHY.largeTitle,
            styles.header,
            { color: colors.textPrimary },
          ]}
        >
          {t('settings.title')}
        </Text>

        <SettingsSection
          title="계정 및 Pro 멤버십"
          textSecondary={colors.textSecondary}
          cardBg={colors.bgElevated}
        >
            <Pressable
              onPress={openAuthModal}
              style={[
                styles.row,
                styles.rowBorder,
                { borderBottomColor: colors.borderSubtle },
              ]}
            >
              <View style={styles.rowLeft}>
                <User size={18} color={colors.textSecondary} />
                <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
                  계정
                </Text>
              </View>
              <View style={styles.rowRight}>
                <Text
                  style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {user ? user.email : '로그인 / 회원가입'}
                </Text>
                <ChevronRight size={18} color={colors.textSecondary} />
              </View>
            </Pressable>

            <Pressable
              onPress={() =>
                openProGate(
                  '팟냥이 Pro 멤버십',
                  '일괄 다운로드, 폴더 내보내기, 이북 모드 및 어학모드를 사용할 수 있습니다.'
                )
              }
              style={[
                styles.row,
                isAuthenticated && styles.rowBorder,
                isAuthenticated && { borderBottomColor: colors.borderSubtle },
              ]}
            >
              <View style={styles.rowLeft}>
                <Crown
                  size={18}
                  color={isPro ? colors.accentSuccess : colors.brandAccent}
                />
                <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
                  멤버십 상태
                </Text>
              </View>
              <View style={styles.rowRight}>
                <View
                  style={[
                    styles.proStatusPill,
                    {
                      backgroundColor: isPro
                        ? `${colors.accentSuccess}20`
                        : `${colors.brandAccent}18`,
                    },
                  ]}
                >
                  <Text
                    style={[
                      TYPOGRAPHY.caption,
                      {
                        color: isPro ? colors.accentSuccess : colors.brandAccent,
                      },
                    ]}
                  >
                    {isPro ? '팟냥이 Pro 활성' : '무료 플랜 (Pro 업그레이드)'}
                  </Text>
                </View>
                <ChevronRight size={18} color={colors.textSecondary} />
              </View>
            </Pressable>

            {isAuthenticated ? (
              <Pressable
                onPress={() => void handleSyncAccount()}
                disabled={syncingCloud}
                style={styles.row}
              >
                <View style={styles.rowLeft}>
                  <RefreshCw size={18} color={colors.brandAccent} />
                  <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
                    클라우드 라이브러리 동기화
                  </Text>
                </View>
                <View style={styles.rowRight}>
                  {syncingCloud ? (
                    <ActivityIndicator size="small" color={colors.brandAccent} />
                  ) : (
                    <>
                      {syncStatusLabel ? (
                        <Text
                          style={[
                            TYPOGRAPHY.caption,
                            {
                              color:
                                syncStatusLabel === '동기화 완료'
                                  ? colors.accentSuccess
                                  : '#EF4444',
                            },
                          ]}
                        >
                          {syncStatusLabel}
                        </Text>
                      ) : null}
                      <ChevronRight size={18} color={colors.textSecondary} />
                    </>
                  )}
                </View>
              </Pressable>
            ) : null}
        </SettingsSection>

        <SettingsSection
          title="일반 재생"
          textSecondary={colors.textSecondary}
          cardBg={colors.bgElevated}
        >
            <Pressable
              onPress={() =>
                pickSeconds(t('settings.rewind'), [3, 5, 10, 15, 30], setQuickLoopSec)
              }
              style={[
                styles.row,
                styles.rowBorder,
                { borderBottomColor: colors.borderSubtle },
              ]}
            >
              <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
                {t('settings.rewind')}
              </Text>
              <View style={styles.rowRight}>
                <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>
                  {quickLoopSec}초
                </Text>
                <ChevronRight size={18} color={colors.textSecondary} />
              </View>
            </Pressable>

            <Pressable
              onPress={() =>
                pickSeconds(t('settings.forward'), [10, 15, 30, 45, 60], setSkipForwardSec)
              }
              style={[
                styles.row,
                styles.rowBorder,
                { borderBottomColor: colors.borderSubtle },
              ]}
            >
              <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
                {t('settings.forward')}
              </Text>
              <View style={styles.rowRight}>
                <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>
                  {skipForwardSec}초
                </Text>
                <ChevronRight size={18} color={colors.textSecondary} />
              </View>
            </Pressable>

            <View style={styles.row}>
              <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
                재생독 볼륨 슬라이더 표시
              </Text>
              <Switch
                value={volumeSliderVisible}
                onValueChange={setVolumeSliderVisible}
                trackColor={{ true: colors.brandAccent }}
              />
            </View>
        </SettingsSection>

        <ProVadSettingsGroup />

        <SettingsRemoteControlsSection />

        <SettingsSection
          title="번역 및 받아쓰기"
          textSecondary={colors.textSecondary}
          cardBg={colors.bgElevated}
        >
            <Pressable
              onPress={() => setLangPickerOpen(true)}
              style={[
                styles.row,
                styles.rowBorder,
                { borderBottomColor: colors.borderSubtle },
              ]}
            >
              <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
                {t('settings.learnerLanguage')}
              </Text>
              <View style={styles.rowRight}>
                <Text
                  style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {learnerLangOption.nativeName}
                </Text>
                <ChevronRight size={18} color={colors.textSecondary} />
              </View>
            </Pressable>

            {Platform.OS === 'web' ? (
              <Pressable
                onPress={() => setWhisperPickerOpen(true)}
                style={[
                  styles.row,
                  styles.rowBorder,
                  { borderBottomColor: colors.borderSubtle },
                ]}
              >
                <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
                  웹 받아쓰기 모델
                </Text>
                <View style={styles.rowRight}>
                  <Text
                    style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}
                    numberOfLines={1}
                  >
                    {`${getWebWhisperModelMeta(webWhisperModel).shortLabel} (${getWebWhisperModelMeta(webWhisperModel).sizeLabel})`}
                  </Text>
                  <ChevronRight size={18} color={colors.textSecondary} />
                </View>
              </Pressable>
            ) : null}

            <View
              style={[
                styles.row,
                styles.rowBorder,
                { borderBottomColor: colors.borderSubtle },
              ]}
            >
              <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
                {t('settings.autoTranscribe')}
              </Text>
              <Switch
                value={autoTranscribeEnabled}
                onValueChange={(next) => {
                  setAutoTranscribeEnabled(next);
                  if (next) {
                    setSttLangPickerOpen(true);
                  }
                }}
                trackColor={{ true: colors.accentSuccess }}
              />
            </View>

            <View
              style={[
                styles.row,
                styles.rowBorder,
                { borderBottomColor: colors.borderSubtle },
              ]}
            >
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
                  받아쓰기 오디오 보관함 저장
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                  받아쓰기 완료 시 보관함 &gt; 다운로드에 자동 보관
                </Text>
              </View>
              <Switch
                value={autoSaveTranscribedAudio}
                onValueChange={setAutoSaveTranscribedAudio}
                trackColor={{ true: colors.accentSuccess }}
              />
            </View>

            <Pressable
              onPress={() => setSttLangPickerOpen(true)}
              style={styles.row}
            >
              <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
                받아쓰기 언어
              </Text>
              <View style={styles.rowRight}>
                <Text
                  style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {getSttLanguageOption(sttLanguage).shortLabel}
                </Text>
                <ChevronRight size={18} color={colors.textSecondary} />
              </View>
            </Pressable>
        </SettingsSection>

        <SettingsSection
          title="화면 및 탐색"
          textSecondary={colors.textSecondary}
          cardBg={colors.bgElevated}
        >
            <Pressable
              onPress={handleThemePress}
              style={[
                styles.row,
                styles.rowBorder,
                { borderBottomColor: colors.borderSubtle },
              ]}
            >
              <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
                {t('settings.theme')}
              </Text>
              <View style={styles.rowRight}>
                <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>
                  {THEME_LABELS[mode]}
                </Text>
                <ChevronRight size={18} color={colors.textSecondary} />
              </View>
            </Pressable>

            <View
              style={[
                styles.row,
                styles.rowBorder,
                { borderBottomColor: colors.borderSubtle },
              ]}
            >
              <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
                화면 자동 꺼짐 방지
              </Text>
              <Switch
                value={keepScreenAwake}
                onValueChange={toggleKeepScreenAwake}
                trackColor={{ true: colors.brandAccent }}
              />
            </View>

            <View style={styles.row}>
              <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
                {t('settings.explicitCharts')}
              </Text>
              <Switch
                value={allowExplicit}
                onValueChange={toggleAllowExplicit}
                trackColor={{ true: colors.brandAccent }}
              />
            </View>
        </SettingsSection>

        <SettingsSection
          title="카탈로그 및 데이터"
          textSecondary={colors.textSecondary}
          cardBg={colors.bgElevated}
        >
            <Pressable
              onPress={() => setPluginSheetOpen(true)}
              style={[
                styles.row,
                styles.rowBorder,
                { borderBottomColor: colors.borderSubtle },
              ]}
            >
              <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
                {t('settings.curationCatalog')}
              </Text>
              <View style={styles.rowRight}>
                <Text
                  style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {pluginStatus.source === 'plugin'
                    ? `${pluginStatus.version} (${pluginStatus.totalChannels}개)`
                    : `내장 (${pluginStatus.totalChannels}개)`}
                </Text>
                <ChevronRight size={18} color={colors.textSecondary} />
              </View>
            </Pressable>

            <Pressable
              onPress={() => void handleExportOpml()}
              style={[
                styles.row,
                styles.rowBorder,
                { borderBottomColor: colors.borderSubtle },
              ]}
            >
              <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
                {t('settings.exportOpml')}
              </Text>
              <ChevronRight size={18} color={colors.textSecondary} />
            </Pressable>

            <Pressable onPress={() => void handleImportOpml()} style={styles.row}>
              <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
                {t('settings.importOpml')}
              </Text>
              <ChevronRight size={18} color={colors.textSecondary} />
            </Pressable>
        </SettingsSection>
    </ScrollView>

      <BottomSheet
        visible={langPickerOpen}
        title={t('settings.learnerLanguageTitle')}
        subtitle={t('settings.learnerLanguageSubtitle')}
        onClose={() => setLangPickerOpen(false)}
      >
        <BottomSheetScrollView
          style={{ maxHeight: Math.round(screenHeight * 0.56) }}
          showsVerticalScrollIndicator={false}
        >
          {LEARNER_LANGUAGES.map((item, idx) => {
            const active = item.code === learnerLang;
            return (
              <Pressable
                key={item.code}
                onPress={() => {
                  setLearnerLang(item.code);
                  setLangPickerOpen(false);
                }}
                style={[
                  styles.langRow,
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
                      color: active ? colors.brandAccent : colors.textPrimary,
                      fontWeight: active ? '700' : '500',
                    },
                  ]}
                >
                  {item.displayLabel}
                </Text>
                {active ? <Check size={18} color={colors.brandAccent} /> : null}
              </Pressable>
            );
          })}
        </BottomSheetScrollView>
      </BottomSheet>

      <CurationPluginSheet
        visible={pluginSheetOpen}
        onClose={() => setPluginSheetOpen(false)}
        onStatusChange={setPluginStatus}
      />

      {Platform.OS === 'web' ? (
        <BottomSheet
          visible={whisperPickerOpen}
          title="웹 온디바이스 받아쓰기 모델"
          subtitle={`감지된 가속: ${webHasGpu ? 'WebGPU' : 'WASM (CPU)'} · 최초 1회 모델 다운로드`}
          onClose={() => setWhisperPickerOpen(false)}
        >
          {WEB_WHISPER_MODELS.map((item, idx) => {
            const active = item.id === webWhisperModel;
            const isCached = cachedWhisperModels.has(item.id);
            return (
              <Pressable
                key={item.id}
                onPress={() => {
                  setWebWhisperModelId(item.id);
                  setWhisperPickerOpen(false);
                }}
                style={[
                  styles.langRow,
                  { height: 64 },
                  idx > 0 && {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: colors.borderSubtle,
                  },
                ]}
              >
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text
                    style={[
                      TYPOGRAPHY.body,
                      {
                        color: active ? colors.brandAccent : colors.textPrimary,
                        fontWeight: active ? '700' : '600',
                      },
                    ]}
                  >
                    {item.label} ({item.sizeLabel}){isCached ? ' · 저장됨' : ''}
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]} numberOfLines={1}>
                    {item.qualityLabel} · {item.description}
                  </Text>
                </View>
                {active ? <Check size={18} color={colors.brandAccent} /> : null}
              </Pressable>
            );
          })}
        </BottomSheet>
      ) : null}

      <BottomSheet
        visible={sttLangPickerOpen}
        title="받아쓰기 언어"
        subtitle="기본값은 자동 감지이며, 필요 시 특정 언어로 고정할 수 있습니다."
        onClose={() => setSttLangPickerOpen(false)}
      >
        <BottomSheetScrollView
          style={{ maxHeight: Math.round(screenHeight * 0.56) }}
          showsVerticalScrollIndicator={false}
        >
          {STT_LANGUAGE_OPTIONS.map((item, idx) => {
            const active = item.code === sttLanguage;
            return (
              <Pressable
                key={item.code}
                onPress={() => {
                  setSttLanguage(item.code);
                  setSttLangPickerOpen(false);
                }}
                style={[
                  styles.langRow,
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
                      color: active ? colors.brandAccent : colors.textPrimary,
                      fontWeight: active ? '700' : '500',
                    },
                  ]}
                >
                  {item.label}
                </Text>
                {active ? <Check size={18} color={colors.brandAccent} /> : null}
              </Pressable>
            );
          })}
        </BottomSheetScrollView>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: 12,
    paddingHorizontal: SPACING.screenPadding,
    paddingBottom: 96,
    gap: 20,
  },
  header: {
    marginBottom: 4,
  },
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
    height: 50,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '62%',
  },
  proStatusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  langRow: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
});
