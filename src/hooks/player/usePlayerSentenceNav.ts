import { useCallback } from 'react';
import * as Haptics from 'expo-haptics';
import { VideoData, RepeatMode } from '../../types';
import { StorageService } from '../../services/storage';
import { findSentenceIndexByTime } from '../../data/videos';
import { LoopTimeRange, hasVideoSegments } from '../../core/noSubLoopRange';

interface UsePlayerSentenceNavProps {
  currentVideo: VideoData;
  currentTime: number;
  currentSentenceIndex: number;
  hasSubtitles: boolean;
  isAbActive: boolean;
  pointA: number | null;
  pointB: number | null;
  setPointA: (time: number | null) => void;
  setPointB: (time: number | null) => void;
  setIsAbActive: (active: boolean) => void;
  setAbBadge: (badge: string | null) => void;
  repeatMode?: RepeatMode;
  setRepeatMode: (mode: RepeatMode) => void;
  sentenceRepeatCounterRef: React.MutableRefObject<number>;
  noSubLoopRangeRef?: React.MutableRefObject<LoopTimeRange | null>;
  activateNoSubLoopAt?: (targetTime?: number, direction?: 'backward' | 'forward') => LoopTimeRange;
  performSeek: (targetTime: number, targetSentenceIdx?: number) => void;
  handleJumpToSentence: (index: number) => void;
  setCurrentVideo?: React.Dispatch<React.SetStateAction<VideoData>>;
  setStatus: (status: any) => void;
  currentTimeRef?: React.MutableRefObject<number>;
  setIsPlaying?: (playing: boolean) => void;
  rewindThresholdSeconds?: number;
  mediaSeekSeconds?: number;
}

export function usePlayerSentenceNav({
  currentVideo,
  currentTime,
  currentSentenceIndex,
  hasSubtitles,
  isAbActive,
  pointA,
  pointB,
  setPointA,
  setPointB,
  setIsAbActive,
  setAbBadge,
  repeatMode = 'off',
  setRepeatMode,
  sentenceRepeatCounterRef,
  noSubLoopRangeRef,
  activateNoSubLoopAt,
  performSeek,
  handleJumpToSentence,
  setCurrentVideo,
  setStatus,
  currentTimeRef,
  setIsPlaying,
  rewindThresholdSeconds = 0.8,
  mediaSeekSeconds = 3,
}: UsePlayerSentenceNavProps) {
  const sentences = currentVideo.sentences;
  const hasSegments = hasVideoSegments(currentVideo, hasSubtitles);

  const handleReplayCurrent = useCallback(() => {
    const curTime = currentTimeRef?.current ?? currentTime;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    sentenceRepeatCounterRef.current = 0;

    if (!hasSegments || !sentences || sentences.length === 0) {
      if (repeatMode === 'all' && noSubLoopRangeRef?.current) {
        performSeek(noSubLoopRangeRef.current.start);
        setIsPlaying?.(true);
        return;
      }
      const seekDelta = mediaSeekSeconds ?? 3;
      const target = Math.max(0, curTime - seekDelta);
      performSeek(target);
      setIsPlaying?.(true);
      return;
    }

    const curIdx = findSentenceIndexByTime(sentences, curTime);
    let targetIdx = curIdx;
    // ⭐️ 문장 간 묵음 구간: 다음 문장 시작 전 대기 중이면 직전에 들었던 문장을 다시 재생
    if (curIdx > 0 && curTime < sentences[curIdx].start) {
      targetIdx = curIdx - 1;
    }

    const targetSentence = sentences[targetIdx];
    if (targetSentence) {
      if (isAbActive) {
        setPointA(targetSentence.start);
        setPointB(targetSentence.end);
      }
      performSeek(targetSentence.start, targetIdx);
    } else {
      performSeek(curTime, targetIdx);
    }
    setIsPlaying?.(true);
  }, [
    sentences,
    currentTimeRef,
    currentTime,
    sentenceRepeatCounterRef,
    performSeek,
    setIsPlaying,
    isAbActive,
    setPointA,
    setPointB,
    hasSegments,
    mediaSeekSeconds,
    repeatMode,
    noSubLoopRangeRef,
  ]);

  /**
   * ⭐️ 스마트 리플레이 (Rewind Threshold) 룰:
   * ⚠️ 쓰레숄드는 이전 구간과 현재구간 이동을 버튼 한 개(|◀)로 대체하는 기능입니다. 다음 구간엔 적용하면 안 됩니다.
   * - 문장 재생이 설정된 threshold(기본 0.8초) 이상 경과 후 [|◀] 탭 시: 현재 문장 처음부터 리플레이 (다시듣기)
   * - threshold 이내 탭 시: 직전(이전) 문장으로 점프
   */
  const handlePrevSentence = useCallback(() => {
    const curTime = currentTimeRef?.current ?? currentTime;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    sentenceRepeatCounterRef.current = 0;

    if (!hasSegments || !sentences || sentences.length === 0) {
      const seekDelta = mediaSeekSeconds ?? 3;
      const baseTime =
        repeatMode === 'all' && noSubLoopRangeRef?.current
          ? noSubLoopRangeRef.current.start
          : curTime;
      const target = Math.max(0, baseTime - seekDelta);
      if (repeatMode === 'all') {
        activateNoSubLoopAt?.(target, 'forward');
      }
      performSeek(target);
      return;
    }

    const curIdx = findSentenceIndexByTime(sentences, curTime);
    const curSentence = sentences[curIdx];

    let targetIdx = curIdx;
    const threshold = rewindThresholdSeconds ?? 0.8;
    // ⭐️ 스마트 리플레이 임계값: threshold 이상 경과 시 현재 문장 리플레이, 이내 시 이전 문장 점프
    if (curSentence && (curTime - curSentence.start >= threshold)) {
      targetIdx = curIdx;
    } else {
      targetIdx = Math.max(0, curIdx - 1);
    }

    const targetSentence = sentences[targetIdx];
    if (isAbActive && targetSentence) {
      setPointA(targetSentence.start);
      setPointB(targetSentence.end);
    }

    if (curIdx === 0 && targetSentence) {
      performSeek(targetSentence.start, 0);
    } else {
      handleJumpToSentence(targetIdx);
    }
  }, [
    sentences,
    currentTimeRef,
    currentTime,
    sentenceRepeatCounterRef,
    performSeek,
    isAbActive,
    handleJumpToSentence,
    setPointA,
    setPointB,
    rewindThresholdSeconds,
    hasSegments,
    mediaSeekSeconds,
    repeatMode,
    noSubLoopRangeRef,
    activateNoSubLoopAt,
  ]);

  const handlePrevSectionOrStart = handlePrevSentence;

  const handleEnableRepeat = useCallback(() => {
    sentenceRepeatCounterRef.current = 0;
    const nextMode: RepeatMode = 'all';
    setRepeatMode(nextMode);
    StorageService.saveSettings({ repeatMode: nextMode }).catch(() => {});
    if (!hasSegments && activateNoSubLoopAt) {
      const range = activateNoSubLoopAt(currentTimeRef?.current ?? currentTime, 'backward');
      performSeek(range.start);
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
  }, [
    setRepeatMode,
    sentenceRepeatCounterRef,
    hasSegments,
    activateNoSubLoopAt,
    currentTimeRef,
    currentTime,
    performSeek,
  ]);

  const handleNextSentence = useCallback(() => {
    const curTime = currentTimeRef?.current ?? currentTime;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    sentenceRepeatCounterRef.current = 0;

    if (!hasSegments || !sentences || sentences.length === 0) {
      const seekDelta = mediaSeekSeconds ?? 3;
      const baseTime =
        repeatMode === 'all' && noSubLoopRangeRef?.current
          ? noSubLoopRangeRef.current.start
          : curTime;
      const maxDur = currentVideo.durationSeconds || baseTime + 20;
      const target = Math.min(maxDur, baseTime + seekDelta);
      if (repeatMode === 'all') {
        activateNoSubLoopAt?.(target, 'forward');
      }
      performSeek(target);
      return;
    }

    const len = sentences.length;
    let targetIdx = -1;

    // 1. 현재 시점이 첫 문장 시작 전(인트로)이면 첫 문장 처음(0번)으로 이동
    if (curTime < sentences[0].start - 0.05) {
      targetIdx = 0;
    } else {
      // 2. 현재 활성화된 구간박스(currentSentenceIndex) 기준 다음 구간 결정:
      //    사용자가 보고 있는 구간박스(currentSentenceIndex)가 유효하고,
      //    현재 재생 시점(curTime)이 해당 구간의 start~end 범위 근처(키프레임 오차 -0.6초 ~ +0.4초)에 있다면
      //    연타 또는 반복 중이라도 즉시 다음 구간(currentSentenceIndex + 1)으로 점프하여 제자리걸음 완벽 차단
      const activeIdx = currentSentenceIndex;
      const isCurActiveValid = activeIdx >= 0 && activeIdx < len;
      const curSentence = isCurActiveValid ? sentences[activeIdx] : null;

      if (
        curSentence &&
        curTime >= curSentence.start - 0.6 &&
        curTime <= curSentence.end + 0.4
      ) {
        targetIdx = activeIdx + 1;
      } else {
        // 3. 시간 기반 정밀 탐색:
        //    (1) 문장 발화 중: 해당 문장의 다음 문장(i + 1)
        //    (2) 문장 간 무음 구간: 무음 구간을 건너뛰어 바로 다음 문장(i + 1)
        for (let i = 0; i < len; i++) {
          const s = sentences[i];
          if (curTime >= s.start - 0.05 && curTime < s.end) {
            targetIdx = i + 1;
            break;
          }
          if (i < len - 1 && curTime >= s.end && curTime < sentences[i + 1].start) {
            targetIdx = i + 1;
            break;
          }
        }

        // 4. Fallback: 위의 조건에 매칭되지 않으면 현재 시점보다 미래에 시작하는 최초 문장
        if (targetIdx === -1) {
          for (let i = 0; i < len; i++) {
            if (sentences[i].start > curTime + 0.05) {
              targetIdx = i;
              break;
            }
          }
        }
      }
    }

    // 5. 마지막 구간 초과 처리: 더 이상 다음 구간이 없는 경우 영상 끝으로 이동
    if (targetIdx >= len) {
      const maxDur = currentVideo.durationSeconds || sentences[len - 1].end;
      performSeek(maxDur, len - 1);
      return;
    }

    if (targetIdx >= 0) {
      const targetSentence = sentences[targetIdx];
      if (isAbActive && targetSentence) {
        setPointA(targetSentence.start);
        setPointB(targetSentence.end);
      }
      handleJumpToSentence(targetIdx);
    }
  }, [
    sentences,
    currentTimeRef,
    currentTime,
    currentSentenceIndex,
    sentenceRepeatCounterRef,
    performSeek,
    currentVideo.durationSeconds,
    isAbActive,
    handleJumpToSentence,
    setPointA,
    setPointB,
    hasSegments,
    mediaSeekSeconds,
    repeatMode,
    noSubLoopRangeRef,
    activateNoSubLoopAt,
  ]);

  return {
    handleReplayCurrent,
    handlePrevSentence,
    handlePrevSectionOrStart,
    handleEnableRepeat,
    handleNextSentence,
  };
}
