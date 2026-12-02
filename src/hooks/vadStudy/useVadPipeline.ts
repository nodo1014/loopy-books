import { useEffect, useMemo, useState } from 'react';

import {
  addAnalysisProgressListener,
  addPartialSegmentsListener,
  analyzeAudioAsync,
  cancelAnalysis,
  getCachedSegmentsAsync,
  hasCachedWaveform,
  isSpeaterVadSupported,
  resegmentAsync,
  type VadSegment,
} from '../../../modules/speater-vad/src';
import {
  getCachedTranscript,
  getChannelStudyMode,
  subscribeTranscriptCacheChange,
} from '../../db/storage';
import { resolveOrDownloadVadAudio } from '../../services/vadAudioCache';
import {
  getVadMediaKey,
  timedCuesToVadSegments,
  type SoundDetectionSensitivity,
} from '../../services/vadService';
import {
  analyzeWebAudioAsync,
  getCachedWebSegmentsAsync,
  hasWebCachedWaveform,
  isWebVadSupported,
  resegmentWebWaveform,
} from '../../services/webVadService';
import type { PodcastChannel, PodcastEpisode } from '../../types/podcast';
import { EMPTY_SEGMENTS, type VadStatus } from './types';

interface UseVadPipelineArgs {
  currentEpisode: PodcastEpisode | null;
  currentChannel: PodcastChannel | null;
  durationSec: number;
  isPro: boolean;
  vadSensitivity: SoundDetectionSensitivity;
  vadTargetInterval: number;
  onEpisodeReset: () => void;
}

export function useVadPipeline({
  currentEpisode,
  currentChannel,
  durationSec,
  isPro,
  vadSensitivity,
  vadTargetInterval,
  onEpisodeReset,
}: UseVadPipelineArgs) {
  const [studyModeEnabled, setStudyModeEnabled] = useState(false);
  const [vadStatus, setVadStatus] = useState<VadStatus>('idle');
  const [vadProgress, setVadProgress] = useState(0);
  const [vadError, setVadError] = useState<string | null>(null);
  const [rawVadSegments, setRawVadSegments] = useState<VadSegment[]>([]);
  const [transcriptVersion, setTranscriptVersion] = useState(0);

  const studyModeActive = isPro && studyModeEnabled && currentEpisode != null;

  const currentMediaKey = useMemo(
    () => (currentEpisode ? getVadMediaKey(currentEpisode) : ''),
    [currentEpisode]
  );

  // Sync studyModeEnabled from per-channel persisted setting whenever channel/episode changes
  const currentEpisodeId = currentEpisode?.id ?? null;
  const currentEpisodeChannelId = currentEpisode?.channelId ?? null;
  const currentChannelId = currentChannel?.id ?? null;

  useEffect(() => {
    onEpisodeReset();
    let cancelled = false;
    const saved = currentEpisodeId
      ? getChannelStudyMode(
          currentChannel ?? currentEpisodeChannelId ?? ''
        )
      : false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      setStudyModeEnabled(saved);
      setRawVadSegments([]);
      setVadStatus('idle');
      setVadProgress(0);
      setVadError(null);
    });
    return () => {
      cancelled = true;
    };
  }, [
    currentEpisodeId,
    currentEpisodeChannelId,
    currentChannelId,
    currentChannel,
    onEpisodeReset,
  ]);

  // Re-evaluate timed transcript fallback whenever the active episode's transcript cache updates
  useEffect(() => {
    const epId = currentEpisode?.id;
    if (!epId) return;
    return subscribeTranscriptCacheChange((updatedEpId) => {
      if (updatedEpId === epId) {
        setTranscriptVersion((v) => v + 1);
      }
    });
  }, [currentEpisode?.id]);

  // Listen to partial native VAD segment updates during decode
  useEffect(() => {
    if (!studyModeActive || !currentMediaKey || !isSpeaterVadSupported()) {
      return;
    }
    const sub = addPartialSegmentsListener((event) => {
      if (event.mediaKey === currentMediaKey && event.segments.length > 0) {
        setRawVadSegments(event.segments);
        setVadProgress(event.progress);
      }
    });
    return () => {
      sub?.remove();
    };
  }, [studyModeActive, currentMediaKey]);

  // Listen to native parallel-analysis chunk progress (0 ~ 0.98)
  useEffect(() => {
    if (!studyModeActive || !currentMediaKey || !isSpeaterVadSupported()) {
      return;
    }
    const sub = addAnalysisProgressListener((event) => {
      if (event.mediaKey === currentMediaKey) {
        setVadProgress(event.progress);
      }
    });
    return () => {
      sub?.remove();
    };
  }, [studyModeActive, currentMediaKey]);

  // Auto-download + analyze when studyModeActive turns ON (Native VAD or Web Audio VAD)
  useEffect(() => {
    if (!studyModeActive || !currentEpisode || !currentMediaKey) {
      cancelAnalysis(null);
      let cancelled = false;
      if (!studyModeActive) {
        void Promise.resolve().then(() => {
          if (cancelled) return;
          setVadStatus('idle');
          setVadProgress(0);
          setVadError(null);
        });
      }
      return () => {
        cancelled = true;
      };
    }

    const nativeSupported = isSpeaterVadSupported();
    const webSupported = !nativeSupported && isWebVadSupported();

    if (!nativeSupported && !webSupported) {
      let cancelled = false;
      void Promise.resolve().then(() => {
        if (!cancelled) {
          setVadStatus('idle');
        }
      });
      return () => {
        cancelled = true;
      };
    }

    const abortController = new AbortController();
    let cancelled = false;

    const runPipeline = async () => {
      try {
        setVadError(null);

        if (webSupported) {
          const cachedWebSegs = await getCachedWebSegmentsAsync(
            currentMediaKey,
            vadSensitivity,
            vadTargetInterval
          );
          if (cancelled) return;
          if (cachedWebSegs && cachedWebSegs.length > 0) {
            setRawVadSegments(cachedWebSegs);
            setVadStatus('ready');
            setVadProgress(1);
            return;
          }

          setVadStatus('downloading');
          setVadProgress(0);
          const result = await analyzeWebAudioAsync(
            currentEpisode,
            currentMediaKey,
            vadSensitivity,
            vadTargetInterval,
            {
              signal: abortController.signal,
              onStage: (stage, progress) => {
                if (cancelled) return;
                setVadStatus(stage);
                setVadProgress(progress);
              },
            }
          );
          if (cancelled) return;
          setRawVadSegments(result.segments);
          setVadStatus('ready');
          setVadProgress(1);
          return;
        }

        // 1. Fast path: already analyzed & cached on disk/memory
        const cachedSegments = await getCachedSegmentsAsync(
          currentMediaKey,
          vadSensitivity,
          vadTargetInterval
        );
        if (cancelled) return;
        if (cachedSegments && cachedSegments.length > 0) {
          setRawVadSegments(cachedSegments);
          setVadStatus('ready');
          setVadProgress(1);
          return;
        }

        // 2. Background download to dedicated LRU vad_audio cache (reusing explicit downloads)
        setVadStatus('downloading');
        setVadProgress(0);
        const localUri = await resolveOrDownloadVadAudio(
          currentEpisode,
          abortController.signal
        );
        if (cancelled) return;

        // 3. Native AVAssetReader + vDSP RMS/Peak VAD analysis
        setVadStatus('analyzing');
        const result = await analyzeAudioAsync(
          localUri,
          currentMediaKey,
          vadSensitivity,
          vadTargetInterval
        );
        if (cancelled || !result) return;

        setRawVadSegments(result.segments);
        setVadStatus('ready');
        setVadProgress(1);
      } catch (err) {
        if (cancelled || abortController.signal.aborted) return;
        const message =
          err instanceof Error ? err.message : '음성 구간 분석에 실패했습니다.';
        if (!message.includes('aborted') && !message.includes('cancelled')) {
          setVadError(message);
          setVadStatus('error');
        }
      }
    };

    void runPipeline();

    return () => {
      cancelled = true;
      abortController.abort();
      if (nativeSupported) {
        cancelAnalysis(currentMediaKey);
      }
    };
    // Note: sensitivity/targetInterval re-segmentation is handled cleanly below without re-downloading
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studyModeActive, currentEpisode?.id, currentMediaKey]);

  // Fast <5ms re-segmentation when sensitivity or target interval changes on cached waveform
  useEffect(() => {
    if (!studyModeActive || !currentMediaKey) {
      return;
    }

    if (isSpeaterVadSupported()) {
      if (!hasCachedWaveform(currentMediaKey)) {
        return;
      }
      let cancelled = false;
      void (async () => {
        try {
          const nextSegs = await resegmentAsync(
            currentMediaKey,
            vadSensitivity,
            vadTargetInterval
          );
          if (!cancelled && nextSegs.length > 0) {
            setRawVadSegments(nextSegs);
            setVadStatus('ready');
            setVadProgress(1);
          }
        } catch {
          // non-fatal
        }
      })();
      return () => {
        cancelled = true;
      };
    }

    if (isWebVadSupported() && hasWebCachedWaveform(currentMediaKey)) {
      let cancelled = false;
      void Promise.resolve().then(() => {
        if (cancelled) return;
        const nextSegs = resegmentWebWaveform(
          currentMediaKey,
          vadSensitivity,
          vadTargetInterval
        );
        if (nextSegs.length > 0) {
          setRawVadSegments(nextSegs);
          setVadStatus('ready');
          setVadProgress(1);
        }
      });
      return () => {
        cancelled = true;
      };
    }
  }, [studyModeActive, currentMediaKey, vadSensitivity, vadTargetInterval]);

  // Expose real VAD segments, or timed transcript/STT cues while downloading/analyzing
  const timedFallbackSegments = useMemo(() => {
    // Include transcriptVersion so cache writes (RSS fetch or Whisper STT) immediately populate segments
    void transcriptVersion;
    if (!studyModeActive || rawVadSegments.length > 0 || !currentEpisode?.id) {
      return EMPTY_SEGMENTS;
    }
    const cached =
      (currentEpisode.transcriptUrl
        ? getCachedTranscript(currentEpisode.id, currentEpisode.transcriptUrl)
        : null) ??
      getCachedTranscript(currentEpisode.id, `local_stt://${currentEpisode.id}`);
    if (!cached?.cues?.length) {
      return EMPTY_SEGMENTS;
    }
    return timedCuesToVadSegments(cached.cues, durationSec);
  }, [
    studyModeActive,
    rawVadSegments.length,
    currentEpisode?.id,
    currentEpisode?.transcriptUrl,
    durationSec,
    transcriptVersion,
  ]);

  const segments = useMemo(
    () =>
      studyModeActive
        ? rawVadSegments.length > 0
          ? rawVadSegments
          : timedFallbackSegments
        : EMPTY_SEGMENTS,
    [studyModeActive, rawVadSegments, timedFallbackSegments]
  );

  return {
    studyModeEnabled,
    setStudyModeEnabled,
    studyModeActive,
    vadStatus,
    setVadStatus,
    vadProgress,
    setVadProgress,
    vadError,
    setVadError,
    currentMediaKey,
    rawVadSegments,
    setRawVadSegments,
    segments,
  };
}
