import { useState, useEffect, useRef } from 'react';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { ExportedFileItem, HistoryItem } from '../types';
import { StorageService } from '../services/storage';
import { resolveAudioMetadataAndArtwork } from '../core/audioMetadataHelper';
import { resolvePlayableLocalUri, checkLocalFileExists } from '../core/localMediaUriResolver';
import { isValidImageThumbUri, parseDurationToSeconds } from '../components/libraryUtils';
import { isValidYouTubeVideoId } from '../core/mediaUrlUtils';

export interface UseLibraryMediaThumbnailsResult {
  videoThumbnails: Record<string, string>;
}

/**
 * ⭐️ 보관함 미디어(비디오 / 오디오) 썸네일 고속 추출 및 영구 캐싱 훅
 * - iOS 샌드박스 UUID 갱신에 안전한 로컬 URI 동적 보정
 * - 가짜 썸네일(.mp4, 비디오 파일 자체 등) 자동 감지 및 정리
 * - 비디오 프레임 추출 성공 시 StorageService에 영구 반영하여 다음 로딩 시 재추출 방지
 * - 오디오 메타데이터/커버아트/가사 동시 추출 및 반영
 */
export function useLibraryMediaThumbnails(
  exportedFiles: ExportedFileItem[],
  watchHistory?: HistoryItem[]
): UseLibraryMediaThumbnailsResult {
  const [videoThumbnails, setVideoThumbnails] = useState<Record<string, string>>({});
  const extractingFileIdsRef = useRef<Set<string>>(new Set());
  const extractedThumbTimeMapRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    let isMounted = true;

    // 0. 가짜 썸네일(.mp4, 미디어 파일 자체) 오염 검사 및 정리
    exportedFiles.forEach((file) => {
      if (file.thumb && !isValidImageThumbUri(file.thumb)) {
        StorageService.updateExportedFile(file.id, { thumb: undefined }).catch(() => {});
        file.thumb = undefined;
      }
    });

    // 1. 비디오 파일 중 아직 유효한 썸네일이 없는 대상 필터링
    const videoFiles = exportedFiles.filter(
      (file) =>
        (file.format === 'video' || file.mediaType === 'video') &&
        file.fileUri &&
        !isValidImageThumbUri(file.thumb) &&
        (!file.youtubeId || !isValidYouTubeVideoId(file.youtubeId))
    );

    // 2. 오디오 파일 중 아직 유효한 썸네일/커버아트가 없는 대상 필터링
    const audioFiles = exportedFiles.filter(
      (file) =>
        (file.format === 'audio' || file.mediaType === 'audio') &&
        file.fileUri &&
        !isValidImageThumbUri(file.thumb) &&
        (!file.youtubeId || !isValidYouTubeVideoId(file.youtubeId))
    );

    if (videoFiles.length === 0 && audioFiles.length === 0) return;

    // ── 오디오 파일: 앨범아트 / 커버 이미지 / 메타데이터 추출 ──
    audioFiles.forEach(async (file) => {
      if (extractingFileIdsRef.current.has(file.id)) return;
      extractingFileIdsRef.current.add(file.id);

      try {
        const resolvedUri = await resolvePlayableLocalUri(file.fileUri);
        if (!resolvedUri) return;

        const resolvedFile = resolvedUri !== file.fileUri ? { ...file, fileUri: resolvedUri } : file;
        const meta = await resolveAudioMetadataAndArtwork(resolvedFile, exportedFiles);

        let finalThumb = meta.thumb && isValidImageThumbUri(meta.thumb) ? meta.thumb : undefined;

        // 히스토리 아이템에서 썸네일 폴백 탐색
        if (!finalThumb && watchHistory) {
          const matchedHistory = watchHistory.find(
            (h) => h.youtubeId === file.id || h.id === file.id || (file.fileUri && h.localUri === file.fileUri)
          );
          if (matchedHistory?.thumb && isValidImageThumbUri(matchedHistory.thumb)) {
            finalThumb = matchedHistory.thumb;
          }
        }

        if (finalThumb && isMounted) {
          setVideoThumbnails((prev) => {
            if (prev[file.id] === finalThumb) return prev;
            return { ...prev, [file.id]: finalThumb! };
          });
          StorageService.updateExportedFile(file.id, {
            thumb: finalThumb,
            artist: meta.artist || file.artist,
            album: meta.album || file.album,
            lyricsText: meta.lyricsText || file.lyricsText,
          }).catch(() => {});
        }
      } catch {
      } finally {
        extractingFileIdsRef.current.delete(file.id);
      }
    });

    // ── 비디오 파일: 정밀 프레임 캡처 및 영구 저장 ──
    videoFiles.forEach(async (file) => {
      const historyItem = watchHistory?.find(
        (h) => h.youtubeId === file.id || h.id === file.id || (file.fileUri && h.localUri === file.fileUri)
      );

      const durSec = file.durationSeconds || (file.duration ? parseDurationToSeconds(file.duration) : 0);

      let targetSeconds = 0;
      if (historyItem?.lastTime && historyItem.lastTime > 3) {
        targetSeconds = Math.round(historyItem.lastTime);
        if (durSec > 0 && targetSeconds > durSec - 1) {
          targetSeconds = Math.max(0, durSec - 2);
        }
      } else if (durSec > 185) {
        targetSeconds = 180;
      } else if (durSec > 0) {
        targetSeconds = Math.max(0, Math.floor(durSec * 0.3));
      } else {
        targetSeconds = 1;
      }

      if (
        extractedThumbTimeMapRef.current.get(file.id) === targetSeconds ||
        extractingFileIdsRef.current.has(file.id)
      ) {
        return;
      }

      extractingFileIdsRef.current.add(file.id);

      try {
        const resolvedUri = await resolvePlayableLocalUri(file.fileUri);
        if (!resolvedUri) return;

        const fileExists = await checkLocalFileExists(resolvedUri);
        if (!fileExists) return;

        let uriResult: string | null = null;
        try {
          const res = await VideoThumbnails.getThumbnailAsync(resolvedUri, {
            time: targetSeconds * 1000,
            quality: 0.75,
          });
          uriResult = res.uri;
        } catch {
          // 비디오 길이가 1초 미만이거나 실패 시 0초 지점 재시도
          try {
            const fallbackRes = await VideoThumbnails.getThumbnailAsync(resolvedUri, {
              time: 0,
              quality: 0.75,
            });
            uriResult = fallbackRes.uri;
          } catch {}
        }

        extractedThumbTimeMapRef.current.set(file.id, targetSeconds);
        if (uriResult && isMounted) {
          setVideoThumbnails((prev) => {
            if (prev[file.id] === uriResult) return prev;
            return { ...prev, [file.id]: uriResult! };
          });
          // ⭐️ 비디오 썸네일도 StorageService에 즉시 영구 저장하여 이후 재캡처 방지
          StorageService.updateExportedFile(file.id, { thumb: uriResult }).catch(() => {});
        }
      } catch {
      } finally {
        extractingFileIdsRef.current.delete(file.id);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [exportedFiles, watchHistory]);

  return { videoThumbnails };
}
