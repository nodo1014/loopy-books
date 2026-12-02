import { useCallback } from 'react';
import {
  VideoData,
  VideoMeta,
  ExportedFileItem,
  HistoryItem,
  AppScreen,
  AppSettings,
  Sentence,
  PlayerQueueState,
  PlayerQueueItem,
  PlayerLoopMode,
  SentenceBookmark,
} from '../../types';
import { SAMPLE_VIDEOS, formatTime } from '../../data/videos';
import { splitOversizedSentences } from '../../core/sentenceSplitter';
import { StorageService } from '../../services/storage';
import { loadValidatedCachedSubtitles } from '../../core/srtManager';
import { extractYouTubeVideoId, isPlayableStreamUrl } from '../../core/mediaUrlUtils';
import { YouTubeService, SubtitleResult } from '../../services/youtube';

const DEFAULT_AVATAR =
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=120&q=80';

interface UseRemoteMediaPlaybackProps {
  settings: AppSettings;
  browserRef: React.RefObject<any>;
  setIsBrowserVideoPlaying: (playing: boolean) => void;
  exportedFiles: ExportedFileItem[];
  currentVideo: VideoData;
  setCurrentVideo: React.Dispatch<React.SetStateAction<VideoData>>;
  currentTime: number;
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
  setWatchHistory: React.Dispatch<React.SetStateAction<HistoryItem[]>>;
  activeScreen: AppScreen;
  activeScreenRef: React.MutableRefObject<AppScreen>;
  setPreviousScreen: (screen: AppScreen) => void;
  setActiveScreen: (screen: AppScreen) => void;
  setStatus: (status: any) => void;
  startTranslationForVideo: (vid: string, sentences: Sentence[], startIndex: number, forceRefresh?: boolean, allowAnyScreen?: boolean, onBatchUpdate?: (updated: Sentence[]) => void) => void;
  handlePlayLocalMedia: (mediaItem: ExportedFileItem, subtitleItem?: ExportedFileItem, startAt?: number, options?: { autoPlay?: boolean; openPlayer?: boolean; preserveQueue?: boolean }) => Promise<VideoData | null>;
  notifyPlayerEntryFromBrowser: () => void;
  setIsSubtitlesLoading: (loading: boolean) => void;
  setHasEverOpenedPlayer: (opened: boolean) => void;
  activeQueueRef: React.MutableRefObject<PlayerQueueState | null>;
  setActiveQueue: (queue: PlayerQueueState | null) => void;
  webQueueRef: React.MutableRefObject<PlayerQueueState | null>;
  setWebQueue: (queue: PlayerQueueState | null) => void;
  setPlayerLoopMode: (mode: PlayerLoopMode) => void;
  setPlayerRemainingLoops: (count: number) => void;
  queueSelectionRef: React.MutableRefObject<boolean>;
}

export function useRemoteMediaPlayback({
  settings, browserRef, setIsBrowserVideoPlaying, exportedFiles, setCurrentVideo,
  currentTime, setCurrentTime, setSeekTime, currentTimeRef, setIsPlaying,
  setCurrentSentenceIndex, sentenceRepeatCounterRef, setPointA, setPointB,
  setIsAbActive, setAbBadge, setWatchHistory, activeScreen, activeScreenRef,
  setPreviousScreen, setActiveScreen, setStatus, startTranslationForVideo,
  handlePlayLocalMedia, notifyPlayerEntryFromBrowser, setIsSubtitlesLoading,
  setHasEverOpenedPlayer, webQueueRef, setWebQueue, setPlayerLoopMode,
  setPlayerRemainingLoops, queueSelectionRef,
}: UseRemoteMediaPlaybackProps) {
  // ⭐️ Unified video selection
  const handleSelectVideoById = useCallback(
    async (
      youtubeId: string,
      meta?: VideoMeta,
      openPlayer: boolean = settings.oneClickDirectEntry,
      startAt: number = 0,
      autoPlay: boolean = true
    ) => {
      try {
        browserRef.current?.pause?.();
        setIsBrowserVideoPlaying(false);
      } catch {}

      // ⭐️ 기존 재생 중인 미디어를 즉시 완전 중단 (이전 영상 잔상 재생 원천 차단)
      setIsPlaying(false);

      const vid = YouTubeService.extractVideoId(youtubeId) || youtubeId.trim();
      if (!vid) return;

      const wasQueueSelection = queueSelectionRef.current;
      queueSelectionRef.current = false;

      // 실제 로컬 기기 파일 항목인 경우 (웹 비디오 web- 및 http/https 스트림 제외)
      const isWebStreamUri = Boolean(
        meta?.localUri &&
          (meta.localUri.startsWith('http://') || meta.localUri.startsWith('https://'))
      );
      const isRealLocal =
        !vid.startsWith('web-') &&
        !isWebStreamUri &&
        Boolean(
          meta?.isLocalMedia ||
            vid.startsWith('file-') ||
            vid.startsWith('local-') ||
            vid.startsWith('export-') ||
            vid.startsWith('wifi-') ||
            (meta?.localUri &&
              (meta.localUri.startsWith('file://') ||
                (meta.localUri.startsWith('/') && !meta.localUri.startsWith('//'))))
        );

      if (isRealLocal) {
        const localFile = exportedFiles.find(
          (f) => f.id === vid || (meta?.localUri && f.fileUri === meta.localUri)
        );
        if (localFile) {
          const pairedSub = localFile.pairedSubtitleId
            ? exportedFiles.find((f) => f.id === localFile.pairedSubtitleId)
            : undefined;
          handlePlayLocalMedia(localFile, pairedSub, startAt, {
            autoPlay,
            openPlayer,
            preserveQueue: wasQueueSelection,
          });
          return;
        } else if (meta?.localUri) {
          const fallbackItem: ExportedFileItem = {
            id: vid,
            fileName: meta.title || '로컬 미디어',
            format: meta.mediaType === 'audio' ? 'audio' : 'video',
            fileUri: meta.localUri,
            createdAt: Date.now(),
            videoTitle: meta.title || '로컬 미디어',
            channel: meta.channel,
            url: meta.url,
            thumb: meta.thumb,
            sentenceCount: 0,
            mediaType: meta.mediaType,
            duration: meta.duration,
            durationSeconds: meta.durationSeconds,
            pairedSubtitleUri: meta.subtitleUri,
            pairedSubtitleFormat: meta.subtitleFormat,
          };
          handlePlayLocalMedia(fallbackItem, undefined, startAt, {
            autoPlay,
            openPlayer,
            preserveQueue: wasQueueSelection,
          });
          return;
        }
      }

      const shouldAutoParseSubtitles = Boolean(settings.autoParseSubtitles);

      // ⭐️ 스트림 주소(HLS/MP4 등 원격 스트림)를 가진 웹 비디오인 경우:
      if (meta?.localUri && isPlayableStreamUrl(meta.localUri)) {
        const ytIdFromUrl = meta.url ? extractYouTubeVideoId(meta.url) : null;
        const hasInlineSentences = Boolean(meta.sentences && meta.sentences.length > 0);
        const restored =
          !hasInlineSentences && shouldAutoParseSubtitles
            ? await loadValidatedCachedSubtitles([vid, ytIdFromUrl], meta.durationSeconds)
            : null;

        const fallbackItem: ExportedFileItem = {
          id: vid,
          fileName: meta.title || '웹 비디오',
          format: meta.mediaType === 'audio' ? 'audio' : 'video',
          fileUri: meta.localUri,
          createdAt: Date.now(),
          videoTitle: meta.title || '웹 비디오',
          channel: meta.channel,
          url: meta.url,
          thumb: meta.thumb,
          sentenceCount: hasInlineSentences
            ? meta.sentences!.length
            : restored?.sentences.length || 0,
          sentences: hasInlineSentences ? meta.sentences : restored?.sentences,
          captionQuality: meta.captionQuality || restored?.quality,
          isManualCaption: meta.isManualCaption ?? restored?.isManualCaption,
          mediaType: meta.mediaType,
          duration: meta.duration,
          durationSeconds: meta.durationSeconds,
          isLive: meta.isLive,
          pairedSubtitleUri: meta.subtitleUri,
          pairedSubtitleFormat: meta.subtitleFormat,
        };
        const playedData = await handlePlayLocalMedia(fallbackItem, undefined, startAt, {
          autoPlay,
          openPlayer,
          preserveQueue: wasQueueSelection,
        });

        // 유튜브 ID를 가진 항목이 스트림 URL과 함께 들어왔고 자동 자막 파싱이 켜져 있을 때만 InnerTube 자막을 비동기 보강
        const ytTargetId = /^[\w-]{11}$/.test(vid) ? vid : ytIdFromUrl;
        if (shouldAutoParseSubtitles && playedData && !playedData.hasRealSubtitles && ytTargetId) {
          void (async () => {
            try {
              const res = await YouTubeService.fetchSubtitles(ytTargetId);
              if (res?.hasCaptions && res.sentences.length > 0) {
                setCurrentVideo((prev) => {
                  if (prev.youtubeId !== vid && prev.id !== vid) return prev;
                  return {
                    ...prev,
                    sentences: res.sentences,
                    hasRealSubtitles: true,
                    isVirtualChunk: false,
                    hasPunctuation: res.hasPunctuation ?? res.quality === 'recommended',
                    isManualCaption: res.isManual ?? prev.isManualCaption,
                    captionQuality: res.quality,
                    sourceLanguage: res.sourceLanguage ?? prev.sourceLanguage,
                  };
                });
                if (activeScreenRef.current === 'player') {
                  startTranslationForVideo(vid, res.sentences, 0);
                }
              }
            } catch {}
          })();
        }
        return;
      }

      // ⭐️ 스트림 주소 없는 일반 웹 비디오(web- ID)는 YouTube API 로 오동작하지 않도록 방어
      if (vid.startsWith('web-')) {
        setStatus({
          text: '재생 가능한 미디어 스트림 주소가 없습니다.',
          level: 'warning',
          autoDismissMs: 2500,
        });
        return;
      }

      const sample = SAMPLE_VIDEOS.find((v) => v.youtubeId === vid);
      const metaSentences =
        shouldAutoParseSubtitles && meta?.sentences && meta.sentences.length > 0
          ? meta.sentences
          : undefined;
      const preCached =
        shouldAutoParseSubtitles && !metaSentences && !sample?.sentences?.length
          ? await loadValidatedCachedSubtitles([vid], meta?.durationSeconds)
          : null;
      const fallbackSentencesSource = shouldAutoParseSubtitles
        ? metaSentences ?? preCached?.sentences ?? sample?.sentences
        : undefined;
      const initialSentences = !shouldAutoParseSubtitles
        ? []
        : metaSentences
        ? splitOversizedSentences(metaSentences, 24)
        : preCached?.sentences
        ? preCached.sentences
        : sample?.sentences
        ? splitOversizedSentences(sample.sentences, 24)
        : [];
      const startTime = Math.max(0, startAt || 0);
      const startIndex = initialSentences.findIndex(
        (sentence) => startTime >= sentence.start && startTime <= sentence.end
      );

      setCurrentTime(startTime);
      setSeekTime(startTime);
      if (currentTimeRef) {
        currentTimeRef.current = startTime;
      }
      setCurrentSentenceIndex(startIndex >= 0 ? startIndex : 0);
      sentenceRepeatCounterRef.current = 0;
      setPointA(null);
      setPointB(null);
      setIsAbActive(false);
      setAbBadge(null);

      const isShorts = Boolean(
        meta?.isShorts ||
        sample?.isShorts ||
        YouTubeService.isShortsUrl(youtubeId) ||
        (meta?.url && YouTubeService.isShortsUrl(meta.url))
      );

      // ⭐️ [선행 웹 큐 처리] 단일 미디어 직접 재생: 과거 큐 잔존/혼입을 원천 차단하고 단독 1곡 큐로 완전 초기화
      if (!wasQueueSelection) {
        try {
          const ytQueueItem: PlayerQueueItem = {
            youtubeId: vid.startsWith('web-') ? undefined : vid,
            localUri: meta?.localUri && isPlayableStreamUrl(meta.localUri) ? meta.localUri : undefined,
            url: meta?.url,
            title: meta?.title || sample?.title || 'YouTube Video',
            channelTitle: meta?.channel || sample?.channel || 'YouTube',
            duration: meta?.duration || sample?.duration,
            isShorts,
            thumb:
              meta?.thumb ||
              sample?.thumb ||
              (vid.startsWith('web-') ? undefined : `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`),
          };

          const singleQueue: PlayerQueueState = {
            name: meta?.channel || sample?.channel || '웹 재생목록',
            items: [ytQueueItem],
            index: 0,
          };
          setWebQueue(singleQueue);
          setPlayerLoopMode('all');
          setPlayerRemainingLoops(0);
        } catch {}
      }

      setCurrentVideo({
        id: vid,
        youtubeId: vid,
        title: meta?.title || sample?.title || 'YouTube Video',
        channel: meta?.channel || sample?.channel || 'YouTube',
        views: meta?.views || sample?.views || '',
        duration: meta?.duration || sample?.duration || '0:00',
        durationSeconds: meta?.durationSeconds ?? sample?.durationSeconds ?? 0,
        thumb: meta?.thumb || sample?.thumb || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
        avatar: meta?.avatar || sample?.avatar || DEFAULT_AVATAR,
        sentences: initialSentences,
        hasPunctuation: meta?.hasPunctuation ?? preCached?.hasPunctuation ?? sample?.hasPunctuation,
        isManualCaption: meta?.isManualCaption ?? preCached?.isManualCaption ?? sample?.isManualCaption,
        captionQuality:
          meta?.captionQuality ??
          preCached?.quality ??
          sample?.captionQuality ??
          (initialSentences.length > 0 ? 'recommended' : 'none'),
        hasRealSubtitles: initialSentences.length > 0 ? true : undefined,
        isDualSubtitle: preCached?.isDualSubtitle,
        isShorts,
        sourceLanguage: meta?.sourceLanguage ?? preCached?.sourceLanguage,
        url: meta?.url,
      });

      if (meta?.isShorts === undefined && !isShorts && /^[\w-]{11}$/.test(vid)) {
        void YouTubeService.detectIsShorts(vid).then((detected) => {
          if (!detected) return;
          setCurrentVideo((prev) =>
            prev.youtubeId === vid ? { ...prev, isShorts: true } : prev
          );
        });
      }

      StorageService.saveHistory({
        youtubeId: vid,
        title: meta?.title || sample?.title || 'YouTube Video',
        channel: meta?.channel || sample?.channel || 'YouTube',
        duration: meta?.duration || sample?.duration,
        durationSeconds: meta?.durationSeconds ?? sample?.durationSeconds,
        thumb: meta?.thumb || sample?.thumb || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
        lastTime: startTime,
      })
        .then(setWatchHistory)
        .catch(() => {});

      if (openPlayer) {
        setHasEverOpenedPlayer(true);
        if (activeScreen === 'browser' || activeScreenRef.current === 'browser') {
          notifyPlayerEntryFromBrowser();
        }
        if (activeScreen !== 'player') {
          setPreviousScreen(activeScreen);
        }
        activeScreenRef.current = 'player';
        setActiveScreen('player');
        setIsPlaying(autoPlay);
      } else {
        setIsPlaying(autoPlay);
      }

      if (!shouldAutoParseSubtitles) {
        setIsSubtitlesLoading(false);
        return;
      }

      setIsSubtitlesLoading(true);
      let result: SubtitleResult | null = null;
      try {
        result = await YouTubeService.fetchSubtitles(vid);
      } catch (e) {
        console.warn('[Video] fetchSubtitles error:', e);
      } finally {
        setIsSubtitlesLoading(false);
      }

      const hasSentences = Boolean(result && result.hasCaptions && result.sentences.length > 0);

      if (result && !hasSentences && !result.meta) {
        if (result.error) {
          console.warn('[Video] Captions unavailable:', result.error);
          if (result.error.includes('429') || result.error.includes('차단')) {
            setStatus({
              text: `⚠️ ${result.error}`,
              level: 'warning',
              autoDismissMs: 6000,
            });
          }
        }
      }

      const isSameLangSkipped = Boolean(result?.error?.includes('동일하여 자막을 로드하지 않습니다'));
      const preservedFallback = !isSameLangSkipped && initialSentences.length > 0 ? initialSentences : [];

      if (result && (hasSentences || result.meta || result.sourceLanguage)) {
        setCurrentVideo((prev) => {
          if (prev.youtubeId !== vid) return prev;

          const nextMeta = result?.meta;
          const lastSentence = result?.sentences[result.sentences.length - 1];
          const durationSeconds =
            nextMeta?.durationSeconds ?? (lastSentence?.end || prev.durationSeconds);
          const resolvedSentences = hasSentences ? result!.sentences : preservedFallback;
          const hasResolved = resolvedSentences.length > 0;

          return {
            ...prev,
            title: nextMeta?.title || prev.title,
            channel: nextMeta?.channel || prev.channel,
            thumb: nextMeta?.thumb || prev.thumb,
            durationSeconds,
            duration: durationSeconds ? formatTime(durationSeconds) : prev.duration,
            sentences: resolvedSentences,
            hasRealSubtitles: hasResolved,
            isVirtualChunk: false,
            error: hasResolved ? undefined : result?.error,
            hasPunctuation: hasSentences
              ? result!.hasPunctuation ?? result!.quality === 'recommended'
              : prev.hasPunctuation,
            isManualCaption: hasSentences
              ? result!.isManual ?? prev.isManualCaption ?? false
              : prev.isManualCaption,
            captionQuality: hasSentences
              ? result!.quality
              : hasResolved
              ? (prev.captionQuality !== 'none' ? prev.captionQuality : 'recommended')
              : result?.sourceLanguage
              ? 'none'
              : prev.captionQuality,
            sourceLanguage: result?.sourceLanguage ?? meta?.sourceLanguage ?? prev.sourceLanguage,
            availableTracks: result?.availableTracks ?? prev.availableTracks,
          };
        });

        const ch = result?.meta?.channel;
        if (ch && ch !== 'YouTube') {
          StorageService.getHistory()
            .then((histList) => {
              const existing = histList.find((h) => h.youtubeId === vid);
              if (existing && existing.channel !== ch) {
                StorageService.saveHistory({
                  ...existing,
                  channel: ch,
                  title: result?.meta?.title || existing.title,
                  thumb: result?.meta?.thumb || existing.thumb,
                })
                  .then(setWatchHistory)
                  .catch(() => {});
              }
            })
            .catch(() => {});
        }

        if (hasSentences && result!.sentences.length > 0) {
          const matchIdx = result!.sentences.findIndex(
            (s: Sentence) => currentTime >= s.start && currentTime <= s.end
          );
          if (matchIdx !== -1) {
            setCurrentSentenceIndex(matchIdx);
          }
        }
      }

      const targetSentences =
        hasSentences && result
          ? result.sentences
          : isSameLangSkipped
          ? []
          : (fallbackSentencesSource ?? []);
      if (activeScreenRef.current === 'player' && targetSentences.length > 0) {
        startTranslationForVideo(vid, targetSentences, startIndex >= 0 ? startIndex : 0);
      }
    },
    [
      settings.oneClickDirectEntry, settings.autoParseSubtitles, browserRef, setIsBrowserVideoPlaying, exportedFiles,
      setWatchHistory, activeScreen, activeScreenRef, setStatus, setPreviousScreen,
      setActiveScreen, currentTime, startTranslationForVideo, handlePlayLocalMedia,
      notifyPlayerEntryFromBrowser, queueSelectionRef, setCurrentTime, setSeekTime,
      currentTimeRef, setCurrentVideo, setCurrentSentenceIndex, sentenceRepeatCounterRef,
      setPointA, setPointB, setIsAbActive, setAbBadge, setWebQueue, setPlayerLoopMode,
      setPlayerRemainingLoops, setHasEverOpenedPlayer, setIsPlaying, setIsSubtitlesLoading,
    ]
  );

  const handlePlayBookmark = useCallback(
    (bookmark: SentenceBookmark) => {
      handleSelectVideoById(
        bookmark.videoId,
        {
          title: bookmark.videoTitle,
          channel: bookmark.channel,
          thumb: bookmark.thumb,
        },
        true,
        bookmark.start
      );
    },
    [handleSelectVideoById]
  );

  return {
    handleSelectVideoById,
    handlePlayBookmark,
  };
}
