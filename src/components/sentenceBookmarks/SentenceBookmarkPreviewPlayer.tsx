import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { View, StyleSheet } from 'react-native';
import { SentenceBookmark, WebLinkItem, AppSettings } from '../../types';
import { HybridYouTubePlayer } from '../HybridYouTubePlayer';
import { resolveBookmarkPlaybackSource } from './sentenceBookmarkHelpers';
import type { PlaylistRepeatCount } from './BookmarkPlaylistSetupModal';

export interface BookmarkInlinePlaybackStatus {
  bookmarkId: string;
  progressRatio: number;
  currentRepeat: number;
  totalRepeats: PlaylistRepeatCount;
  shadowCountdownSec: number;
}

// ⭐️ 리스트 전체 리렌더 없이 활성 행 1개만 진행률/대기시간을 갱신하기 위한 경량 Pub-Sub
type InlineStatusListener = (status: BookmarkInlinePlaybackStatus | null) => void;
const inlineStatusListeners = new Set<InlineStatusListener>();
let latestInlineStatus: BookmarkInlinePlaybackStatus | null = null;

function emitInlineBookmarkStatus(status: BookmarkInlinePlaybackStatus | null): void {
  latestInlineStatus = status;
  inlineStatusListeners.forEach((fn) => fn(status));
}

export function useInlineBookmarkStatus(
  bookmarkId: string,
  isActive: boolean
): BookmarkInlinePlaybackStatus | null {
  const [status, setStatus] = useState<BookmarkInlinePlaybackStatus | null>(() =>
    isActive && latestInlineStatus?.bookmarkId === bookmarkId ? latestInlineStatus : null
  );

  useEffect(() => {
    if (!isActive) return;
    const listener: InlineStatusListener = (next) => {
      if (next && next.bookmarkId === bookmarkId) {
        setStatus(next);
      } else {
        setStatus(null);
      }
    };
    inlineStatusListeners.add(listener);
    return () => {
      inlineStatusListeners.delete(listener);
    };
  }, [bookmarkId, isActive]);

  return isActive ? status : null;
}

export interface SentenceBookmarkPreviewPlayerProps {
  queue: SentenceBookmark[];
  activeIndex: number;
  initialRepeatCount?: PlaylistRepeatCount;
  initialPauseSeconds?: number;
  speed?: number;
  sessionNonce?: number;
  isPlaying: boolean;
  isActiveScreen: boolean;
  webLinks?: WebLinkItem[];
  settings?: AppSettings;
  onChangeIndex: (nextIndex: number) => void;
  onTogglePlaying: (playing: boolean) => void;
  onOpenInBrowser?: (url: string) => void;
}

/**
 * Headless audio playback engine for inline sentence bookmark playback & playlists.
 * Renders no visible UI; row thumbnails and list items display play/pause & progress directly.
 */
export const SentenceBookmarkPreviewPlayer: React.FC<SentenceBookmarkPreviewPlayerProps> = React.memo(({
  queue,
  activeIndex,
  initialRepeatCount = 3,
  initialPauseSeconds = 1,
  speed = 1.0,
  sessionNonce = 0,
  isPlaying,
  isActiveScreen,
  webLinks = [],
  settings,
  onChangeIndex,
  onTogglePlaying,
  onOpenInBrowser,
}) => {
  const activeBm = queue[activeIndex] || null;
  const repeatCount = initialRepeatCount;
  const shadowGapSec = initialPauseSeconds;

  const [isShadowPaused, setIsShadowPaused] = useState<boolean>(false);
  const [seekTrigger, setSeekTrigger] = useState<{ time: number; nonce: number } | null>(null);

  const repeatRemainingRef = useRef<number>(0);
  const currentRepeatNumRef = useRef<number>(1);
  const lastSeekGuardUntilRef = useRef<number>(0);
  const hasReachedSegmentRef = useRef<boolean>(false);
  const shadowTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shadowIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isAdvancingRef = useRef<boolean>(false);
  const isShadowPausedRef = useRef<boolean>(false);

  const clearShadowTimers = useCallback(() => {
    if (shadowTimeoutRef.current) {
      clearTimeout(shadowTimeoutRef.current);
      shadowTimeoutRef.current = null;
    }
    if (shadowIntervalRef.current) {
      clearInterval(shadowIntervalRef.current);
      shadowIntervalRef.current = null;
    }
    isShadowPausedRef.current = false;
  }, []);

  const publishStatus = useCallback(
    (bm: SentenceBookmark | null, curTime: number, countdownSec: number) => {
      if (!bm) {
        emitInlineBookmarkStatus(null);
        return;
      }
      const startSec = Math.max(0, bm.start || 0);
      const endSec = Math.max(bm.end || 0, startSec + 0.6);
      const segSpan = Math.max(0.5, endSec - startSec);
      const progressRatio = Math.max(0, Math.min(1, (curTime - startSec) / segSpan));

      emitInlineBookmarkStatus({
        bookmarkId: bm.id,
        progressRatio,
        currentRepeat: currentRepeatNumRef.current,
        totalRepeats: repeatCount,
        shadowCountdownSec: countdownSec,
      });
    },
    [repeatCount]
  );

  // Sync item switch cleanly without synchronous setState cascades
  const activeItemKey = activeBm ? `${activeBm.id}:${activeIndex}:${repeatCount}:${sessionNonce}` : '';
  const [prevActiveItemKey, setPrevActiveItemKey] = useState<string>(activeItemKey);
  if (activeItemKey !== prevActiveItemKey) {
    setPrevActiveItemKey(activeItemKey);
    if (isShadowPaused) {
      setIsShadowPaused(false);
    }
    if (activeBm) {
      const start = Math.max(0, activeBm.start || 0);
      setSeekTrigger((prev) => ({ time: start, nonce: (prev?.nonce ?? 0) + 1 }));
    }
  }

  useEffect(() => {
    clearShadowTimers();
    isAdvancingRef.current = false;

    if (!activeBm) {
      emitInlineBookmarkStatus(null);
      return;
    }

    const start = Math.max(0, activeBm.start || 0);
    currentRepeatNumRef.current = 1;
    hasReachedSegmentRef.current = false;
    lastSeekGuardUntilRef.current = Date.now() + 550;
    repeatRemainingRef.current = repeatCount === Infinity ? Infinity : Math.max(0, repeatCount - 1);
    publishStatus(activeBm, start, 0);
  }, [activeBm, activeIndex, repeatCount, sessionNonce, clearShadowTimers, publishStatus]);

  useEffect(() => {
    if (!isActiveScreen) {
      clearShadowTimers();
      if (isPlaying) {
        onTogglePlaying(false);
      }
    }
  }, [isActiveScreen, isPlaying, onTogglePlaying, clearShadowTimers]);

  useEffect(() => {
    return () => {
      clearShadowTimers();
      emitInlineBookmarkStatus(null);
    };
  }, [clearShadowTimers]);

  const resolvedSource = useMemo(() => {
    if (!activeBm) return null;
    return resolveBookmarkPlaybackSource(activeBm, webLinks);
  }, [activeBm, webLinks]);

  useEffect(() => {
    if (!activeBm || !resolvedSource || !isPlaying) return;
    if (!resolvedSource.isPlayableInline) {
      onTogglePlaying(false);
      if (resolvedSource.pageUrl && onOpenInBrowser) {
        onOpenInBrowser(resolvedSource.pageUrl);
      }
    }
  }, [activeBm, resolvedSource, isPlaying, onTogglePlaying, onOpenInBrowser]);

  const triggerSeekToStart = useCallback(
    (startSec: number) => {
      const safeStart = Math.max(0, startSec);
      hasReachedSegmentRef.current = false;
      lastSeekGuardUntilRef.current = Date.now() + 550;
      setSeekTrigger((prev) => ({ time: safeStart, nonce: (prev?.nonce ?? 0) + 1 }));
      if (activeBm) {
        publishStatus(activeBm, safeStart, 0);
      }
    },
    [activeBm, publishStatus]
  );

  const handleAdvanceNext = useCallback(() => {
    if (!activeBm) return;
    if (activeIndex < queue.length - 1) {
      onChangeIndex(activeIndex + 1);
      onTogglePlaying(true);
    } else {
      onTogglePlaying(false);
      triggerSeekToStart(activeBm.start || 0);
    }
  }, [activeBm, activeIndex, queue.length, onChangeIndex, onTogglePlaying, triggerSeekToStart]);

  const handleSegmentCompleted = useCallback(() => {
    if (!activeBm || isAdvancingRef.current) return;
    isAdvancingRef.current = true;

    const hasMoreRepeats =
      repeatRemainingRef.current === Infinity || repeatRemainingRef.current > 0;
    const hasNextItem = activeIndex < queue.length - 1;

    const executeAfterPause = () => {
      if (hasMoreRepeats) {
        if (Number.isFinite(repeatRemainingRef.current)) {
          repeatRemainingRef.current -= 1;
        }
        currentRepeatNumRef.current += 1;
        triggerSeekToStart(activeBm.start || 0);
        setIsShadowPaused(false);
        onTogglePlaying(true);
        setTimeout(() => {
          isAdvancingRef.current = false;
        }, 250);
        return;
      }

      setIsShadowPaused(false);
      handleAdvanceNext();
      setTimeout(() => {
        isAdvancingRef.current = false;
      }, 250);
    };

    if ((hasMoreRepeats || hasNextItem) && shadowGapSec > 0) {
      isShadowPausedRef.current = true;
      setIsShadowPaused(true);
      publishStatus(activeBm, activeBm.end || activeBm.start || 0, shadowGapSec);

      const startedAt = Date.now();
      const totalMs = shadowGapSec * 1000;
      shadowIntervalRef.current = setInterval(() => {
        const left = Math.max(0, (totalMs - (Date.now() - startedAt)) / 1000);
        publishStatus(activeBm, activeBm.end || activeBm.start || 0, Number(left.toFixed(1)));
      }, 150);
      shadowTimeoutRef.current = setTimeout(() => {
        clearShadowTimers();
        executeAfterPause();
      }, totalMs);
      return;
    }

    executeAfterPause();
  }, [
    activeBm,
    activeIndex,
    queue.length,
    shadowGapSec,
    triggerSeekToStart,
    onTogglePlaying,
    clearShadowTimers,
    handleAdvanceNext,
    publishStatus,
  ]);

  const handleTimeUpdate = useCallback(
    (t: number) => {
      if (!activeBm || !isPlaying || isShadowPausedRef.current) return;
      publishStatus(activeBm, t, 0);

      const start = Math.max(0, activeBm.start || 0);
      const end = Math.max(activeBm.end || 0, start + 0.6);

      if (t >= start - 1.0 && t < end - 0.12) {
        hasReachedSegmentRef.current = true;
      }

      const now = Date.now();
      if (now < lastSeekGuardUntilRef.current) return;

      const reachedNormally = hasReachedSegmentRef.current && t >= end - 0.08;
      const reachedFallback = now > lastSeekGuardUntilRef.current + 1200 && t >= end - 0.05;
      if (reachedNormally || reachedFallback) {
        handleSegmentCompleted();
      }
    },
    [activeBm, isPlaying, publishStatus, handleSegmentCompleted]
  );

  const handleStateChange = useCallback(
    (state: string) => {
      if (state === 'ended' && isPlaying && !isShadowPausedRef.current) {
        handleSegmentCompleted();
      }
    },
    [isPlaying, handleSegmentCompleted]
  );

  const handleTogglePlay = useCallback(() => {
    onTogglePlaying(!isPlaying);
  }, [isPlaying, onTogglePlaying]);

  if (!activeBm || !resolvedSource || !resolvedSource.isPlayableInline) return null;

  const startSec = Math.max(0, activeBm.start || 0);
  const effectiveSeekTime = seekTrigger
    ? seekTrigger.time + (seekTrigger.nonce % 2 === 1 ? 0.0005 : 0)
    : null;

  return (
    <View style={styles.headlessAudioEngine} pointerEvents="none">
      <HybridYouTubePlayer
        videoId={resolvedSource.videoId}
        streamUrl={resolvedSource.streamUrl}
        pageUrl={resolvedSource.pageUrl}
        poster={resolvedSource.thumb}
        isPlaying={isActiveScreen && isPlaying && !isShadowPaused}
        speed={speed}
        seekTime={effectiveSeekTime}
        initialTime={startSec}
        volume={1.0}
        squareCrop={false}
        backgroundAudio={false}
        forceOriginalAudio={settings?.forceOriginalAudio ?? true}
        preferredAudioLanguage={settings?.preferredAudioLanguage ?? 'original'}
        audioLanguageOrder={settings?.audioLanguageOrder}
        onTimeUpdate={handleTimeUpdate}
        onStateChange={handleStateChange}
        onTogglePlay={handleTogglePlay}
        style={styles.headlessAudioEngine}
      />
    </View>
  );
});

SentenceBookmarkPreviewPlayer.displayName = 'SentenceBookmarkPreviewPlayer';

const styles = StyleSheet.create({
  headlessAudioEngine: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
    left: -9999,
    top: -9999,
  },
});
