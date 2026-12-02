/* eslint-disable react-hooks/refs */
import { useState, useRef, useCallback, useEffect } from 'react';
import {
  PlayerQueueState,
  PlayerQueueItem,
  PlayerLoopMode,
  AppScreen,
  ExportedFileItem,
  VideoMeta,
  HistoryItem,
} from '../../types';
import { StorageService } from '../../services/storage';
import { isPlayableStreamUrl, extractYouTubeVideoId } from '../../core/mediaUrlUtils';
import { YouTubeService } from '../../services/youtube';
import {
  isLocalQueueItem,
  isLocalQueueState,
  isPlayableMediaItem,
  removeQueueItemsAtIndices,
  moveQueueItemAtIndex,
  buildPlaylistQueueState,
} from './queueHelpers';

interface UsePlayerQueueProps {
  exportedFiles: ExportedFileItem[];
  setStatus: (status: any) => void;
  browserRef: React.RefObject<any>;
  setActiveScreen: (screen: AppScreen) => void;
  onSelectVideoById: (youtubeId: string, meta?: VideoMeta, openPlayer?: boolean, startAt?: number, autoPlay?: boolean) => void;
  onSeek: (targetTime: number, targetSentenceIdx?: number) => void;
  onStopPlaying: () => void;
  onResetSentenceRepeatCounter: () => void;
  onSetPlayerLoopMode: (mode: PlayerLoopMode) => void;
  onSetPlayerRemainingLoops: (count: number) => void;
  activeQueueRef: React.MutableRefObject<PlayerQueueState | null>;
  watchHistory?: HistoryItem[];
}

export function usePlayerQueue({
  exportedFiles, setStatus, browserRef: _browserRef, setActiveScreen: _setActiveScreen, onSelectVideoById,
  onSeek, onStopPlaying, onResetSentenceRepeatCounter, onSetPlayerLoopMode,
  onSetPlayerRemainingLoops, activeQueueRef, watchHistory,
}: UsePlayerQueueProps) {
  const [queueMode, setQueueMode] = useState<'web' | 'local'>('web');
  const queueModeRef = useRef<'web' | 'local'>('web');
  const [webQueue, setWebQueue] = useState<PlayerQueueState | null>(null);
  const webQueueRef = useRef<PlayerQueueState | null>(null);
  const [localQueue, setLocalQueue] = useState<PlayerQueueState | null>(null);
  const localQueueRef = useRef<PlayerQueueState | null>(null);

  const activeQueue = queueMode === 'local' ? localQueue : webQueue;
  activeQueueRef.current = activeQueue;

  const isQueueLoadedRef = useRef(false);

  // 웹 플레이리스트 큐(webQueue)와 로컬 플레이리스트 큐(localQueue) 분리 영구 복원/저장
  useEffect(() => {
    let mounted = true;
    StorageService.getPlayerDualQueues()
      .then((saved) => {
        if (!mounted) return;
        const hasUserStartedWeb = webQueueRef.current !== null;
        const hasUserStartedLocal = localQueueRef.current !== null;

        if (!hasUserStartedWeb && saved.webQueue) {
          webQueueRef.current = saved.webQueue;
          setWebQueue(saved.webQueue);
        }
        if (!hasUserStartedLocal && saved.localQueue) {
          localQueueRef.current = saved.localQueue;
          setLocalQueue(saved.localQueue);
        }
        if (!hasUserStartedWeb && !hasUserStartedLocal) {
          queueModeRef.current = saved.mode;
          setQueueMode(saved.mode);
          activeQueueRef.current =
            saved.mode === 'local' ? saved.localQueue : saved.webQueue;
        }
        isQueueLoadedRef.current = true;
      })
      .catch(() => {
        isQueueLoadedRef.current = true;
      });

    return () => {
      mounted = false;
    };
  }, [activeQueueRef]);

  useEffect(() => {
    if (!isQueueLoadedRef.current) return;
    StorageService.savePlayerDualQueues({
      mode: queueMode,
      webQueue,
      localQueue,
    }).catch(() => {});
  }, [queueMode, webQueue, localQueue]);

  const setWebQueueAndActivate = useCallback(
    (nextQueue: PlayerQueueState | null) => {
      webQueueRef.current = nextQueue;
      setWebQueue(nextQueue);
      queueModeRef.current = 'web';
      setQueueMode('web');
      activeQueueRef.current = nextQueue;
      if (nextQueue) {
        localQueueRef.current = null;
        setLocalQueue(null);
      }
    },
    [activeQueueRef]
  );

  const setLocalQueueAndActivate = useCallback(
    (nextQueue: PlayerQueueState | null) => {
      localQueueRef.current = nextQueue;
      setLocalQueue(nextQueue);
      queueModeRef.current = 'local';
      setQueueMode('local');
      activeQueueRef.current = nextQueue;
      if (nextQueue) {
        webQueueRef.current = null;
        setWebQueue(null);
      }
    },
    [activeQueueRef]
  );

  // ⭐️ 현재 활성 모드(웹/로컬)에 맞춰 큐 상태를 업데이트 (이전 유령 큐 완전 초기화)
  const setActiveQueue = useCallback(
    (
      action:
        | PlayerQueueState
        | null
        | ((prev: PlayerQueueState | null) => PlayerQueueState | null)
    ) => {
      const current = activeQueueRef.current;
      const resolved = typeof action === 'function' ? action(current) : action;

      if (resolved === null) {
        localQueueRef.current = null;
        setLocalQueue(null);
        webQueueRef.current = null;
        setWebQueue(null);
        activeQueueRef.current = null;
        return;
      }

      if (isLocalQueueState(resolved)) {
        webQueueRef.current = null;
        setWebQueue(null);
        setLocalQueueAndActivate(resolved);
      } else {
        localQueueRef.current = null;
        setLocalQueue(null);
        setWebQueueAndActivate(resolved);
      }
    },
    [activeQueueRef, setLocalQueueAndActivate, setWebQueueAndActivate]
  );

  const queueSelectionRef = useRef(false);
  const queueItemExtraMetaRef = useRef<
    Map<
      string,
      {
        durationSeconds?: number;
        isShorts?: boolean;
        mediaType?: 'video' | 'audio';
        subtitleUri?: string;
        subtitleFormat?: 'srt' | 'smi' | 'lrc';
      }
    >
  >(new Map());

  // ⭐️ 단일 큐 항목 실제 재생 트리거
  const playItem = useCallback(
    (item: PlayerQueueItem, index: number, explicitStartAt?: number, openPlayer: boolean = true) => {
      // 이전 미디어 즉시 중단
      onStopPlaying();

      const isRealLocal = isLocalQueueItem(item);
      const hasPlayableStream = Boolean(item.localUri && isPlayableStreamUrl(item.localUri));

      const ytId = (item.youtubeId &&
        !item.youtubeId.startsWith('web-') &&
        !item.youtubeId.startsWith('file-') &&
        !item.youtubeId.startsWith('export-') &&
        !item.youtubeId.startsWith('local-') &&
        !item.youtubeId.startsWith('wifi-'))
        ? item.youtubeId
        : (item.url ? extractYouTubeVideoId(item.url) : null);

      const targetId = item.localId || ytId || item.youtubeId;
      const extraKey = item.localId || ytId || item.localUri || item.url || '';
      const extraMeta = extraKey ? queueItemExtraMetaRef.current.get(extraKey) : undefined;
      const historyItem = (ytId || targetId)
        ? watchHistory?.find((h) => (ytId && h.youtubeId === ytId) || (targetId && h.youtubeId === targetId))
        : null;
      
      // ⭐️ 완주 여부 검사 (히스토리 시청 시간이 전체 길이의 95% 이상이거나 끝부분 3초 이내면 이미 1회 완주된 곡)
      const dur = item.durationSeconds || extraMeta?.durationSeconds || historyItem?.durationSeconds || 0;
      const isCompleted = Boolean(
        dur > 0 &&
        historyItem?.lastTime &&
        (historyItem.lastTime >= Math.max(0, dur - 3) || historyItem.lastTime >= dur * 0.95)
      );

      let resumeTime = 0;
      if (explicitStartAt !== undefined) {
        resumeTime = Math.max(0, explicitStartAt);
      } else if (!isCompleted && historyItem?.lastTime && historyItem.lastTime > 3) {
        resumeTime = historyItem.lastTime;
      } else {
        resumeTime = 0;
      }

      if (isRealLocal || hasPlayableStream) {
        onSelectVideoById(
          item.localId || item.youtubeId || `web-${index}`,
          {
            title: item.title,
            channel: item.channelTitle,
            isLocalMedia: isRealLocal,
            localUri: item.localUri,
            mediaType: extraMeta?.mediaType || item.mediaType || 'video',
            url: item.url,
            thumb: item.thumb,
            duration: item.duration,
            durationSeconds: item.durationSeconds ?? extraMeta?.durationSeconds,
            subtitleUri: extraMeta?.subtitleUri,
            subtitleFormat: extraMeta?.subtitleFormat,
          },
          openPlayer,
          resumeTime,
          true
        );
      } else {
        if (ytId && /^[\w-]{11}$/.test(ytId)) {
          const isShorts = Boolean(
            item.isShorts ||
              extraMeta?.isShorts ||
              (item.url && YouTubeService.isShortsUrl(item.url)) ||
              (item.youtubeId && YouTubeService.isShortsUrl(item.youtubeId))
          );
          onSelectVideoById(
            ytId,
            {
              title: item.title,
              channel: item.channelTitle,
              thumb: item.thumb,
              duration: item.duration,
              durationSeconds: item.durationSeconds ?? extraMeta?.durationSeconds,
              url: item.url,
              isShorts,
            },
            openPlayer,
            resumeTime,
            true
          );
        } else if (item.url) {
          setStatus({
            text: `재생 가능한 스트림을 찾을 수 없습니다: ${item.title || '미디어'}`,
            level: 'warning',
            autoDismissMs: 2200,
          });
        }
      }
    },
    [onStopPlaying, onSelectVideoById, setStatus, watchHistory]
  );

  // ⭐️ 재생 불가 항목 자동 제거 및 다음 곡 자동 이동
  const skipRef = useRef<((targetIndex?: number) => boolean) | null>(null);
  const handleSkipUnplayableQueueItem = useCallback(
    (targetIndex?: number): boolean => {
      const currentQueue = activeQueueRef.current;
      if (!currentQueue || currentQueue.items.length === 0) return false;

      const unplayableIdx = typeof targetIndex === 'number' ? targetIndex : currentQueue.index;
      if (unplayableIdx < 0 || unplayableIdx >= currentQueue.items.length) return false;

      const unplayableItem = currentQueue.items[unplayableIdx];
      const remainingItems = currentQueue.items.filter((_, i) => i !== unplayableIdx);

      if (remainingItems.length === 0) {
        setActiveQueue(null);
        setStatus({
          text: `⚠️ '${unplayableItem.title || '영상'}' 재생 불가로 큐에서 제거됨 (큐 종료)`,
          level: 'warning',
          autoDismissMs: 2500,
        });
        onStopPlaying();
        onResetSentenceRepeatCounter();
        onSeek(0, 0);
        return false;
      }

      let nextIdx = unplayableIdx;
      if (nextIdx >= remainingItems.length) {
        nextIdx = remainingItems.length - 1;
        setActiveQueue({ ...currentQueue, items: remainingItems, index: nextIdx });
        setStatus({
          text: `⚠️ '${unplayableItem.title || '영상'}' 재생 불가로 큐에서 제거되었습니다. 🏁 재생 완료`,
          level: 'info',
          autoDismissMs: 2500,
        });
        onStopPlaying();
        onResetSentenceRepeatCounter();
        onSeek(0, 0);
        return false;
      }

      const updatedQueue: PlayerQueueState = {
        ...currentQueue,
        items: remainingItems,
        index: nextIdx,
      };
      setActiveQueue(updatedQueue);

      setStatus({
        text: '이 영상을 재생할 수 없어 다음 회차로 이동합니다',
        level: 'warning',
        autoDismissMs: 2600,
      });

      const nextItem = remainingItems[nextIdx];
      if (!isPlayableMediaItem(nextItem, exportedFiles)) {
        setTimeout(() => {
          skipRef.current?.(nextIdx);
        }, 120);
        return true;
      }

      queueSelectionRef.current = true;
      setTimeout(() => playItem(nextItem, nextIdx, 0), 100);
      return true;
    },
    [
      setActiveQueue, activeQueueRef, setStatus, onStopPlaying,
      onResetSentenceRepeatCounter, onSeek, exportedFiles, playItem,
    ]
  );
  skipRef.current = handleSkipUnplayableQueueItem;

  // ⭐️ 큐의 다음 곡으로 이동
  const advanceQueueRef = useRef<(() => boolean) | null>(null);
  const advanceQueue = useCallback(() => {
    const currentQueue = activeQueueRef.current;
    if (!currentQueue) return false;
    const nextIndex = currentQueue.index + 1;
    if (nextIndex >= currentQueue.items.length) {
      const completeMsg =
        currentQueue.items.length === 1
          ? '🏁 재생이 완료되었습니다'
          : `🏁 '${currentQueue.name}' 마지막 곡까지 재생 완료`;
      setStatus({ text: completeMsg, level: 'info', autoDismissMs: 2500 });
      onStopPlaying();
      onResetSentenceRepeatCounter();
      onSeek(0, 0);
      return true;
    }

    const next = currentQueue.items[nextIndex];
    if (!isPlayableMediaItem(next, exportedFiles)) {
      return handleSkipUnplayableQueueItem(nextIndex);
    }

    queueSelectionRef.current = true;
    setActiveQueue({ ...currentQueue, index: nextIndex });

    playItem(next, nextIndex, 0);
    return true;
  }, [
    activeQueueRef, setActiveQueue, setStatus, onStopPlaying,
    onResetSentenceRepeatCounter, onSeek, exportedFiles,
    handleSkipUnplayableQueueItem, playItem,
  ]);
  advanceQueueRef.current = advanceQueue;

  // ⭐️ 재생목록 큐에서 특정 항목 수동 삭제
  const handleRemoveQueueItem = useCallback(
    (index: number) => {
      const currentQueue = activeQueueRef.current;
      if (!currentQueue || index < 0 || index >= currentQueue.items.length) return;

      const removedItem = currentQueue.items[index];
      const isCurrentRemoved = index === currentQueue.index;
      const { updatedQueue } = removeQueueItemsAtIndices(currentQueue, [index]);
      setActiveQueue(updatedQueue);

      if (!updatedQueue) {
        onSetPlayerLoopMode('all');
        onSetPlayerRemainingLoops(0);
        setStatus({
          text: `'${removedItem.title}' 삭제됨 (재생 큐가 비워졌습니다)`,
          level: 'info',
          autoDismissMs: 2000,
        });
        if (isCurrentRemoved) {
          onStopPlaying();
          onResetSentenceRepeatCounter();
          onSeek(0, 0);
        }
        return;
      }

      if (isCurrentRemoved) {
        const nextItem = updatedQueue.items[updatedQueue.index];
        if (nextItem) {
          queueSelectionRef.current = true;
          setTimeout(() => playItem(nextItem, updatedQueue.index, 0), 50);
        }
      }

      setStatus({
        text: `🗑️ '${removedItem.title}' 큐에서 삭제됨`,
        level: 'info',
        autoDismissMs: 1800,
      });
    },
    [
      activeQueueRef,
      setActiveQueue,
      setStatus,
      onSetPlayerLoopMode,
      onSetPlayerRemainingLoops,
      onStopPlaying,
      onResetSentenceRepeatCounter,
      onSeek,
      playItem,
    ]
  );

  // ⭐️ 재생목록 큐에서 복수 항목 일괄 선택 삭제
  const handleRemoveQueueItems = useCallback(
    (indices: number[]) => {
      const currentQueue = activeQueueRef.current;
      if (!currentQueue || !indices || indices.length === 0) return;

      const isCurrentRemoved = indices.includes(currentQueue.index);
      const { updatedQueue, removedCount } = removeQueueItemsAtIndices(currentQueue, indices);
      if (removedCount === 0) return;

      setActiveQueue(updatedQueue);

      if (!updatedQueue) {
        onSetPlayerLoopMode('all');
        onSetPlayerRemainingLoops(0);
        setStatus({ text: '🗑️ 선택한 모든 곡이 삭제되어 재생 큐가 비워졌습니다', level: 'info', autoDismissMs: 2000 });
        if (isCurrentRemoved) {
          onStopPlaying();
          onResetSentenceRepeatCounter();
          onSeek(0, 0);
        }
        return;
      }

      if (isCurrentRemoved) {
        const nextItem = updatedQueue.items[updatedQueue.index];
        if (nextItem) {
          queueSelectionRef.current = true;
          setTimeout(() => playItem(nextItem, updatedQueue.index, 0), 50);
        }
      }

      setStatus({ text: `🗑️ 선택한 ${removedCount}곡이 큐에서 삭제됨`, level: 'info', autoDismissMs: 1800 });
    },
    [
      activeQueueRef,
      setActiveQueue,
      setStatus,
      onSetPlayerLoopMode,
      onSetPlayerRemainingLoops,
      onStopPlaying,
      onResetSentenceRepeatCounter,
      onSeek,
      playItem,
    ]
  );

  // ⭐️ 재생목록 큐 내 항목 순서 변경 (위 / 아래)
  const handleMoveQueueItem = useCallback(
    (index: number, direction: -1 | 1) => {
      const currentQueue = activeQueueRef.current;
      if (!currentQueue) return;
      const updatedQueue = moveQueueItemAtIndex(currentQueue, index, direction);
      if (!updatedQueue) return;

      setActiveQueue(updatedQueue);
    },
    [activeQueueRef, setActiveQueue]
  );

  // ⭐️ 재생목록 큐 전체 비우기 (현재 활성화된 웹 또는 로컬 큐만 비움)
  const handleClearQueue = useCallback(() => {
    setActiveQueue(null);
    onSetPlayerLoopMode('all');
    onSetPlayerRemainingLoops(0);
    setStatus({
      text: '🗑️ 재생 큐가 모두 비워졌습니다',
      level: 'info',
      autoDismissMs: 2000,
    });
  }, [setActiveQueue, setStatus, onSetPlayerLoopMode, onSetPlayerRemainingLoops]);

  // ⭐️ 재생목록 연속 재생 시작 (최대 100개 제한 적용)
  const handleStartPlaylistQueue = useCallback(
    (
      name: string,
      items: {
        youtubeId?: string | null;
        localId?: string | null;
        localUri?: string | null;
        streamUrl?: string | null;
        url?: string | null;
        thumb?: string | null;
        title: string;
        channelTitle?: string;
        duration?: string;
        durationSeconds?: number;
        isShorts?: boolean;
        mediaType?: 'video' | 'audio';
        subtitleUri?: string;
        subtitleFormat?: 'srt' | 'smi' | 'lrc';
      }[],
      startIndex: number = 0,
      startAt?: number,
      options?: { openPlayer?: boolean }
    ): boolean => {
      const builtQueue = buildPlaylistQueueState(name, items, startIndex);
      if (!builtQueue) return false;

      const extraMap = new Map<
        string,
        {
          durationSeconds?: number;
          isShorts?: boolean;
          mediaType?: 'video' | 'audio';
          subtitleUri?: string;
          subtitleFormat?: 'srt' | 'smi' | 'lrc';
        }
      >();
      const inputByKey = new Map<string, (typeof items)[number]>();
      for (const raw of items) {
        if (!raw) continue;
        const keys = [raw.localId, raw.youtubeId, raw.streamUrl, raw.localUri, raw.url].filter(
          (k): k is string => Boolean(k)
        );
        for (const key of keys) {
          inputByKey.set(key, raw);
          extraMap.set(key, {
            durationSeconds: raw.durationSeconds,
            isShorts: raw.isShorts,
            mediaType: raw.mediaType,
            subtitleUri: raw.subtitleUri,
            subtitleFormat: raw.subtitleFormat,
          });
        }
      }
      queueItemExtraMetaRef.current = extraMap;

      const enrichedItems = builtQueue.items.map((qi) => {
        const matched =
          (qi.localId && inputByKey.get(qi.localId)) ||
          (qi.youtubeId && inputByKey.get(qi.youtubeId)) ||
          (qi.localUri && inputByKey.get(qi.localUri)) ||
          (qi.url && inputByKey.get(qi.url));
        if (!matched) return qi;
        return {
          ...qi,
          durationSeconds: matched.durationSeconds ?? qi.durationSeconds,
          isShorts: matched.isShorts ?? qi.isShorts,
          mediaType: matched.mediaType ?? qi.mediaType,
        };
      });
      const newQueue: PlayerQueueState = {
        ...builtQueue,
        items: enrichedItems,
      };

      onStopPlaying();
      const resolvedStart = newQueue.index;
      const openPlayer = options?.openPlayer ?? true;
      queueSelectionRef.current = true;
      setActiveQueue(newQueue);
      onSetPlayerLoopMode('all');
      onSetPlayerRemainingLoops(0);

      const first = newQueue.items[resolvedStart];
      if (!isPlayableMediaItem(first, exportedFiles)) {
        setTimeout(() => handleSkipUnplayableQueueItem(resolvedStart), 100);
        return true;
      }

      if (newQueue.items.length > 1) {
        setStatus({
          text: `▶️ '${name}' 연속 재생 시작 (${resolvedStart + 1}/${newQueue.items.length})`,
          level: 'info',
          autoDismissMs: 2500,
        });
      }

      playItem(first, resolvedStart, startAt, openPlayer);
      return true;
    },
    [
      onStopPlaying, setActiveQueue, onSetPlayerLoopMode, onSetPlayerRemainingLoops,
      exportedFiles, handleSkipUnplayableQueueItem, setStatus, playItem,
    ]
  );

  // ⭐️ 재생목록 큐의 특정 항목으로 점프
  const handleJumpToQueueItem = useCallback(
    (index: number) => {
      const currentQueue = activeQueueRef.current;
      if (!currentQueue || index < 0 || index >= currentQueue.items.length) return;
      const item = currentQueue.items[index];

      if (!isPlayableMediaItem(item, exportedFiles)) {
        handleSkipUnplayableQueueItem(index);
        return;
      }

      queueSelectionRef.current = true;
      setActiveQueue({ ...currentQueue, index });

      playItem(item, index, 0);
    },
    [activeQueueRef, setActiveQueue, exportedFiles, handleSkipUnplayableQueueItem, playItem]
  );

  // ⭐️ 재생 대기열 비우기 / 종료
  const handleExitQueue = useCallback(() => {
    setActiveQueue(null);
    onSetPlayerLoopMode('all');
    onSetPlayerRemainingLoops(0);
    setStatus({ text: '대기열이 비워졌습니다', level: 'info', autoDismissMs: 1800 });
  }, [setActiveQueue, setStatus, onSetPlayerLoopMode, onSetPlayerRemainingLoops]);

  return {
    activeQueue, localQueue, webQueue, setActiveQueue, activeQueueRef, webQueueRef,
    localQueueRef, setWebQueueAndActivate, setLocalQueueAndActivate, queueSelectionRef,
    advanceQueue, handleStartPlaylistQueue, handleJumpToQueueItem, handleRemoveQueueItem,
    handleRemoveQueueItems, handleMoveQueueItem, handleClearQueue, handleSkipUnplayableQueueItem,
    handleExitQueue,
  };
}
