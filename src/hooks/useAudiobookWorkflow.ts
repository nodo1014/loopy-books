import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import * as Haptics from 'expo-haptics';
import { Sentence, SentenceBookmark, VideoData, DetectedVideoInfo, AudiobookHistoryItem } from '../types';
import { YouTubeService } from '../services/youtube';
import { StorageService } from '../services/storage';
import { findSentenceIndexByTime } from '../data/videos';

export interface LoopyReaderModalRef {
  scrollToIndex?: (index: number) => void;
  syncTime?: (time: number) => void;
}

interface UseAudiobookWorkflowProps {
  currentVideo: VideoData | null;
  sentenceBookmarks: SentenceBookmark[];
  browserDetectedVideo: DetectedVideoInfo | null;
  browserCurrentUrl: string;
  browserPlaybackTimeRef: React.MutableRefObject<number>;
  browserReaderSentences: Sentence[];
  setBrowserReaderSentences: React.Dispatch<React.SetStateAction<Sentence[]>>;
  browserReaderVideoId: string | null;
  setBrowserReaderVideoId: React.Dispatch<React.SetStateAction<string | null>>;
  handleSelectVideoById: (
    videoId: string,
    meta?: any,
    openPlayer?: boolean,
    startAt?: number,
    autoPlay?: boolean
  ) => Promise<void>;
  setHasEverOpenedPlayer: (val: boolean) => void;
  setIsPlaying: (val: boolean) => void;
  browserRef: React.RefObject<any>;
  setIsBrowserVideoPlaying: (val: boolean) => void;
  setStatus: (status: any) => void;
  currentTime?: number;
  currentTimeRef?: React.MutableRefObject<number>;
  currentSentenceIndex?: number;
  setAudiobookHistory?: React.Dispatch<React.SetStateAction<AudiobookHistoryItem[]>>;
}

export function useAudiobookWorkflow({
  currentVideo,
  sentenceBookmarks,
  browserDetectedVideo,
  browserCurrentUrl,
  browserPlaybackTimeRef,
  browserReaderSentences,
  setBrowserReaderSentences,
  browserReaderVideoId,
  setBrowserReaderVideoId,
  handleSelectVideoById,
  setHasEverOpenedPlayer,
  setIsPlaying,
  browserRef,
  setIsBrowserVideoPlaying,
  setStatus,
  currentTime = 0,
  currentTimeRef,
  currentSentenceIndex = 0,
  setAudiobookHistory,
}: UseAudiobookWorkflowProps) {
  // 📖 방해 없는 초깔끔 이북 리더 모달 상태
  const [isReaderModalVisible, setIsReaderModalVisible] = useState<boolean>(false);
  const [readerSource, setReaderSource] = useState<'browser' | 'player' | 'library'>('browser');
  const [readerInitialTime, setReaderInitialTime] = useState<number>(0);
  const [readerInitialIndex, setReaderInitialIndex] = useState<number>(0);

  const loopyReaderModalRef = useRef<LoopyReaderModalRef>(null);
  const isReaderModalVisibleRef = useRef<boolean>(false);
  const readerSourceRef = useRef<'browser' | 'player' | 'library'>('browser');

  useEffect(() => {
    isReaderModalVisibleRef.current = isReaderModalVisible;
  }, [isReaderModalVisible]);

  useEffect(() => {
    readerSourceRef.current = readerSource;
  }, [readerSource]);

  const browserVideoId = browserDetectedVideo?.videoId || YouTubeService.extractVideoId(browserCurrentUrl);

  // ⭐️ LoopyReaderModal 문장 북마크 인덱스 메모이제이션 (불필요한 리렌더링 및 렌더 루프 방지)
  const readerModalBookmarks = useMemo(() => {
    const vid =
      readerSource === 'browser'
        ? (browserVideoId || currentVideo?.youtubeId)
        : readerSource === 'library'
        ? null
        : currentVideo?.youtubeId;
    const targetSentences =
      readerSource === 'browser'
        ? browserReaderSentences
        : readerSource === 'library'
        ? []
        : (currentVideo?.sentences || []);
    if (!vid || !targetSentences.length) return [];
    return targetSentences
      .map((s, idx) => {
        const isB = sentenceBookmarks.some(b =>
          b.videoId === vid &&
          Math.abs(b.start - s.start) < 0.05 &&
          b.text === s.text
        );
        return isB ? idx : -1;
      })
      .filter(idx => idx >= 0);
  }, [readerSource, browserVideoId, currentVideo?.youtubeId, browserReaderSentences, currentVideo?.sentences, sentenceBookmarks]);

  // 📖 학습 플레이어에서 자막 스크립트 모달 열기 (영상 재생 중단 없이 전체 자막 열람)
  const openScriptModal = useCallback(async () => {
    if (!currentVideo?.sentences || currentVideo.sentences.length === 0) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      setStatus({ text: '📖 자막 데이터가 없습니다', level: 'warning', autoDismissMs: 2000 });
      return;
    }

    const liveTime = currentTimeRef?.current ?? currentTime;
    const activeIdx = currentSentenceIndex >= 0
      ? currentSentenceIndex
      : findSentenceIndexByTime(currentVideo.sentences, liveTime);
    setReaderInitialTime(liveTime);
    setReaderInitialIndex(activeIdx);
    setReaderSource('player');
    setIsReaderModalVisible(true);

    if (currentVideo?.youtubeId) {
      try {
        const updated = await StorageService.saveAudiobookHistory({
          videoId: currentVideo.youtubeId,
          title: currentVideo.title,
          channel: currentVideo.channel,
          thumb: currentVideo.thumb,
          duration: currentVideo.duration,
          durationSeconds: currentVideo.durationSeconds,
          sentenceCount: currentVideo.sentences?.length,
          lastTime: Math.round(liveTime),
        });
        if (setAudiobookHistory) setAudiobookHistory(updated);
      } catch {}
    }
  }, [
    currentVideo,
    currentSentenceIndex,
    currentTime,
    currentTimeRef,
    setStatus,
    setAudiobookHistory,
  ]);

  // ⭐️ 스크립트 리더 닫기 핸들러
  // - 영상 시청 중 전체 스크립트를 확인하는 모달이므로, 창을 닫아도 영상/오디오 재생이 중단되지 않고 모달 창만 닫습니다.
  const handleCloseReaderModal = useCallback(() => {
    // 보관함 자막 대본: 브라우저/유튜브 기록과 무관하게 창만 닫습니다.
    if (readerSourceRef.current === 'library') {
      setIsReaderModalVisible(false);
      return;
    }

    const isPlayer = readerSourceRef.current === 'player';
    const vid = isPlayer
      ? (currentVideo?.youtubeId || currentVideo?.id)
      : (browserDetectedVideo?.videoId || YouTubeService.extractVideoId(browserCurrentUrl));
    const lastSec = isPlayer
      ? (currentTime || 0)
      : (browserPlaybackTimeRef.current || 0);

    if (vid && lastSec > 0) {
      StorageService.updateAudiobookHistoryTime(
        vid,
        lastSec,
        isPlayer ? currentVideo?.durationSeconds : undefined,
        isPlayer ? currentVideo?.sentences?.length : undefined
      ).then(updated => {
        if (setAudiobookHistory && updated && updated.length > 0) {
          setAudiobookHistory(updated);
        }
      }).catch(() => {});
    }

    // ⭐️ 영상 재생을 중단하지 않고 모달 창만 닫음
    setIsReaderModalVisible(false);
  }, [currentVideo, browserDetectedVideo, browserCurrentUrl, currentTime, browserPlaybackTimeRef, setAudiobookHistory]);

  return {
    isReaderModalVisible,
    setIsReaderModalVisible,
    readerSource,
    setReaderSource,
    readerInitialTime,
    setReaderInitialTime,
    readerInitialIndex,
    setReaderInitialIndex,
    loopyReaderModalRef,
    isReaderModalVisibleRef,
    readerSourceRef,
    readerModalBookmarks,
    openScriptModal,
    handleCloseReaderModal,
  };
}
