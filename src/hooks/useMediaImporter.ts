import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as VideoThumbnails from 'expo-video-thumbnails';
import * as Haptics from 'expo-haptics';
import { ExportedFileItem, FolderItem } from '../types';
import {
  detectMediaType,
  findAutoMatchingSubtitle,
  getBaseFileName,
  isMatchingSubtitleName,
  parseSubtitleFile,
} from '../core/localMediaManager';
import { resolveAudioMetadataAndArtwork } from '../core/audioMetadataHelper';
import {
  processImportedMedia,
} from '../core/appleMediaPipeline';
import { formatBytes } from '../components/libraryUtils';

interface UseMediaImporterProps {
  exportedFiles: ExportedFileItem[];
  folders?: FolderItem[];
  onImportFiles?: (files: ExportedFileItem[]) => void | Promise<void>;
  onUpdateExportedFile?: (file: ExportedFileItem) => void;
  onImportStart?: () => void;
}

// ⭐️ expo-document-picker는 네이티브에 단 하나의 선택 세션만 허용한다.
// 훅 인스턴스(리마운트 포함)와 무관하게 중복 호출을 막기 위해 모듈 스코프에 둔다.
let isPickerSessionActive = false;

function isPickingInProgressError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /document picking in progress/i.test(message);
}

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export function useMediaImporter({
  exportedFiles,
  folders,
  onImportFiles,
  onUpdateExportedFile,
  onImportStart,
}: UseMediaImporterProps) {
  const [isImporting, setIsImporting] = useState(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const handleImportFiles = useCallback(async (targetFolderIdOrLegacyType?: any, maybeTargetFolderId?: string | null) => {
    if (isPickerSessionActive) return;
    isPickerSessionActive = true;
    setIsImporting(true);
    const targetFolderId = typeof targetFolderIdOrLegacyType === 'string' && (targetFolderIdOrLegacyType === 'all' || targetFolderIdOrLegacyType === 'media')
      ? (maybeTargetFolderId ?? null)
      : (typeof targetFolderIdOrLegacyType === 'string' ? targetFolderIdOrLegacyType : null);

    try {
      onImportStart?.();
      // ⭐️ 다중 파일 선택 지원 (multiple: true)
      const pickerOptions = {
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: true,
      } as const;

      let res: DocumentPicker.DocumentPickerResult;
      try {
        res = await DocumentPicker.getDocumentAsync(pickerOptions);
      } catch (error) {
        if (!isPickingInProgressError(error)) throw error;
        // 이전 선택 시트가 아직 네이티브에서 정리 중일 수 있으므로 잠시 뒤 한 번만 재시도한다.
        await sleep(800);
        res = await DocumentPicker.getDocumentAsync(pickerOptions);
      }

      if (res.canceled || !res.assets || res.assets.length === 0) return;

      // ⭐️ 파일 선택기에서 [열기]를 누르면 불필요한 이중 확인 팝업 없이 즉시 다이렉트 가져오기 진행
      const newItems: ExportedFileItem[] = [];

      const mediaDir = `${FileSystem.documentDirectory}LoopyMedia/`;
      try {
        if (FileSystem.documentDirectory) {
          const dirInfo = await FileSystem.getInfoAsync(mediaDir);
          if (!dirInfo.exists) {
            await FileSystem.makeDirectoryAsync(mediaDir, { intermediates: true });
          }
        }
      } catch {}

      for (const asset of res.assets) {
        let fileName = asset.name;
        let fileUri = asset.uri;

        // ⭐️ 영구 저장소(LoopyMedia)로 복사하여 앱 재빌드/재설치/OS 캐시 정리에도 영구 보존
        if (FileSystem.documentDirectory && asset.uri) {
          const safeName = fileName.replace(/[^a-zA-Z0-9._\-\uAC00-\uD7A3]/g, '_');
          const destUri = `${mediaDir}${Date.now()}_${safeName}`;
          try {
            await FileSystem.copyAsync({ from: asset.uri, to: destUri });
            fileUri = destUri;
          } catch (copyErr) {
            console.warn('Failed to copy file to LoopyMedia permanent storage:', copyErr);
          }
        }

        let detected = detectMediaType(fileName, asset.mimeType);
        const ext = (fileName.split('.').pop() || '').toLowerCase();
        let format: ExportedFileItem['format'] = 'txt';
        let fileSize = asset.size ? formatBytes(asset.size) : undefined;
        let durationSeconds: number | undefined;

        if (detected === 'video' || detected === 'audio') {
          try {
            const processed = await processImportedMedia(fileUri, fileName);
            if (processed.action === 'extracted_audio') {
              fileUri = processed.processedUri;
              fileName = processed.fileName;
              detected = 'audio';
              format = 'audio';
              fileSize = processed.fileSize || fileSize;
              durationSeconds = processed.duration;
            }
          } catch (error) {
            console.warn('Auto media pipeline error:', error);
          }
        }

        if (ext === 'smi') format = 'smi';
        else if (ext === 'srt') format = 'srt';
        else if (ext === 'lrc') format = 'lrc';
        else if (ext === 'pdf') format = 'pdf';
        else if (ext === 'txt') format = 'txt';
        else if (ext === 'csv') format = 'csv';
        else if (ext === 'epub') format = 'epub';
        else if (detected === 'audio') format = 'audio';
        else if (detected === 'video') format = 'video';
        else format = detected === 'subtitle' ? 'srt' : 'txt';

        const newItem: ExportedFileItem = {
          id: `file-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
          fileName,
          format,
          fileUri,
          fileSize,
          durationSeconds: durationSeconds ? Math.round(durationSeconds) : undefined,
          createdAt: Date.now(),
          videoTitle: getBaseFileName(fileName),
          sentenceCount: 0,
          mediaType: detected === 'video' || detected === 'audio' ? detected : undefined,
          folderId: targetFolderId,
        };

        if (format === 'srt' || format === 'smi' || format === 'lrc') {
          try {
            const sentences = await parseSubtitleFile(asset.uri, format);
            newItem.sentenceCount = sentences.length;
            newItem.sentences = sentences;
          } catch {}

          // ⭐️ 자막/가사 추가 시 동일 폴더 내의 기존 미디어와 엄격 자동 매칭
          const matchingMedia = exportedFiles.find(
            f =>
              (f.format === 'video' || f.format === 'audio') &&
              (f.folderId ?? null) === (targetFolderId ?? null) &&
              !f.pairedSubtitleId &&
              isMatchingSubtitleName(f.fileName, fileName)
          );
          if (matchingMedia && onUpdateExportedFile) {
            onUpdateExportedFile({
              ...matchingMedia,
              pairedSubtitleId: newItem.id,
              pairedSubtitleUri: newItem.fileUri,
              pairedSubtitleFormat: format,
            });
          }
        } else if (format === 'video' || format === 'audio') {
          if (format === 'video' && fileUri) {
            try {
              const res = await VideoThumbnails.getThumbnailAsync(fileUri, {
                time: 1000,
                quality: 0.75,
              });
              if (res?.uri) newItem.thumb = res.uri;
            } catch {
              try {
                const resZero = await VideoThumbnails.getThumbnailAsync(fileUri, {
                  time: 0,
                  quality: 0.75,
                });
                if (resZero?.uri) newItem.thumb = resZero.uri;
              } catch {}
            }
          } else if (format === 'audio') {
            try {
              const audioMeta = await resolveAudioMetadataAndArtwork(newItem, [...exportedFiles, ...newItems]);
              if (audioMeta.thumb) newItem.thumb = audioMeta.thumb;
              if (audioMeta.artist) newItem.artist = audioMeta.artist;
              if (audioMeta.album) newItem.album = audioMeta.album;
              if (audioMeta.lyricsText) newItem.lyricsText = audioMeta.lyricsText;
              if (audioMeta.sentences && audioMeta.sentences.length > 0) {
                newItem.sentences = audioMeta.sentences;
                newItem.sentenceCount = audioMeta.sentences.length;
              }
            } catch {}
          }
          const autoSub = findAutoMatchingSubtitle(fileName, [...exportedFiles, ...newItems], targetFolderId);
          if (autoSub) {
            newItem.pairedSubtitleId = autoSub.id;
            newItem.pairedSubtitleUri = autoSub.fileUri;
            newItem.pairedSubtitleFormat = autoSub.format === 'smi' ? 'smi' : autoSub.format === 'lrc' ? 'lrc' : 'srt';
          }
        }

        newItems.push(newItem);
      }

      const allFilesPool = [...exportedFiles, ...newItems];
      for (const item of newItems) {
        if ((item.format === 'video' || item.format === 'audio') && !item.pairedSubtitleId) {
          const autoSub = findAutoMatchingSubtitle(item.fileName, allFilesPool, item.folderId);
          if (autoSub) {
            item.pairedSubtitleId = autoSub.id;
            item.pairedSubtitleUri = autoSub.fileUri;
            item.pairedSubtitleFormat = autoSub.format === 'smi' ? 'smi' : 'srt';
          }
        }
      }

      if (onImportFiles && newItems.length > 0) await onImportFiles(newItems);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      console.warn('Import files error:', error);
      if (isPickingInProgressError(error)) {
        Alert.alert(
          '파일 선택기 사용 중',
          '이전 파일 선택기가 아직 닫히지 않았습니다.\n잠시 후 다시 시도해 주세요.'
        );
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      Alert.alert('가져오기 실패', `파일을 추가하는 중 오류가 발생했습니다.\n${message}`);
    } finally {
      isPickerSessionActive = false;
      if (isMountedRef.current) setIsImporting(false);
    }
  }, [exportedFiles, onImportFiles, onImportStart, onUpdateExportedFile]);

  return { isImporting, handleImportFiles };
}
