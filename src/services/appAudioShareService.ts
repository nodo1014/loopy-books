import { Platform, Linking } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { StorageService } from './storage';
import { formatTime } from '../data/videos';

const formatRecordingBytes = (bytes: number): string => {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};
import {
  triggerSystemBroadcastPicker,
  extractAudio128k,
  isAppleMediaConverterAvailable,
} from '../../modules/apple-media-converter';
import { ExportedFileItem, FolderItem } from '../types';

function makeTimestamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const h = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  const s = String(now.getSeconds()).padStart(2, '0');
  return `${y}${m}${d}_${h}${min}${s}`;
}

const ensureRecordingsDirectory = (): Directory | null => {
  if (Platform.OS === 'web') return null;
  try {
    const dir = new Directory(Paths.document, 'record');
    if (!dir.exists) {
      dir.create({ intermediates: true, idempotent: true });
    }
    return dir;
  } catch {
    return null;
  }
};

export interface ProcessMediaResult {
  success: boolean;
  item?: ExportedFileItem;
  error?: string;
}

export class AppAudioShareService {
  /**
   * 1. ⭐️ iOS ReplayKit 시스템 화면 방송 피커 호출 (Voice Recorder Pro / xpeater 방식)
   * 화면 방송 창 ➔ [방송 시작] 시 시스템 내부 소리를 직접 수음합니다.
   */
  static async triggerBroadcastPicker(): Promise<{ success: boolean; error?: string }> {
    return await triggerSystemBroadcastPicker();
  }

  /**
   * 2. ⭐️ 사진 앱(제어센터 화면 녹화 영상)에서 무손실 M4A 오디오 초고속 추출 및 record 폴더 등록
   */
  static async pickAndExtractFromPhotos(
    folders: FolderItem[],
    setFolders: (folders: FolderItem[]) => void
  ): Promise<ProcessMediaResult> {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['video/*'],
        copyToCacheDirectory: true,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return { success: false, error: '선택이 취소되었습니다.' };
      }

      const asset = result.assets[0];
      const videoUri = asset.uri;
      const originalFileName = asset.name || 'ScreenRecording';
      const cleanBaseName = originalFileName.replace(/\.[^.]+$/, '');
      const timestamp = makeTimestamp();
      const outputAudioName = `Record_${cleanBaseName}_${timestamp}.m4a`;

      const targetDir = ensureRecordingsDirectory();
      if (!targetDir) {
        return { success: false, error: '녹음 저장 경로를 준비할 수 없습니다.' };
      }

      let finalAudioName = outputAudioName;
      let finalSize = 0;
      let durationSeconds = 1;
      let targetFileUri = '';

      // ⭐️ 네이티브 모듈(개발 빌드) 사용 가능 시: AVAsset 기반 1초 무손실 M4A 오디오 추출
      //    Expo Go 샌드박스 환경: 비디오 파일(.mp4)을 record 폴더에 안전 복사하여 즉시 학습 지원
      const canExtractNative = isAppleMediaConverterAvailable();
      if (canExtractNative) {
        const extractResult = await extractAudio128k(videoUri, outputAudioName, 'm4a');
        if (extractResult.success && extractResult.outputUri) {
          const destinationFile = new File(targetDir, outputAudioName);
          const extractedFile = new File(extractResult.outputUri);
          await extractedFile.move(destinationFile, { overwrite: true });
          finalSize = destinationFile.size || extractResult.fileSize || 0;
          durationSeconds = Math.max(1, Math.round(extractResult.duration || 0));
          targetFileUri = destinationFile.uri;
        } else {
          // 오디오 추출 불가 시 원본 영상 파일 복사 폴백
          const fallbackName = `Record_${cleanBaseName}_${timestamp}.mp4`;
          finalAudioName = fallbackName;
          const destinationFile = new File(targetDir, fallbackName);
          const sourceFile = new File(videoUri);
          await sourceFile.copy(destinationFile);
          finalSize = destinationFile.size || 0;
          targetFileUri = destinationFile.uri;
        }
      } else {
        // Expo Go 폴백: 비디오 파일을 record 폴더에 직접 복사 등록
        const fallbackName = `Record_${cleanBaseName}_${timestamp}.mp4`;
        finalAudioName = fallbackName;
        const destinationFile = new File(targetDir, fallbackName);
        const sourceFile = new File(videoUri);
        await sourceFile.copy(destinationFile);
        finalSize = destinationFile.size || 0;
        targetFileUri = destinationFile.uri;
      }

      // ⭐️ record 폴더 찾기 or 자동 생성
      let recordFolder = folders.find((f) => f.name.toLowerCase() === 'record');
      if (!recordFolder) {
        const updatedFolders = await StorageService.saveFolder('record');
        setFolders(updatedFolders);
        recordFolder = updatedFolders.find((f) => f.name.toLowerCase() === 'record');
      }

      const isVideoFile = finalAudioName.endsWith('.mp4') || finalAudioName.endsWith('.mov');
      const updatedFiles = await StorageService.saveExportedFile({
        fileName: finalAudioName,
        format: isVideoFile ? 'video' : 'audio',
        fileUri: targetFileUri,
        fileSize: formatRecordingBytes(finalSize),
        videoTitle: `화면 녹화: ${cleanBaseName}`,
        sentenceCount: 0,
        mediaType: isVideoFile ? 'video' : 'audio',
        durationSeconds,
        duration: formatTime(durationSeconds),
        folderId: recordFolder?.id || null,
      });

      const savedItem = updatedFiles.find((f) => f.fileName === finalAudioName);
      return { success: true, item: savedItem };
    } catch (error: any) {
      console.warn('[AppAudioShareService] extract from photos error:', error);
      return { success: false, error: error?.message || '오디오 추출 중 오류가 발생했습니다.' };
    }
  }

  /**
   * 3. ⭐️ 파일 앱에서 음원/영상 파일 가져오기
   */
  static async pickAndImportFromDocuments(
    folders: FolderItem[],
    setFolders: (folders: FolderItem[]) => void
  ): Promise<ProcessMediaResult> {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['video/*', 'audio/*'],
        copyToCacheDirectory: true,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return { success: false, error: '선택이 취소되었습니다.' };
      }

      const asset = result.assets[0];
      const sourceUri = asset.uri;
      const fileName = asset.name || 'ImportedMedia';
      const ext = (fileName.split('.').pop() || '').toLowerCase();
      const isVideo = ['mp4', 'mov', 'm4v', 'avi', 'mkv', 'webm'].includes(ext);
      const timestamp = makeTimestamp();

      const targetDir = ensureRecordingsDirectory();
      if (!targetDir) {
        return { success: false, error: '녹음 저장 경로를 준비할 수 없습니다.' };
      }

      let finalAudioName = `Record_${fileName.replace(/\.[^.]+$/, '')}_${timestamp}.m4a`;
      let destinationFile = new File(targetDir, finalAudioName);
      let durationSeconds = 0;

      if (isVideo) {
        const extractResult = await extractAudio128k(sourceUri, finalAudioName, 'm4a');
        if (!extractResult.success || !extractResult.outputUri) {
          return { success: false, error: extractResult.error || '영상에서 오디오를 추출하지 못했습니다.' };
        }
        const extracted = new File(extractResult.outputUri);
        await extracted.move(destinationFile, { overwrite: true });
        durationSeconds = Math.max(1, Math.round(extractResult.duration || 0));
      } else {
        const sourceFile = new File(sourceUri);
        finalAudioName = `Record_${fileName.replace(/\.[^.]+$/, '')}_${timestamp}.${ext}`;
        destinationFile = new File(targetDir, finalAudioName);
        await sourceFile.copy(destinationFile);
      }

      const finalSize = destinationFile.size || asset.size || 0;

      let recordFolder = folders.find((f) => f.name.toLowerCase() === 'record');
      if (!recordFolder) {
        const updatedFolders = await StorageService.saveFolder('record');
        setFolders(updatedFolders);
        recordFolder = updatedFolders.find((f) => f.name.toLowerCase() === 'record');
      }

      const updatedFiles = await StorageService.saveExportedFile({
        fileName: finalAudioName,
        format: 'audio',
        fileUri: destinationFile.uri,
        fileSize: formatRecordingBytes(finalSize),
        videoTitle: fileName.replace(/\.[^.]+$/, ''),
        sentenceCount: 0,
        mediaType: 'audio',
        durationSeconds: durationSeconds > 0 ? durationSeconds : 1,
        duration: durationSeconds > 0 ? formatTime(durationSeconds) : '0:01',
        folderId: recordFolder?.id || null,
      });

      const savedItem = updatedFiles.find((f) => f.fileName === finalAudioName);
      return { success: true, item: savedItem };
    } catch (error: any) {
      console.warn('[AppAudioShareService] import from docs error:', error);
      return { success: false, error: error?.message || '파일 가져오기 중 오류가 발생했습니다.' };
    }
  }

  /**
   * 4. ⭐️ 외부 앱 실행 (공유로 보내기 유도)
   */
  static async openExternalApp(urlScheme: string): Promise<boolean> {
    try {
      const canOpen = await Linking.canOpenURL(urlScheme);
      if (canOpen) {
        await Linking.openURL(urlScheme);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }
}
