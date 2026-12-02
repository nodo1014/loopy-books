import type { DeviceCapabilityResult, TranscriptionSegment } from '../../modules/speater-vad/src';
import { isZipRangeTrackUri, resolveWebAudioStreamUrl } from '../core/zipRangeUri';
import { getCachedTranscript, isDummyTranscript, saveCachedTranscript } from '../db/storage';
import type { PodcastEpisode, TranscriptCue } from '../types/podcast';
import { notifyLocalAudioReady } from './localAudioEvents';
import { maybeAutoSaveTranscribedAudio } from './downloadService';
import { getExistingVadLocalAudioUri } from './vadAudioCache';
import {
  isWebLocalUri,
  readWebAudioBlob,
  saveWebTempAudioBytes,
} from './webDownloadStorage';
import {
  detectWebGpuSupportAsync,
  getWebWhisperModelId,
  getWebWhisperModelMeta,
  isMobileWebBrowser,
  resolveWhisperLanguageFromEpisode,
} from './webWhisperConfig';

export type STTEngineType = 'on_device';

export function resolvePlatformSTTModel(): {
  model: string;
  nativeEngine: 'apple_speech' | 'android_speech';
} {
  return { model: 'whisper_web', nativeEngine: 'apple_speech' };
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
let activeAbortController: AbortController | null = null;
let activeWorkerJobId: number | null = null;
let sharedWorker: Worker | null = null;

function getOrCreateWorker(): Worker {
  if (sharedWorker) return sharedWorker;
  if (typeof Worker === 'undefined') {
    throw new Error('이 브라우저는 Web Worker를 지원하지 않습니다.');
  }
  sharedWorker = new Worker('/workers/whisper-stt.worker.js', { type: 'module' });
  return sharedWorker;
}

function resetSharedWorker(): void {
  if (sharedWorker) {
    sharedWorker.terminate();
    sharedWorker = null;
  }
}

function clearActiveTranscriptionJob(token: number): void {
  if (activeTranscriptionJob?.token === token) {
    activeTranscriptionJob = null;
  }
}

export function getActiveTranscriptionEpisodeId(): string | null {
  return activeTranscriptionJob?.episodeId ?? null;
}

export async function getDeviceCapability(): Promise<DeviceCapabilityResult | null> {
  return null;
}

export async function checkSTTEligibility(
  episode: PodcastEpisode | null,
  sourceLangHint?: string | null
): Promise<STTEligibility> {
  const { locale, label } = resolveWhisperLanguageFromEpisode(episode, sourceLangHint);
  const canUseBrowserStt =
    typeof window !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    typeof AudioContext !== 'undefined';

  if (!canUseBrowserStt) {
    return {
      canRun: false,
      engine: 'on_device',
      model: 'none',
      displayModel: '미지원 브라우저',
      reason: '이 브라우저에서는 Web Worker 또는 AudioContext를 지원하지 않습니다.',
      isLowMemoryDevice: true,
      locale,
    };
  }

  const hasWebGpu = await detectWebGpuSupportAsync();
  const modelId = getWebWhisperModelId(hasWebGpu);
  const meta = getWebWhisperModelMeta(modelId);
  const mobile = isMobileWebBrowser();
  const backendLabel = hasWebGpu ? 'WebGPU' : 'WASM';

  return {
    canRun: true,
    engine: 'on_device',
    model: `whisper-${modelId}`,
    displayModel: `${meta.label} (${meta.sizeLabel} · ${backendLabel})`,
    reason: mobile && (modelId === 'small' || modelId === 'large-v3-turbo')
      ? `${label} · 모바일에서는 메모리 부족이 발생할 수 있어 Tiny/Base 모델을 권장합니다.`
      : `${label} 오디오: 브라우저 온디바이스 전사 (초기 1회 모델 캐시)`,
    isLowMemoryDevice: mobile,
    isUltraLowMemoryDevice: false,
    locale,
  };
}

function toAudioFetchUrl(rawUrl: string): string {
  if (isZipRangeTrackUri(rawUrl)) {
    return resolveWebAudioStreamUrl(rawUrl);
  }
  if (
    rawUrl.startsWith('blob:') ||
    rawUrl.startsWith('data:') ||
    rawUrl.startsWith('/')
  ) {
    return rawUrl;
  }
  return `/api/proxy/audio?url=${encodeURIComponent(rawUrl)}`;
}

async function fetchAudioBytesWithProgress(
  episode: PodcastEpisode,
  signal: AbortSignal,
  onProgress: (progress: number, statusText: string) => void
): Promise<{
  arrayBuffer: ArrayBuffer;
  contentType: string;
  localUri: string | null;
}> {
  const existingLocalUri = getExistingVadLocalAudioUri(episode);
  if (existingLocalUri && isWebLocalUri(existingLocalUri)) {
    onProgress(0.08, '저장된 오프라인 오디오 불러오는 중...');
    const blob = await readWebAudioBlob(existingLocalUri);
    if (blob && blob.size > 0) {
      return {
        arrayBuffer: await blob.arrayBuffer(),
        contentType: blob.type || 'audio/mpeg',
        localUri: existingLocalUri,
      };
    }
  }

  onProgress(0.03, '오디오 스트림 다운로드 중...');
  const res = await fetch(toAudioFetchUrl(episode.audioUrl), { signal });
  if (!res.ok) {
    throw new Error(`오디오를 불러오지 못했습니다 (HTTP ${res.status})`);
  }

  const contentType = res.headers.get('content-type') || 'audio/mpeg';
  const totalBytes = Number(res.headers.get('content-length') || 0);
  if (!res.body) {
    return {
      arrayBuffer: await res.arrayBuffer(),
      contentType,
      localUri: null,
    };
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  let lastReportAt = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.byteLength;
      const now = Date.now();
      if (now - lastReportAt >= 150) {
        lastReportAt = now;
        if (totalBytes > 0) {
          const ratio = Math.min(1, received / totalBytes);
          onProgress(
            0.03 + 0.1 * ratio,
            `오디오 다운로드 중... ${Math.round(ratio * 100)}%`
          );
        } else {
          const mb = (received / (1024 * 1024)).toFixed(1);
          onProgress(0.08, `오디오 다운로드 중... ${mb}MB`);
        }
      }
    }
  }

  const merged = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return {
    arrayBuffer: merged.buffer,
    contentType,
    localUri: null,
  };
}

function resampleLinearMono(
  input: Float32Array,
  fromRate: number,
  toRate: number
): Float32Array {
  if (fromRate === toRate) return input;
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[idx] ?? 0;
    const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

async function decodeToMono16k(arrayBuffer: ArrayBuffer): Promise<{
  pcm16k: Float32Array;
  durationSec: number;
}> {
  const TARGET_SAMPLE_RATE = 16000;
  let ctx: AudioContext;
  try {
    ctx = new AudioContext({ sampleRate: TARGET_SAMPLE_RATE });
  } catch {
    ctx = new AudioContext();
  }

  try {
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    const numChannels = audioBuffer.numberOfChannels;
    const length = audioBuffer.length;
    const mono = new Float32Array(length);

    if (numChannels === 1) {
      mono.set(audioBuffer.getChannelData(0));
    } else {
      for (let ch = 0; ch < numChannels; ch++) {
        const channelData = audioBuffer.getChannelData(ch);
        for (let i = 0; i < length; i++) {
          mono[i] += channelData[i] / numChannels;
        }
      }
    }

    const pcm16k =
      audioBuffer.sampleRate === TARGET_SAMPLE_RATE
        ? mono
        : resampleLinearMono(mono, audioBuffer.sampleRate, TARGET_SAMPLE_RATE);

    return {
      pcm16k,
      durationSec: audioBuffer.duration,
    };
  } finally {
    await ctx.close().catch(() => {});
  }
}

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

  if (activeTranscriptionJob) {
    cancelEpisodeTranscription();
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
    const abortController = new AbortController();
    activeAbortController = abortController;

    try {
      const eligibility = await checkSTTEligibility(episode, options?.sourceLangHint);
      if (activeTranscriptionToken !== jobToken) {
        throw new Error('받아쓰기가 취소되었습니다.');
      }
      if (!eligibility.canRun) {
        throw new Error(eligibility.reason);
      }

      const hasWebGpu = await detectWebGpuSupportAsync();
      const modelId = getWebWhisperModelId(hasWebGpu);
      const { whisperLanguage } = resolveWhisperLanguageFromEpisode(
        episode,
        options?.sourceLangHint
      );

      const fetched = await fetchAudioBytesWithProgress(
        episode,
        abortController.signal,
        emitProgress
      );
      if (activeTranscriptionToken !== jobToken) {
        throw new Error('받아쓰기가 취소되었습니다.');
      }

      emitProgress(0.14, '오디오 디코딩 중 (16kHz 변환)...');
      let decoded: { pcm16k: Float32Array; durationSec: number };
      if (fetched.localUri) {
        notifyLocalAudioReady(episode.id, fetched.localUri);
        decoded = await decodeToMono16k(fetched.arrayBuffer);
      } else {
        // Persist a copy in OPFS/IndexedDB before decodeAudioData can detach the ArrayBuffer,
        // so playback switches/seeks to the exact same audio binary used for STT.
        const [savedUri, decodedRes] = await Promise.all([
          saveWebTempAudioBytes(
            episode.id,
            fetched.arrayBuffer,
            fetched.contentType
          ),
          decodeToMono16k(fetched.arrayBuffer.slice(0)),
        ]);
        if (savedUri) {
          notifyLocalAudioReady(episode.id, savedUri);
        }
        decoded = decodedRes;
      }
      const { pcm16k, durationSec } = decoded;
      if (activeTranscriptionToken !== jobToken) {
        throw new Error('받아쓰기가 취소되었습니다.');
      }

      type WorkerPassResult =
        | {
            fallbackWasm: false;
            sentences: TranscriptionSegment[];
            audioDuration: number;
          }
        | {
            fallbackWasm: true;
            nextOffset: number;
            sentences: TranscriptionSegment[];
          };

      const runWorkerPass = (passOpts: {
        forceDevice?: 'webgpu' | 'wasm';
        startOffset?: number;
        initialSentences?: TranscriptionSegment[];
      }): Promise<WorkerPassResult> => {
        const worker = getOrCreateWorker();
        activeWorkerJobId = jobToken;

        return new Promise<WorkerPassResult>((resolve, reject) => {
          const cleanup = () => {
            worker.removeEventListener('message', handleMessage);
            worker.removeEventListener('error', handleError);
            if (activeWorkerJobId === jobToken) {
              activeWorkerJobId = null;
            }
          };

          const handleMessage = (event: MessageEvent) => {
            const data = event.data;
            if (!data || data.jobId !== jobToken) return;

            if (data.type === 'progress') {
              emitProgress(
                typeof data.progress === 'number' ? data.progress : 0.4,
                String(data.statusText || '음성 인식 중...')
              );
              return;
            }

            if (data.type === 'partial') {
              const partialCues: TranscriptCue[] = (data.sentences || []).map(
                (s: TranscriptionSegment) => ({
                  startSec: s.start,
                  endSec: s.end,
                  text: s.text,
                })
              );
              if (partialCues.length > 0) {
                emitPartial(partialCues);
              }
              if (typeof data.progress === 'number') {
                emitProgress(data.progress, String(data.statusText || '음성 인식 중...'));
              }
              return;
            }

            cleanup();
            if (data.type === 'fallback_wasm') {
              // Terminate poisoned worker so transformers.js's webInferenceChain resets cleanly.
              resetSharedWorker();
              resolve({
                fallbackWasm: true,
                nextOffset: Number(data.nextOffset || 0),
                sentences: (data.sentences || []) as TranscriptionSegment[],
              });
            } else if (data.type === 'cancelled') {
              reject(new Error('받아쓰기가 취소되었습니다.'));
            } else if (data.type === 'error') {
              resetSharedWorker();
              reject(new Error(String(data.error || '웹 음성 인식 오류가 발생했습니다.')));
            } else if (data.type === 'done') {
              resolve({
                fallbackWasm: false,
                sentences: (data.sentences || []) as TranscriptionSegment[],
                audioDuration: Number(data.audioDuration || durationSec || 0),
              });
            }
          };

          const handleError = (err: ErrorEvent) => {
            cleanup();
            resetSharedWorker();
            reject(new Error(err.message || 'Whisper Worker 실행 중 오류가 발생했습니다.'));
          };

          worker.addEventListener('message', handleMessage);
          worker.addEventListener('error', handleError);
          // Clone pcm16k without transferring ownership so a fresh WASM worker
          // can still resume from nextOffset if WebGPU fails mid-episode.
          worker.postMessage({
            type: 'transcribe',
            jobId: jobToken,
            pcm16k,
            sampleRate: 16000,
            modelId,
            language: whisperLanguage,
            ...(passOpts.forceDevice ? { forceDevice: passOpts.forceDevice } : {}),
            ...(passOpts.startOffset ? { startOffset: passOpts.startOffset } : {}),
            ...(passOpts.initialSentences?.length
              ? { initialSentences: passOpts.initialSentences }
              : {}),
          });
        });
      };

      let workerResult = await runWorkerPass({});
      if (workerResult.fallbackWasm && activeTranscriptionToken === jobToken) {
        emitProgress(
          0.35,
          'WebGPU 오류 · WASM(CPU) 모드로 안전 전환 중...'
        );
        workerResult = await runWorkerPass({
          forceDevice: 'wasm',
          startOffset: workerResult.nextOffset,
          initialSentences: workerResult.sentences,
        });
      }
      if (workerResult.fallbackWasm) {
        throw new Error('웹 음성 인식 오류가 발생했습니다.');
      }

      if (activeTranscriptionToken !== jobToken) {
        throw new Error('받아쓰기가 취소되었습니다.');
      }

      const cues: TranscriptCue[] = workerResult.sentences
        .map((s) => ({
          startSec: s.start,
          endSec: s.end,
          text: s.text,
        }))
        .filter((c) => Boolean(c.text.trim()));

      if (cues.length === 0 || isDummyTranscript(cues)) {
        throw new Error('음성을 인식하지 못했습니다.');
      }

      const transcriptUrlKey = episode.transcriptUrl || `local_stt://${episode.id}`;
      const targetLang = options?.targetLang || 'ko';
      const existingCached = getCachedTranscript(episode.id, transcriptUrlKey, targetLang);
      const measuredDuration =
        Number.isFinite(workerResult.audioDuration) && workerResult.audioDuration > 0
          ? workerResult.audioDuration
          : durationSec;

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
      if (activeAbortController === abortController) {
        activeAbortController = null;
      }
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

  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }

  if (sharedWorker && activeWorkerJobId !== null) {
    sharedWorker.postMessage({ type: 'cancel', jobId: activeWorkerJobId });
    activeWorkerJobId = null;
  }
}
