import { useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback } from 'react';
import { Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Print from 'expo-print';
import {
  deleteCachedTranscript,
  getCachedTranscript,
  getSettingNumber,
  isDummyTranscript,
  saveCachedTranscript,
  setSettingNumber,
} from '../../../db/storage';
import { getVerifiedLocalUri } from '../../../services/downloadService';
import {
  needsTranslation,
  translateTranscriptParagraphs,
} from '../../../services/summaryApi';
import { clearTempLocalAudioCache } from '../../../services/vadAudioCache';
import { persistDetectedChannelDai } from '../../../services/daiDetection';
import {
  checkSTTEligibility,
  getActiveTranscriptionEpisodeId,
  transcribeEpisode,
  cancelEpisodeTranscription,
  type STTEligibility,
} from '../../../services/sttService';
import type { SttLanguageCode } from '../../../services/sttLanguageConfig';
import { subscribeWebWhisperModelChange } from '../../../services/webWhisperConfig';
import type { PodcastEpisode, TranscriptCue } from '../../../types/podcast';
import type { TranslationKey } from '../../../i18n/ko';
import type { LearnerLanguageOption } from '../../../i18n/languages';
import {
  buildTranscriptPrintHtml,
  getScriptTypography,
  groupCuesIntoBlockItems,
  groupCuesIntoParagraphs,
  TRANSLATE_BATCH_SIZE,
} from '../playerUtils';
import { useLiveOnDeviceTranslation } from './useLiveOnDeviceTranslation';
import type { PlayerStageTab, TranscriptSyncIssue } from '../types';

export interface UseTranscriptOptions {
  currentEpisode: PodcastEpisode | null;
  channelFeedUrl?: string | null;
  sourceLangHint?: string | null;
  learnerLang: string;
  learnerLangOption: LearnerLanguageOption;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  onSelectTabSideEffect?: (tab: PlayerStageTab) => void;
  isPlaying?: boolean;
  autoTranscribeEnabled?: boolean;
  sttLanguage?: SttLanguageCode;
  loadedAudioDurationSec?: number;
  isPlayingLocalAudio?: boolean;
  hasLocalAudioAvailable?: boolean;
}

export function useTranscript({
  currentEpisode,
  channelFeedUrl = null,
  sourceLangHint = null,
  learnerLang,
  learnerLangOption,
  t,
  onSelectTabSideEffect,
  isPlaying = false,
  autoTranscribeEnabled = true,
  sttLanguage = 'auto',
  loadedAudioDurationSec = 0,
  isPlayingLocalAudio = false,
  hasLocalAudioAvailable = false,
}: UseTranscriptOptions) {
  const [stageTab, setStageTab] = useState<PlayerStageTab>('shownotes');
  const [cues, setCues] = useState<TranscriptCue[]>([]);
  const [cuesLoading, setCuesLoading] = useState(false);
  const [translatedParagraphs, setTranslatedParagraphs] = useState<string[]>([]);
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState(false);
  const [scriptCopied, setScriptCopied] = useState(false);
  const [scriptLargeFont, setScriptLargeFont] = useState<boolean>(
    () => getSettingNumber('script_font_large', 0) === 1
  );
  const scriptSmallFont = !scriptLargeFont;
  const [scriptHighlightEnabled, setScriptHighlightEnabled] = useState<boolean>(
    () => getSettingNumber('script_highlight_enabled', 1) === 1
  );
  const [printing, setPrinting] = useState(false);
  const [ebookVisible, setEbookVisible] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcribeProgress, setTranscribeProgress] = useState(0);
  const [transcribeStatusText, setTranscribeStatusText] = useState('');
  const [transcribeError, setTranscribeError] = useState<string | null>(null);
  const [transcriptAudioDurationSec, setTranscriptAudioDurationSec] = useState(0);
  const [eligibilityState, setEligibilityState] = useState<{
    episodeId: string;
    eligibility: STTEligibility;
  } | null>(null);
  const [resolvedTranscriptEpId, setResolvedTranscriptEpId] = useState<string | null>(
    null
  );
  const [resolvedTranslationKey, setResolvedTranslationKey] = useState<string | null>(
    null
  );

  const sttEligibility =
    currentEpisode?.id && eligibilityState?.episodeId === currentEpisode.id
      ? eligibilityState.eligibility
      : null;

  const activeEpisodeIdRef = useRef<string | null>(currentEpisode?.id ?? null);
  const isTranscribingRef = useRef(false);
  const transcribeReqIdRef = useRef(0);
  const autoAttemptedEpIdRef = useRef<string | null>(null);
  const learnerLangRef = useRef(learnerLang);
  const sourceLangHintRef = useRef(sourceLangHint);
  const translatedParagraphsRef = useRef(translatedParagraphs);
  const onSelectTabSideEffectRef = useRef(onSelectTabSideEffect);
  useLayoutEffect(() => {
    activeEpisodeIdRef.current = currentEpisode?.id ?? null;
    isTranscribingRef.current = isTranscribing;
    learnerLangRef.current = learnerLang;
    sourceLangHintRef.current = sourceLangHint;
    translatedParagraphsRef.current = translatedParagraphs;
    onSelectTabSideEffectRef.current = onSelectTabSideEffect;
  });
  const inFlightTranscriptRef = useRef<{
    key: string;
    promise: Promise<TranscriptCue[]>;
  } | null>(null);
  void inFlightTranscriptRef;

  const scriptBlocks = useMemo(
    () => groupCuesIntoBlockItems(cues),
    [cues]
  );
  const scriptParagraphs = useMemo(
    () => scriptBlocks.map((b) => b.text),
    [scriptBlocks]
  );

  const isScriptAlreadyInTargetLang = useMemo(() => {
    if (scriptParagraphs.length === 0) return false;
    return !scriptParagraphs.some((p) =>
      needsTranslation(p, learnerLang, sourceLangHint ?? undefined, true)
    );
  }, [scriptParagraphs, learnerLang, sourceLangHint]);

  const { resetLiveTranslation, liveTranslateFallbackReason } = useLiveOnDeviceTranslation({
    currentEpisodeId: currentEpisode?.id ?? null,
    stageTab,
    isTranscribing,
    scriptParagraphs,
    sourceLangHint: sourceLangHint ?? sttEligibility?.locale ?? null,
    learnerLang,
    setTranslatedParagraphs,
    setTranslating,
  });

  useEffect(() => {
    const epId = currentEpisode?.id ?? null;
    if (!epId) {
      return;
    }
    const refreshEligibility = () => {
      void checkSTTEligibility(currentEpisode, sourceLangHint).then((elig) => {
        if (activeEpisodeIdRef.current === epId) {
          setEligibilityState({ episodeId: epId, eligibility: elig });
        }
      });
    };
    refreshEligibility();
    return subscribeWebWhisperModelChange(refreshEligibility);
  }, [currentEpisode, sourceLangHint, sttLanguage]);

  useEffect(() => {
    const epId = currentEpisode?.id ?? null;
    const localSttKey = epId ? `local_stt://${epId}` : null;

    const activeSttEpId = getActiveTranscriptionEpisodeId();
    if (isTranscribingRef.current || (activeSttEpId && activeSttEpId !== epId)) {
      transcribeReqIdRef.current += 1;
      isTranscribingRef.current = false;
      cancelEpisodeTranscription();
    }
    autoAttemptedEpIdRef.current = null;

    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      setTranslateError(false);
      setScriptCopied(false);
      setIsTranscribing(false);
      setTranscribeError(null);
      setTranscribeStatusText('');
      setTranscribeProgress(0);
      setTranscriptAudioDurationSec(0);

      if (epId && localSttKey) {
        const targetLang = learnerLangRef.current;
        const cached = getCachedTranscript(epId, localSttKey, targetLang);

        if (cached && cached.cues.length > 0 && !isDummyTranscript(cached.cues)) {
          setStageTab('shownotes');
          onSelectTabSideEffectRef.current?.('shownotes');
          setCues(cached.cues);
          setTranslatedParagraphs(cached.translatedParagraphs);
          setTranscriptAudioDurationSec(cached.audioDurationSec ?? 0);
          setCuesLoading(false);
          setResolvedTranscriptEpId(epId);
        } else {
          setStageTab('shownotes');
          setEbookVisible(false);
          setCues([]);
          setTranslatedParagraphs([]);
          setCuesLoading(false);
          setResolvedTranscriptEpId(epId);
        }
      } else {
        setStageTab('shownotes');
        setEbookVisible(false);
        setCues([]);
        setTranslatedParagraphs([]);
        setTranscriptAudioDurationSec(0);
        setCuesLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [currentEpisode?.id]);

  const loadMoreTranslation = useCallback(
    async (
      allParagraphs: string[],
      startIdx: number,
      baseCues?: TranscriptCue[],
      existingTranslated?: string[]
    ) => {
      if (!currentEpisode) return;
      const epId = currentEpisode.id;
      const epUrl = currentEpisode.transcriptUrl;
      const cacheKey = epUrl || `local_stt://${epId}`;
      const targetLang = learnerLangRef.current;
      const hint = sourceLangHintRef.current ?? undefined;
      if (!allParagraphs.some((p) => needsTranslation(p, targetLang, hint, true))) {
        return;
      }
      const slice = allParagraphs.slice(startIdx, startIdx + TRANSLATE_BATCH_SIZE);
      if (slice.length === 0) return;

      const usedCues = baseCues ?? cues;
      const prior =
        existingTranslated ?? (startIdx === 0 ? [] : translatedParagraphs);

      setTranslating(true);
      setTranslateError(false);
      try {
        const translated = await translateTranscriptParagraphs(slice, targetLang, hint);
        if (translated.length === 0) {
          if (activeEpisodeIdRef.current === epId) {
            setTranslateError(true);
          }
          return;
        }
        const merged = startIdx === 0 ? translated : [...prior, ...translated];
        saveCachedTranscript(epId, cacheKey, usedCues, merged, targetLang);
        if (activeEpisodeIdRef.current === epId && learnerLangRef.current === targetLang) {
          setTranslatedParagraphs(merged);
        }
      } catch {
        if (activeEpisodeIdRef.current === epId) {
          setTranslateError(true);
        }
      } finally {
        if (activeEpisodeIdRef.current === epId) {
          setTranslating(false);
        }
      }
    },
    [cues, currentEpisode, translatedParagraphs]
  );

  useEffect(() => {
    const epId = currentEpisode?.id ?? null;
    const epUrl = currentEpisode?.transcriptUrl;
    let cancelled = false;

    void Promise.resolve().then(() => {
      if (cancelled) return;
      setTranslateError(false);
      if (!epId) {
        setTranslatedParagraphs([]);
        setResolvedTranslationKey(null);
        return;
      }
      const cacheKey = epUrl || `local_stt://${epId}`;
      const cached = getCachedTranscript(epId, cacheKey, learnerLang);
      setTranslatedParagraphs(cached?.translatedParagraphs ?? []);
      setResolvedTranslationKey(`${epId}::${learnerLang}`);
    });

    return () => {
      cancelled = true;
    };
  }, [learnerLang, currentEpisode?.id, currentEpisode?.transcriptUrl]);

  useEffect(() => {
    const epId = currentEpisode?.id ?? null;
    if (!epId) return;
    if (
      stageTab === 'translate' &&
      resolvedTranslationKey === `${epId}::${learnerLang}` &&
      !isTranscribing &&
      !translating &&
      !translateError &&
      !isScriptAlreadyInTargetLang &&
      translatedParagraphs.length === 0 &&
      scriptParagraphs.length > 0
    ) {
      let cancelled = false;
      void Promise.resolve().then(() => {
        if (!cancelled) {
          void loadMoreTranslation(scriptParagraphs, 0, cues, []);
        }
      });
      return () => {
        cancelled = true;
      };
    }
  }, [
    learnerLang,
    currentEpisode?.id,
    resolvedTranslationKey,
    cues,
    scriptParagraphs,
    stageTab,
    isTranscribing,
    translating,
    translateError,
    isScriptAlreadyInTargetLang,
    translatedParagraphs.length,
    loadMoreTranslation,
  ]);

  const ensureTranscriptLoaded = async (): Promise<{
    cues: TranscriptCue[];
    paragraphs: string[];
    cachedTranslated: string[];
  }> => {
    if (!currentEpisode) return { cues: [], paragraphs: [], cachedTranslated: [] };
    const epId = currentEpisode.id;
    const epUrl = currentEpisode.transcriptUrl;
    const cacheKey = epUrl || `local_stt://${epId}`;

    if (cues.length > 0) {
      return {
        cues,
        paragraphs: scriptParagraphs,
        cachedTranslated: translatedParagraphs,
      };
    }

    const targetLang = learnerLangRef.current;
    const cached = getCachedTranscript(epId, cacheKey, targetLang);
    if (cached && cached.cues.length > 0) {
      if (activeEpisodeIdRef.current === epId) {
        setCues(cached.cues);
        setTranscriptAudioDurationSec(cached.audioDurationSec ?? 0);
        if (cached.translatedParagraphs.length > 0) {
          setTranslatedParagraphs(cached.translatedParagraphs);
        }
      }
      return {
        cues: cached.cues,
        paragraphs: groupCuesIntoParagraphs(cached.cues),
        cachedTranslated: cached.translatedParagraphs,
      };
    }

    return {
      cues: [],
      paragraphs: [],
      cachedTranslated: cached?.translatedParagraphs ?? [],
    };
  };

  const selectStageTab = useCallback(
    async (tab: PlayerStageTab) => {
      setStageTab((prev) => {
        if (prev !== tab) {
          setScriptCopied(false);
          onSelectTabSideEffectRef.current?.(tab);
        }
        return tab;
      });
      if (tab === 'trackmarks' || tab === 'shownotes') return;

      const { cues: loadedCues, paragraphs, cachedTranslated } =
        await ensureTranscriptLoaded();
      const alreadyTranslated =
        translatedParagraphs.length > 0
          ? translatedParagraphs
          : cachedTranslated;
      if (
        tab === 'translate' &&
        !isTranscribingRef.current &&
        alreadyTranslated.length === 0 &&
        paragraphs.length > 0 &&
        !translating &&
        paragraphs.some((p) =>
          needsTranslation(
            p,
            learnerLangRef.current,
            sourceLangHintRef.current ?? undefined,
            true
          )
        )
      ) {
        await loadMoreTranslation(paragraphs, 0, loadedCues, []);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [translatedParagraphs, translating]
  );

  const handleCopyScript = async () => {
    const activeParagraphs =
      stageTab === 'translate' && !isScriptAlreadyInTargetLang
        ? translatedParagraphs
        : scriptParagraphs;
    if (activeParagraphs.length === 0) return;
    await Clipboard.setStringAsync(activeParagraphs.join('\n\n'));
    setScriptCopied(true);
    setTimeout(() => setScriptCopied(false), 1500);
  };

  const toggleScriptFontSize = () => {
    setScriptLargeFont((prev) => {
      const next = !prev;
      setSettingNumber('script_font_large', next ? 1 : 0);
      return next;
    });
  };

  const toggleScriptHighlight = useCallback(() => {
    setScriptHighlightEnabled((prev) => {
      const next = !prev;
      setSettingNumber('script_highlight_enabled', next ? 1 : 0);
      return next;
    });
  }, []);

  const handlePrintScript = async () => {
    if (!currentEpisode) return;
    const isTranslateMode = stageTab === 'translate';
    const activeParagraphs =
      isTranslateMode && !isScriptAlreadyInTargetLang
        ? translatedParagraphs
        : scriptParagraphs;
    if (activeParagraphs.length === 0 || printing) return;
    setPrinting(true);
    try {
      const sectionLabel = isTranslateMode
        ? t('player.translateModeTitle', { lang: learnerLangOption.nativeName })
        : t('player.originalScriptTitle');
      const typo = getScriptTypography({
        isLarge: scriptLargeFont,
        text: activeParagraphs[0],
      });
      const fontSizePx = typo.isCjk
        ? scriptLargeFont
          ? 15.5
          : 13
        : scriptLargeFont
          ? 17
          : 14.5;
      const lineHeightVal = typo.isCjk ? 1.65 : 1.7;
      const html = buildTranscriptPrintHtml({
        channelTitle: currentEpisode.channelTitle,
        title: currentEpisode.title,
        sectionLabel,
        fontSizePx,
        lineHeightVal,
        paragraphs: activeParagraphs,
        lang: isTranslateMode ? learnerLang : 'en',
      });
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        await new Promise<void>((resolve) => {
          const iframe = document.createElement('iframe');
          iframe.style.position = 'fixed';
          iframe.style.right = '0';
          iframe.style.bottom = '0';
          iframe.style.width = '0';
          iframe.style.height = '0';
          iframe.style.border = '0';
          const cleanup = () => {
            setTimeout(() => {
              iframe.remove();
              resolve();
            }, 1000);
          };
          iframe.onload = () => {
            try {
              iframe.contentWindow?.focus();
              iframe.contentWindow?.print();
            } finally {
              cleanup();
            }
          };
          document.body.appendChild(iframe);
          const doc = iframe.contentDocument;
          if (doc) {
            doc.open();
            doc.write(html);
            doc.close();
          } else {
            iframe.srcdoc = html;
          }
        });
      } else {
        await Print.printAsync({
          html,
          margins: { top: 48, right: 54, bottom: 48, left: 54 },
        });
      }
    } catch {
      // Cancelled or unsupported printer dialog dismissal
    } finally {
      setPrinting(false);
    }
  };

  const startTranscription = useCallback(
    async (switchToScriptTab: boolean) => {
      if (!currentEpisode || isTranscribingRef.current) return;
      const targetEpisodeId = currentEpisode.id;
      const reqId = ++transcribeReqIdRef.current;
      isTranscribingRef.current = true;
      setIsTranscribing(true);
      setTranscribeError(null);
      setTranscribeProgress(0);
      setTranscribeStatusText('받아쓰기 준비 중...');
      if (switchToScriptTab) {
        setStageTab('script');
        onSelectTabSideEffectRef.current?.('script');
      }

      try {
        const generatedCues = await transcribeEpisode(currentEpisode, {
          targetLang: learnerLangRef.current,
          sourceLangHint: sourceLangHintRef.current,
          onProgress: (progress, statusText) => {
            if (
              activeEpisodeIdRef.current === targetEpisodeId &&
              transcribeReqIdRef.current === reqId
            ) {
              setTranscribeProgress(progress);
              setTranscribeStatusText(statusText);
            }
          },
          onPartial: (partialCues) => {
            if (
              activeEpisodeIdRef.current === targetEpisodeId &&
              transcribeReqIdRef.current === reqId &&
              !isDummyTranscript(partialCues)
            ) {
              setCues(partialCues);
            }
          },
        });

        if (isDummyTranscript(generatedCues)) {
          throw new Error('유효한 음성을 인식하지 못했습니다.');
        }

        if (
          activeEpisodeIdRef.current === targetEpisodeId &&
          transcribeReqIdRef.current === reqId
        ) {
          const finalParagraphs = groupCuesIntoParagraphs(generatedCues);
          const liveTranslated = translatedParagraphsRef.current;
          const keepCount = Math.min(liveTranslated.length, finalParagraphs.length);
          const kept = keepCount > 0 ? liveTranslated.slice(0, keepCount) : [];
          if (kept.length > 0) {
            const cacheKey = currentEpisode.transcriptUrl || `local_stt://${targetEpisodeId}`;
            saveCachedTranscript(
              targetEpisodeId,
              cacheKey,
              generatedCues,
              kept,
              learnerLangRef.current
            );
            if (kept.length !== liveTranslated.length) {
              setTranslatedParagraphs(kept);
            }
          }
          const finalCacheKey = currentEpisode.transcriptUrl || `local_stt://${targetEpisodeId}`;
          const freshCached = getCachedTranscript(
            targetEpisodeId,
            finalCacheKey,
            learnerLangRef.current
          );
          setTranscriptAudioDurationSec(freshCached?.audioDurationSec ?? 0);
          setCues(generatedCues);
          setTranscribeError(null);
          setTranscribeStatusText('받아쓰기 완료');
        }
      } catch (err: any) {
        if (
          activeEpisodeIdRef.current === targetEpisodeId &&
          transcribeReqIdRef.current === reqId
        ) {
          const msg = String(err?.message || '받아쓰기 실패');
          const isCancelled =
            err?.code === 'E_STT_CANCELLED' || /취소|cancel/i.test(msg);
          setTranscribeStatusText(isCancelled ? '받아쓰기 취소됨' : msg);
          if (!isCancelled) {
            setTranscribeError(msg);
          }
        }
      } finally {
        if (transcribeReqIdRef.current === reqId) {
          isTranscribingRef.current = false;
          if (activeEpisodeIdRef.current === targetEpisodeId) {
            setIsTranscribing(false);
          }
        }
      }
    },
    [currentEpisode]
  );

  const generateTranscript = useCallback(async () => {
    await startTranscription(true);
  }, [startTranscription]);

  // 모달 닫힘 후 재진입 시 이미 백그라운드에서 진행 중인 동일 에피소드 STT에 재연결
  useEffect(() => {
    const epId = currentEpisode?.id ?? null;
    if (
      !epId ||
      resolvedTranscriptEpId !== epId ||
      isTranscribing ||
      getActiveTranscriptionEpisodeId() !== epId
    ) {
      return;
    }
    autoAttemptedEpIdRef.current = epId;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void startTranscription(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [currentEpisode?.id, resolvedTranscriptEpId, isTranscribing, startTranscription]);

  useEffect(() => {
    const epId = currentEpisode?.id ?? null;
    if (
      !autoTranscribeEnabled ||
      !isPlaying ||
      !epId ||
      resolvedTranscriptEpId !== epId ||
      cuesLoading ||
      cues.length > 0 ||
      isTranscribing ||
      eligibilityState?.episodeId !== epId ||
      !eligibilityState.eligibility.canRun ||
      autoAttemptedEpIdRef.current === epId
    ) {
      return;
    }
    autoAttemptedEpIdRef.current = epId;
    void startTranscription(false);
  }, [
    autoTranscribeEnabled,
    isPlaying,
    currentEpisode?.id,
    resolvedTranscriptEpId,
    cuesLoading,
    cues.length,
    isTranscribing,
    eligibilityState,
    startTranscription,
  ]);

  const cancelTranscribe = useCallback(() => {
    autoAttemptedEpIdRef.current = activeEpisodeIdRef.current;
    transcribeReqIdRef.current += 1;
    cancelEpisodeTranscription();
    isTranscribingRef.current = false;
    setIsTranscribing(false);
    setTranscribeError(null);
    setTranscribeStatusText('받아쓰기 취소됨');
  }, []);

  const clearTranscript = useCallback(() => {
    if (!currentEpisode?.id) return;
    deleteCachedTranscript(currentEpisode.id);
    resetLiveTranslation();
    setCues([]);
    setTranslatedParagraphs([]);
    setTranscriptAudioDurationSec(0);
    setTranscribeError(null);
    if (!currentEpisode.transcriptUrl) {
      setStageTab('shownotes');
      onSelectTabSideEffect?.('shownotes');
    }
  }, [currentEpisode, onSelectTabSideEffect, resetLiveTranslation]);

  const regenerateTranscript = useCallback(async () => {
    if (!currentEpisode?.id) return;
    deleteCachedTranscript(currentEpisode.id);
    if (!getVerifiedLocalUri(currentEpisode.id) && !isPlayingLocalAudio) {
      clearTempLocalAudioCache(currentEpisode);
    }
    resetLiveTranslation();
    setCues([]);
    setTranslatedParagraphs([]);
    setTranscriptAudioDurationSec(0);
    setTranscribeError(null);
    await generateTranscript();
  }, [
    currentEpisode,
    isPlayingLocalAudio,
    generateTranscript,
    resetLiveTranslation,
  ]);

  const transcriptDriftSec = useMemo(() => {
    if (
      isTranscribing ||
      cuesLoading ||
      cues.length === 0 ||
      loadedAudioDurationSec <= 0 ||
      transcriptAudioDurationSec <= 0
    ) {
      return 0;
    }
    const diff = Math.abs(loadedAudioDurationSec - transcriptAudioDurationSec);
    return diff > 3.0 ? Math.round(diff) : 0;
  }, [
    isTranscribing,
    cuesLoading,
    cues.length,
    loadedAudioDurationSec,
    transcriptAudioDurationSec,
  ]);

  const transcriptSyncIssue: TranscriptSyncIssue = useMemo(() => {
    if (transcriptDriftSec <= 0) return null;
    if (!isPlayingLocalAudio && hasLocalAudioAvailable) {
      return 'stream_vs_local';
    }
    return 'audio_changed';
  }, [transcriptDriftSec, isPlayingLocalAudio, hasLocalAudioAvailable]);

  useEffect(() => {
    if (transcriptDriftSec > 3 && channelFeedUrl) {
      persistDetectedChannelDai(channelFeedUrl, true, true);
    }
  }, [transcriptDriftSec, channelFeedUrl]);

  return {
    stageTab,
    setStageTab,
    selectStageTab,
    cues,
    cuesLoading,
    translatedParagraphs,
    scriptBlocks,
    scriptParagraphs,
    translating,
    translateError,
    isScriptAlreadyInTargetLang,
    scriptCopied,
    scriptSmallFont,
    scriptLargeFont: !scriptSmallFont,
    scriptHighlightEnabled,
    printing,
    ebookVisible,
    setEbookVisible,
    handleCopyScript,
    toggleScriptFontSize,
    toggleScriptHighlight,
    handlePrintScript,
    loadMoreTranslation,
    isTranscribing,
    transcribeProgress,
    transcribeStatusText,
    transcribeError,
    liveTranslateFallbackReason,
    sttEligibility,
    transcriptSyncIssue,
    transcriptDriftSec,
    generateTranscript,
    cancelTranscribe,
    clearTranscript,
    regenerateTranscript,
  };
}
