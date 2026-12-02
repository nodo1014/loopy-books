import { Platform } from 'react-native';
import type { SoundDetectionSensitivity, VadSegment } from '../../modules/speater-vad/src';
import { isZipRangeTrackUri, resolveWebAudioStreamUrl } from '../core/zipRangeUri';
import type { PodcastEpisode } from '../types/podcast';
import { notifyLocalAudioReady } from './localAudioEvents';
import { getExistingVadLocalAudioUri } from './vadAudioCache';
import {
  initWebDownloadIndex,
  isWebDownloadIndexReady,
  isWebLocalUri,
  readWebAudioBlob,
  saveWebTempAudioBytes,
} from './webDownloadStorage';
import {
  loadWebWaveformFromIdb,
  saveWebWaveformToIdb,
  type WebWaveformEnvelope,
} from './webVadIdb';

export type WebWaveformData = WebWaveformEnvelope;

interface SensitivityConfig {
  thresholdDb: number;
  snrMarginDb: number;
  exitHysteresisDb: number;
  backScanSeconds: number;
}

const SENSITIVITY_CONFIG: Record<SoundDetectionSensitivity, SensitivityConfig> = {
  noisy: {
    thresholdDb: -32.0,
    snrMarginDb: 12.0,
    exitHysteresisDb: 3.8,
    backScanSeconds: 0.1,
  },
  normal: {
    thresholdDb: -38.0,
    snrMarginDb: 10.0,
    exitHysteresisDb: 4.5,
    backScanSeconds: 0.12,
  },
  quiet: {
    thresholdDb: -44.0,
    snrMarginDb: 8.0,
    exitHysteresisDb: 5.0,
    backScanSeconds: 0.16,
  },
};

const FRAMES_PER_SECOND = 50;
const EPS = 1.0e-5;
const MAX_CACHED_WAVEFORMS = 12;

const waveformCache = new Map<string, WebWaveformData>();
const inFlightAnalyses = new Map<
  string,
  Promise<{ segments: VadSegment[]; duration: number }>
>();

export function isWebVadSupported(): boolean {
  return (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    typeof AudioContext !== 'undefined'
  );
}

export function hasWebCachedWaveform(mediaKey: string): boolean {
  return Boolean(mediaKey && waveformCache.has(mediaKey));
}

export function getWebWaveformData(mediaKey: string): WebWaveformData | null {
  if (!mediaKey) return null;
  return waveformCache.get(mediaKey) ?? null;
}

function storeWebWaveform(mediaKey: string, data: WebWaveformData): void {
  if (waveformCache.has(mediaKey)) {
    waveformCache.delete(mediaKey);
  } else if (waveformCache.size >= MAX_CACHED_WAVEFORMS) {
    const oldestKey = waveformCache.keys().next().value;
    if (oldestKey) waveformCache.delete(oldestKey);
  }
  waveformCache.set(mediaKey, data);
}

function amplitudeToDb(amp: number): number {
  const db = 20 * Math.log10(Math.max(amp, EPS));
  return Math.max(-100, Math.min(0, db));
}

function computeEnvelopeFromAudioBuffer(audioBuffer: AudioBuffer): WebWaveformData {
  const sampleRate = audioBuffer.sampleRate;
  const totalSamples = audioBuffer.length;
  const numChannels = Math.max(1, audioBuffer.numberOfChannels);
  const frameSamples = Math.max(1, Math.floor(sampleRate / FRAMES_PER_SECOND));
  const totalFrames = Math.max(1, Math.ceil(totalSamples / frameSamples));

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch += 1) {
    channels.push(audioBuffer.getChannelData(ch));
  }

  const rmsFrames = new Float32Array(totalFrames);
  const rmsDb = new Float32Array(totalFrames);
  const peakDb = new Float32Array(totalFrames);

  let globalPeakAmp = EPS;
  let peakDbMax = -100.0;

  for (let f = 0; f < totalFrames; f += 1) {
    const start = f * frameSamples;
    const end = Math.min(totalSamples, start + frameSamples);
    const count = Math.max(1, end - start);

    let sumSq = 0;
    let framePeak = 0;

    for (let i = start; i < end; i += 1) {
      let sample = 0;
      if (numChannels === 1) {
        sample = channels[0][i];
      } else {
        for (let ch = 0; ch < numChannels; ch += 1) {
          sample += channels[ch][i];
        }
        sample /= numChannels;
      }
      const absVal = Math.abs(sample);
      if (absVal > framePeak) framePeak = absVal;
      sumSq += sample * sample;
    }

    const rms = Math.max(EPS, Math.sqrt(sumSq / count));
    const peak = Math.max(EPS, framePeak);
    if (rms > globalPeakAmp) globalPeakAmp = rms;

    const rDb = amplitudeToDb(rms);
    const pDb = amplitudeToDb(peak);
    if (pDb > peakDbMax) peakDbMax = pDb;

    rmsFrames[f] = rms;
    rmsDb[f] = rDb;
    peakDb[f] = pDb;
  }

  const denom = Math.max(globalPeakAmp, 1.0e-4);
  const amplitudes = new Float32Array(totalFrames);
  for (let f = 0; f < totalFrames; f += 1) {
    amplitudes[f] = Math.min(1, rmsFrames[f] / denom);
  }

  return {
    amplitudes,
    rmsDb,
    peakDb,
    duration: audioBuffer.duration,
    framesPerSecond: FRAMES_PER_SECOND,
    peakDbMax,
  };
}

function splitLongBlocksAtValleys(
  blocks: { start: number; end: number }[],
  rmsDb: Float32Array,
  frameDur: number,
  targetDuration: number
): { start: number; end: number }[] {
  const totalFrames = rmsDb.length;
  const maxFrames = Math.max(6, Math.floor((targetDuration * 1.35) / frameDur));
  const minWinFrames = Math.max(3, Math.floor((targetDuration * 0.7) / frameDur));
  const halfBreathGap = Math.max(2, Math.floor(0.11 / frameDur));
  const output: { start: number; end: number }[] = [];

  for (const block of blocks) {
    let cursor = block.start;
    while (block.end - cursor > maxFrames) {
      const winStart = Math.min(block.end, cursor + minWinFrames);
      const winEnd = Math.min(block.end, cursor + maxFrames);
      let bestFrame = Math.floor((winStart + winEnd) / 2);
      let lowestDb = 100.0;

      for (let f = winStart; f <= winEnd; f += 1) {
        const prev = rmsDb[Math.max(0, f - 1)];
        const cur = rmsDb[Math.min(totalFrames - 1, f)];
        const next = rmsDb[Math.min(totalFrames - 1, f + 1)];
        const smooth = (prev + cur + next) / 3.0;
        if (smooth < lowestDb) {
          lowestDb = smooth;
          bestFrame = f;
        }
      }

      let leftEnd = Math.max(cursor + 1, bestFrame - halfBreathGap);
      while (leftEnd > cursor + 2 && rmsDb[leftEnd] <= lowestDb + 3.0) {
        leftEnd -= 1;
      }

      let rightStart = Math.min(block.end, bestFrame + halfBreathGap + 1);
      while (rightStart < block.end - 2 && rmsDb[rightStart] <= lowestDb + 3.0) {
        rightStart += 1;
      }

      output.push({ start: cursor, end: leftEnd });
      cursor = rightStart;
    }

    if (cursor <= block.end) {
      output.push({ start: cursor, end: block.end });
    }
  }

  return output;
}

export function buildWebVadSegmentsFromEnvelope(
  envelope: WebWaveformData,
  sensitivity: SoundDetectionSensitivity,
  targetDuration: number,
  minSilenceDuration = 0.18
): VadSegment[] {
  const { rmsDb, peakDb, duration, peakDbMax } = envelope;
  const totalFrames = rmsDb.length;
  if (totalFrames === 0 || duration <= 0 || peakDbMax <= -75.0) {
    return [];
  }

  const cfg = SENSITIVITY_CONFIG[sensitivity] ?? SENSITIVITY_CONFIG.normal;
  const frameDur = duration / totalFrames;

  const sortedDb = Float32Array.from(rmsDb).sort();
  const bottomCount = Math.max(1, Math.floor(totalFrames / 5));
  let bottomSum = 0;
  for (let i = 0; i < bottomCount; i += 1) {
    bottomSum += sortedDb[i];
  }
  const noiseFloorDb = bottomSum / bottomCount;
  const peakHeadroom = Math.max(-6.0, Math.min(0.0, peakDbMax + 12.0));
  const enterThreshold = Math.max(
    noiseFloorDb + cfg.snrMarginDb,
    cfg.thresholdDb + peakHeadroom
  );
  const exitThreshold = enterThreshold - cfg.exitHysteresisDb;

  const backScanFrames = Math.max(1, Math.floor(cfg.backScanSeconds / frameDur));
  const runs: { start: number; end: number }[] = [];
  let active = false;
  let runStart = 0;

  for (let idx = 0; idx < totalFrames; idx += 1) {
    const entryDb = Math.max(rmsDb[idx], peakDb[idx]);
    if (active) {
      if (rmsDb[idx] < exitThreshold) {
        runs.push({ start: runStart, end: Math.max(runStart, idx - 1) });
        active = false;
      }
    } else if (entryDb >= enterThreshold) {
      active = true;
      let back = idx;
      while (
        back > 0 &&
        back > idx - backScanFrames &&
        Math.max(rmsDb[back - 1], peakDb[back - 1]) >= exitThreshold
      ) {
        back -= 1;
      }
      runStart = back;
    }
  }
  if (active) {
    runs.push({ start: runStart, end: totalFrames - 1 });
  }

  const minSilenceFrames = Math.max(
    1,
    Math.floor(Math.max(0.12, minSilenceDuration) / frameDur)
  );
  const minSpeechFrames = Math.max(1, Math.floor(0.2 / frameDur));

  const merged: { start: number; end: number }[] = [];
  for (const run of runs) {
    const last = merged[merged.length - 1];
    if (last && run.start <= last.end + minSilenceFrames) {
      last.end = Math.max(last.end, run.end);
    } else {
      merged.push({ ...run });
    }
  }

  const filtered = merged.filter((r) => r.end - r.start >= minSpeechFrames);
  const effectiveBlocks =
    filtered.length > 0 ? filtered : [{ start: 0, end: totalFrames - 1 }];

  const splitRanges =
    targetDuration > 0.5
      ? splitLongBlocksAtValleys(
          effectiveBlocks,
          rmsDb,
          frameDur,
          Math.max(2.0, targetDuration)
        )
      : effectiveBlocks;

  const segments: VadSegment[] = [];
  for (let idx = 0; idx < splitRanges.length; idx += 1) {
    const range = splitRanges[idx];
    const rawStart = range.start * frameDur;
    const rawEnd = Math.min(duration, (range.end + 1) * frameDur);

    let leadPad = min(0.04, rawStart);
    if (idx > 0) {
      const prevRawEnd = Math.min(
        duration,
        (splitRanges[idx - 1].end + 1) * frameDur
      );
      const gap = Math.max(0, rawStart - prevRawEnd);
      leadPad = gap >= 0.1 ? Math.min(0.03, gap * 0.18) : 0;
    }

    let trailPad = Math.min(0.05, Math.max(0, duration - rawEnd));
    if (idx + 1 < splitRanges.length) {
      const nextRawStart = splitRanges[idx + 1].start * frameDur;
      const gap = Math.max(0, nextRawStart - rawEnd);
      trailPad = gap >= 0.1 ? Math.min(0.04, gap * 0.2) : 0;
    }

    const segStart = Math.max(0, rawStart - leadPad);
    const segEnd = Math.min(duration, rawEnd + trailPad);
    if (segEnd - segStart < 0.2) continue;

    segments.push({
      id: `web_vad_${idx}_${Math.round(segStart * 1000)}`,
      start: segStart,
      end: segEnd,
    });
  }

  return segments;
}

function min(a: number, b: number): number {
  return a < b ? a : b;
}

export function resegmentWebWaveform(
  mediaKey: string,
  sensitivity: SoundDetectionSensitivity,
  targetDuration: number
): VadSegment[] {
  const cached = getWebWaveformData(mediaKey);
  if (!cached) return [];
  return buildWebVadSegmentsFromEnvelope(cached, sensitivity, targetDuration);
}

export async function getCachedWebSegmentsAsync(
  mediaKey: string,
  sensitivity: SoundDetectionSensitivity,
  targetDuration: number
): Promise<VadSegment[] | null> {
  if (!isWebVadSupported() || !mediaKey) return null;

  const memCached = getWebWaveformData(mediaKey);
  if (memCached) {
    return buildWebVadSegmentsFromEnvelope(memCached, sensitivity, targetDuration);
  }

  const idbCached = await loadWebWaveformFromIdb(mediaKey);
  if (!idbCached) return null;

  storeWebWaveform(mediaKey, idbCached);
  return buildWebVadSegmentsFromEnvelope(idbCached, sensitivity, targetDuration);
}

function toWebAudioFetchUrl(rawUrl: string): string {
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

async function loadEpisodeAudioBytesForWebVad(
  episode: PodcastEpisode,
  signal: AbortSignal | undefined,
  onStage?: (stage: 'downloading' | 'analyzing', progress: number) => void
): Promise<ArrayBuffer> {
  if (!isWebDownloadIndexReady()) {
    await initWebDownloadIndex();
  }
  const existingUri = getExistingVadLocalAudioUri(episode);
  if (existingUri && isWebLocalUri(existingUri)) {
    const blob = await readWebAudioBlob(existingUri);
    if (blob && blob.size > 1024) {
      onStage?.('analyzing', 0.4);
      return blob.arrayBuffer();
    }
  }

  if (!episode.audioUrl) {
    throw new Error('오디오 URL이 없습니다.');
  }

  onStage?.('downloading', 0.05);
  const res = await fetch(toWebAudioFetchUrl(episode.audioUrl), { signal });
  if (!res.ok) {
    throw new Error(`오디오를 불러오지 못했습니다 (HTTP ${res.status})`);
  }

  const contentType = res.headers.get('content-type') || 'audio/mpeg';
  const totalBytes = Number(res.headers.get('content-length') || 0);
  let bytes: Uint8Array;

  if (!res.body) {
    bytes = new Uint8Array(await res.arrayBuffer());
  } else {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;

    while (true) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => {});
        throw new Error('VAD analysis aborted');
      }
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        received += value.byteLength;
        if (totalBytes > 0) {
          onStage?.('downloading', Math.min(0.6, 0.05 + 0.55 * (received / totalBytes)));
        }
      }
    }

    bytes = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
  }

  if (bytes.byteLength <= 1024) {
    throw new Error('오디오 데이터가 비어 있습니다.');
  }

  // Standalone ArrayBuffer copy for temp storage and decodeAudioData (which detaches its input)
  const bufferCopy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(bufferCopy).set(bytes);

  // Persist in temp web cache so STT and local playback reuse the same file
  const savedUri = await saveWebTempAudioBytes(
    episode.id,
    bufferCopy,
    contentType
  ).catch(() => null);
  if (savedUri) {
    notifyLocalAudioReady(episode.id, savedUri);
  }

  return bufferCopy.slice(0);
}

export async function analyzeWebAudioAsync(
  episode: PodcastEpisode,
  mediaKey: string,
  sensitivity: SoundDetectionSensitivity,
  targetDuration: number,
  options?: {
    signal?: AbortSignal;
    onStage?: (stage: 'downloading' | 'analyzing', progress: number) => void;
  }
): Promise<{ segments: VadSegment[]; duration: number }> {
  if (!isWebVadSupported()) {
    return { segments: [], duration: 0 };
  }

  const cached = getWebWaveformData(mediaKey);
  if (cached) {
    return {
      segments: buildWebVadSegmentsFromEnvelope(cached, sensitivity, targetDuration),
      duration: cached.duration,
    };
  }

  const existingJob = inFlightAnalyses.get(mediaKey);
  if (existingJob) {
    const res = await existingJob;
    const latestCached = getWebWaveformData(mediaKey);
    if (latestCached) {
      return {
        segments: buildWebVadSegmentsFromEnvelope(
          latestCached,
          sensitivity,
          targetDuration
        ),
        duration: latestCached.duration,
      };
    }
    return res;
  }

  const job = (async () => {
    const arrayBuffer = await loadEpisodeAudioBytesForWebVad(
      episode,
      options?.signal,
      options?.onStage
    );
    if (options?.signal?.aborted) {
      throw new Error('VAD analysis aborted');
    }

    options?.onStage?.('analyzing', 0.72);
    const ctx = new AudioContext();
    try {
      const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
      if (options?.signal?.aborted) {
        throw new Error('VAD analysis aborted');
      }
      options?.onStage?.('analyzing', 0.9);
      const envelope = computeEnvelopeFromAudioBuffer(audioBuffer);
      storeWebWaveform(mediaKey, envelope);
      void saveWebWaveformToIdb(mediaKey, envelope).catch(() => {});
      const segments = buildWebVadSegmentsFromEnvelope(
        envelope,
        sensitivity,
        targetDuration
      );
      return { segments, duration: envelope.duration };
    } finally {
      await ctx.close().catch(() => {});
    }
  })().finally(() => {
    if (inFlightAnalyses.get(mediaKey) === job) {
      inFlightAnalyses.delete(mediaKey);
    }
  });

  inFlightAnalyses.set(mediaKey, job);
  return job;
}
