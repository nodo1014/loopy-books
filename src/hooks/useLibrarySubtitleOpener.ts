import { useState, useCallback } from 'react';
import * as Haptics from 'expo-haptics';
import { ExportedFileItem, Sentence, VideoData } from '../types';
import {
  parseSubtitleFile,
  findAutoMatchingSubtitle,
  resolveLocalSubtitleSentences,
} from '../core/localMediaManager';
import { srtToSentences } from '../core/srtManager';
import { smiToSentences } from '../core/smiParser';

interface UseLibrarySubtitleOpenerProps {
  exportedFiles: ExportedFileItem[];
  handlePlayLocalMedia: (
    mediaFile: ExportedFileItem,
    subtitleFile?: ExportedFileItem,
    startTime?: number,
    options?: { autoPlay?: boolean; openPlayer?: boolean }
  ) => Promise<VideoData | null>;
  browserRef?: React.RefObject<{ pause?: () => void } | null>;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  setStatus: (status: { text: string; level?: 'info' | 'success' | 'warning' | 'error'; autoDismissMs?: number }) => void;
  setReaderSource: (source: 'browser' | 'player' | 'library') => void;
  setReaderInitialTime: (time: number) => void;
  setReaderInitialIndex: (index: number) => void;
  setIsReaderModalVisible: (visible: boolean) => void;
}

export function useLibrarySubtitleOpener({
  exportedFiles,
  handlePlayLocalMedia,
  browserRef,
  setIsPlaying,
  setStatus,
  setReaderSource,
  setReaderInitialTime,
  setReaderInitialIndex,
  setIsReaderModalVisible,
}: UseLibrarySubtitleOpenerProps) {
  const [libraryReaderSentences, setLibraryReaderSentences] = useState<Sentence[]>([]);
  const [libraryReaderTitle, setLibraryReaderTitle] = useState('스크립트 대본');
  const [libraryReaderKey, setLibraryReaderKey] = useState<string | null>(null);
  const [hasLibraryReaderMedia, setHasLibraryReaderMedia] = useState(false);

  const handleOpenSubtitleFromLibrary = useCallback(
    async (subtitleFile: ExportedFileItem) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      const isSmi =
        subtitleFile.format === 'smi' || subtitleFile.fileName.toLowerCase().endsWith('.smi');
      const format: 'srt' | 'smi' = isSmi ? 'smi' : 'srt';
      setStatus({ text: '📖 대본을 준비하는 중...', level: 'info', autoDismissMs: 1500 });

      try {
        const dualResolved = await resolveLocalSubtitleSentences(
          subtitleFile.fileName,
          subtitleFile,
          exportedFiles,
          subtitleFile.folderId
        );
        const parsed =
          dualResolved.sentences.length > 0
            ? dualResolved.sentences
            : subtitleFile.content
            ? isSmi
              ? smiToSentences(subtitleFile.content)
              : srtToSentences(subtitleFile.content)
            : subtitleFile.fileUri
            ? await parseSubtitleFile(subtitleFile.fileUri, format)
            : [];
        const fallbackSentences = subtitleFile.sentences || [];
        const sentences = parsed.length > 0 ? parsed : fallbackSentences;

        if (!sentences || sentences.length === 0) {
          setStatus({
            text: '⚠️ 자막 대본을 읽을 수 없습니다',
            level: 'warning',
            autoDismissMs: 2500,
          });
          return;
        }

        const isMediaFile = (f: ExportedFileItem) =>
          f.format === 'video' ||
          f.format === 'audio' ||
          f.mediaType === 'video' ||
          f.mediaType === 'audio';

        const mediaFiles = exportedFiles.filter(isMediaFile);
        const pairedMedia = mediaFiles.find(
          (m) =>
            m.pairedSubtitleId === subtitleFile.id ||
            (Boolean(m.pairedSubtitleUri) && m.pairedSubtitleUri === subtitleFile.fileUri)
        );
        const matchedMedia =
          pairedMedia ||
          mediaFiles.find((m) => Boolean(findAutoMatchingSubtitle(m.fileName, [subtitleFile], m.folderId)));

        let resolvedVideo: VideoData | null = null;
        if (matchedMedia) {
          resolvedVideo = await handlePlayLocalMedia(matchedMedia, subtitleFile, 0, {
            autoPlay: false,
            openPlayer: false,
          });
        } else {
          setIsPlaying(false);
          try {
            browserRef?.current?.pause?.();
          } catch {}
        }

        const readerSentences =
          resolvedVideo?.sentences && resolvedVideo.sentences.length > 0
            ? resolvedVideo.sentences
            : sentences;

        setLibraryReaderSentences(readerSentences);
        setLibraryReaderTitle(
          matchedMedia?.videoTitle ||
            matchedMedia?.fileName ||
            subtitleFile.videoTitle ||
            subtitleFile.fileName.replace(/\.[^.]+$/, '')
        );
        setLibraryReaderKey(subtitleFile.id);
        setHasLibraryReaderMedia(Boolean(matchedMedia && resolvedVideo));
        setReaderSource('library');
        setReaderInitialTime(0);
        setReaderInitialIndex(0);
        setIsReaderModalVisible(true);

        if (matchedMedia && resolvedVideo) {
          setStatus({
            text: '📖 대본을 열었습니다 · 재생 버튼을 눌러 시작하세요',
            level: 'info',
            autoDismissMs: 2600,
          });
        } else if (matchedMedia) {
          setStatus({
            text: '⚠️ 미디어를 불러오지 못해 대본만 표시합니다',
            level: 'warning',
            autoDismissMs: 3000,
          });
        } else {
          setStatus({
            text: '📖 연결된 미디어가 없어 대본만 표시합니다',
            level: 'info',
            autoDismissMs: 2600,
          });
        }
      } catch (err) {
        console.warn('[Library] Failed to open subtitle script:', err);
        setStatus({
          text: '⚠️ 자막 대본을 열지 못했습니다',
          level: 'error',
          autoDismissMs: 2500,
        });
      }
    },
    [
      exportedFiles,
      handlePlayLocalMedia,
      browserRef,
      setIsPlaying,
      setStatus,
      setReaderSource,
      setReaderInitialTime,
      setReaderInitialIndex,
      setIsReaderModalVisible,
    ]
  );

  return {
    libraryReaderSentences,
    libraryReaderTitle,
    libraryReaderKey,
    hasLibraryReaderMedia,
    handleOpenSubtitleFromLibrary,
  };
}
