import { useCallback, useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import type { useAudioPlayer } from 'expo-audio';
import { subscribeLocalAudioReady } from '../../services/localAudioEvents';
import {
  getExistingVadLocalAudioUri,
  isValidLocalAudioFileUri,
} from '../../services/vadAudioCache';
import {
  isWebLocalUri,
  resolveWebAudioPlayableUri,
  revokeWebAudioPlayableUri,
} from '../../services/webDownloadStorage';
import { ensurePlayerSetup, isPlayerSetupCompleted } from '../../services/playerService';
import type { PodcastEpisode } from '../../types/podcast';

interface UseLocalAudioUpgradeArgs {
  player: ReturnType<typeof useAudioPlayer>;
  playerRef: React.MutableRefObject<ReturnType<typeof useAudioPlayer>>;
  globalRateRef: React.MutableRefObject<number>;
  currentEpisodeRef: React.MutableRefObject<PodcastEpisode | null>;
  currentTimeRef: React.MutableRefObject<number>;
  statusPlayingRef: React.MutableRefObject<boolean>;
  pendingSeekRef: React.MutableRefObject<number | null>;
  pendingSeekEpisodeIdRef: React.MutableRefObject<string | null>;
  activeSourceUriRef: React.MutableRefObject<string | null>;
  loadTrackSeqRef: React.MutableRefObject<number>;
  activeWebBlobUrlRef: React.MutableRefObject<string | null>;
  pendingWebLocalUriRef: React.MutableRefObject<string | null>;
  setIsPlayingLocalAudio: React.Dispatch<React.SetStateAction<boolean>>;
  setHasLocalAudioAvailable: React.Dispatch<React.SetStateAction<boolean>>;
  onPlaybackIntentChange?: (wantsPlaying: boolean) => void;
}

/**
 * Handles upgrading a streaming episode source to local downloaded/cached audio
 * (native `file://` or web OPFS/IndexedDB `blob:` URL) and revoking superseded URLs.
 */
export function useLocalAudioUpgrade({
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
}: UseLocalAudioUpgradeArgs) {
  const webSeekSubRef = useRef<{ remove?: () => void } | null>(null);

  const switchToLocalAudio = useCallback(
    async (targetSeekSec?: number, autoPlay?: boolean): Promise<boolean> => {
      const ep = currentEpisodeRef.current;
      if (!ep) return false;
      const seqAtStart = loadTrackSeqRef.current;

      let localUri: string | null = null;
      let webLocalKey: string | null = null;

      if (Platform.OS === 'web') {
        const webUri = getExistingVadLocalAudioUri(ep);
        if (!webUri || !isWebLocalUri(webUri)) {
          return false;
        }
        webLocalKey = webUri;
        try {
          localUri = await resolveWebAudioPlayableUri(webUri);
        } catch {
          return false;
        }
      } else {
        const nativeUri = getExistingVadLocalAudioUri(ep);
        if (!nativeUri || !isValidLocalAudioFileUri(nativeUri)) {
          return false;
        }
        localUri = nativeUri;
      }

      if (
        currentEpisodeRef.current?.id !== ep.id ||
        loadTrackSeqRef.current !== seqAtStart
      ) {
        if (
          Platform.OS === 'web' &&
          localUri &&
          localUri.startsWith('blob:') &&
          localUri !== activeWebBlobUrlRef.current &&
          pendingWebLocalUriRef.current !== webLocalKey
        ) {
          revokeWebAudioPlayableUri(localUri);
        }
        return false;
      }

      if (!localUri) {
        return false;
      }

      if (!isPlayerSetupCompleted()) {
        await ensurePlayerSetup();
        if (
          currentEpisodeRef.current?.id !== ep.id ||
          loadTrackSeqRef.current !== seqAtStart
        ) {
          if (
            Platform.OS === 'web' &&
            localUri.startsWith('blob:') &&
            localUri !== activeWebBlobUrlRef.current &&
            pendingWebLocalUriRef.current !== webLocalKey
          ) {
            revokeWebAudioPlayableUri(localUri);
          }
          return false;
        }
      }

      const shouldSeekExplicitly =
        typeof targetSeekSec === 'number' && Number.isFinite(targetSeekSec);
      const seekPos = shouldSeekExplicitly
        ? Math.max(0, targetSeekSec)
        : Math.max(0, currentTimeRef.current || 0);
      const shouldPlay =
        autoPlay ?? (shouldSeekExplicitly ? true : statusPlayingRef.current);

      setHasLocalAudioAvailable(true);

      if (activeSourceUriRef.current === localUri) {
        setIsPlayingLocalAudio(true);
        if (shouldSeekExplicitly) {
          pendingSeekRef.current = seekPos;
          pendingSeekEpisodeIdRef.current = ep.id;
          try {
            await player.seekTo(seekPos, 0, 0);
          } catch {
            // Deferred to isLoaded effect
          }
        }
        if (shouldPlay && !statusPlayingRef.current) {
          onPlaybackIntentChange?.(true);
          player.play();
        }
        return true;
      }

      const prevUri = activeSourceUriRef.current;
      const prevBlobUrl = activeWebBlobUrlRef.current;
      const nextBlobUrl =
        Platform.OS === 'web' && localUri.startsWith('blob:') ? localUri : null;
      try {
        activeSourceUriRef.current = localUri;
        setIsPlayingLocalAudio(true);
        player.replace({ uri: localUri });
        activeWebBlobUrlRef.current = nextBlobUrl;
        if (prevBlobUrl && prevBlobUrl !== nextBlobUrl) {
          revokeWebAudioPlayableUri(prevBlobUrl);
        }

        const effectiveRate = globalRateRef.current;
        playerRef.current.shouldCorrectPitch = true;
        if (effectiveRate !== 1.0) {
          player.setPlaybackRate(effectiveRate);
        }

        if (seekPos > 0) {
          pendingSeekRef.current = seekPos;
          pendingSeekEpisodeIdRef.current = ep.id;
          webSeekSubRef.current?.remove?.();
          webSeekSubRef.current = null;
          if (Platform.OS === 'web') {
            const sub = (
              player as unknown as {
                addListener?: (
                  event: string,
                  cb: (ev: { isLoaded?: boolean }) => void
                ) => { remove?: () => void };
              }
            ).addListener?.('playbackStatusUpdate', (ev) => {
              if (!ev?.isLoaded) return;
              sub?.remove?.();
              if (webSeekSubRef.current === sub) {
                webSeekSubRef.current = null;
              }
              if (
                currentEpisodeRef.current?.id === ep.id &&
                activeSourceUriRef.current === localUri
              ) {
                pendingSeekRef.current = null;
                pendingSeekEpisodeIdRef.current = null;
                void player.seekTo(seekPos, 0, 0).catch(() => {});
              }
            });
            if (sub) {
              webSeekSubRef.current = sub;
            }
          }
          void player.seekTo(seekPos, 0, 0).catch(() => {});
        } else {
          webSeekSubRef.current?.remove?.();
          webSeekSubRef.current = null;
          pendingSeekRef.current = null;
          pendingSeekEpisodeIdRef.current = null;
        }

        if (shouldPlay) {
          onPlaybackIntentChange?.(true);
          player.play();
        } else {
          onPlaybackIntentChange?.(false);
        }
        return true;
      } catch {
        activeSourceUriRef.current = prevUri;
        activeWebBlobUrlRef.current = prevBlobUrl;
        setIsPlayingLocalAudio(
          Boolean(
            prevUri &&
              (prevUri.startsWith('file://') || prevUri.startsWith('blob:'))
          )
        );
        return false;
      }
    },
    [
      activeSourceUriRef,
      activeWebBlobUrlRef,
      currentEpisodeRef,
      currentTimeRef,
      globalRateRef,
      loadTrackSeqRef,
      onPlaybackIntentChange,
      pendingSeekEpisodeIdRef,
      pendingSeekRef,
      pendingWebLocalUriRef,
      player,
      playerRef,
      setHasLocalAudioAvailable,
      setIsPlayingLocalAudio,
      statusPlayingRef,
    ]
  );

  useEffect(() => {
    return () => {
      webSeekSubRef.current?.remove?.();
      webSeekSubRef.current = null;
      if (activeWebBlobUrlRef.current) {
        revokeWebAudioPlayableUri(activeWebBlobUrlRef.current);
        activeWebBlobUrlRef.current = null;
      }
    };
  }, [activeWebBlobUrlRef]);

  useEffect(() => {
    return subscribeLocalAudioReady((epId, localUri) => {
      const curEp = currentEpisodeRef.current;
      if (!curEp || curEp.id !== epId) return;
      const isValidLocal =
        Platform.OS === 'web'
          ? isWebLocalUri(localUri)
          : isValidLocalAudioFileUri(localUri);
      if (!isValidLocal) return;
      setHasLocalAudioAvailable(true);
      if (
        activeSourceUriRef.current?.startsWith('file://') ||
        activeSourceUriRef.current?.startsWith('blob:')
      ) {
        return;
      }
      // On web, always upgrade streaming playback to the downloaded/STT-cached local blob
      // so playback and DAI timestamps stay locked to the exact transcribed audio.
      if (Platform.OS === 'web' || (currentTimeRef.current || 0) <= 2.5) {
        void switchToLocalAudio(
          currentTimeRef.current || 0,
          statusPlayingRef.current
        );
      }
    });
  }, [
    activeSourceUriRef,
    currentEpisodeRef,
    currentTimeRef,
    setHasLocalAudioAvailable,
    statusPlayingRef,
    switchToLocalAudio,
  ]);

  return { switchToLocalAudio };
}
