import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { useAudioPlayer } from 'expo-audio';
import {
  addSavedAbLoop,
  clearAbLoop,
  getSavedAbLoops,
  removeSavedAbLoop,
  saveAbLoop,
} from '../../db/storage';
import type { AbLoop, PodcastEpisode, SavedAbLoop } from '../../types/podcast';
import { AB_SEEK_DEBOUNCE_MS } from './types';

interface UsePlayerAbLoopArgs {
  player: ReturnType<typeof useAudioPlayer>;
  currentTimeSec: number;
  currentEpisode: PodcastEpisode | null;
  emitSeekSnap: (sec: number) => void;
  onDisableSegmentRepeat: () => void;
}

export function usePlayerAbLoop({
  player,
  currentTimeSec,
  currentEpisode,
  emitSeekSnap,
  onDisableSegmentRepeat,
}: UsePlayerAbLoopArgs) {
  const [abLoop, setAbLoop] = useState<AbLoop | null>(null);
  const [savedLoopsVersion, setSavedLoopsVersion] = useState(0);
  const lastAbSeekAtRef = useRef(0);
  const isAbSeekingRef = useRef(false);
  const currentTimeRef = useRef(0);
  const abLoopRef = useRef<AbLoop | null>(abLoop);
  useLayoutEffect(() => {
    currentTimeRef.current = currentTimeSec;
    abLoopRef.current = abLoop;
  });

  const savedAbLoops = useMemo<SavedAbLoop[]>(() => {
    void savedLoopsVersion;
    if (!currentEpisode?.id) return [];
    return getSavedAbLoops(currentEpisode.id);
  }, [currentEpisode?.id, savedLoopsVersion]);

  const clearAbLoopForSegmentRepeat = useCallback(() => {
    if (currentEpisode) {
      clearAbLoop(currentEpisode.id);
    }
    setAbLoop(null);
  }, [currentEpisode]);

  const clearCurrentAbLoop = useCallback(() => {
    if (currentEpisode) {
      clearAbLoop(currentEpisode.id);
    }
    setAbLoop(null);
  }, [currentEpisode]);

  const saveCurrentAbLoop = useCallback(() => {
    const activeLoop = abLoopRef.current;
    if (!currentEpisode || !activeLoop?.active || activeLoop.endSec <= activeLoop.startSec) {
      return;
    }
    addSavedAbLoop(currentEpisode.id, activeLoop.startSec, activeLoop.endSec);
    setSavedLoopsVersion((v) => v + 1);
  }, [currentEpisode]);

  const activateSavedAbLoop = useCallback(
    (loop: SavedAbLoop) => {
      if (!currentEpisode) return;
      const cur = abLoopRef.current;
      const isSameActive =
        Boolean(cur?.active) &&
        Math.abs((cur?.startSec ?? 0) - loop.startSec) < 0.2 &&
        Math.abs((cur?.endSec ?? 0) - loop.endSec) < 0.2;
      if (isSameActive) {
        clearAbLoop(currentEpisode.id);
        setAbLoop(null);
        return;
      }
      onDisableSegmentRepeat();
      saveAbLoop(currentEpisode.id, loop.startSec, loop.endSec);
      setAbLoop({ startSec: loop.startSec, endSec: loop.endSec, active: true });
      emitSeekSnap(loop.startSec);
      void player.seekTo(loop.startSec, 0, 0).catch(() => {});
    },
    [currentEpisode, emitSeekSnap, onDisableSegmentRepeat, player]
  );

  const deleteSavedAbLoop = useCallback((id: string) => {
    removeSavedAbLoop(id);
    setSavedLoopsVersion((v) => v + 1);
  }, []);

  const toggleAbLoopPoint = useCallback(() => {
    onDisableSegmentRepeat();
    const nowTime = currentTimeRef.current;
    const prev = abLoopRef.current;

    if (!prev) {
      setAbLoop({
        startSec: nowTime,
        endSec: nowTime,
        active: false,
      });
      return;
    }

    if (!prev.active) {
      const a = prev.startSec;
      const b = nowTime;
      const nextLoop =
        b > a + 0.2
          ? { startSec: a, endSec: b, active: true }
          : b < a - 0.2
            ? { startSec: b, endSec: a, active: true }
            : { startSec: a, endSec: a + 1, active: true };
      if (currentEpisode) {
        saveAbLoop(currentEpisode.id, nextLoop.startSec, nextLoop.endSec);
        addSavedAbLoop(currentEpisode.id, nextLoop.startSec, nextLoop.endSec);
        setSavedLoopsVersion((v) => v + 1);
      }
      setAbLoop(nextLoop);
      return;
    }

    if (currentEpisode) {
      clearAbLoop(currentEpisode.id);
    }
    setAbLoop(null);
  }, [currentEpisode, onDisableSegmentRepeat]);

  // Enforce active A-B loop
  useEffect(() => {
    if (!abLoop?.active || abLoop.endSec <= abLoop.startSec) {
      isAbSeekingRef.current = false;
      return;
    }
    if (isAbSeekingRef.current && currentTimeSec <= abLoop.startSec + 0.6) {
      isAbSeekingRef.current = false;
    }
    const now = Date.now();
    if (
      !isAbSeekingRef.current &&
      currentTimeSec >= abLoop.endSec &&
      now - lastAbSeekAtRef.current > AB_SEEK_DEBOUNCE_MS
    ) {
      isAbSeekingRef.current = true;
      lastAbSeekAtRef.current = now;
      emitSeekSnap(abLoop.startSec);
      void player.seekTo(abLoop.startSec, 0, 0).finally(() => {
        setTimeout(() => {
          isAbSeekingRef.current = false;
        }, 300);
      });
    }
  }, [abLoop, player, currentTimeSec, emitSeekSnap]);

  return {
    abLoop,
    savedAbLoops,
    setAbLoop,
    clearAbLoopForSegmentRepeat,
    clearCurrentAbLoop,
    saveCurrentAbLoop,
    activateSavedAbLoop,
    deleteSavedAbLoop,
    toggleAbLoopPoint,
  };
}
