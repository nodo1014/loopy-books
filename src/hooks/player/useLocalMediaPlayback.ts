/* eslint-disable react-hooks/refs */
import { useCallback, useRef } from 'react';
import { Alert } from 'react-native';
import {
  ExportedFileItem,
  VideoData,
  HistoryItem,
  AppScreen,
  Sentence,
  PlayerQueueState,
  PlayerQueueItem,
  PlayerLoopMode,
  FolderItem,
} from '../../types';
import { StorageService } from '../../services/storage';
import { SrtManager, loadValidatedCachedSubtitles } from '../../core/srtManager';
import { extractYouTubeVideoId } from '../../core/mediaUrlUtils';
import {
  buildVideoDataFromLocalMedia,
  buildHistoryItemFromLocalMedia,
  resolvePlayableLocalUri,
  checkLocalFileExists,
} from '../../core/localMediaManager';
import { isValidImageThumbUri } from '../../components/libraryUtils';

interface UseLocalMediaPlaybackProps {
  browserRef: React.RefObject<any>;
  setIsBrowserVideoPlaying: (playing: boolean) => void;
  exportedFiles: ExportedFileItem[];
  folders?: FolderItem[];
  setExportedFiles?: React.Dispatch<React.SetStateAction<ExportedFileItem[]>>;
  setWatchHistory: React.Dispatch<React.SetStateAction<HistoryItem[]>>;
  activeScreen: AppScreen;
  activeScreenRef: React.MutableRefObject<AppScreen>;
  setPreviousScreen: (screen: AppScreen) => void;
  setActiveScreen: (screen: AppScreen) => void;
  setCurrentVideo: React.Dispatch<React.SetStateAction<VideoData>>;
  setCurrentTime: (time: number) => void;
  setSeekTime: (time: number | null) => void;
  currentTimeRef?: React.MutableRefObject<number>;
  setIsPlaying: (playing: boolean) => void;
  setCurrentSentenceIndex: (index: number) => void;
  sentenceRepeatCounterRef: React.MutableRefObject<number>;
  setPointA: (time: number | null) => void;
  setPointB: (time: number | null) => void;
  setIsAbActive: (active: boolean) => void;
  setAbBadge: (badge: string | null) => void;
  setHasEverOpenedPlayer: (opened: boolean) => void;
  startTranslationForVideo: (
    vid: string,
    sentences: Sentence[],
    startIndex: number,
    forceRefresh?: boolean,
    allowAnyScreen?: boolean,
    onBatchUpdate?: (updated: Sentence[]) => void
  ) => void;
  activeQueueRef: React.MutableRefObject<PlayerQueueState | null>;
  setActiveQueue: (queue: PlayerQueueState | null) => void;
  webQueueRef: React.MutableRefObject<PlayerQueueState | null>;
  localQueueRef: React.MutableRefObject<PlayerQueueState | null>;
  setWebQueue: (queue: PlayerQueueState | null) => void;
  setLocalQueue: (queue: PlayerQueueState | null) => void;
  setPlayerLoopMode: (mode: PlayerLoopMode) => void;
  setPlayerRemainingLoops: (count: number) => void;
  queueSelectionRef: React.MutableRefObject<boolean>;
}

export function useLocalMediaPlayback({
  browserRef,
  setIsBrowserVideoPlaying,
  exportedFiles,
  folders,
  setExportedFiles,
  setWatchHistory,
  activeScreen,
  activeScreenRef,
  setPreviousScreen,
  setActiveScreen,
  setCurrentVideo,
  setCurrentTime,
  setSeekTime,
  currentTimeRef,
  setIsPlaying,
  setCurrentSentenceIndex,
  sentenceRepeatCounterRef,
  setPointA,
  setPointB,
  setIsAbActive,
  setAbBadge,
  setHasEverOpenedPlayer,
  startTranslationForVideo,
  activeQueueRef,
  setActiveQueue,
  webQueueRef,
  localQueueRef,
  setWebQueue,
  setLocalQueue,
  setPlayerLoopMode,
  setPlayerRemainingLoops,
  queueSelectionRef,
}: UseLocalMediaPlaybackProps) {
  const handlePlayLocalMediaRef = useRef<any>(null);
  const playRequestIdRef = useRef(0);

  const handlePlayLocalMedia = useCallback(
    async (
      mediaItem: ExportedFileItem,
      subtitleItem?: ExportedFileItem,
      startAt: number = 0,
      options?: { autoPlay?: boolean; openPlayer?: boolean; preserveQueue?: boolean }
    ): Promise<VideoData | null> => {
      const autoPlay = options?.autoPlay ?? true;
      const openPlayer = options?.openPlayer ?? true;
      const requestId = ++playRequestIdRef.current;

      try {
        // 1. ⭐️ 이전 미디어 즉시 완전 중단 및 타임라인/루프 상태 동기 초기화
        try {
          browserRef.current?.pause?.();
          setIsBrowserVideoPlaying(false);
        } catch {}

        setIsPlaying(false);
        setCurrentTime(startAt || 0);
        setSeekTime(startAt || 0);
        if (currentTimeRef) {
          currentTimeRef.current = startAt || 0;
        }
        setCurrentSentenceIndex(0);
        sentenceRepeatCounterRef.current = 0;
        setPointA(null);
        setPointB(null);
        setIsAbActive(false);
        setAbBadge(null);

        const isWebStreamMedia = Boolean(
          mediaItem.id?.startsWith('web-') ||
            mediaItem.fileUri?.startsWith('http://') ||
            mediaItem.fileUri?.startsWith('https://') ||
            (mediaItem.url &&
              !mediaItem.fileUri?.startsWith('file://') &&
              !mediaItem.fileUri?.startsWith('/'))
        );

        // ⭐️ 로컬 파일의 경우 iOS 샌드박스 UUID 갱신 및 파일 실존 여부 선행 검증
        if (!isWebStreamMedia && mediaItem.fileUri) {
          const resolvedUri = await resolvePlayableLocalUri(mediaItem.fileUri);
          if (resolvedUri) {
            if (resolvedUri !== mediaItem.fileUri) {
              mediaItem = { ...mediaItem, fileUri: resolvedUri };
              if (mediaItem.id) {
                StorageService.updateExportedFile(mediaItem.id, { fileUri: resolvedUri }).catch(() => {});
              }
            }
          }
          const exists = await checkLocalFileExists(mediaItem.fileUri);
          if (!exists) {
            Alert.alert(
              '파일을 찾을 수 없습니다',
              '앱 재설치 또는 저장공간 정리로 인해 파일이 삭제되었을 수 있습니다.\n\n[파일 추가]로 파일을 다시 추가해 주세요.',
              [{ text: '확인', style: 'default' }]
            );
            return null;
          }
        }

        if (subtitleItem?.fileUri) {
          const resolvedSubUri = await resolvePlayableLocalUri(subtitleItem.fileUri);
          if (resolvedSubUri && resolvedSubUri !== subtitleItem.fileUri) {
            subtitleItem = { ...subtitleItem, fileUri: resolvedSubUri };
            if (subtitleItem.id) {
              StorageService.updateExportedFile(subtitleItem.id, { fileUri: resolvedSubUri }).catch(() => {});
            }
          }
        }

        const baseName = (mediaItem.fileName || '').replace(/\.[^.]+$/, '');
        const informativeTitle =
          mediaItem.videoTitle &&
          mediaItem.videoTitle !== '오디오' &&
          mediaItem.videoTitle !== '미디어'
            ? mediaItem.videoTitle
            : baseName || mediaItem.videoTitle || (isWebStreamMedia ? '웹 비디오' : '로컬 미디어');

        // 2. ⭐️ [비동기 로드 전 currentVideo 즉시 선행 교체]
        // 비동기 자막 로드 중에라도 기존 영상이 단 1프레임도 남거나 재생되지 않도록 새 영상 정보로 즉시 덮어씁니다.
        const mediaType: 'video' | 'audio' =
          mediaItem.mediaType || (mediaItem.format === 'audio' ? 'audio' : 'video');
        const isLive = Boolean(mediaItem.isLive || mediaItem.duration === 'LIVE');
        setCurrentVideo({
          id: mediaItem.id,
          youtubeId: mediaItem.id,
          localUri: mediaItem.fileUri,
          streamUrl: mediaItem.fileUri,
          mediaType,
          isLocalMedia: !isWebStreamMedia,
          title: informativeTitle,
          channel: mediaItem.channel || (isWebStreamMedia ? '웹 비디오' : '내 파일'),
          views: isWebStreamMedia ? '웹 스트림' : '로컬 재생',
          duration: isLive ? 'LIVE' : mediaItem.duration || '0:00',
          durationSeconds: isLive ? 0 : mediaItem.durationSeconds || 0,
          thumb: (isValidImageThumbUri(mediaItem.thumb) && mediaItem.thumb) ? mediaItem.thumb : '',
          avatar: '',
          sentences: mediaItem.sentences || [],
          hasPunctuation: true,
          isManualCaption: Boolean(mediaItem.isManualCaption),
          captionQuality: mediaItem.captionQuality || 'none',
          hasRealSubtitles: Boolean(mediaItem.sentences && mediaItem.sentences.length > 0),
          isVirtualChunk: false,
          isShorts: false,
          url: mediaItem.url,
          isLive,
        });

        // 3. ⭐️ [웹 큐 / 로컬 큐 분리: 단일 미디어 직접 재생 시 1곡 큐로 완전 초기화]
        try {
          if (!queueSelectionRef.current && !options?.preserveQueue) {
            const queueItem: PlayerQueueItem = {
              localId: isWebStreamMedia ? undefined : mediaItem.id,
              youtubeId: isWebStreamMedia ? mediaItem.id : undefined,
              localUri: mediaItem.fileUri,
              streamUrl: mediaItem.fileUri,
              title: informativeTitle,
              channelTitle: mediaItem.channel,
              duration: mediaItem.duration,
              durationSeconds: mediaItem.durationSeconds,
              thumb: mediaItem.thumb,
              mediaType,
              url: mediaItem.url,
              isLive: mediaItem.isLive,
            };

            if (isWebStreamMedia) {
              setWebQueue({
                name: informativeTitle || '웹 재생목록',
                items: [queueItem],
                index: 0,
              });
            } else {
              setLocalQueue({
                name: informativeTitle || '로컬 재생목록',
                items: [queueItem],
                index: 0,
              });
            }
            setPlayerLoopMode('all');
            setPlayerRemainingLoops(0);
          }
        } catch {}

        // 4. ⭐️ VideoData 빌드 (기기 내장 하드웨어 코덱으로 직접 재생)
        const videoData = await buildVideoDataFromLocalMedia(mediaItem, subtitleItem, exportedFiles);
        if (playRequestIdRef.current !== requestId) return null;

        if (!videoData.hasRealSubtitles) {
          const ytIdFromUrl = mediaItem.url ? extractYouTubeVideoId(mediaItem.url) : null;
          const restored = await loadValidatedCachedSubtitles(
            [mediaItem.id, ytIdFromUrl],
            videoData.durationSeconds
          );
          if (playRequestIdRef.current !== requestId) return null;
          if (restored) {
            videoData.sentences = restored.sentences;
            videoData.hasRealSubtitles = true;
            videoData.isVirtualChunk = false;
            videoData.captionQuality = restored.quality;
            videoData.hasPunctuation = restored.hasPunctuation;
            videoData.isManualCaption = restored.isManualCaption;
            videoData.sourceLanguage = restored.sourceLanguage;
            videoData.isDualSubtitle = restored.isDualSubtitle;
          }
        } else if (!videoData.isDualSubtitle && videoData.sentences.length > 0) {
          const cachedSentences = await SrtManager.loadSrt(mediaItem.id);
          if (playRequestIdRef.current !== requestId) return null;
          if (cachedSentences && cachedSentences.length > 0) {
            // ⭐️ 캐시 무결성 검증: 문장 수 및 첫 문장의 원문(영어 텍스트)이 일치하는지 확인
            const isCacheMatching =
              cachedSentences.length === videoData.sentences.length &&
              cachedSentences[0].text?.trim() === videoData.sentences[0].text?.trim();

            if (isCacheMatching && cachedSentences.some((s) => s.ko?.trim())) {
              videoData.sentences = videoData.sentences.map((sentence, idx) => ({
                ...sentence,
                ko: cachedSentences[idx]?.ko || sentence.ko,
              }));
              if (videoData.sentences.some((s) => s.ko?.trim())) {
                videoData.isDualSubtitle = true;
              }
            } else if (!isCacheMatching) {
              // ⭐️ 원문 불일치 / 오염된 구 캐시는 즉시 삭제하여 오염 재발 방지
              SrtManager.deleteSrt(mediaItem.id).catch(() => {});
            }
          }
        }
        setCurrentVideo(videoData);

        // ⭐️ 오디오 메타데이터/커버아트/가사/코덱스펙이 새로 추출된 경우 파일 보관함에 즉시 반영
        const validThumb = isValidImageThumbUri(videoData.thumb)
          ? videoData.thumb
          : isValidImageThumbUri(mediaItem.thumb)
          ? mediaItem.thumb
          : undefined;

        if (
          (validThumb && validThumb !== mediaItem.thumb) ||
          (videoData.artist && videoData.artist !== mediaItem.artist) ||
          (videoData.album && videoData.album !== mediaItem.album) ||
          (videoData.lyricsText && videoData.lyricsText !== mediaItem.lyricsText) ||
          (videoData.audioSpec && !mediaItem.audioSpec)
        ) {
          const updates: Partial<ExportedFileItem> = {
            thumb: validThumb,
            artist: videoData.artist || mediaItem.artist,
            album: videoData.album || mediaItem.album,
            lyricsText: videoData.lyricsText || mediaItem.lyricsText,
            audioSpec: videoData.audioSpec || mediaItem.audioSpec,
          };
          StorageService.updateExportedFile(mediaItem.id, updates).catch(() => {});
          setExportedFiles?.((prev) =>
            prev.map((f) => (f.id === mediaItem.id ? { ...f, ...updates } : f))
          );
        }

        const baseHistory = buildHistoryItemFromLocalMedia(mediaItem, startAt, subtitleItem);
        const historyEntry = {
          ...baseHistory,
          thumb: videoData.thumb || baseHistory.thumb,
          channel: videoData.channel || baseHistory.channel,
          artist: videoData.artist || mediaItem.artist,
          album: videoData.album || mediaItem.album,
          lyricsText: videoData.lyricsText || mediaItem.lyricsText,
        };
        StorageService.saveHistory(historyEntry)
          .then(setWatchHistory)
          .catch(() => {});

        // 5. ⭐️ 큐와 새 영상 준비가 모두 끝난 후 플레이어로 전환 및 재생 시작
        setHasEverOpenedPlayer(true);
        if (openPlayer) {
          if (activeScreen !== 'player') {
            setPreviousScreen(activeScreen);
          }
          activeScreenRef.current = 'player';
          setActiveScreen('player');
        }
        setIsPlaying(autoPlay);

        if (
          activeScreenRef.current === 'player' &&
          videoData.hasRealSubtitles &&
          !videoData.isVirtualChunk &&
          !videoData.isDualSubtitle &&
          videoData.sentences.length > 0
        ) {
          startTranslationForVideo(videoData.id, videoData.sentences, 0);
        }

        queueSelectionRef.current = false;

        return videoData;
      } catch (err) {
        console.warn('[App] Error playing local media:', err);
        const isRealLocalFile = Boolean(
          mediaItem.fileUri &&
            (mediaItem.fileUri.startsWith('file://') ||
              (mediaItem.fileUri.startsWith('/') && !mediaItem.fileUri.startsWith('//'))) &&
            !mediaItem.fileUri.startsWith('http://') &&
            !mediaItem.fileUri.startsWith('https://') &&
            !mediaItem.id?.startsWith('web-')
        );
        if (isRealLocalFile) {
          Alert.alert(
            '재생 안내',
            '재생할 수 없는 파일입니다.\n\n지원하지 않는 코덱이거나 파일이 손상되었을 수 있습니다.',
            [{ text: '확인', style: 'default' }]
          );
        } else {
          Alert.alert(
            '재생 오류',
            '비디오 스트림을 재생할 수 없습니다.\n\n웹 브라우저에서 직접 시청하시겠습니까?',
            [
              { text: '취소', style: 'cancel' },
              {
                text: '브라우저에서 열기',
                style: 'default',
                onPress: () => {
                  if (mediaItem.url) {
                    browserRef.current?.loadUrl(mediaItem.url);
                    setActiveScreen('browser');
                  }
                },
              },
            ]
          );
        }
        return null;
      }
    },
    [
      browserRef, setIsBrowserVideoPlaying, exportedFiles, setExportedFiles,
      setCurrentTime, setSeekTime, currentTimeRef, setCurrentVideo, setWatchHistory,
      setCurrentSentenceIndex, sentenceRepeatCounterRef, setPointA, setPointB,
      setIsAbActive, setAbBadge, setIsPlaying, setHasEverOpenedPlayer, activeScreen,
      setPreviousScreen, activeScreenRef, setActiveScreen, startTranslationForVideo,
      queueSelectionRef, setWebQueue, setLocalQueue, setPlayerLoopMode,
      setPlayerRemainingLoops,
    ]
  );
  handlePlayLocalMediaRef.current = handlePlayLocalMedia;

  return {
    handlePlayLocalMedia,
    handlePlayLocalMediaRef,
  };
}
