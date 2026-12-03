import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  type AudioLockScreenOptions,
  useAudioPlayer,
  useAudioPlayerStatus,
} from 'expo-audio';
import { useVadStudyController } from '../../hooks/useVadStudyController';
import { findSegmentIndexAtTime } from '../../hooks/vadStudy/segmentMath';
import {
  PLAYER_RATES,
  STUDY_PLAYER_RATES,
} from '../../components/player/playerUtils';
import { ensurePlayerSetup, isPlayerSetupCompleted } from '../../services/playerService';
import type { AbLoop, PodcastChannel } from '../../types/podcast';
import { usePro } from '../ProContext';
import {
  PlayerBufferingContext,
  PlayerCoarsePositionContext,
  PlayerContext,
  PlayerPositionContext,
  PlayerUIContext,
  SeekSnapContext,
} from './contexts';
import type { PlayerContextValue, SeekSnap } from './types';
import { usePlayerAbLoop } from './usePlayerAbLoop';
import { usePlayerQueue } from './usePlayerQueue';
import { usePlayerSettings } from './usePlayerSettings';
import { usePlayerSleepTimer } from './usePlayerSleepTimer';

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const { isPro, vadSensitivity, vadTargetInterval, vadRepeatPause } = usePro();
  const player = useAudioPlayer(null, {
    updateInterval: 100,
    keepAudioSessionActive: true,
    preferredForwardBufferDuration: 60,
  });
  const status = useAudioPlayerStatus(player);

  const userWantsPlayingRef = useRef(false);
  const [wantsPlaying, setWantsPlaying] = useState(false);
  const lastActivePosRef = useRef(0);
  const recoveryAttemptsRef = useRef(0);
  const recoveryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stallWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevStatusPlayingRef = useRef(false);

  const handlePlaybackIntentChange = useCallback((nextWantsPlaying: boolean) => {
    userWantsPlayingRef.current = nextWantsPlaying;
    setWantsPlaying(nextWantsPlaying);
    if (nextWantsPlaying) {
      recoveryAttemptsRef.current = 0;
    } else {
      if (recoveryTimerRef.current) {
        clearTimeout(recoveryTimerRef.current);
        recoveryTimerRef.current = null;
      }
      if (stallWatchdogRef.current) {
        clearTimeout(stallWatchdogRef.current);
        stallWatchdogRef.current = null;
      }
    }
  }, []);

  const seekSnapSeqRef = useRef(0);
  const [seekSnap, setSeekSnap] = useState<SeekSnap | null>(null);

  const emitSeekSnap = useCallback((sec: number) => {
    seekSnapSeqRef.current += 1;
    setSeekSnap({ time: Math.max(0, sec), seq: seekSnapSeqRef.current });
  }, []);

  const seekExact = useCallback(
    async (sec: number) => {
      await player.seekTo(Math.max(0, sec), 0, 0);
    },
    [player]
  );

  const lastPausedAtRef = useRef<number>(0);

  useEffect(() => {
    if (!status.playing && player.currentTime > 0) {
      if (lastPausedAtRef.current === 0) {
        lastPausedAtRef.current = Date.now();
      }
    } else if (status.playing) {
      lastPausedAtRef.current = 0;
    }
  }, [status.playing, player]);

  const pausePlayback = useCallback(() => {
    handlePlaybackIntentChange(false);
    lastPausedAtRef.current = Date.now();
    player.pause();
  }, [player, handlePlaybackIntentChange]);

  const resumePlayback = useCallback(async () => {
    if (!isPlayerSetupCompleted()) {
      await ensurePlayerSetup();
    }
    if (lastPausedAtRef.current > 0 && player.currentTime > 3) {
      const elapsed = Date.now() - lastPausedAtRef.current;
      if (elapsed > 5000) {
        const rewind = elapsed >= 300_000 ? 5 : 2;
        const target = Math.max(0, player.currentTime - rewind);
        emitSeekSnap(target);
        void player.seekTo(target, 0, 0).catch(() => {});
      }
    }
    lastPausedAtRef.current = 0;
    handlePlaybackIntentChange(true);
    player.play();
  }, [player, emitSeekSnap, handlePlaybackIntentChange]);

  const getLivePositionSec = useCallback(() => player.currentTime, [player]);

  const currentChannelRef = useRef<PodcastChannel | null>(null);
  const vadCancelRepeatPauseRef = useRef<() => void>(() => {});
  const vadSyncSeekRef = useRef<(sec: number) => void>(() => {});
  const studyModeActiveRef = useRef(false);
  const vadRef = useRef<ReturnType<typeof useVadStudyController>>({} as any);
  const lockScreenOptionsRef = useRef<AudioLockScreenOptions>({
    showSeekBackward: true,
    showSeekForward: true,
    delegateRemoteToJs: true,
  });

  const settings = usePlayerSettings({
    player,
    currentChannelRef,
  });

  const playbackRepeatModeRef = useRef(settings.playbackRepeatMode);
  useLayoutEffect(() => {
    playbackRepeatModeRef.current = settings.playbackRepeatMode;
  });

  const syncVadSeekProxy = useCallback((sec: number) => {
    vadSyncSeekRef.current(sec);
  }, []);

  const sleepTimer = usePlayerSleepTimer({ player });

  const [isPlayerExpanded, setPlayerExpanded] = useState(false);
  const setAbLoopRef = useRef<React.Dispatch<React.SetStateAction<AbLoop | null>>>(() => {});

  const setAbLoopProxy = useCallback((val: React.SetStateAction<AbLoop | null>) => {
    setAbLoopRef.current(val);
  }, []);

  const disableSegmentRepeatProxy = useCallback(() => {
    vadRef.current.disableSegmentRepeat();
  }, []);

  const queue = usePlayerQueue({
    player,
    status,
    durationSec: status.duration > 0 ? status.duration : 0,
    globalRateRef: settings.globalRateRef,
    setRate: settings.setRate,
    vadCancelRepeatPauseRef,
    setAbLoop: setAbLoopProxy,
    currentChannelRef,
    lockScreenOptionsRef,
    playbackRepeatModeRef,
    studyModeActiveRef,
    onSeekSnap: emitSeekSnap,
    onSyncVadSeek: syncVadSeekProxy,
    onPlaybackIntentChange: handlePlaybackIntentChange,
  });

  const abLoopHook = usePlayerAbLoop({
    player,
    currentTimeSec: status.currentTime,
    currentEpisode: queue.currentEpisode,
    emitSeekSnap,
    onDisableSegmentRepeat: disableSegmentRepeatProxy,
  });
  useLayoutEffect(() => {
    setAbLoopRef.current = abLoopHook.setAbLoop;
  });

  const loadedAudioDurationSec = status.duration > 0 ? status.duration : 0;
  const durationSec =
    loadedAudioDurationSec > 0
      ? loadedAudioDurationSec
      : (queue.currentEpisode?.durationSec ?? 0);

  const coarsePosRef = useRef(0);
  const coarsePositionSec = Math.floor(status.currentTime);
  useLayoutEffect(() => {
    coarsePosRef.current = coarsePositionSec;
  });

  useEffect(() => {
    void ensurePlayerSetup();
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void ensurePlayerSetup(true);
      }
    });
    return () => {
      sub.remove();
      if (recoveryTimerRef.current) clearTimeout(recoveryTimerRef.current);
      if (stallWatchdogRef.current) clearTimeout(stallWatchdogRef.current);
    };
  }, []);

  // Track active position and auto-recover from stream errors, media daemon resets, or stalls
  const currentEpisodeRef = useRef(queue.currentEpisode);
  const currentChannelStateRef = useRef(queue.currentChannel);
  const loadTrackRef = useRef(queue.loadTrack);
  useLayoutEffect(() => {
    currentEpisodeRef.current = queue.currentEpisode;
    currentChannelStateRef.current = queue.currentChannel;
    loadTrackRef.current = queue.loadTrack;
  });

  useEffect(() => {
    if (status.currentTime > 0) {
      lastActivePosRef.current = status.currentTime;
    }

    const wasPlaying = prevStatusPlayingRef.current;
    prevStatusPlayingRef.current = status.playing;

    if (status.playing && !status.isBuffering && !status.error) {
      userWantsPlayingRef.current = true;
      recoveryAttemptsRef.current = 0;
      if (recoveryTimerRef.current) {
        clearTimeout(recoveryTimerRef.current);
        recoveryTimerRef.current = null;
      }
      if (stallWatchdogRef.current) {
        clearTimeout(stallWatchdogRef.current);
        stallWatchdogRef.current = null;
      }
      return;
    }

    // Clean pause initiated via Lock Screen, headphones, sleep timer, or OS interruption
    if (
      wasPlaying &&
      !status.playing &&
      !status.isBuffering &&
      !status.didJustFinish &&
      !status.error &&
      !status.mediaServicesDidReset &&
      status.playbackState !== 'buffering' &&
      status.timeControlStatus === 'paused' &&
      !vadRef.current.isRepeatPauseWaiting
    ) {
      handlePlaybackIntentChange(false);
      return;
    }

    if (!userWantsPlayingRef.current || !currentEpisodeRef.current) {
      return;
    }

    if (status.mediaServicesDidReset || status.error) {
      if (recoveryTimerRef.current || recoveryAttemptsRef.current >= 3) return;
      const attempt = recoveryAttemptsRef.current + 1;
      recoveryAttemptsRef.current = attempt;
      const delayMs = attempt * 2000;
      recoveryTimerRef.current = setTimeout(() => {
        recoveryTimerRef.current = null;
        const ep = currentEpisodeRef.current;
        if (!userWantsPlayingRef.current || !ep) return;
        const resumeAt = Math.max(player.currentTime || 0, lastActivePosRef.current);
        void ensurePlayerSetup(true).then(() =>
          loadTrackRef.current(ep, resumeAt, true, currentChannelStateRef.current)
        );
      }, delayMs);
      return;
    }

    const isStalledWaiting =
      !status.playing &&
      !status.didJustFinish &&
      (status.isBuffering ||
        status.playbackState === 'buffering' ||
        status.timeControlStatus === 'waitingToPlayAtSpecifiedRate');

    if (isStalledWaiting && !vadRef.current.isRepeatPauseWaiting) {
      if (!stallWatchdogRef.current && recoveryAttemptsRef.current < 3) {
        const stalledAtPos = status.currentTime;
        const scheduleStallCheck = () => {
          stallWatchdogRef.current = setTimeout(() => {
            stallWatchdogRef.current = null;
            const ep = currentEpisodeRef.current;
            if (!userWantsPlayingRef.current || !ep || vadRef.current.isRepeatPauseWaiting) {
              return;
            }
            if (Math.abs((player.currentTime || 0) - stalledAtPos) > 0.5) {
              return;
            }
            recoveryAttemptsRef.current += 1;
            const resumeAt = Math.max(player.currentTime || 0, lastActivePosRef.current);
            void ensurePlayerSetup(true).then(() => {
              if (recoveryAttemptsRef.current <= 1) {
                player.play();
                if (recoveryAttemptsRef.current < 3 && !stallWatchdogRef.current) {
                  scheduleStallCheck();
                }
              } else {
                void loadTrackRef.current(ep, resumeAt, true, currentChannelStateRef.current);
              }
            });
          }, 12_000);
        };
        scheduleStallCheck();
      }
    } else if (stallWatchdogRef.current) {
      clearTimeout(stallWatchdogRef.current);
      stallWatchdogRef.current = null;
    }
  }, [
    status.playing,
    status.isBuffering,
    status.didJustFinish,
    status.playbackState,
    status.error,
    status.mediaServicesDidReset,
    status.timeControlStatus,
    status.currentTime,
    player,
    handlePlaybackIntentChange,
  ]);

  const vad = useVadStudyController({
    currentEpisode: queue.currentEpisode,
    currentChannel: queue.currentChannel,
    durationSec,
    currentTimeSec: status.currentTime,
    isPlaying: status.playing,
    isBuffering: status.isBuffering,
    playbackRate: settings.rate,
    isPro,
    vadSensitivity,
    vadTargetInterval,
    vadRepeatPause,
    getLivePositionSec,
    seekExact,
    onSeekSnap: emitSeekSnap,
    pausePlayback,
    resumePlayback,
    onClearAbLoopForSegmentRepeat: abLoopHook.clearAbLoopForSegmentRepeat,
  });

  useLayoutEffect(() => {
    vadRef.current = vad;
    studyModeActiveRef.current = vad.studyModeActive;
    vadCancelRepeatPauseRef.current = vad.cancelRepeatPause ?? (() => {});
    vadSyncSeekRef.current = vad.syncLockAfterExternalSeek ?? (() => {});
  });

  // 모드별 허용 배속 정리: 집중모드(0.7x/1x), 일반모드(1x/1.5x) 외의 배속이 남아있으면 1x로 정리
  const setPlaybackRateRef = useRef(settings.setPlaybackRate);
  useLayoutEffect(() => {
    setPlaybackRateRef.current = settings.setPlaybackRate;
  });
  useEffect(() => {
    const current = settings.globalRateRef.current;
    const allowedRates = vad.studyModeActive ? STUDY_PLAYER_RATES : PLAYER_RATES;
    const isAllowed = allowedRates.some((r) => Math.abs(current - r) < 0.05);
    if (!isAllowed) {
      void setPlaybackRateRef.current(1.0);
    }
  }, [vad.studyModeActive, queue.currentEpisode?.id, settings.globalRateRef]);

  const togglePlayPause = useCallback(async () => {
    vadRef.current.cancelRepeatPause?.();
    if (!isPlayerSetupCompleted()) {
      await ensurePlayerSetup();
    }
    if (status.playing || userWantsPlayingRef.current) {
      handlePlaybackIntentChange(false);
      lastPausedAtRef.current = Date.now();
      player.pause();
    } else {
      if (lastPausedAtRef.current > 0 && player.currentTime > 3) {
        const elapsed = Date.now() - lastPausedAtRef.current;
        if (elapsed > 5000) {
          const rewind = elapsed >= 300_000 ? 5 : 2;
          const target = Math.max(0, player.currentTime - rewind);
          emitSeekSnap(target);
          void player.seekTo(target, 0, 0).catch(() => {});
        }
      }
      lastPausedAtRef.current = 0;
      handlePlaybackIntentChange(true);
      player.play();
    }
  }, [player, status.playing, emitSeekSnap, handlePlaybackIntentChange]);

  const { setAbLoop } = abLoopHook;
  const { setCurrentEpisode } = queue;
  const dismissPlayer = useCallback(() => {
    vadRef.current.cancelRepeatPause?.();
    handlePlaybackIntentChange(false);
    player.pause();
    player.clearLockScreenControls();
    setAbLoop(null);
    setCurrentEpisode(null);
  }, [player, setAbLoop, setCurrentEpisode, handlePlaybackIntentChange]);

  const quickLoop = useCallback(
    async (seconds?: number) => {
      const step = seconds ?? settings.quickLoopSec;
      const target = Math.max(0, player.currentTime - step);
      emitSeekSnap(target);
      await player.seekTo(target, 0, 0);
    },
    [player, settings.quickLoopSec, emitSeekSnap]
  );

  const skipForward = useCallback(
    async (seconds?: number) => {
      const step = seconds ?? settings.skipForwardSec;
      const target =
        durationSec > 0
          ? Math.min(durationSec, player.currentTime + step)
          : player.currentTime + step;
      emitSeekSnap(target);
      await player.seekTo(target, 0, 0);
    },
    [durationSec, player, settings.skipForwardSec, emitSeekSnap]
  );

  const prevAction = useCallback(async () => {
    if (vadRef.current.studyModeActive && vadRef.current.segments?.length > 0) {
      await vadRef.current.stepPreviousOrRestartSegment();
      return;
    }
    await quickLoop();
  }, [quickLoop]);

  const nextAction = useCallback(async () => {
    if (vadRef.current.studyModeActive && vadRef.current.segments?.length > 0) {
      await vadRef.current.stepNextSegment();
      return;
    }
    await skipForward();
  }, [skipForward]);

  const replayCurrentSegment = useCallback(async () => {
    const segs = vadRef.current.segments;
    if (vadRef.current.studyModeActive && segs && segs.length > 0) {
      const liveTime = player.currentTime;
      let idx = findSegmentIndexAtTime(segs, liveTime);
      if (idx < 0) {
        for (let i = segs.length - 1; i >= 0; i -= 1) {
          if (segs[i].start <= liveTime + 0.05) {
            idx = i;
            break;
          }
        }
      }
      if (idx < 0) idx = 0;
      const target = segs[idx].start;
      vadRef.current.cancelRepeatPause?.();
      emitSeekSnap(target);
      vadRef.current.syncLockAfterExternalSeek?.(target);
      await player.seekTo(target, 0, 0);
      return;
    }
    await quickLoop();
  }, [player, emitSeekSnap, quickLoop]);

  const lockScreenOptions = useMemo<AudioLockScreenOptions>(() => {
    const useSegmentControls =
      vad.studyModeActive &&
      vad.segments.length > 0 &&
      settings.earphoneRemoteMode !== 'skip';
    if (useSegmentControls) {
      return {
        showNextTrack: true,
        showPreviousTrack: true,
        showSeekForward: false,
        showSeekBackward: false,
        seekForwardIntervalSeconds: settings.skipForwardSec,
        seekBackwardIntervalSeconds: settings.quickLoopSec,
        delegateRemoteToJs: true,
      };
    }
    return {
      showNextTrack: false,
      showPreviousTrack: false,
      showSeekForward: true,
      showSeekBackward: true,
      seekForwardIntervalSeconds: settings.skipForwardSec,
      seekBackwardIntervalSeconds: settings.quickLoopSec,
      delegateRemoteToJs: true,
    };
  }, [
    vad.studyModeActive,
    vad.segments.length,
    settings.earphoneRemoteMode,
    settings.skipForwardSec,
    settings.quickLoopSec,
  ]);

  useLayoutEffect(() => {
    lockScreenOptionsRef.current = lockScreenOptions;
  });

  const refreshLockScreenOptions = queue.refreshLockScreenOptions;
  useEffect(() => {
    refreshLockScreenOptions(lockScreenOptions);
  }, [refreshLockScreenOptions, lockScreenOptions, queue.currentEpisode?.id]);

  const remoteActionRefs = useRef({
    studyModeActive: vad.studyModeActive,
    hasSegments: vad.segments.length > 0,
    earphoneRemoteMode: settings.earphoneRemoteMode,
    nextAction,
    prevAction,
    skipForward,
    quickLoop,
    toggleSegmentRepeat: vad.toggleSegmentRepeat,
  });
  useLayoutEffect(() => {
    remoteActionRefs.current = {
      studyModeActive: vad.studyModeActive,
      hasSegments: vad.segments.length > 0,
      earphoneRemoteMode: settings.earphoneRemoteMode,
      nextAction,
      prevAction,
      skipForward,
      quickLoop,
      toggleSegmentRepeat: vad.toggleSegmentRepeat,
    };
  });

  useEffect(() => {
    const addListener = (
      player as unknown as {
        addListener?: (
          eventName: string,
          cb: (payload: { action?: string }) => void
        ) => { remove?: () => void };
      }
    )?.addListener;
    if (typeof addListener !== 'function') return;

    const sub = addListener.call(player, 'remoteAction', (payload) => {
      const action = payload?.action;
      if (!action) return;
      const {
        studyModeActive,
        hasSegments,
        earphoneRemoteMode,
        nextAction: goNext,
        prevAction: goPrev,
        skipForward: doForward,
        quickLoop: doRewind,
        toggleSegmentRepeat: toggleRepeat,
      } = remoteActionRefs.current;

      const useStudyRemote =
        studyModeActive && hasSegments && earphoneRemoteMode !== 'skip';

      if (action === 'next' || action === 'seekForward') {
        if (useStudyRemote) {
          void goNext();
        } else {
          void doForward();
        }
      } else if (action === 'previous' || action === 'seekBackward') {
        if (useStudyRemote && earphoneRemoteMode === 'repeat_next') {
          toggleRepeat();
        } else if (useStudyRemote) {
          void goPrev();
        } else {
          void doRewind();
        }
      }
    });

    return () => {
      sub?.remove?.();
    };
  }, [player]);

  const seekTo = useCallback(
    async (sec: number) => {
      lastPausedAtRef.current = 0;
      const clamped =
        durationSec > 0 ? Math.min(durationSec, Math.max(0, sec)) : Math.max(0, sec);
      emitSeekSnap(clamped);
      vadRef.current.syncLockAfterExternalSeek?.(clamped);
      await player.seekTo(clamped, 0, 0);
    },
    [durationSec, player, emitSeekSnap]
  );

  const scrubTo = useCallback(
    async (sec: number) => {
      lastPausedAtRef.current = 0;
      const clamped =
        durationSec > 0 ? Math.min(durationSec, Math.max(0, sec)) : Math.max(0, sec);
      vadRef.current.syncLockAfterExternalSeek?.(clamped);
      await player.seekTo(clamped, 0, 150);
    },
    [durationSec, player]
  );

  const value = useMemo<PlayerContextValue>(
    () => ({
      currentEpisode: queue.currentEpisode,
      currentChannel: queue.currentChannel,
      requestedChannel: queue.requestedChannel,
      isPlayerExpanded,
      isPlaying: status.playing,
      durationSec,
      loadedAudioDurationSec,
      isPlayingLocalAudio: queue.isPlayingLocalAudio,
      hasLocalAudioAvailable: queue.hasLocalAudioAvailable,
      switchToLocalAudio: queue.switchToLocalAudio,
      rate: settings.rate,
      playbackRepeatMode: settings.playbackRepeatMode,
      quickLoopSec: settings.quickLoopSec,
      skipForwardSec: settings.skipForwardSec,
      waveformVisible: settings.waveformVisible,
      volumeSliderVisible: settings.volumeSliderVisible,
      autoTranscribeEnabled: settings.autoTranscribeEnabled,
      autoSaveTranscribedAudio: settings.autoSaveTranscribedAudio,
      sttLanguage: settings.sttLanguage,
      earphoneRemoteMode: settings.earphoneRemoteMode,
      keyboardShortcutsEnabled: settings.keyboardShortcutsEnabled,
      keyboardArrowsMode: settings.keyboardArrowsMode,
      keyboardSecondaryMode: settings.keyboardSecondaryMode,
      volume: settings.volume,
      abLoop: abLoopHook.abLoop,
      savedAbLoops: abLoopHook.savedAbLoops,
      sleepTimerMinutes: sleepTimer.sleepTimerMinutes,
      setPlaybackRepeatMode: settings.setPlaybackRepeatMode,
      togglePlaybackRepeatMode: settings.togglePlaybackRepeatMode,
      setQuickLoopSec: settings.setQuickLoopSec,
      setSkipForwardSec: settings.setSkipForwardSec,
      setWaveformVisible: settings.setWaveformVisible,
      setVolumeSliderVisible: settings.setVolumeSliderVisible,
      setAutoTranscribeEnabled: settings.setAutoTranscribeEnabled,
      setAutoSaveTranscribedAudio: settings.setAutoSaveTranscribedAudio,
      setSttLanguage: settings.setSttLanguage,
      setEarphoneRemoteMode: settings.setEarphoneRemoteMode,
      setKeyboardShortcutsEnabled: settings.setKeyboardShortcutsEnabled,
      setKeyboardArrowsMode: settings.setKeyboardArrowsMode,
      setKeyboardSecondaryMode: settings.setKeyboardSecondaryMode,
      setVolume: settings.setVolume,
      playEpisode: queue.playEpisode,
      playQueue: queue.playQueue,
      setPlayerExpanded,
      requestOpenChannel: queue.setRequestedChannel,
      togglePlayPause,
      pausePlayback,
      dismissPlayer,
      quickLoop,
      skipForward,
      prevAction,
      nextAction,
      replayCurrentSegment,
      stepPreviousSegment: vad.stepPreviousOrRestartSegment,
      stepNextSegment: vad.stepNextSegment,
      playNextEpisode: queue.playNextEpisode,
      playPreviousEpisode: queue.playPreviousEpisode,
      queue: queue.queue,
      queueIndex: queue.queueIndex,
      addToPlayNext: queue.addToPlayNext,
      addToQueueEnd: queue.addToQueueEnd,
      removeFromQueue: queue.removeFromQueue,
      clearQueue: queue.clearQueue,
      playQueueItem: queue.playQueueItem,
      seekTo,
      scrubTo,
      setPlaybackRate: settings.setPlaybackRate,
      syncChannelPlaybackRate: settings.syncChannelPlaybackRate,
      toggleAbLoopPoint: abLoopHook.toggleAbLoopPoint,
      saveCurrentAbLoop: abLoopHook.saveCurrentAbLoop,
      activateSavedAbLoop: abLoopHook.activateSavedAbLoop,
      deleteSavedAbLoop: abLoopHook.deleteSavedAbLoop,
      clearCurrentAbLoop: abLoopHook.clearCurrentAbLoop,
      setSleepTimer: sleepTimer.setSleepTimer,
      studyModeEnabled: vad.studyModeEnabled,
      studyModeActive: vad.studyModeActive,
      toggleStudyMode: vad.toggleStudyMode,
      vadStatus: vad.vadStatus,
      vadProgress: vad.vadProgress,
      vadError: vad.vadError,
      vadMediaKey: vad.vadMediaKey,
      segments: vad.segments,
      segmentRepeatEnabled: vad.segmentRepeatEnabled,
      isRepeatPauseWaiting: vad.isRepeatPauseWaiting,
      toggleSegmentRepeat: vad.toggleSegmentRepeat,
    }),
    [
      queue.currentEpisode,
      queue.currentChannel,
      queue.requestedChannel,
      queue.playEpisode,
      queue.playQueue,
      queue.setRequestedChannel,
      queue.playNextEpisode,
      queue.playPreviousEpisode,
      queue.queue,
      queue.queueIndex,
      queue.addToPlayNext,
      queue.addToQueueEnd,
      queue.removeFromQueue,
      queue.clearQueue,
      queue.playQueueItem,
      isPlayerExpanded,
      status.playing,
      durationSec,
      loadedAudioDurationSec,
      queue.isPlayingLocalAudio,
      queue.hasLocalAudioAvailable,
      queue.switchToLocalAudio,
      settings.rate,
      settings.playbackRepeatMode,
      settings.setPlaybackRepeatMode,
      settings.togglePlaybackRepeatMode,
      settings.quickLoopSec,
      settings.skipForwardSec,
      settings.waveformVisible,
      settings.volumeSliderVisible,
      settings.autoTranscribeEnabled,
      settings.autoSaveTranscribedAudio,
      settings.volume,
      settings.setQuickLoopSec,
      settings.setSkipForwardSec,
      settings.setWaveformVisible,
      settings.setVolumeSliderVisible,
      settings.setAutoTranscribeEnabled,
      settings.setAutoSaveTranscribedAudio,
      settings.sttLanguage,
      settings.setSttLanguage,
      settings.earphoneRemoteMode,
      settings.setEarphoneRemoteMode,
      settings.keyboardShortcutsEnabled,
      settings.setKeyboardShortcutsEnabled,
      settings.keyboardArrowsMode,
      settings.setKeyboardArrowsMode,
      settings.keyboardSecondaryMode,
      settings.setKeyboardSecondaryMode,
      settings.setVolume,
      settings.setPlaybackRate,
      settings.syncChannelPlaybackRate,
      abLoopHook.abLoop,
      abLoopHook.savedAbLoops,
      abLoopHook.toggleAbLoopPoint,
      abLoopHook.saveCurrentAbLoop,
      abLoopHook.activateSavedAbLoop,
      abLoopHook.deleteSavedAbLoop,
      abLoopHook.clearCurrentAbLoop,
      sleepTimer.sleepTimerMinutes,
      sleepTimer.setSleepTimer,
      togglePlayPause,
      pausePlayback,
      dismissPlayer,
      quickLoop,
      skipForward,
      prevAction,
      nextAction,
      replayCurrentSegment,
      seekTo,
      scrubTo,
      vad.studyModeEnabled,
      vad.studyModeActive,
      vad.toggleStudyMode,
      vad.vadStatus,
      vad.vadProgress,
      vad.vadError,
      vad.vadMediaKey,
      vad.segments,
      vad.segmentRepeatEnabled,
      vad.isRepeatPauseWaiting,
      vad.toggleSegmentRepeat,
      vad.stepPreviousOrRestartSegment,
      vad.stepNextSegment,
    ]
  );

  const uiValue = useMemo(
    () => ({ isPlayerExpanded, setPlayerExpanded }),
    [isPlayerExpanded, setPlayerExpanded]
  );

  const isAudioLoading = Boolean(
    queue.currentEpisode &&
      !vad.isRepeatPauseWaiting &&
      !status.didJustFinish &&
      !status.error &&
      (status.isBuffering ||
        status.playbackState === 'buffering' ||
        status.timeControlStatus === 'waitingToPlayAtSpecifiedRate' ||
        (wantsPlaying && !status.playing))
  );

  return (
    <PlayerUIContext.Provider value={uiValue}>
      <SeekSnapContext.Provider value={seekSnap}>
        <PlayerBufferingContext.Provider value={isAudioLoading}>
          <PlayerCoarsePositionContext.Provider value={coarsePositionSec}>
            <PlayerPositionContext.Provider value={status.currentTime}>
              <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>
            </PlayerPositionContext.Provider>
          </PlayerCoarsePositionContext.Provider>
        </PlayerBufferingContext.Provider>
      </SeekSnapContext.Provider>
    </PlayerUIContext.Provider>
  );
}
