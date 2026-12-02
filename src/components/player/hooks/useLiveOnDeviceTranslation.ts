import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  getOnDeviceTranslationStatus,
  needsTranslation,
  translateParagraphsOnDevice,
} from '../../../services/summaryApi';
import type { PlayerStageTab } from '../types';

export type LiveTranslateFallbackReason = 'not_installed' | 'unsupported' | null;

interface UseLiveOnDeviceTranslationOptions {
  currentEpisodeId: string | null;
  stageTab: PlayerStageTab;
  isTranscribing: boolean;
  scriptParagraphs: string[];
  sourceLangHint: string | null;
  learnerLang: string;
  setTranslatedParagraphs: React.Dispatch<React.SetStateAction<string[]>>;
  setTranslating: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useLiveOnDeviceTranslation({
  currentEpisodeId,
  stageTab,
  isTranscribing,
  scriptParagraphs,
  sourceLangHint,
  learnerLang,
  setTranslatedParagraphs,
  setTranslating,
}: UseLiveOnDeviceTranslationOptions) {
  const [tick, setTick] = useState(0);
  const [fallbackState, setFallbackState] = useState<{
    key: string;
    reason: Exclude<LiveTranslateFallbackReason, null>;
  } | null>(null);

  const liveTranslatedSourceCountRef = useRef(0);
  const liveTranslateInFlightRef = useRef(false);
  const liveTranslateDisabledKeyRef = useRef<string | null>(null);
  const liveTranslatePromptedKeyRef = useRef<string | null>(null);

  const activeKey = currentEpisodeId ? `${currentEpisodeId}::${learnerLang}` : null;
  const activeKeyRef = useRef<string | null>(activeKey);
  const isTranscribingRef = useRef(isTranscribing);
  const stageTabRef = useRef(stageTab);
  const scriptParagraphsRef = useRef(scriptParagraphs);
  const sourceLangHintRef = useRef(sourceLangHint);
  useLayoutEffect(() => {
    activeKeyRef.current = activeKey;
    isTranscribingRef.current = isTranscribing;
    stageTabRef.current = stageTab;
    scriptParagraphsRef.current = scriptParagraphs;
    sourceLangHintRef.current = sourceLangHint;
  });

  const resetLiveTranslation = useCallback(() => {
    liveTranslatedSourceCountRef.current = 0;
    liveTranslateInFlightRef.current = false;
    liveTranslateDisabledKeyRef.current = null;
    liveTranslatePromptedKeyRef.current = null;
    setFallbackState(null);
  }, []);

  useEffect(() => {
    liveTranslatedSourceCountRef.current = 0;
    liveTranslateInFlightRef.current = false;
  }, [activeKey]);

  // 마지막 문단은 다음 청크가 이어 붙을 수 있으므로 닫힌 앞 문단(0 .. length-2)까지만 실시간 번역
  // 주의: scriptParagraphs 배열 자체가 아닌 closedCount(원시 숫자)에만 의존해야
  // 실시간 partial 토큰이 들어올 때마다 타이머가 취소되지 않습니다.
  const closedCount = scriptParagraphs.length >= 2 ? scriptParagraphs.length - 1 : 0;

  useEffect(() => {
    if (
      !activeKey ||
      !currentEpisodeId ||
      stageTab !== 'translate' ||
      !isTranscribing ||
      liveTranslateDisabledKeyRef.current === activeKey
    ) {
      return;
    }

    if (closedCount <= liveTranslatedSourceCountRef.current) {
      return;
    }

    const delayMs = liveTranslatedSourceCountRef.current === 0 ? 50 : 350;
    const timer = setTimeout(() => {
      if (
        liveTranslateInFlightRef.current ||
        activeKeyRef.current !== activeKey ||
        !isTranscribingRef.current ||
        stageTabRef.current !== 'translate' ||
        liveTranslateDisabledKeyRef.current === activeKey
      ) {
        return;
      }

      const paragraphsSnapshot = scriptParagraphsRef.current;
      const latestClosed =
        paragraphsSnapshot.length >= 2 ? paragraphsSnapshot.length - 1 : 0;
      const startIdx = liveTranslatedSourceCountRef.current;
      if (latestClosed <= startIdx) return;

      const slice = paragraphsSnapshot.slice(startIdx, latestClosed);
      if (slice.length === 0) return;

      const rawHint = sourceLangHintRef.current;
      const hintBase = rawHint?.trim().toLowerCase().split('-')[0] || '';
      const targetBase = learnerLang.trim().toLowerCase().split('-')[0] || '';
      const effectiveHint =
        rawHint && hintBase && hintBase !== targetBase ? rawHint : null;

      const needIndices: number[] = [];
      for (let i = 0; i < slice.length; i += 1) {
        if (needsTranslation(slice[i], learnerLang, effectiveHint ?? undefined, true)) {
          needIndices.push(i);
        }
      }

      if (needIndices.length === 0) {
        liveTranslatedSourceCountRef.current = latestClosed;
        setTranslatedParagraphs((prev) => [...prev, ...slice]);
        return;
      }

      const allowPrompt = liveTranslatePromptedKeyRef.current !== activeKey;
      liveTranslatePromptedKeyRef.current = activeKey;
      liveTranslateInFlightRef.current = true;
      setTranslating(true);

      void (async () => {
        try {
          const targetTexts = needIndices.map((idx) => slice[idx]);
          const status = await getOnDeviceTranslationStatus(
            effectiveHint,
            learnerLang,
            targetTexts[0]
          );
          if (status === 'unsupported') {
            liveTranslateDisabledKeyRef.current = activeKey;
            setFallbackState({ key: activeKey, reason: 'unsupported' });
            return;
          }
          if (status === 'supported' && !allowPrompt) {
            liveTranslateDisabledKeyRef.current = activeKey;
            setFallbackState({ key: activeKey, reason: 'not_installed' });
            return;
          }

          const translatedSubset = await translateParagraphsOnDevice(
            targetTexts,
            effectiveHint,
            learnerLang,
            allowPrompt
          );

          const merged = [...slice];
          for (let i = 0; i < needIndices.length; i += 1) {
            merged[needIndices[i]] = translatedSubset[i] || slice[needIndices[i]];
          }

          if (
            activeKeyRef.current === activeKey &&
            isTranscribingRef.current &&
            merged.length > 0
          ) {
            liveTranslatedSourceCountRef.current = latestClosed;
            setTranslatedParagraphs((prev) => [...prev, ...merged]);
          }
        } catch (err: any) {
          const code = String(err?.code || '');
          const reason =
            code === 'E_TRANSLATE_UNSUPPORTED' ? 'unsupported' : 'not_installed';
          liveTranslateDisabledKeyRef.current = activeKey;
          if (activeKeyRef.current === activeKey) {
            setFallbackState({ key: activeKey, reason });
          }
        } finally {
          liveTranslateInFlightRef.current = false;
          if (activeKeyRef.current === activeKey) {
            setTranslating(false);
          }
          setTick((n) => n + 1);
        }
      })();
    }, delayMs);

    return () => clearTimeout(timer);
  }, [
    activeKey,
    currentEpisodeId,
    stageTab,
    isTranscribing,
    closedCount,
    learnerLang,
    tick,
    setTranslatedParagraphs,
    setTranslating,
  ]);

  const liveTranslateFallbackReason: LiveTranslateFallbackReason =
    activeKey && fallbackState?.key === activeKey ? fallbackState.reason : null;

  return { resetLiveTranslation, liveTranslateFallbackReason };
}
