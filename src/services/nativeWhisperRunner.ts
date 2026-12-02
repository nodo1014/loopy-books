import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import { initWhisper, type WhisperContext } from 'whisper.rn';
import {
  exportChunkToWavAsync,
  prepareTranscriptionChunksAsync,
  type DeviceCapabilityResult,
} from '../../modules/speater-vad/src';
import { cleanTranscriptLine } from './rss/transcriptParser';
import {
  ensureNativeWhisperModelDownloaded,
  getNativeWhisperModelId,
  getNativeWhisperModelMeta,
  type NativeWhisperModelId,
} from './nativeWhisperConfig';
import type { TranscriptCue } from '../types/podcast';

let activeWhisperStop: (() => Promise<void>) | null = null;

export function abortActiveNativeWhisper(): void {
  const stop = activeWhisperStop;
  activeWhisperStop = null;
  if (stop) {
    void stop().catch(() => {});
  }
}

function sanitizeWhisperSegmentText(raw: string): string {
  const stripped = raw
    .replace(/<\|[^|>]+?\|>/g, ' ')
    .replace(/\[[^\]]*(?:blank[_\s-]*audio|inaudible|noise|silence|music|applause|laughter)[^\]]*\]/gi, ' ')
    .replace(/\([^)]*(?:blank[_\s-]*audio|inaudible|noise|silence|music|applause|laughter)[^)]*\)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped || !/[\p{L}\p{N}]/u.test(stripped)) return '';
  return cleanTranscriptLine(stripped);
}

function mergeWhisperSegmentsToSentenceCues(
  segments: { text: string; t0: number; t1: number }[],
  chunkStartSec: number,
  chunkEndSec: number
): TranscriptCue[] {
  const cues: TranscriptCue[] = [];
  let curText = '';
  let curStart = -1;
  let curEnd = -1;

  const flush = () => {
    const trimmed = curText.trim();
    if (trimmed && curStart >= 0) {
      cues.push({
        startSec: curStart,
        endSec: Math.max(curStart + 0.2, curEnd),
        text: trimmed,
      });
    }
    curText = '';
    curStart = -1;
    curEnd = -1;
  };

  for (const seg of segments) {
    const text = sanitizeWhisperSegmentText(seg.text || '');
    if (!text) continue;

    // whisper.cpp segment timestamps are in centiseconds (10ms units) relative to chunk start
    const rawStart = Math.max(0, seg.t0 * 0.01);
    const rawEnd = Math.max(rawStart + 0.1, seg.t1 * 0.01);
    const segStart = Math.min(chunkEndSec, chunkStartSec + rawStart);
    const segEnd = Math.min(chunkEndSec + 0.2, chunkStartSec + rawEnd);

    if (!curText) {
      curText = text;
      curStart = segStart;
      curEnd = segEnd;
    } else {
      const pauseSec = segStart - curEnd;
      const endsSentence = /[.!?。？！]$/.test(curText);
      if (endsSentence || pauseSec > 1.0 || curText.length >= 110) {
        flush();
        curText = text;
        curStart = segStart;
        curEnd = segEnd;
      } else {
        curText = `${curText} ${text}`;
        curEnd = Math.max(curEnd, segEnd);
      }
    }
  }
  flush();
  return cues;
}

function deleteTempWavSafely(wavPath: string | null): void {
  if (!wavPath) return;
  try {
    const uri = wavPath.startsWith('file://') ? wavPath : `file://${wavPath}`;
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // ignore temp file cleanup error
  }
}

export async function runNativeWhisperTranscription(params: {
  localFilePath: string;
  locale: string;
  capability: DeviceCapabilityResult | null;
  modelIdOverride?: NativeWhisperModelId;
  isCancelled: () => boolean;
  onProgress: (progress: number, statusText: string) => void;
  onPartialCues: (cues: TranscriptCue[]) => void;
}): Promise<{ cues: TranscriptCue[]; audioDuration: number; modelId: NativeWhisperModelId }> {
  const {
    localFilePath,
    locale,
    capability,
    modelIdOverride,
    isCancelled,
    onProgress,
    onPartialCues,
  } = params;

  const modelId = modelIdOverride ?? getNativeWhisperModelId(capability);
  const meta = getNativeWhisperModelMeta(modelId);

  onProgress(0.06, `${meta.label} (${meta.sizeLabel}) 준비 중...`);
  const modelUri = await ensureNativeWhisperModelDownloaded(modelId, (msg) => {
    if (!isCancelled()) onProgress(0.08, msg);
  });

  if (isCancelled()) {
    throw new Error('받아쓰기가 취소되었습니다.');
  }

  onProgress(0.12, '음성 구간(VAD) 분석 중...');
  const vadPrep = await prepareTranscriptionChunksAsync(localFilePath);
  if (isCancelled()) {
    throw new Error('받아쓰기가 취소되었습니다.');
  }
  if (!vadPrep || vadPrep.chunks.length === 0) {
    throw new Error('오디오에서 음성 구간을 감지하지 못했습니다.');
  }

  onProgress(0.16, `${meta.label} 모델 로딩 중...`);
  let whisperContext: WhisperContext | null = null;
  try {
    whisperContext = await initWhisper({
      filePath: modelUri,
      useGpu: Platform.OS === 'ios',
      useCoreMLIos: false,
    });

    if (isCancelled()) {
      throw new Error('받아쓰기가 취소되었습니다.');
    }

    const langCode = locale.split('-')[0].toLowerCase() || 'en';
    const allCues: TranscriptCue[] = [];
    const totalChunks = vadPrep.chunks.length;
    let promptTail = '';

    for (let idx = 0; idx < totalChunks; idx += 1) {
      if (isCancelled()) {
        throw new Error('받아쓰기가 취소되었습니다.');
      }

      const chunk = vadPrep.chunks[idx];
      const baseFraction = 0.18 + (0.80 * idx) / totalChunks;
      onProgress(
        Math.min(0.97, baseFraction),
        `${meta.shortLabel} 받아쓰기 중 (${idx + 1}/${totalChunks})`
      );

      let wavPath: string | null = null;
      try {
        wavPath = await exportChunkToWavAsync(
          localFilePath,
          chunk.start,
          chunk.end
        );
        if (!wavPath || isCancelled()) {
          if (isCancelled()) throw new Error('받아쓰기가 취소되었습니다.');
          continue;
        }

        const { stop, promise } = whisperContext.transcribe(wavPath, {
          language: langCode,
          translate: false,
          maxThreads: capability?.isLowMemoryDevice ? 2 : 4,
          beamSize: 1,
          bestOf: 1,
          temperature: 0,
          ...(promptTail ? { prompt: promptTail } : {}),
        });
        activeWhisperStop = stop;

        const result = await promise;
        activeWhisperStop = null;

        if (isCancelled() || result.isAborted) {
          throw new Error('받아쓰기가 취소되었습니다.');
        }

        const chunkCues = mergeWhisperSegmentsToSentenceCues(
          result.segments || [],
          chunk.start,
          chunk.end
        );
        if (chunkCues.length > 0) {
          allCues.push(...chunkCues);
          promptTail = allCues[allCues.length - 1].text.slice(-100);
          onPartialCues([...allCues]);
        }
      } finally {
        activeWhisperStop = null;
        deleteTempWavSafely(wavPath);
      }
    }

    onProgress(0.99, '자막 저장 중...');
    return {
      cues: allCues,
      audioDuration: vadPrep.audioDuration,
      modelId,
    };
  } finally {
    activeWhisperStop = null;
    if (whisperContext) {
      try {
        await whisperContext.release();
      } catch {
        // ignore context release error
      }
    }
  }
}
