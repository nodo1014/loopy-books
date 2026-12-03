import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { isRunningInExpoGo } from 'expo';
import type {
  AudioLockScreenOptions,
  useAudioPlayer,
  useAudioPlayerStatus,
} from 'expo-audio';
import {
  calculateSmartResumePosition,
  getAbLoop,
  getBookmarks,
  getCachedCharts,
  getChannelSettings,
  getEpisodeInboxStates,
  getPlaybackPosition,
  getRecentPlays,
  getSubscriptions,
  markEpisodeCompleted,
  savePlaybackPosition,
  saveRecentPlay,
} from '../../db/storage';
import {
  getExistingVadLocalAudioUri,
} from '../../services/vadAudioCache';
import {
  isWebLocalUri,
  resolveWebAudioPlayableUri,
  revokeWebAudioPlayableUri,
} from '../../services/webDownloadStorage';
import { isZipRangeTrackUri, resolveWebAudioStreamUrl } from '../../core/zipRangeUri';
import { ensurePlayerSetup, isPlayerSetupCompleted } from '../../services/playerService';
import { inferEpisodeLanguageCode } from '../../services/sttLanguageConfig';
import { syncWidgetPlaybackData } from '../../services/widgetBridge';
import { resolveZipTrackToLocalFile } from '../../services/zipTrackStreamService';
import type { AbLoop, PodcastChannel, PodcastEpisode } from '../../types/podcast';
import {
  resolveManualStepIndex,
  resolveTrackFinishAction,
  type PlaybackRepeatMode,
} from './playbackOrder';
import type { PlayQueueOptions } from './types';
import { useLocalAudioUpgrade } from './useLocalAudioUpgrade';

function syncLockScreenControls(
  player: ReturnType<typeof useAudioPlayer>,
  episode: PodcastEpisode,
  options?: AudioLockScreenOptions
): void {
  // Android Expo Go lacks the AudioControlsService manifest declaration,
  // causing setActiveForLockScreen to emit native "service binding failed" errors.
  if (Platform.OS === 'android' && isRunningInExpoGo()) {
    return;
  }
  player.setActiveForLockScreen(
    true,
    {
      title: episode.title,
      artist: episode.channelTitle,
      artworkUrl: episode.artworkUrl,
    },
    options ?? {
      showSeekBackward: true,
      showSeekForward: true,
      delegateRemoteToJs: true,
    }
  );
}

interface UsePlayerQueueArgs {
  player: ReturnType<typeof useAudioPlayer>;
  status: ReturnType<typeof useAudioPlayerStatus>;
  durationSec: number;
  globalRateRef: React.MutableRefObject<number>;
  setRate: React.Dispatch<React.SetStateAction<number>>;
  vadCancelRepeatPauseRef: React.MutableRefObject<() => void>;
  setAbLoop: React.Dispatch<React.SetStateAction<AbLoop | null>>;
  currentChannelRef: React.MutableRefObject<PodcastChannel | null>;
  lockScreenOptionsRef?: React.MutableRefObject<AudioLockScreenOptions>;
  playbackRepeatModeRef: React.MutableRefObject<PlaybackRepeatMode>;
  studyModeActiveRef: React.MutableRefObject<boolean>;
  onSeekSnap?: (sec: number) => void;
  onSyncVadSeek?: (sec: number) => void;
  onPlaybackIntentChange?: (wantsPlaying: boolean) => void;
}

function resolveTrackIntroStartSec(
  episodeId: string,
  skipIntroSec?: number | null
): number {
  const marks = getBookmarks(episodeId);
  const startMark = marks.find((b) => b.title?.includes('#시작'));
  if (startMark && startMark.positionSec > 0) {
    return startMark.positionSec;
  }
  if (skipIntroSec && skipIntroSec > 0) {
    return skipIntroSec;
  }
  return 0;
}

export function usePlayerQueue({
  player,
  status,
  durationSec,
  globalRateRef,
  setRate,
  vadCancelRepeatPauseRef,
  setAbLoop,
  currentChannelRef,
  lockScreenOptionsRef,
  playbackRepeatModeRef,
  studyModeActiveRef,
  onSeekSnap,
  onSyncVadSeek,
  onPlaybackIntentChange,
}: UsePlayerQueueArgs) {
  const [currentEpisode, setCurrentEpisode] = useState<PodcastEpisode | null>(null);
  const [currentChannel, setCurrentChannel] = useState<PodcastChannel | null>(null);
  const [requestedChannel, setRequestedChannel] = useState<PodcastChannel | null>(null);

  const [queue, setQueue] = useState<PodcastEpisode[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);

  const queueRef = useRef<PodcastEpisode[]>([]);
  const queueIndexRef = useRef(0);
  const completedMarkedIdRef = useRef<string>('');
  const finishHandledRef = useRef(false);
  const endingAdvanceLockRef = useRef(false);
  const lastSavedPosAtRef = useRef(0);
  const lastWidgetSyncAtRef = useRef(0);
  const pendingSeekRef = useRef<number | null>(null);
  const pendingSeekEpisodeIdRef = useRef<string | null>(null);
  const lockScreenEpisodeIdRef = useRef<string | null>(null);
  const ignoreContinuousSettingRef = useRef(false);
  const activeSourceUriRef = useRef<string | null>(null);
  const loadTrackSeqRef = useRef(0);
  const activeWebBlobUrlRef = useRef<string | null>(null);
  const pendingWebLocalUriRef = useRef<string | null>(null);
  const [isPlayingLocalAudio, setIsPlayingLocalAudio] = useState(false);
  const [hasLocalAudioAvailable, setHasLocalAudioAvailable] = useState(false);
  const currentEpisodeRef = useRef<PodcastEpisode | null>(currentEpisode);
  const statusPlayingRef = useRef(status.playing);
  const playerRef = useRef(player);

  const syncQueue = useCallback((nextQueue: PodcastEpisode[], nextIdx: number) => {
    queueRef.current = nextQueue;
    queueIndexRef.current = nextIdx;
    setQueue(nextQueue);
    setQueueIndex(nextIdx);
  }, []);

  const currentTimeRef = useRef(status.currentTime);
  useLayoutEffect(() => {
    currentTimeRef.current = status.currentTime;
    currentEpisodeRef.current = currentEpisode;
    statusPlayingRef.current = status.playing;
    playerRef.current = player;
  });

  const flushCurrentPosition = useCallback(() => {
    const curTime = currentTimeRef.current;
    if (!currentEpisode || curTime <= 0) return;
    savePlaybackPosition(currentEpisode.id, curTime, durationSec);
    lastSavedPosAtRef.current = Date.now();
  }, [currentEpisode, durationSec]);

  // Flush playback position immediately when app goes to background or becomes inactive
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'inactive' || nextState === 'background') {
        flushCurrentPosition();
      }
    });
    return () => {
      sub.remove();
    };
  }, [flushCurrentPosition]);

  // Flush playback position when pausing
  const prevPlayingRef = useRef(status.playing);
  useEffect(() => {
    if (prevPlayingRef.current && !status.playing) {
      flushCurrentPosition();
    }
    prevPlayingRef.current = status.playing;
  }, [status.playing, flushCurrentPosition]);

  // Safe seek retry when streaming audio finishes loading
  useEffect(() => {
    if (
      pendingSeekRef.current != null &&
      pendingSeekEpisodeIdRef.current === currentEpisode?.id &&
      status.isLoaded &&
      status.duration > 0
    ) {
      const target = pendingSeekRef.current;
      if (Math.abs(currentTimeRef.current - target) > 2) {
        void player.seekTo(target);
      }
      pendingSeekRef.current = null;
      pendingSeekEpisodeIdRef.current = null;
    }
  }, [player, currentEpisode?.id, status.isLoaded, status.duration]);

  const loadTrack = useCallback(
    async (
      episode: PodcastEpisode,
      startAtSec?: number,
      autoPlay = true,
      channel?: PodcastChannel | null,
      options?: { forceStartFromBeginning?: boolean }
    ) => {
      const seq = ++loadTrackSeqRef.current;
      completedMarkedIdRef.current = '';
      onPlaybackIntentChange?.(autoPlay);
      let resolvedChannel = channel ?? currentChannelRef.current;
      const channelMismatch =
        !resolvedChannel ||
        (episode.channelId
          ? resolvedChannel.id !== episode.channelId
          : resolvedChannel.title !== episode.channelTitle);
      if (channelMismatch) {
        try {
          const subs = getSubscriptions();
          const match = subs.find(
            (s) =>
              s.id === episode.channelId ||
              (episode.channelTitle && s.title === episode.channelTitle)
          );
          if (match) {
            resolvedChannel = match;
          } else {
            const kr = getCachedCharts('kr')?.channels ?? [];
            const us = getCachedCharts('us')?.channels ?? [];
            const chartMatch = [...kr, ...us].find(
              (c) =>
                c.id === episode.channelId ||
                (episode.channelTitle && c.title === episode.channelTitle)
            );
            if (chartMatch) {
              resolvedChannel = chartMatch;
            } else {
              const recents = getRecentPlays(30)
                .map((r) => r.channel)
                .filter(
                  (c): c is PodcastChannel => c != null && Boolean(c.feedUrl)
                );
              const recentMatch = recents.find(
                (c) =>
                  c.id === episode.channelId ||
                  (episode.channelTitle && c.title === episode.channelTitle)
              );
              if (recentMatch) {
                resolvedChannel = recentMatch;
              } else if (episode.channelId || episode.channelTitle) {
                resolvedChannel = {
                  id: episode.channelId || 'unknown',
                  title: episode.channelTitle || '',
                  author: '',
                  language: inferEpisodeLanguageCode(episode),
                  feedUrl: '',
                  artworkUrl: episode.artworkUrl,
                };
              }
            }
          }
        } catch {
          // ignore DB error
        }
      }
      currentChannelRef.current = resolvedChannel;
      setCurrentChannel(resolvedChannel);

      saveRecentPlay(episode, resolvedChannel);
      if (!isPlayerSetupCompleted()) {
        await ensurePlayerSetup();
        if (seq !== loadTrackSeqRef.current) return;
      }
      const localCandidateUri = getExistingVadLocalAudioUri(episode);

      let uri = episode.audioUrl;
      let isLocal = false;

      if (Platform.OS === 'web') {
        const webLocalCandidate =
          localCandidateUri && isWebLocalUri(localCandidateUri)
            ? localCandidateUri
            : null;
        pendingWebLocalUriRef.current = webLocalCandidate;

        if (webLocalCandidate) {
          try {
            const resolvedBlobUrl = await resolveWebAudioPlayableUri(webLocalCandidate);
            if (seq !== loadTrackSeqRef.current) {
              if (
                resolvedBlobUrl !== activeWebBlobUrlRef.current &&
                pendingWebLocalUriRef.current !== webLocalCandidate
              ) {
                revokeWebAudioPlayableUri(resolvedBlobUrl);
              }
              return;
            }
            uri = resolvedBlobUrl;
            isLocal = true;
          } catch {
            if (seq !== loadTrackSeqRef.current) return;
            uri = episode.audioUrl;
          }
        }
        if (!isLocal && isZipRangeTrackUri(uri)) {
          uri = resolveWebAudioStreamUrl(uri);
        } else if (
          !isLocal &&
          typeof window !== 'undefined' &&
          window.location.protocol === 'https:' &&
          uri.startsWith('http://')
        ) {
          uri = `/api/proxy/audio?url=${encodeURIComponent(uri)}`;
        }
      } else {
        pendingWebLocalUriRef.current = null;
        uri = localCandidateUri ?? episode.audioUrl;
        isLocal = uri.startsWith('file://');
        if (!isLocal && isZipRangeTrackUri(uri)) {
          try {
            uri = await resolveZipTrackToLocalFile(uri);
            if (seq !== loadTrackSeqRef.current) return;
            isLocal = true;
          } catch {
            if (seq !== loadTrackSeqRef.current) return;
          }
        }
      }

      if (seq !== loadTrackSeqRef.current) return;

      activeSourceUriRef.current = uri;
      currentTimeRef.current = 0;
      setIsPlayingLocalAudio(isLocal);
      setHasLocalAudioAvailable(isLocal);
      player.replace({ uri });
      endingAdvanceLockRef.current = false;
      const prevBlobUrl = activeWebBlobUrlRef.current;
      const nextBlobUrl =
        Platform.OS === 'web' && uri.startsWith('blob:') ? uri : null;
      activeWebBlobUrlRef.current = nextBlobUrl;
      if (prevBlobUrl && prevBlobUrl !== nextBlobUrl) {
        revokeWebAudioPlayableUri(prevBlobUrl);
      }

      const chCfg = resolvedChannel
        ? getChannelSettings(resolvedChannel)
        : null;
      const effectiveRate = globalRateRef.current;
      setRate(effectiveRate);
      playerRef.current.shouldCorrectPitch = true;
      if (effectiveRate !== 1.0) {
        player.setPlaybackRate(effectiveRate);
      }
      if (autoPlay) {
        syncLockScreenControls(
          player,
          episode,
          lockScreenOptionsRef?.current ?? undefined
        );
        lockScreenEpisodeIdRef.current = episode.id;
      } else {
        lockScreenEpisodeIdRef.current = null;
      }
      let resumeSec = startAtSec;
      if (options?.forceStartFromBeginning) {
        resumeSec = resolveTrackIntroStartSec(episode.id, chCfg?.skipIntroSec);
      } else if (resumeSec == null || resumeSec === 0) {
        const saved = getPlaybackPosition(episode.id);
        if (
          saved &&
          saved.positionSec > 3 &&
          (saved.durationSec <= 0 || saved.positionSec < saved.durationSec - 5)
        ) {
          resumeSec = calculateSmartResumePosition(
            saved.positionSec,
            saved.durationSec,
            saved.updatedAt
          );
        } else {
          // 트랙마크에 시작지점 등록돼있으면 자동 건너뛰기로 진행
          resumeSec = resolveTrackIntroStartSec(episode.id, chCfg?.skipIntroSec);
        }
      }
      if (resumeSec != null && resumeSec > 0) {
        pendingSeekRef.current = resumeSec;
        pendingSeekEpisodeIdRef.current = episode.id;
        if (autoPlay) {
          // Do not await seekTo before play() so background iOS playback starts immediately
          void player.seekTo(resumeSec).catch(() => {});
        } else {
          try {
            await player.seekTo(resumeSec);
            if (seq !== loadTrackSeqRef.current) return;
          } catch {
            // Deferred to isLoaded effect
          }
        }
      } else {
        pendingSeekRef.current = null;
        pendingSeekEpisodeIdRef.current = null;
      }
      if (seq !== loadTrackSeqRef.current) return;
      if (autoPlay) {
        onPlaybackIntentChange?.(true);
        player.play();
      } else {
        onPlaybackIntentChange?.(false);
      }
    },
    [player, currentChannelRef, globalRateRef, setRate, lockScreenOptionsRef, onPlaybackIntentChange]
  );

  // Activate lock screen controls once playback begins if deferred during standby boot
  useEffect(() => {
    if (
      status.playing &&
      currentEpisode &&
      lockScreenEpisodeIdRef.current !== currentEpisode.id
    ) {
      lockScreenEpisodeIdRef.current = currentEpisode.id;
      syncLockScreenControls(
        player,
        currentEpisode,
        lockScreenOptionsRef?.current ?? undefined
      );
    }
  }, [status.playing, currentEpisode, player, lockScreenOptionsRef]);

  const refreshLockScreenOptions = useCallback(
    (options: AudioLockScreenOptions) => {
      const ep = currentEpisodeRef.current;
      if (!ep || lockScreenEpisodeIdRef.current !== ep.id) return;
      syncLockScreenControls(player, ep, options);
    },
    [player]
  );

  const playEpisode = useCallback(
    async (
      episode: PodcastEpisode,
      startAtSec?: number,
      channel?: PodcastChannel
    ) => {
      vadCancelRepeatPauseRef.current();
      ignoreContinuousSettingRef.current = false;
      setAbLoop(getAbLoop(episode.id));
      syncQueue([episode], 0);
      setCurrentEpisode(episode);
      const nextCh = channel ?? null;
      currentChannelRef.current = nextCh;
      setCurrentChannel(nextCh);
      await loadTrack(episode, startAtSec, true, nextCh);
    },
    [loadTrack, setAbLoop, currentChannelRef, vadCancelRepeatPauseRef, syncQueue]
  );

  const playQueue = useCallback(
    async (
      episodes: PodcastEpisode[],
      startIndex = 0,
      channel?: PodcastChannel,
      options?: PlayQueueOptions
    ) => {
      if (episodes.length === 0) return;
      vadCancelRepeatPauseRef.current();
      ignoreContinuousSettingRef.current = Boolean(
        options?.ignoreChannelContinuousSetting
      );
      const safeIdx = Math.max(0, Math.min(episodes.length - 1, startIndex));
      syncQueue(episodes, safeIdx);
      const target = episodes[safeIdx];
      setAbLoop(getAbLoop(target.id));
      setCurrentEpisode(target);
      const nextCh = channel ?? null;
      currentChannelRef.current = nextCh;
      setCurrentChannel(nextCh);
      await loadTrack(target, undefined, true, nextCh);
    },
    [loadTrack, setAbLoop, currentChannelRef, vadCancelRepeatPauseRef, syncQueue]
  );

  const restartCurrentTrack = useCallback(
    (episode: PodcastEpisode, skipIntroSec?: number | null) => {
      const startSec = resolveTrackIntroStartSec(episode.id, skipIntroSec);
      completedMarkedIdRef.current = '';
      endingAdvanceLockRef.current = false;
      currentTimeRef.current = startSec;
      onSeekSnap?.(startSec);
      onSyncVadSeek?.(startSec);
      onPlaybackIntentChange?.(true);
      void player
        .seekTo(startSec, 0, 0)
        .then(() => {
          player.play();
        })
        .catch(() => {
          player.play();
        });
    },
    [player, onSeekSnap, onSyncVadSeek, onPlaybackIntentChange]
  );

  const handleTrackFinishOrEnding = useCallback(
    (
      episode: PodcastEpisode,
      channelContinuousPlay: boolean,
      skipIntroSec?: number | null,
      lockEndingAdvance = false
    ) => {
      const action = resolveTrackFinishAction({
        studyModeActive: studyModeActiveRef.current,
        playbackRepeatMode: playbackRepeatModeRef.current,
        queueLength: queueRef.current.length,
        queueIndex: queueIndexRef.current,
        channelContinuousPlay,
        ignoreContinuousSetting: ignoreContinuousSettingRef.current,
      });

      if (action.type === 'repeat_one') {
        restartCurrentTrack(episode, skipIntroSec);
        return;
      }

      if (action.type === 'advance') {
        if (lockEndingAdvance) {
          endingAdvanceLockRef.current = true;
        }
        queueIndexRef.current = action.nextIndex;
        setQueueIndex(action.nextIndex);
        const nextEp = queueRef.current[action.nextIndex];
        currentTimeRef.current = 0;
        setAbLoop(getAbLoop(nextEp.id));
        setCurrentEpisode(nextEp);
        void loadTrack(nextEp, undefined, true, undefined, {
          forceStartFromBeginning: true,
        });
        return;
      }

      ignoreContinuousSettingRef.current = false;
      onPlaybackIntentChange?.(false);
      player.pause();
    },
    [
      studyModeActiveRef,
      playbackRepeatModeRef,
      restartCurrentTrack,
      setAbLoop,
      loadTrack,
      onPlaybackIntentChange,
      player,
    ]
  );

  // Auto-advance or repeat when current episode finishes
  useEffect(() => {
    if (!status.didJustFinish) {
      finishHandledRef.current = false;
      return;
    }
    if (finishHandledRef.current) {
      return;
    }
    finishHandledRef.current = true;

    if (currentEpisode) {
      markEpisodeCompleted(currentEpisode.id);
    }
    const activeCh = currentChannelRef.current ?? currentEpisode?.channelId;
    const chCfg = activeCh ? getChannelSettings(activeCh) : null;
    if (!currentEpisode) {
      ignoreContinuousSettingRef.current = false;
      onPlaybackIntentChange?.(false);
      return;
    }
    handleTrackFinishOrEnding(
      currentEpisode,
      chCfg?.continuousPlay ?? true,
      chCfg?.skipIntroSec
    );
  }, [
    currentEpisode,
    status.didJustFinish,
    currentChannelRef,
    handleTrackFinishOrEnding,
    onPlaybackIntentChange,
  ]);

  // Persist playback position every ~5 seconds for resume support and mark >=96% as completed
  const fiveSecBucket = Math.floor(status.currentTime / 5);
  useEffect(() => {
    const curTime = currentTimeRef.current;
    if (!currentEpisode || curTime <= 0) return;
    if (
      durationSec >= 30 &&
      curTime / durationSec >= 0.96 &&
      completedMarkedIdRef.current !== currentEpisode.id
    ) {
      completedMarkedIdRef.current = currentEpisode.id;
      markEpisodeCompleted(currentEpisode.id);
    }
    const now = Date.now();
    if (!status.playing || now - lastSavedPosAtRef.current >= 5000) {
      lastSavedPosAtRef.current = now;
      savePlaybackPosition(currentEpisode.id, curTime, durationSec);
      const isForeground = AppState.currentState === 'active';
      if (
        !status.playing ||
        (isForeground && now - lastWidgetSyncAtRef.current >= 30000)
      ) {
        lastWidgetSyncAtRef.current = now;
        syncWidgetPlaybackData({
          episode: currentEpisode,
          channel: currentChannelRef.current,
          positionSec: curTime,
          durationSec,
          updatedAt: now,
        });
      }
    }
  }, [currentEpisode, durationSec, status.playing, fiveSecBucket, currentChannelRef]);

  // Check skipEndingSec or #종료 trackmark auto-advance when reaching ending point
  const oneSecBucket = Math.floor(status.currentTime);
  useEffect(() => {
    if (!status.playing || !currentEpisode || durationSec <= 30 || endingAdvanceLockRef.current) return;
    const activeCh = currentChannelRef.current ?? currentEpisode.channelId;
    if (!activeCh) return;
    try {
      const chCfg = getChannelSettings(activeCh);
      const skipEnding = chCfg.skipEndingSec;

      // 1. 에피소드 개별 #종료 트랙마크 우선 확인
      const marks = getBookmarks(currentEpisode.id);
      const endMark = marks.find(
        (b) => b.title?.includes('#종료') || b.title?.includes('#엔딩')
      );

      let effectiveEndingTime: number | null = null;
      if (endMark && endMark.positionSec > 10) {
        effectiveEndingTime = endMark.positionSec;
      } else if (skipEnding && skipEnding > 0 && durationSec > skipEnding + 5) {
        effectiveEndingTime = durationSec - skipEnding;
      }

      if (effectiveEndingTime != null) {
        const curTime = Platform.OS === 'web' ? currentTimeRef.current : player.currentTime;
        if (
          curTime >= effectiveEndingTime &&
          completedMarkedIdRef.current !== `${currentEpisode.id}_ending`
        ) {
          completedMarkedIdRef.current = `${currentEpisode.id}_ending`;
          markEpisodeCompleted(currentEpisode.id);
          handleTrackFinishOrEnding(
            currentEpisode,
            chCfg.continuousPlay,
            chCfg.skipIntroSec,
            true
          );
        }
      }
    } catch {
      // ignore
    }
  }, [
    currentEpisode,
    durationSec,
    status.playing,
    oneSecBucket,
    player,
    currentChannelRef,
    handleTrackFinishOrEnding,
  ]);

  // Standby restoration on cold boot
  const initialRestoreDoneRef = useRef(false);
  useEffect(() => {
    if (initialRestoreDoneRef.current) return;
    initialRestoreDoneRef.current = true;
    let cancelled = false;

    void Promise.resolve().then(() => {
      if (cancelled || loadTrackSeqRef.current > 0) return;
      try {
        const recent = getRecentPlays(1);
        if (recent.length > 0) {
          const item = recent[0];
          const states = getEpisodeInboxStates();
          const isCompleted = states.get(item.episode.id)?.completed;
          if (!isCompleted) {
            const savedPos = getPlaybackPosition(item.episode.id);
            const resumeSec = savedPos
              ? calculateSmartResumePosition(
                  savedPos.positionSec,
                  savedPos.durationSec,
                  savedPos.updatedAt
                )
              : 0;
            setCurrentEpisode(item.episode);
            if (item.channel) {
              currentChannelRef.current = item.channel;
              setCurrentChannel(item.channel);
            }
            syncQueue([item.episode], 0);
            void loadTrack(item.episode, resumeSec, false, item.channel);
          }
        }
      } catch {
        // Non-fatal if DB is initializing
      }
    });

    return () => {
      cancelled = true;
    };
  }, [loadTrack, currentChannelRef, syncQueue]);

  const playNextEpisode = useCallback(async () => {
    const nextIdx = resolveManualStepIndex({
      direction: 'next',
      queueLength: queueRef.current.length,
      queueIndex: queueIndexRef.current,
      playbackRepeatMode: playbackRepeatModeRef.current,
    });
    if (nextIdx == null) {
      return false;
    }
    vadCancelRepeatPauseRef.current();
    queueIndexRef.current = nextIdx;
    setQueueIndex(nextIdx);
    const nextEp = queueRef.current[nextIdx];
    setAbLoop(getAbLoop(nextEp.id));
    setCurrentEpisode(nextEp);
    await loadTrack(nextEp, undefined, true);
    return true;
  }, [loadTrack, setAbLoop, playbackRepeatModeRef, vadCancelRepeatPauseRef]);

  const playPreviousEpisode = useCallback(async () => {
    const prevIdx = resolveManualStepIndex({
      direction: 'prev',
      queueLength: queueRef.current.length,
      queueIndex: queueIndexRef.current,
      playbackRepeatMode: playbackRepeatModeRef.current,
    });
    if (prevIdx == null) {
      return false;
    }
    vadCancelRepeatPauseRef.current();
    queueIndexRef.current = prevIdx;
    setQueueIndex(prevIdx);
    const prevEp = queueRef.current[prevIdx];
    setAbLoop(getAbLoop(prevEp.id));
    setCurrentEpisode(prevEp);
    await loadTrack(prevEp, undefined, true);
    return true;
  }, [loadTrack, setAbLoop, playbackRepeatModeRef, vadCancelRepeatPauseRef]);

  const addToPlayNext = useCallback((ep: PodcastEpisode) => {
    const curIdx = queueIndexRef.current;
    const remaining = queueRef.current.filter(
      (item, idx) => idx <= curIdx || item.id !== ep.id
    );
    const insertIdx = curIdx + 1;
    remaining.splice(insertIdx, 0, ep);
    syncQueue(remaining, curIdx);
  }, [syncQueue]);

  const addToQueueEnd = useCallback((ep: PodcastEpisode) => {
    const curIdx = queueIndexRef.current;
    const remaining = queueRef.current.filter(
      (item, idx) => idx <= curIdx || item.id !== ep.id
    );
    remaining.push(ep);
    syncQueue(remaining, curIdx);
  }, [syncQueue]);

  const removeFromQueue = useCallback((epId: string) => {
    const curIdx = queueIndexRef.current;
    const current = queueRef.current;
    const targetIdx = current.findIndex(
      (item, idx) => idx !== curIdx && item.id === epId
    );
    if (targetIdx === -1) return;

    const nextQueue = current.filter((_, idx) => idx !== targetIdx);
    const nextIdx = targetIdx < curIdx ? curIdx - 1 : curIdx;
    syncQueue(nextQueue, nextIdx);
  }, [syncQueue]);

  const clearQueue = useCallback(() => {
    ignoreContinuousSettingRef.current = false;
    const curIdx = queueIndexRef.current;
    const curEp = queueRef.current[curIdx] ?? currentEpisode;
    if (!curEp) {
      syncQueue([], 0);
      return;
    }
    syncQueue([curEp], 0);
  }, [currentEpisode, syncQueue]);

  const playQueueItem = useCallback(
    async (targetIndex: number) => {
      if (targetIndex < 0 || targetIndex >= queueRef.current.length) return;
      vadCancelRepeatPauseRef.current();
      queueIndexRef.current = targetIndex;
      setQueueIndex(targetIndex);
      const target = queueRef.current[targetIndex];
      setAbLoop(getAbLoop(target.id));
      setCurrentEpisode(target);
      await loadTrack(target, undefined, true);
    },
    [loadTrack, setAbLoop, vadCancelRepeatPauseRef]
  );

  const { switchToLocalAudio } = useLocalAudioUpgrade({
    player,
    playerRef,
    globalRateRef,
    currentEpisodeRef,
    currentTimeRef,
    statusPlayingRef,
    pendingSeekRef,
    pendingSeekEpisodeIdRef,
    activeSourceUriRef,
    loadTrackSeqRef,
    activeWebBlobUrlRef,
    pendingWebLocalUriRef,
    setIsPlayingLocalAudio,
    setHasLocalAudioAvailable,
    onPlaybackIntentChange,
  });

  return {
    currentEpisode,
    setCurrentEpisode,
    currentChannel,
    setCurrentChannel,
    requestedChannel,
    setRequestedChannel,
    queue,
    queueIndex,
    loadTrack,
    playEpisode,
    playQueue,
    playNextEpisode,
    playPreviousEpisode,
    addToPlayNext,
    addToQueueEnd,
    removeFromQueue,
    clearQueue,
    playQueueItem,
    isPlayingLocalAudio,
    hasLocalAudioAvailable,
    switchToLocalAudio,
    refreshLockScreenOptions,
  };
}
