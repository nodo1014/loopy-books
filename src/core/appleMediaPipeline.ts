import {
  inspectMedia,
  isAppleMediaConverterAvailable,
  MediaInspectResult,
} from '../../modules/apple-media-converter';
import { detectMediaType } from './localMediaManager';

export interface ProcessMediaResult {
  action: 'none' | 'extracted_audio' | 'failed';
  processedUri: string;
  format: 'video' | 'audio';
  mediaType: 'video' | 'audio';
  fileName: string;
  fileSize?: string;
  duration?: number;
  message?: string;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * 가져온 미디어 파일 기본 분류 (영상 재압축 없이 원본 보존)
 * - 복잡한 변환 과정을 거치지 않고 기기 기본 코덱으로 직접 재생
 */
export async function processImportedMedia(
  fileUri: string,
  fileName: string
): Promise<ProcessMediaResult> {
  const ext = (fileName.split('.').pop() || '').toLowerCase();
  const initialType = detectMediaType(fileName);

  if (['mp3', 'm4a', 'wav', 'aac', 'flac'].includes(ext) || initialType === 'audio') {
    return {
      action: 'none',
      processedUri: fileUri,
      format: 'audio',
      mediaType: 'audio',
      fileName,
    };
  }

  return {
    action: 'none',
    processedUri: fileUri,
    format: 'video',
    mediaType: 'video',
    fileName,
  };
}

export { inspectMedia, isAppleMediaConverterAvailable, MediaInspectResult };
