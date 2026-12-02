import { Sentence } from '../types';
import { TranslationService } from '../services/translation';

// Safe runtime detection for expo-speech-recognition
let ExpoSpeechRecognitionModule: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const speechModule = require('expo-speech-recognition');
  ExpoSpeechRecognitionModule = speechModule?.ExpoSpeechRecognitionModule;
} catch {
  ExpoSpeechRecognitionModule = null;
}

export interface OnDeviceSubtitleOptions {
  lang?: string; // e.g. 'en-US', 'ko-KR', 'ja-JP'
  targetLang?: string; // e.g. 'ko'
  requiresOnDevice?: boolean;
  /** 안전 타임아웃 (기본 45초). 긴 녹음 파일은 더 크게 지정 */
  timeoutMs?: number;
  onStatusUpdate?: (status: string) => void;
  onProgress?: (progressPercent: number) => void;
}

/**
 * Check if on-device speech recognition is available in current runtime.
 */
export async function isSpeechRecognitionAvailable(): Promise<boolean> {
  if (!ExpoSpeechRecognitionModule) return false;
  try {
    const isAvail = await ExpoSpeechRecognitionModule.isAvailable();
    return Boolean(isAvail);
  } catch {
    return false;
  }
}

/**
 * Clean segment text and combine small tokens into natural sentence chunks.
 */
function groupSegmentsIntoSentences(segments: any[]): Sentence[] {
  if (!Array.isArray(segments) || segments.length === 0) return [];

  const sentences: Sentence[] = [];
  let currentGroup: { start: number; end: number; words: string[] } | null = null;

  for (const seg of segments) {
    const text = (seg.segment || '').trim();
    if (!text) continue;

    const start = Math.max(0, (seg.startTimeMillis || 0) / 1000);
    const end = Math.max(start + 0.3, (seg.endTimeMillis || 0) / 1000);

    if (!currentGroup) {
      currentGroup = { start, end, words: [text] };
    } else {
      const gap = start - currentGroup.end;
      const endsWithPunct = /[.?!]$/.test(currentGroup.words.join(' '));
      const isTooLong = currentGroup.end - currentGroup.start >= 4.5; // ~4.5 seconds max chunk

      if (gap > 0.8 || endsWithPunct || isTooLong) {
        // Finalize current group
        sentences.push({
          id: sentences.length + 1,
          start: Math.round(currentGroup.start * 10) / 10,
          end: Math.round(currentGroup.end * 10) / 10,
          text: currentGroup.words.join(' ')
        });
        currentGroup = { start, end, words: [text] };
      } else {
        currentGroup.words.push(text);
        currentGroup.end = Math.max(currentGroup.end, end);
      }
    }
  }

  if (currentGroup && currentGroup.words.length > 0) {
    sentences.push({
      id: sentences.length + 1,
      start: Math.round(currentGroup.start * 10) / 10,
      end: Math.round(currentGroup.end * 10) / 10,
      text: currentGroup.words.join(' ')
    });
  }

  return sentences;
}

/**
 * Run on-device speech recognition on local media file and automatically translate to Korean.
 * Returns fully formed dual-subtitle Sentence[] array.
 */
export async function generateOnDeviceSubtitles(
  fileUri: string,
  options?: OnDeviceSubtitleOptions
): Promise<Sentence[]> {
  if (!ExpoSpeechRecognitionModule) {
    console.warn('[OnDeviceASR] ExpoSpeechRecognitionModule is not available');
    return [];
  }

  try {
    options?.onStatusUpdate?.('음성 인식 권한 확인 중...');
    const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!perm.granted) {
      console.warn('[OnDeviceASR] Speech recognition permission denied');
      return [];
    }

    options?.onStatusUpdate?.('온디바이스 음성 인식 시작...');

    return new Promise<Sentence[]>((resolve) => {
      let isSettled = false;
      let recognizedSegments: any[] = [];
      let finalTranscript = '';

      const timeout = setTimeout(() => {
        if (!isSettled) {
          isSettled = true;
          cleanup();
          finishProcessing(recognizedSegments, finalTranscript).then(resolve);
        }
      }, options?.timeoutMs ?? 45000); // 기본 45초 안전 타임아웃

      const resultSub = ExpoSpeechRecognitionModule.addListener('result', (event: any) => {
        if (event?.results && event.results.length > 0) {
          finalTranscript = event.results[0]?.transcript || '';
          if (Array.isArray(event.results[0]?.segments) && event.results[0].segments.length > 0) {
            recognizedSegments = event.results[0].segments;
          }
        }
        if (event?.isFinal) {
          if (!isSettled) {
            isSettled = true;
            clearTimeout(timeout);
            cleanup();
            finishProcessing(recognizedSegments, finalTranscript).then(resolve);
          }
        }
      });

      const errorSub = ExpoSpeechRecognitionModule.addListener('error', (err: any) => {
        console.warn('[OnDeviceASR] Recognition error:', err);
        if (!isSettled) {
          isSettled = true;
          clearTimeout(timeout);
          cleanup();
          finishProcessing(recognizedSegments, finalTranscript).then(resolve);
        }
      });

      const endSub = ExpoSpeechRecognitionModule.addListener('end', () => {
        if (!isSettled) {
          isSettled = true;
          clearTimeout(timeout);
          cleanup();
          finishProcessing(recognizedSegments, finalTranscript).then(resolve);
        }
      });

      function cleanup() {
        try {
          resultSub?.remove?.();
          errorSub?.remove?.();
          endSub?.remove?.();
          ExpoSpeechRecognitionModule.stop?.();
        } catch {}
      }

      // Start recognition on local audio source
      try {
        ExpoSpeechRecognitionModule.start({
          lang: options?.lang || 'en-US',
          requiresOnDeviceRecognition: options?.requiresOnDevice ?? true,
          audioSource: {
            uri: fileUri
          }
        });
      } catch (startErr) {
        console.warn('[OnDeviceASR] Failed to start recognition on audio file:', startErr);
        if (!isSettled) {
          isSettled = true;
          clearTimeout(timeout);
          cleanup();
          resolve([]);
        }
      }
    });
  } catch (error) {
    console.warn('[OnDeviceASR] Error during on-device subtitle generation:', error);
    return [];
  }

  async function finishProcessing(segments: any[], transcript: string): Promise<Sentence[]> {
    let baseSentences: Sentence[] = [];

    if (segments && segments.length > 0) {
      baseSentences = groupSegmentsIntoSentences(segments);
    } else if (transcript && transcript.trim()) {
      // Fallback: single block or split by punctuation
      baseSentences = [
        {
          id: 1,
          start: 0.0,
          end: 5.0,
          text: transcript.trim()
        }
      ];
    }

    if (baseSentences.length === 0) return [];

    options?.onStatusUpdate?.('온디바이스 번역 진행 중 (2중 자막)...');

    // Translate each sentence to Korean using On-Device Translation Service
    const targetLang = options?.targetLang || 'ko';
    const enrichedSentences: Sentence[] = [];

    for (let i = 0; i < baseSentences.length; i++) {
      const s = baseSentences[i];
      try {
        const translatedKo = await TranslationService.translateText(s.text, targetLang);
        enrichedSentences.push({
          ...s,
          ko: translatedKo || undefined
        });
      } catch {
        enrichedSentences.push(s);
      }
    }

    return enrichedSentences;
  }
}
