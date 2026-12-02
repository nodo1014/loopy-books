import { PermissionsAndroid, Platform } from 'react-native';
import {
  addTranscriptionPartialListener,
  addTranscriptionProgressListener,
  cancelTranscription as nativeCancelTranscription,
  getDeviceCapabilityAsync,
  transcribeAudioAsync,
  type DeviceCapabilityResult,
  type TranscriptionSegment,
} from '../../modules/speater-vad/src';
import { getExistingVadLocalAudioUri, resolveOrDownloadVadAudio } from './vadAudioCache';
import { maybeAutoSaveTranscribedAudio } from './downloadService';
import { parseVttOrSrt } from './rss/transcriptParser';
import { getCachedTranscript, isDummyTranscript, saveCachedTranscript } from '../db/storage';
import { resolveSttLanguage, type SttLanguageCode } from './sttLanguageConfig';
import {
  getNativeWhisperModelId,
  getNativeWhisperModelMeta,
} from './nativeWhisperConfig';
import {
  abortActiveNativeWhisper,
  runNativeWhisperTranscription,
} from './nativeWhisperRunner';
import type { PodcastEpisode, TranscriptCue } from '../types/podcast';

export type STTEngineType = 'on_device';

/**
 * 플랫폼별 실제 구동되는 네이티브 STT 모델 식별자 분기
 * - iOS / Android: whisper.rn (VAD 청킹 기반 온디바이스 Whisper) 우선, 불가 시 OS 내장 음성인식 폴백
 */
export function resolvePlatformSTTModel(): {
  model: string;
  nativeEngine: 'whisper_native' | 'apple_speech' | 'android_speech';
} {
  const modelId = getNativeWhisperModelId(cachedDeviceCap);
  return {
    model: `whisper-${modelId}`,
    nativeEngine: 'whisper_native',
  };
}

export interface STTEligibility {
  canRun: boolean;
  engine: STTEngineType;
  model: string;
  displayModel: string;
  reason: string;
  isLowMemoryDevice: boolean;
  isUltraLowMemoryDevice?: boolean;
  locale: string;
}

export interface TranscribeProgressCallback {
  (progress: number, statusText: string): void;
}

export interface TranscribePartialCallback {
  (partialCues: TranscriptCue[]): void;
}

let cachedDeviceCap: DeviceCapabilityResult | null = null;

export async function getDeviceCapability(): Promise<DeviceCapabilityResult | null> {
  if (cachedDeviceCap) return cachedDeviceCap;
  cachedDeviceCap = await getDeviceCapabilityAsync();
  return cachedDeviceCap;
}

/**
 * 에피소드 언어와 플랫폼/기기 능력을 평가하여 온디바이스 STT 실행 가능 여부를 판별합니다.
 */
export async function checkSTTEligibility(
  episode: PodcastEpisode | null,
  sourceLangHint?: string | null,
  overrideSttLanguage?: SttLanguageCode
): Promise<STTEligibility> {
  const cap = await getDeviceCapability();
  const isUltraLowMemory = cap?.isUltraLowMemoryDevice ?? false;
  const isLowMemory = cap?.isLowMemoryDevice ?? true;
  const modelId = getNativeWhisperModelId(cap);
  const meta = getNativeWhisperModelMeta(modelId);

  const resolved = resolveSttLanguage(episode, sourceLangHint, overrideSttLanguage);
  const locale = resolved.locale;
  const langLabel = resolved.label;

  const reason = `${langLabel} 오디오 · ${meta.qualityLabel} (첫 실행 시 ${meta.sizeLabel} 1회 다운로드)`;

  return {
    canRun: true,
    engine: 'on_device',
    model: `whisper-${modelId}`,
    displayModel: `${meta.label} (${meta.sizeLabel})`,
    reason,
    isLowMemoryDevice: isLowMemory,
    isUltraLowMemoryDevice: isUltraLowMemory,
    locale,
  };
}

/**
 * 오디오 스트림 또는 원격 URL을 로컬 캐시 파일로 확보합니다.
 * 오프라인 다운로드 및 VAD 캐시와 단일 파일을 공유해 DAI 광고 불일치를 방지합니다.
 */
async function ensureLocalAudioFile(
  audioUrl: string,
  episodeId: string,
  onProgress?: (progress: number, text: string) => void
): Promise<string> {
  if (audioUrl.startsWith('file://')) {
    return audioUrl;
  }

  const existing = getExistingVadLocalAudioUri({ id: episodeId, audioUrl });
  if (existing) {
    return existing;
  }

  onProgress?.(0.05, '오디오 다운로드 중...');
  const downloadedUri = await resolveOrDownloadVadAudio({ id: episodeId, audioUrl });
  return downloadedUri;
}

interface ActiveTranscriptionJob {
  token: number;
  episodeId: string;
  promise: Promise<TranscriptCue[]>;
  progressListeners: Set<TranscribeProgressCallback>;
  partialListeners: Set<TranscribePartialCallback>;
  lastProgress: number;
  lastStatusText: string;
  lastPartialCues: TranscriptCue[] | null;
}

let nextTranscribeToken = 1;
let activeTranscriptionToken = 0;
let activeTranscriptionJob: ActiveTranscriptionJob | null = null;

function clearActiveTranscriptionJob(token: number): void {
  if (activeTranscriptionJob?.token === token) {
    activeTranscriptionJob = null;
  }
}

export function getActiveTranscriptionEpisodeId(): string | null {
  return activeTranscriptionJob?.episodeId ?? null;
}

/**
 * 팟캐스트 에피소드 음성을 온디바이스로 받아쓰기(STT)하여 TranscriptCue[]를 생성하고 캐시에 저장합니다.
 */
export async function transcribeEpisode(
  episode: PodcastEpisode,
  options?: {
    onProgress?: TranscribeProgressCallback;
    onPartial?: TranscribePartialCallback;
    targetLang?: string;
    sourceLangHint?: string | null;
  }
): Promise<TranscriptCue[]> {
  const audioUrl = episode.audioUrl;
  if (!audioUrl) {
    throw new Error('재생할 오디오 URL이 없습니다.');
  }

  // 동일 에피소드가 이미 받아쓰기 중이면(예: 플레이어 모달 닫았다 재진입) 중복 실행 대신 기존 작업에 재연결
  if (activeTranscriptionJob && activeTranscriptionJob.episodeId === episode.id) {
    const job = activeTranscriptionJob;
    if (options?.onProgress) {
      job.progressListeners.add(options.onProgress);
      options.onProgress(job.lastProgress, job.lastStatusText);
    }
    if (options?.onPartial) {
      job.partialListeners.add(options.onPartial);
      if (job.lastPartialCues && job.lastPartialCues.length > 0) {
        options.onPartial(job.lastPartialCues);
      }
    }
    try {
      return await job.promise;
    } finally {
      if (options?.onProgress) job.progressListeners.delete(options.onProgress);
      if (options?.onPartial) job.partialListeners.delete(options.onPartial);
    }
  }

  // 다른 에피소드가 진행 중이었다면 이전 작업 취소
  if (activeTranscriptionJob) {
    activeTranscriptionToken = ++nextTranscribeToken;
    activeTranscriptionJob = null;
    abortActiveNativeWhisper();
    nativeCancelTranscription();
  }

  const jobToken = ++nextTranscribeToken;
  activeTranscriptionToken = jobToken;

  const progressListeners = new Set<TranscribeProgressCallback>();
  const partialListeners = new Set<TranscribePartialCallback>();
  if (options?.onProgress) progressListeners.add(options.onProgress);
  if (options?.onPartial) partialListeners.add(options.onPartial);

  const job: ActiveTranscriptionJob = {
    token: jobToken,
    episodeId: episode.id,
    promise: Promise.resolve([]),
    progressListeners,
    partialListeners,
    lastProgress: 0,
    lastStatusText: '받아쓰기 준비 중...',
    lastPartialCues: null,
  };

  const emitProgress = (progress: number, statusText: string) => {
    if (activeTranscriptionToken !== jobToken) return;
    job.lastProgress = progress;
    job.lastStatusText = statusText;
    job.progressListeners.forEach((cb) => cb(progress, statusText));
  };

  const emitPartial = (partialCues: TranscriptCue[]) => {
    if (activeTranscriptionToken !== jobToken) return;
    job.lastPartialCues = partialCues;
    job.partialListeners.forEach((cb) => cb(partialCues));
  };

  const runPromise = (async (): Promise<TranscriptCue[]> => {
    let progressSub: { remove: () => void } | null = null;
    let partialSub: { remove: () => void } | null = null;

    try {
      const eligibility = await checkSTTEligibility(episode, options?.sourceLangHint);
      if (activeTranscriptionToken !== jobToken) {
        throw new Error('받아쓰기가 취소되었습니다.');
      }
      if (!eligibility.canRun) {
        throw new Error(eligibility.reason);
      }

      const localFilePath = await ensureLocalAudioFile(
        audioUrl,
        episode.id,
        emitProgress
      );
      if (activeTranscriptionToken !== jobToken) {
        throw new Error('받아쓰기가 취소되었습니다.');
      }

      const cap = await getDeviceCapability();
      let cues: TranscriptCue[] = [];
      let measuredDuration = 0;

      // Primary: Cross-platform native Whisper (whisper.rn + VAD silence-aligned chunking)
      try {
        const whisperResult = await runNativeWhisperTranscription({
          localFilePath,
          locale: eligibility.locale,
          capability: cap,
          isCancelled: () => activeTranscriptionToken !== jobToken,
          onProgress: emitProgress,
          onPartialCues: emitPartial,
        });
        cues = whisperResult.cues;
        measuredDuration = whisperResult.audioDuration;
      } catch (whisperErr: any) {
        if (activeTranscriptionToken !== jobToken) {
          throw new Error('받아쓰기가 취소되었습니다.');
        }
        const msg = String(whisperErr?.message || '');
        // 모델 다운로드 실패/네트워크 오류 시 사용자에게 명확히 안내하되, OS 내장 인식이 가능하면 폴백 시도
        if (msg.includes('다운로드')) {
          throw whisperErr;
        }
        // OS native fallback (iOS SFSpeechRecognizer / Android 13+ SpeechRecognizer)
        if (Platform.OS === 'android') {
          const perm = PermissionsAndroid.PERMISSIONS.RECORD_AUDIO;
          const alreadyGranted = await PermissionsAndroid.check(perm);
          if (!alreadyGranted) {
            const status = await PermissionsAndroid.request(perm, {
              title: '마이크(오디오) 권한 필요',
              message:
                '안드로이드 기본 음성 인식 폴백을 실행하려면 마이크 권한 허용이 필요합니다.',
              buttonPositive: '허용',
              buttonNegative: '취소',
            });
            if (status !== PermissionsAndroid.RESULTS.GRANTED) {
              throw whisperErr;
            }
          }
          if (activeTranscriptionToken !== jobToken) {
            throw new Error('받아쓰기가 취소되었습니다.');
          }
        }

        progressSub = addTranscriptionProgressListener((event) => {
          emitProgress(event.progress, event.statusText);
        });

        partialSub = addTranscriptionPartialListener((event) => {
          const partial: TranscriptCue[] = event.sentences.map((s) => ({
            startSec: s.start,
            endSec: s.end,
            text: s.text,
          }));
          emitPartial(partial);
        });

        const result = await transcribeAudioAsync(localFilePath, eligibility.locale);
        if (activeTranscriptionToken !== jobToken) {
          throw new Error('받아쓰기가 취소되었습니다.');
        }
        if (!result || result.sentences.length === 0) {
          throw new Error('음성을 인식하지 못했습니다.');
        }

        const vttCues = result.vttText ? parseVttOrSrt(result.vttText) : [];
        const fallbackCues: TranscriptCue[] = result.sentences.map(
          (s: TranscriptionSegment) => ({
            startSec: s.start,
            endSec: s.end,
            text: s.text,
          })
        );
        cues =
          vttCues.length > 0 && !isDummyTranscript(vttCues) ? vttCues : fallbackCues;
        measuredDuration =
          typeof result.audioDuration === 'number' &&
          Number.isFinite(result.audioDuration) &&
          result.audioDuration > 0
            ? result.audioDuration
            : 0;
      }

      if (cues.length === 0) {
        throw new Error('음성을 인식하지 못했습니다.');
      }

      if (isDummyTranscript(cues)) {
        throw new Error('유효한 음성을 인식하지 못했습니다. (구간 더미 텍스트 방지)');
      }

      // SQLite 및 팟캐스트 캐시에 저장 (전사 시점 실제 오디오 길이 기록)
      const transcriptUrlKey = episode.transcriptUrl || `local_stt://${episode.id}`;
      const targetLang = options?.targetLang || 'ko';
      const existingCached = getCachedTranscript(episode.id, transcriptUrlKey, targetLang);
      saveCachedTranscript(
        episode.id,
        transcriptUrlKey,
        cues,
        existingCached?.translatedParagraphs ?? [],
        targetLang,
        measuredDuration
      );
      await maybeAutoSaveTranscribedAudio(episode);

      return cues;
    } finally {
      progressSub?.remove();
      partialSub?.remove();
      clearActiveTranscriptionJob(jobToken);
    }
  })();

  job.promise = runPromise;
  activeTranscriptionJob = job;

  try {
    return await runPromise;
  } finally {
    if (options?.onProgress) progressListeners.delete(options.onProgress);
    if (options?.onPartial) partialListeners.delete(options.onPartial);
  }
}

export function cancelEpisodeTranscription(): void {
  activeTranscriptionToken = ++nextTranscribeToken;
  activeTranscriptionJob = null;
  abortActiveNativeWhisper();
  nativeCancelTranscription();
}
