/* eslint-disable react-hooks/refs */
import { useState, useEffect, useCallback, useRef } from 'react';
import * as Haptics from 'expo-haptics';
import { Sentence, VideoData, AppSettings, AppScreen } from '../types';
import {
  TranslationService,
  TranslationStatus,
  resolveTargetLanguage,
  detectLanguage,
} from '../services/translation';
import { validateTranslation, validateSubtitles } from '../core/subtitleValidator';
import { SrtManager } from '../core/srtManager';
import { useGlobalStatus } from '../services/globalStatus';

interface UseTranslationWorkflowProps {
  currentVideo: VideoData;
  setCurrentVideo: React.Dispatch<React.SetStateAction<VideoData>>;
  activeScreen: AppScreen;
  activeScreenRef: React.MutableRefObject<AppScreen>;
  settings: AppSettings;
  currentSentenceIndex: number;
  setStatus: (status: any) => void;
  clearStatus: () => void;
}

export function useTranslationWorkflow({
  currentVideo,
  setCurrentVideo,
  activeScreen,
  activeScreenRef,
  settings,
  currentSentenceIndex,
  setStatus,
  clearStatus,
}: UseTranslationWorkflowProps) {
  // ⭐️ 실시간 AI 한글 번역 진행 상태
  const [translationStatus, setTranslationStatus] = useState<TranslationStatus>({
    isTranslating: false,
    translated: 0,
    total: 0,
    percent: 0,
  });

  const { showHud } = useGlobalStatus();
  const retryTranslationRef = useRef<(forceReset?: boolean, customVid?: string, customSentences?: Sentence[], onCustomUpdated?: (sentences: Sentence[]) => void) => void>(() => {});
  const currentVideoRef = useRef(currentVideo);
  currentVideoRef.current = currentVideo;
  const currentSentenceIndexRef = useRef(currentSentenceIndex);
  currentSentenceIndexRef.current = currentSentenceIndex;
  const attemptedVideoIdsRef = useRef<Set<string>>(new Set());
  const notifiedTranslationVideosRef = useRef<Set<string>>(new Set());

  // ⭐️ 실시간 번역 시작 헬퍼 (전용 플레이어 진입 시 자동 실행 또는 주소창/사용자 명시적 트리거)
  const startTranslationForVideo = useCallback(
    (
      vid: string,
      sentences: Sentence[],
      startIndex: number = 0,
      forceReset: boolean = false,
      allowAnyScreen: boolean = false,
      onCustomUpdated?: (sentences: Sentence[]) => void
    ) => {
      // ⭐️ 엄격한 가드: allowAnyScreen이 false인 경우, 현재 화면이 전용 플레이어('player')가 아니면 자동 번역 시작 안 함
      if (!allowAnyScreen && activeScreenRef.current !== 'player') return;
      if (!vid || sentences.length === 0) return;

      // ⭐️ 자막 무결성 재검증 및 문장수 재계산 (자막 파싱/정제 후 문장수 불일치 199/200 보정)
      const validation = validateSubtitles(sentences);
      const effectiveSentences = validation.isValid && validation.sanitizedSentences.length > 0
        ? validation.sanitizedSentences
        : sentences;

      // 파싱/정제 후 실제 유효 문장수가 달라진 경우 상위 VideoData의 sentences도 즉시 동기화
      if (effectiveSentences.length !== sentences.length) {
        setCurrentVideo(prev =>
          prev.youtubeId === vid || prev.id === vid ? { ...prev, sentences: effectiveSentences } : prev
        );
      }

      // ⭐️ 가상 청크이거나 실제 유효 텍스트가 없는 경우 번역 스킵 (재렌더 루프 원천 방지)
      const hasValidText = effectiveSentences.some(s => Boolean(s.text && s.text.trim().length > 0));
      const isMatchingCurrentVideo =
        currentVideoRef.current.youtubeId === vid || currentVideoRef.current.id === vid;
      if (
        !hasValidText ||
        (isMatchingCurrentVideo &&
          (currentVideoRef.current.isVirtualChunk ||
            currentVideoRef.current.hasRealSubtitles === false ||
            (!forceReset && currentVideoRef.current.isDualSubtitle)))
      ) {
        return;
      }

      // ⭐️ 번역 대상 언어 및 영상 원어 판별
      const sampleText = effectiveSentences.slice(0, 5).map(s => s.text).join(' ');
      const sourceLang = (
        (isMatchingCurrentVideo ? currentVideoRef.current.sourceLanguage : undefined) ||
        detectLanguage(sampleText)
      ).toLowerCase();
      const targetLang = resolveTargetLanguage(settings.targetLanguage, sourceLang);

      // ⭐️ 원어와 번역 대상 언어가 같은 경우 번역을 진행하지 않고 즉시 100% 완료 처리
      if (sourceLang.startsWith(targetLang)) {
        attemptedVideoIdsRef.current.add(vid);
        setTranslationStatus(prev => {
          if (!prev.isTranslating && prev.percent === 100) return prev;
          return {
            isTranslating: false,
            translated: effectiveSentences.length,
            total: effectiveSentences.length,
            percent: 100,
          };
        });
        clearStatus();
        return;
      }

      // ⭐️ 캐시 및 번역 완료 여부 정밀 검증: 이미 번역 캐시가 완료된 경우 불필요한 번역 및 토스트 스킵
      const transValidation = validateTranslation(effectiveSentences, false);
      if (!forceReset && transValidation.isComplete) {
        attemptedVideoIdsRef.current.add(vid);
        setTranslationStatus(prev => {
          if (!prev.isTranslating && prev.percent === 100) return prev;
          return {
            isTranslating: false,
            translated: effectiveSentences.length,
            total: effectiveSentences.length,
            percent: 100,
          };
        });
        clearStatus();
        return;
      }

      const needsTranslation = forceReset || !transValidation.isComplete;
      if (!needsTranslation) return;

      attemptedVideoIdsRef.current.add(vid);

      // ⭐️ 번역 시작 상태 즉시 반영하여 동기적 재트리거 및 상태 불일치 방지
      const initialTranslated = effectiveSentences.filter(s => s.ko && s.ko.trim()).length;
      setTranslationStatus({
        isTranslating: true,
        translated: initialTranslated,
        total: effectiveSentences.length,
        percent: Math.round((initialTranslated / effectiveSentences.length) * 100),
      });

      // ⭐️ 화면 전환 프레임 드랍을 방지하면서도 즉각 실행
      setTimeout(() => {
        if (!allowAnyScreen && activeScreenRef.current !== 'player') return;

        TranslationService.translateSentences(
          vid,
          effectiveSentences,
          targetLang,
          translated => {
            if (!allowAnyScreen && activeScreenRef.current !== 'player') return;
            onCustomUpdated?.(translated);
            setCurrentVideo(prev =>
              prev.youtubeId === vid || prev.id === vid ? { ...prev, sentences: translated } : prev
            );
          },
          startIndex >= 0 ? startIndex : 0,
          status => {
            if (!allowAnyScreen && activeScreenRef.current !== 'player') return;
            setTranslationStatus(status);

            // ⭐️ 번역 시작 시 1회 간결한 토스트 안내 (화면 상시 UI 점유 방지)
            // 캐시가 이미 대부분 완료되었거나 미번역 문장이 거의 없는 경우 토스트 생략
            const remaining = status.total - status.translated;
            const isFreshTranslation = remaining >= 3 && status.percent < 90;
            if (status.isTranslating && isFreshTranslation && !notifiedTranslationVideosRef.current.has(vid)) {
              notifiedTranslationVideosRef.current.add(vid);
              const engineLabel = status.engine === 'on-device' ? '온디바이스' : '구글';
              showHud(`✨ ${engineLabel} 자막 번역 시작`, undefined, 1500);
            }

            // ⭐️ 상시 진행률 텍스트 노출 제거 (유튜브 스타일 무간섭 번역)
            // 네트워크/모델 미지원 에러는 무한 반복 방지를 위해 스킵하고, 타임아웃([ERR_TIMEOUT])만 토스트 안내
            if (status.isStalled && status.errorCode === 'ERR_TIMEOUT') {
              showHud('⚠️ 자막 번역 중단 [ERR_TIMEOUT]', '터치하여 재개', 3500);
              setStatus({
                text: `⚠️ 자막 번역 중단 [ERR_TIMEOUT] • 터치하여 재개`,
                level: 'warning',
                autoDismissMs: 4000,
                onPress: () => retryTranslationRef.current(false),
              });
            } else {
              clearStatus();
            }
          },
          forceReset
        ).catch(error => {
          console.warn('[Translation] Failed:', error);
          const isTimeout =
            error?.name === 'AbortError' ||
            String(error?.message || '').toLowerCase().includes('timeout');
          setTranslationStatus(prev => ({
            ...prev,
            isTranslating: false,
            isStalled: isTimeout,
            errorCode: isTimeout ? 'ERR_TIMEOUT' : undefined,
          }));
          if (isTimeout) {
            showHud('⚠️ 자막 번역 중단 [ERR_TIMEOUT]', '터치하여 재개', 3500);
          }
        });
      }, 60);
    },
    [activeScreenRef, settings.targetLanguage, clearStatus, setStatus, setCurrentVideo, showHud]
  );

  const handleRetryTranslation = useCallback(
    (
      forceReset: boolean = false,
      customVid?: string,
      customSentences?: Sentence[],
      onCustomUpdated?: (sentences: Sentence[]) => void
    ) => {
      const vid = customVid || currentVideo.youtubeId || currentVideo.id;
      const targetSentences = customSentences || currentVideo.sentences;
      if (!vid || !targetSentences || targetSentences.length === 0) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

      // 수동 재시도 시 캐시된 시도 기록 삭제하여 즉시 재시작 가능하게 함
      attemptedVideoIdsRef.current.delete(vid);
      notifiedTranslationVideosRef.current.delete(vid);

      const validation = validateTranslation(targetSentences, false);
      if (!forceReset && validation.isComplete) {
        setStatus({ text: '✅ 모든 문장 번역이 이미 완료되어 있습니다', level: 'success', autoDismissMs: 2500 });
        setTranslationStatus({
          isStalled: false,
          isTranslating: false,
          percent: 100,
          translated: targetSentences.length,
          total: targetSentences.length
        });
        return;
      }

      // 기존 멈춘 작업 정리
      TranslationService.cancelTranslation(vid);

      if (forceReset) {
        SrtManager.deleteSrt(vid).catch(() => {});
        setCurrentVideo((prev) => {
          if ((prev.youtubeId || prev.id) !== vid) return prev;
          return {
            ...prev,
            isDualSubtitle: false,
            sentences: prev.sentences.map((s) => ({ ...s, ko: undefined })),
          };
        });
      }

      if (!forceReset) {
        setStatus({
          text: `🔄 미번역 문장(${validation.missing}개) 이어 번역 시작...`,
          level: 'info',
          autoDismissMs: 2500,
        });
        startTranslationForVideo(
          vid,
          targetSentences,
          validation.missingIndices[0] || 0,
          false,
          true, // allowAnyScreen: 주소창/수동 요청 시 화면 제약 해제
          onCustomUpdated
        );
      } else {
        setStatus({
          text: '🔄 전체 자막 처음부터 다시 번역 시작...',
          level: 'info',
          autoDismissMs: 2500,
        });
        const resetSentences = targetSentences.map((s) => ({ ...s, ko: undefined }));
        startTranslationForVideo(
          vid,
          resetSentences,
          0,
          true,
          true, // allowAnyScreen: 주소창/수동 요청 시 화면 제약 해제
          onCustomUpdated
        );
      }
    },
    [currentVideo, setCurrentVideo, setStatus, startTranslationForVideo]
  );

  useEffect(() => {
    retryTranslationRef.current = handleRetryTranslation;
  }, [handleRetryTranslation]);

  // ⭐️ 안전망: 전용 플레이어 화면('player')에 있을 때 미번역 자막이 있으면 자동으로 온디바이스/구글 번역 시작
  useEffect(() => {
    if (activeScreen !== 'player') {
      const vid = currentVideoRef.current.youtubeId || currentVideoRef.current.id;
      TranslationService.cancelTranslation(vid);
      attemptedVideoIdsRef.current.clear();
      setTimeout(() => {
        setTranslationStatus((prev) => {
          if (!prev.isTranslating && prev.translated === 0 && prev.total === 0 && prev.percent === 0) {
            return prev;
          }
          return { isTranslating: false, translated: 0, total: 0, percent: 0 };
        });
      }, 0);
      return;
    }

    const vid = currentVideo.youtubeId || currentVideo.id;
    if (!vid || !currentVideo.sentences || currentVideo.sentences.length === 0) return;
    if (currentVideo.isVirtualChunk || currentVideo.hasRealSubtitles === false || currentVideo.isDualSubtitle) return;

    const sampleText = currentVideo.sentences.slice(0, 5).map((s) => s.text).join(' ');
    const sourceLang = (currentVideo.sourceLanguage || detectLanguage(sampleText)).toLowerCase();
    const targetLang = resolveTargetLanguage(settings.targetLanguage, sourceLang);
    if (sourceLang.startsWith(targetLang)) return;

    const transValidation = validateTranslation(currentVideo.sentences, false);
    if (transValidation.isComplete) return;

    const needsTranslation = !transValidation.isComplete;
    if (needsTranslation && !translationStatus.isTranslating && !translationStatus.isStalled) {
      if (attemptedVideoIdsRef.current.has(vid)) return;
      attemptedVideoIdsRef.current.add(vid);

      const timer = setTimeout(() => {
        if (activeScreenRef.current === 'player') {
          startTranslationForVideo(
            vid,
            currentVideoRef.current.sentences,
            currentSentenceIndexRef.current >= 0 ? currentSentenceIndexRef.current : 0
          );
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [
    activeScreen,
    activeScreenRef,
    currentVideo.youtubeId,
    currentVideo.id,
    currentVideo.sentences,
    currentVideo.isVirtualChunk,
    currentVideo.hasRealSubtitles,
    currentVideo.isDualSubtitle,
    currentVideo.sourceLanguage,
    settings.targetLanguage,
    translationStatus.isTranslating,
    translationStatus.isStalled,
    startTranslationForVideo,
  ]);

  return {
    translationStatus,
    setTranslationStatus,
    startTranslationForVideo,
    handleRetryTranslation,
  };
}
