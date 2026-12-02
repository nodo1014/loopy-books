import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { ExportedFileItem } from '../types';
import {
  generateOnDeviceSubtitles,
  isSpeechRecognitionAvailable,
} from '../core/onDeviceSubtitleGenerator';
import { sentencesToSrt } from '../core/srtManager';
import { StorageService } from './storage';

// ⭐️ expo-file-system 신규 API는 웹 미지원 → 모듈 로드 시점이 아니라 사용 시점에 지연 생성
let recordingsDirectoryCache: Directory | null | undefined;
const getRecordingsDirectory = (): Directory | null => {
  if (Platform.OS === 'web') return null;
  if (recordingsDirectoryCache !== undefined) return recordingsDirectoryCache;
  try {
    recordingsDirectoryCache = new Directory(Paths.document, 'record');
  } catch {
    recordingsDirectoryCache = null;
  }
  return recordingsDirectoryCache;
};

export const toSpeechLanguageTag = (lang?: string | null): string => {
  const code = (lang || 'en').toLowerCase().slice(0, 2);
  if (code === 'ko') return 'ko-KR';
  if (code === 'ja') return 'ja-JP';
  if (code === 'zh') return 'zh-CN';
  return 'en-US';
};

const normalizeLanguage = (lang?: string | null): 'ko' | 'en' | 'ja' => {
  const code = (lang || 'en').toLowerCase().slice(0, 2);
  if (code === 'ko') return 'ko';
  if (code === 'ja') return 'ja';
  return 'en';
};

export interface RecordingTranscriptionResult {
  files: ExportedFileItem[];
  sentenceCount: number;
}

/**
 * ⭐️ 녹음 파일을 온디바이스 음성인식으로 전사해
 *    파일함에 SRT를 만들고 녹음 파일과 자동 연결합니다.
 */
export async function transcribeRecordingToLibrary(
  audio: ExportedFileItem,
  options: {
    lang?: string | null;
    targetLang?: string | null;
    timeoutMs?: number;
  }
): Promise<RecordingTranscriptionResult | null> {
  if (!audio.fileUri) return null;
  if (!(await isSpeechRecognitionAvailable())) return null;

  const recordingsDir = getRecordingsDirectory();
  if (!recordingsDir) return null;

  const sentences = await generateOnDeviceSubtitles(audio.fileUri, {
    lang: toSpeechLanguageTag(options.lang),
    targetLang: normalizeLanguage(options.targetLang),
    timeoutMs: options.timeoutMs,
  });

  if (!sentences || sentences.length === 0) return null;

  try {
    if (!recordingsDir.exists) {
      recordingsDir.create({ intermediates: true, idempotent: true });
    }
  } catch {}

  const base = audio.fileName.replace(/\.[^.]+$/, '');
  let srtFileName = `${base}.srt`;
  let index = 2;
  try {
    while (new File(recordingsDir, srtFileName).exists && index < 100) {
      srtFileName = `${base}_${index}.srt`;
      index += 1;
    }
  } catch {}

  const srtText = sentencesToSrt(sentences);
  const srtFile = new File(recordingsDir, srtFileName);
  try {
    if (srtFile.exists) srtFile.delete();
    srtFile.create({ intermediates: true, overwrite: true });
    await srtFile.write(srtText);
  } catch (error) {
    console.warn('[RecordingTranscription] SRT write failed:', error);
    return null;
  }

  const srtSize = Math.max(srtFile.size, srtText.length, 1);

  let files = await StorageService.saveExportedFile({
    fileName: srtFileName,
    format: 'srt',
    fileUri: srtFile.uri,
    fileSize: `${Math.max(1, Math.round(srtSize / 1024))} KB`,
    videoTitle: audio.videoTitle || '오디오',
    sentenceCount: sentences.length,
    sentences,
  });

  const srtItem = files.find((file) => file.fileName === srtFileName);
  if (!srtItem) return null;

  files = await StorageService.updateExportedFile(audio.id, {
    pairedSubtitleId: srtItem.id,
    pairedSubtitleUri: srtItem.fileUri,
    pairedSubtitleFormat: 'srt',
    sentenceCount: sentences.length,
  });

  return { files, sentenceCount: sentences.length };
}
