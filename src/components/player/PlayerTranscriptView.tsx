import React, { useCallback, useMemo, useState } from 'react';
import {
  ActionSheetIOS,
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  ALargeSmall,
  ChevronDown,
  Mic,
  MoreHorizontal,
  TextSelect,
  X,
} from 'lucide-react-native';
import { BottomSheet } from '../BottomSheet';
import { FONTS, TYPOGRAPHY } from '../../theme/tokens';
import { getScriptTypography, groupCuesIntoBlockItems } from './playerUtils';
import { TranscriptInteractiveReader } from './TranscriptInteractiveReader';
import { WebWhisperModelPicker } from './WebWhisperModelPicker';
import type { PlayerTranscriptViewProps } from './types';

export const PlayerTranscriptView = React.memo(function PlayerTranscriptView({
  stageTab,
  cues,
  cuesLoading,
  translatedParagraphs,
  scriptBlocks,
  scriptParagraphs,
  translating,
  translateError,
  isScriptAlreadyInTargetLang = false,
  scriptCopied,
  scriptSmallFont,
  scriptLargeFont,
  scriptHighlightEnabled = true,
  printing,
  learnerLangOption,
  colors,
  isDark = false,
  isTranscribing,
  transcribeProgress,
  transcribeStatusText,
  transcribeError,
  liveTranslateFallbackReason = null,
  sttEligibility,
  transcriptSyncIssue = null,
  transcriptDriftSec = 0,
  onSwitchToLocalAudio,
  onToggleFontSize,
  onToggleHighlight,
  onPrint,
  onCopy,
  onLoadMoreTranslate,
  onSeekTime,
  onGenerateTranscript,
  onCancelTranscribe,
  onClearTranscript,
  onRegenerateTranscript,
  onClose,
}: PlayerTranscriptViewProps) {
  const isLarge = scriptLargeFont ?? (scriptSmallFont !== undefined ? !scriptSmallFont : false);
  const isTranslateMode = stageTab === 'translate';
  const showSameLangOriginal =
    isTranslateMode && isScriptAlreadyInTargetLang && scriptParagraphs.length > 0;
  const activeParagraphs = isTranslateMode
    ? showSameLangOriginal
      ? scriptParagraphs
      : translatedParagraphs
    : scriptParagraphs;
  const resolvedBlocks = useMemo(
    () => (isTranslateMode ? [] : scriptBlocks ?? groupCuesIntoBlockItems(cues)),
    [isTranslateMode, scriptBlocks, cues]
  );
  const isBusy =
    cuesLoading ||
    (isTranslateMode &&
      !showSameLangOriginal &&
      translating &&
      translatedParagraphs.length === 0);

  const [selectionMode, setSelectionMode] = useState(false);
  const [moreMenuItems, setMoreMenuItems] = useState<
    { label: string; destructive?: boolean; onPress: () => void }[] | null
  >(null);
  const effectiveSelectionMode = isTranslateMode || selectionMode;

  const firstParagraph = activeParagraphs[0];
  const typo = useMemo(
    () =>
      getScriptTypography({
        isLarge,
        text: firstParagraph,
      }),
    [isLarge, firstParagraph]
  );

  const noopSeek = useCallback(() => {}, []);

  const translateFooter = useMemo(
    () =>
      isTranslateMode &&
      !showSameLangOriginal &&
      !isTranscribing &&
      translatedParagraphs.length < scriptParagraphs.length ? (
        <Pressable
          onPress={onLoadMoreTranslate}
          style={[
            styles.loadMoreTranslateBtn,
            { backgroundColor: colors.bgElevated },
          ]}
        >
          {translating ? (
            <ActivityIndicator size="small" color={colors.accentLoop} />
          ) : (
            <Text
              style={[
                TYPOGRAPHY.caption,
                {
                  color: colors.accentLoop,
                  fontWeight: '600',
                },
              ]}
            >
              {`다음 구간 구글 번역하기 (${translatedParagraphs.length}/${scriptParagraphs.length})`}
            </Text>
          )}
        </Pressable>
      ) : null,
    [
      isTranslateMode,
      showSameLangOriginal,
      isTranscribing,
      translatedParagraphs.length,
      scriptParagraphs.length,
      onLoadMoreTranslate,
      colors.bgElevated,
      colors.accentLoop,
      translating,
    ]
  );

  const handleOpenMoreMenu = () => {
    const items: {
      label: string;
      destructive?: boolean;
      onPress: () => void;
    }[] = [
      {
        label: scriptCopied ? '전체 복사됨' : '스크립트 전체 복사',
        onPress: onCopy,
      },
      {
        label: printing ? '프린트 준비 중...' : '스크립트 프린트',
        onPress: onPrint,
      },
    ];

    if (!isTranslateMode && onToggleHighlight) {
      items.push({
        label: scriptHighlightEnabled
          ? '단어 하이라이팅 끄기'
          : '단어 하이라이팅 켜기',
        onPress: onToggleHighlight,
      });
    }

    if (isTranslateMode && !showSameLangOriginal && translatedParagraphs.length > 0) {
      items.push({
        label: '구글 번역 다시 불러오기',
        onPress: onLoadMoreTranslate,
      });
    } else if (!isTranslateMode) {
      if (onRegenerateTranscript) {
        items.push({
          label: '다시 받아쓰기',
          onPress: onRegenerateTranscript,
        });
      }
      if (onClearTranscript) {
        items.push({
          label: '스크립트 삭제',
          destructive: true,
          onPress: onClearTranscript,
        });
      }
    }

    if (Platform.OS === 'ios') {
      const destructiveIndex = items.findIndex((i) => i.destructive);
      const options = [...items.map((i) => i.label), '취소'];
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options,
          cancelButtonIndex: options.length - 1,
          ...(destructiveIndex >= 0
            ? { destructiveButtonIndex: destructiveIndex }
            : {}),
        },
        (idx) => {
          if (idx >= 0 && idx < items.length) {
            items[idx].onPress();
          }
        }
      );
    } else {
      setMoreMenuItems(items);
    }
  };

  const activePillBg = isDark ? '#F9FAFB' : '#111827';
  const activePillInk = isDark ? '#111827' : '#FFFFFF';

  return (
    <View
      style={[
        styles.inlineScriptBox,
        {
          backgroundColor: colors.bgGrouped,
          borderColor: colors.borderSubtle,
        },
      ]}
    >
      {isBusy && !isTranscribing ? (
        <View style={styles.inlineScriptCenter}>
          <ActivityIndicator color={colors.accentLoop} />
          <Text
            style={[
              TYPOGRAPHY.caption,
              { color: colors.textSecondary, marginTop: 8 },
            ]}
          >
            {isTranslateMode
              ? `${learnerLangOption.nativeName} 구글 번역 불러오는 중...`
              : '스크립트 불러오는 중...'}
          </Text>
        </View>
      ) : isTranslateMode && !showSameLangOriginal && translateError && activeParagraphs.length === 0 ? (
        <View style={styles.inlineScriptCenter}>
          <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>
            구글 번역을 불러오지 못했습니다.
          </Text>
          <Pressable
            onPress={onLoadMoreTranslate}
            style={[
              styles.loadMoreTranslateBtn,
              { backgroundColor: colors.bgElevated, marginTop: 12 },
            ]}
          >
            <Text
              style={[
                TYPOGRAPHY.caption,
                { color: colors.accentLoop, fontWeight: '600' },
              ]}
            >
              구글 번역 다시 시도
            </Text>
          </Pressable>
        </View>
      ) : activeParagraphs.length === 0 && !isTranscribing ? (
        <View style={styles.inlineScriptCenter}>
          {isTranslateMode ? (
            <View style={styles.sttActionBox}>
              <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary, textAlign: 'center' }]}>
                {scriptParagraphs.length === 0
                  ? '번역할 원문 스크립트가 없습니다.'
                  : `${learnerLangOption.nativeName} 구글 페이지 번역 준비 완료`}
              </Text>
              {scriptParagraphs.length > 0 ? (
                <Pressable
                  onPress={onLoadMoreTranslate}
                  style={[
                    styles.generateSttBtn,
                    { backgroundColor: colors.brandAccent, marginTop: 14 },
                  ]}
                >
                  <Text
                    style={[
                      TYPOGRAPHY.body,
                      { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
                    ]}
                  >
                    구글 페이지 번역 시작하기
                  </Text>
                </Pressable>
              ) : (
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    styles.sttHelpText,
                    { color: colors.textSecondary },
                  ]}
                >
                  먼저 스크립트 탭에서 원문 스크립트를 확인해 주세요.
                </Text>
              )}
            </View>
          ) : (
            <>
              <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary, textAlign: 'center' }]}>
                {transcribeError ? '받아쓰기를 완료하지 못했습니다.' : '제공된 스크립트가 없습니다.'}
              </Text>
              {transcribeError ? (
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    { color: '#FF3B30', textAlign: 'center', marginTop: 6 },
                  ]}
                >
                  {transcribeError}
                </Text>
              ) : null}
              {onGenerateTranscript ? (
                <View style={styles.sttActionBox}>
                  {sttEligibility?.canRun ? (
                    <>
                      <Pressable
                        onPress={onGenerateTranscript}
                        style={[
                          styles.generateSttBtn,
                          { backgroundColor: colors.brandAccent },
                        ]}
                      >
                        <Mic size={15} color="#FFFFFF" />
                        <Text
                          style={[
                            TYPOGRAPHY.body,
                            { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
                          ]}
                        >
                          {transcribeError ? '받아쓰기 다시 시도' : '온디바이스 받아쓰기 생성'}
                        </Text>
                      </Pressable>
                      <Text
                        style={[
                          TYPOGRAPHY.caption,
                          styles.sttHelpText,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {sttEligibility.displayModel} · {sttEligibility.reason}
                      </Text>
                      <WebWhisperModelPicker colors={colors} isDark={isDark} />
                    </>
                  ) : (
                    <View style={styles.sttDisabledBox}>
                      <Text
                        style={[
                          TYPOGRAPHY.caption,
                          styles.sttHelpText,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {sttEligibility?.reason ||
                          '이 기기/언어에서는 온디바이스 받아쓰기가 제한됩니다.'}
                      </Text>
                    </View>
                  )}
                </View>
              ) : null}
            </>
          )}
        </View>
      ) : (
        <>
          <View
            style={[
              styles.inlineScriptTopBar,
              { borderBottomColor: colors.borderSubtle },
            ]}
          >
            <Text
              style={[
                TYPOGRAPHY.caption,
                styles.inlineScriptTitle,
                { color: colors.textSecondary, fontWeight: '600' },
              ]}
              numberOfLines={1}
            >
              {isTranslateMode
                ? showSameLangOriginal
                  ? `${learnerLangOption.nativeName} · 원문과 동일`
                  : isTranscribing
                    ? scriptParagraphs.length > 0
                      ? `${learnerLangOption.nativeName} 온디바이스 번역 · ${activeParagraphs.length}/${scriptParagraphs.length}`
                      : `${learnerLangOption.nativeName} 실시간 번역`
                    : scriptParagraphs.length > 0
                      ? `${learnerLangOption.nativeName} 구글 번역 · ${activeParagraphs.length}/${scriptParagraphs.length}`
                      : `${learnerLangOption.nativeName} 구글 번역`
                : isTranscribing
                  ? `실시간 음성 인식 중 · ${activeParagraphs.length}개 청크`
                  : '원문 스크립트'}
            </Text>
            <View style={styles.inlineScriptActions}>
              {!isTranslateMode ? (
                <Pressable
                  onPress={() => setSelectionMode((prev) => !prev)}
                  hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
                  style={[
                    styles.copyScriptBtn,
                    {
                      backgroundColor: selectionMode
                        ? activePillBg
                        : colors.bgElevated,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: selectionMode }}
                  accessibilityLabel="단어 검색 및 범위 선택 모드 전환"
                >
                  <TextSelect
                    size={15}
                    color={selectionMode ? activePillInk : colors.textPrimary}
                  />
                  <Text
                    style={[
                      styles.copyScriptBtnText,
                      {
                        color: selectionMode ? activePillInk : colors.textPrimary,
                        fontWeight: '600',
                      },
                    ]}
                  >
                    {selectionMode ? '선택 중' : '선택'}
                  </Text>
                </Pressable>
              ) : null}

              <Pressable
                onPress={onToggleFontSize}
                hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
                style={[
                  styles.copyScriptBtn,
                  {
                    backgroundColor: isLarge
                      ? activePillBg
                      : colors.bgElevated,
                  },
                ]}
                accessibilityLabel="글씨 크기 보통/크게 전환"
              >
                <ALargeSmall
                  size={16}
                  color={isLarge ? activePillInk : colors.textPrimary}
                />
                <Text
                  style={[
                    styles.copyScriptBtnText,
                    {
                      color: isLarge ? activePillInk : colors.textPrimary,
                      fontWeight: '600',
                    },
                  ]}
                >
                  {isLarge ? '크게' : '보통'}
                </Text>
              </Pressable>

              <Pressable
                onPress={handleOpenMoreMenu}
                hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
                style={[
                  styles.closeScriptBtn,
                  { backgroundColor: colors.bgElevated },
                ]}
                accessibilityRole="button"
                accessibilityLabel="스크립트 추가 옵션"
              >
                {printing ? (
                  <ActivityIndicator size="small" color={colors.textPrimary} />
                ) : (
                  <MoreHorizontal size={17} color={colors.textPrimary} />
                )}
              </Pressable>

              {onClose ? (
                <Pressable
                  onPress={onClose}
                  hitSlop={{ top: 10, bottom: 10, left: 6, right: 10 }}
                  style={[
                    styles.closeScriptBtn,
                    { backgroundColor: colors.bgElevated },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="플레이어 닫기"
                >
                  <ChevronDown size={18} color={colors.textPrimary} />
                </Pressable>
              ) : null}
            </View>
          </View>
          {showSameLangOriginal && !isTranscribing ? (
            <View
              style={[
                styles.syncDriftBanner,
                {
                  backgroundColor: isDark
                    ? 'rgba(255, 255, 255, 0.05)'
                    : 'rgba(0, 0, 0, 0.035)',
                  borderBottomColor: colors.borderSubtle,
                },
              ]}
            >
              <Text
                style={[styles.syncDriftText, { color: colors.textSecondary }]}
                numberOfLines={2}
              >
                {`원문이 이미 ${learnerLangOption.nativeName}입니다. 다른 언어로 번역하려면 설정 > 학습자 언어(번역)를 변경하세요.`}
              </Text>
            </View>
          ) : null}
          {transcriptSyncIssue ? (
            <View
              style={[
                styles.syncDriftBanner,
                {
                  backgroundColor: isDark
                    ? 'rgba(245, 158, 11, 0.14)'
                    : 'rgba(245, 158, 11, 0.1)',
                  borderBottomColor: colors.borderSubtle,
                },
              ]}
            >
              <Text
                style={[styles.syncDriftText, { color: colors.textPrimary }]}
                numberOfLines={2}
              >
                {transcriptSyncIssue === 'stream_vs_local'
                  ? `스트리밍과 로컬 파일 길이 차이(약 ${transcriptDriftSec}초)로 지점이 다를 수 있습니다.`
                  : `오디오 버전이 달라 받아쓰기 지점이 약 ${transcriptDriftSec}초 어긋날 수 있습니다.`}
              </Text>
              {transcriptSyncIssue === 'stream_vs_local' && onSwitchToLocalAudio ? (
                <Pressable
                  onPress={onSwitchToLocalAudio}
                  style={[styles.syncDriftBtn, { backgroundColor: colors.brandAccent }]}
                >
                  <Text style={styles.syncDriftBtnText}>로컬 재생</Text>
                </Pressable>
              ) : transcriptSyncIssue === 'audio_changed' && onRegenerateTranscript ? (
                <Pressable
                  onPress={onRegenerateTranscript}
                  style={[styles.syncDriftBtn, { backgroundColor: colors.brandAccent }]}
                >
                  <Text style={styles.syncDriftBtnText}>다시 받아쓰기</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {activeParagraphs.length === 0 && isTranscribing ? (
            <View style={styles.inlineScriptPreparingBox}>
              {isTranslateMode ? (
                <>
                  {translating || (!liveTranslateFallbackReason && scriptParagraphs.length >= 2) ? (
                    <ActivityIndicator
                      color={colors.accentLoop}
                      style={{ marginBottom: 10 }}
                    />
                  ) : null}
                  <Text
                    style={[
                      styles.inlineScriptPreparingText,
                      { color: colors.textSecondary },
                    ]}
                  >
                    {translating
                      ? '온디바이스 실시간 번역 중...'
                      : liveTranslateFallbackReason === 'not_installed'
                        ? '오프라인 번역 언어팩이 없어\n음성 인식 완료 후 페이징 번역을 시작합니다.'
                        : liveTranslateFallbackReason === 'unsupported'
                          ? '음성 인식이 완료되면 자동으로 페이징 번역을 시작합니다.'
                          : scriptParagraphs.length < 2
                            ? '음성 인식 중입니다.\n첫 문단이 완성되면 온디바이스 실시간 번역이 시작됩니다.'
                            : '온디바이스 실시간 번역 준비 중...'}
                  </Text>
                </>
              ) : (
                <Text
                  style={[
                    styles.inlineScriptPreparingText,
                    { color: colors.textSecondary },
                  ]}
                >
                  {transcribeStatusText || '오디오 분석 및 온디바이스 음성 인식 준비 중...'}{'\n'}
                  인식된 문장이 실시간으로 청크 단위로 여기에 표시됩니다.
                </Text>
              )}
            </View>
          ) : (
            <TranscriptInteractiveReader
              blocks={resolvedBlocks}
              plainParagraphs={activeParagraphs}
              selectionMode={effectiveSelectionMode}
              highlightEnabled={!isTranslateMode && scriptHighlightEnabled}
              typo={typo}
              colors={colors}
              isDark={isDark}
              variant="inline"
              onSeekTime={onSeekTime ?? noopSeek}
              footerElement={translateFooter}
            />
          )}

          {/* 하단 STT 상태 바 (스피너, % 진행률, 취소 버튼) */}
          {isTranscribing ? (
            <View
              style={[
                styles.sttBottomBar,
                {
                  backgroundColor: colors.bgElevated,
                  borderColor: colors.borderSubtle,
                },
              ]}
            >
              <View style={styles.sttBottomLeft}>
                <ActivityIndicator size="small" color={colors.accentLoop} />
                <Text
                  style={[
                    styles.sttBottomStatusText,
                    { color: colors.textPrimary },
                  ]}
                  numberOfLines={1}
                >
                  {transcribeStatusText || '음성 인식 중...'}
                </Text>
              </View>

              <View style={styles.sttBottomRight}>
                {typeof transcribeProgress === 'number' && transcribeProgress > 0 ? (
                  <View
                    style={[
                      styles.sttProgressBadge,
                      { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)' },
                    ]}
                  >
                    <Text
                      style={[
                        styles.sttProgressText,
                        { color: colors.accentLoop },
                      ]}
                    >
                      {Math.round(transcribeProgress * 100)}%
                    </Text>
                  </View>
                ) : null}

                {onCancelTranscribe ? (
                  <Pressable
                    onPress={onCancelTranscribe}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    style={[
                      styles.sttCancelBtn,
                      { backgroundColor: isDark ? 'rgba(255,59,48,0.15)' : 'rgba(255,59,48,0.1)' },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="받아쓰기 취소"
                  >
                    <X size={13} color="#FF3B30" />
                    <Text style={styles.sttCancelBtnText}>취소</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}
        </>
      )}

      <BottomSheet
        visible={Boolean(moreMenuItems)}
        title="스크립트 옵션"
        onClose={() => setMoreMenuItems(null)}
      >
        {(moreMenuItems ?? []).map((item, idx) => (
          <Pressable
            key={`${item.label}-${idx}`}
            onPress={() => {
              setMoreMenuItems(null);
              item.onPress();
            }}
            style={[
              styles.optionSheetRow,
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
                  color: item.destructive ? '#FF3B30' : colors.textPrimary,
                  fontWeight: '500',
                },
              ]}
            >
              {item.label}
            </Text>
          </Pressable>
        ))}
      </BottomSheet>
    </View>
  );
});

const styles = StyleSheet.create({
  inlineScriptBox: {
    flex: 1,
    marginTop: 0,
    marginBottom: 4,
    marginHorizontal: -14,
    borderRadius: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 0,
    borderRightWidth: 0,
    overflow: 'hidden',
  },
  inlineScriptCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  inlineScriptTopBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  inlineScriptTitle: {
    fontFamily: FONTS.semiBold,
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  inlineScriptActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  copyScriptBtn: {
    height: 32,
    paddingHorizontal: 9,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  copyScriptBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12.5,
    letterSpacing: -0.2,
  },
  closeScriptBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadMoreTranslateBtn: {
    alignSelf: 'center',
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  sttActionBox: {
    marginTop: 16,
    alignItems: 'center',
    width: '100%',
    paddingHorizontal: 16,
  },
  generateSttBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  sttHelpText: {
    marginTop: 8,
    textAlign: 'center',
  },
  sttDisabledBox: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
  },
  inlineScriptPreparingBox: {
    paddingVertical: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  inlineScriptPreparingText: {
    fontSize: 14,
    lineHeight: 22,
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  sttBottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    marginHorizontal: 12,
    marginBottom: 6,
    marginTop: 4,
    gap: 10,
  },
  sttBottomLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sttBottomStatusText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  sttBottomRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sttProgressBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  sttProgressText: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  sttCancelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  sttCancelBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FF3B30',
  },
  optionSheetRow: {
    minHeight: 50,
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 4,
  },
  syncDriftBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  syncDriftText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16,
    letterSpacing: -0.2,
  },
  syncDriftBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  syncDriftBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
