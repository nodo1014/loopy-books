import { useState, useCallback } from 'react';
import { Alert } from 'react-native';
import * as Haptics from 'expo-haptics';
import { VideoData, Sentence, ExportedFileItem, CaptionTrackInfo } from '../types';
import { SAMPLE_VIDEOS } from '../data/videos';
import { StorageService } from '../services/storage';
import { SrtManager, sentencesToMonoSrt, loadValidatedCachedSubtitles } from '../core/srtManager';
import { extractYouTubeVideoId } from '../core/mediaUrlUtils';
import { generateOnDeviceSubtitles } from '../core/onDeviceSubtitleGenerator';
import { YouTubeService } from '../services/youtube';
import { validateSubtitles } from '../core/subtitleValidator';
import { getBaseFileName, parseSubtitleFile } from '../core/localMediaManager';

interface UseSubtitleWorkflowProps {
  currentVideo: VideoData;
  setCurrentVideo: React.Dispatch<React.SetStateAction<VideoData>>;
  setExportedFiles: React.Dispatch<React.SetStateAction<ExportedFileItem[]>>;
  setStatus: (status: any) => void;
  startTranslationForVideo: (
    vid: string,
    sentences: Sentence[],
    startIndex: number,
    forceRefresh?: boolean,
    allowAnyScreen?: boolean,
    onBatchUpdate?: (updated: Sentence[]) => void
  ) => void;
  onSubtitlesSynced?: (
    videoId: string,
    sentences: Sentence[],
    sourceLanguage?: string,
    availableTracks?: CaptionTrackInfo[]
  ) => void;
}

export function useSubtitleWorkflow({
  currentVideo,
  setCurrentVideo,
  setExportedFiles,
  setStatus,
  startTranslationForVideo,
  onSubtitlesSynced,
}: UseSubtitleWorkflowProps) {
  const [isSubtitlesLoading, setIsSubtitlesLoading] = useState<boolean>(false);
  const [isGeneratingOnDeviceSubtitles, setIsGeneratingOnDeviceSubtitles] = useState<boolean>(false);
  const [onDeviceSubtitleStatus, setOnDeviceSubtitleStatus] = useState<string>('');

  const handleRetryFetchSubtitles = useCallback(
    async (forceRefresh: boolean = true, preferredLang?: string) => {
      const vid = currentVideo.youtubeId || currentVideo.id;
      if (!vid) return;

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
      setIsSubtitlesLoading(true);

      // ⭐️ 웹 스트림 비디오(TED, HLS 등) 또는 로컬 미디어는 SrtManager 캐시를 우선 복원하고, 유튜브 URL 기반인 경우만 InnerTube 폴백
      if (vid.startsWith('web-') || currentVideo.isLocalMedia) {
        if (
          currentVideo.hasRealSubtitles &&
          currentVideo.sentences &&
          currentVideo.sentences.length > 0
        ) {
          setStatus({
            text: `✅ 웹 공식 자막 ${currentVideo.sentences.length}문장이 유지됩니다.`,
            level: 'info',
            autoDismissMs: 2500,
          });
          setIsSubtitlesLoading(false);
          return;
        }

        const ytFromUrl = currentVideo.url ? extractYouTubeVideoId(currentVideo.url) : null;
        const restored = await loadValidatedCachedSubtitles(
          [vid, ytFromUrl],
          currentVideo.durationSeconds
        );
        if (restored) {
          setCurrentVideo((prev) => {
            if (prev.youtubeId !== vid && prev.id !== vid) return prev;
            return {
              ...prev,
              sentences: restored.sentences,
              hasRealSubtitles: true,
              isVirtualChunk: false,
              hasPunctuation: restored.hasPunctuation,
              isManualCaption: restored.isManualCaption,
              captionQuality: restored.quality,
              sourceLanguage: restored.sourceLanguage,
              isDualSubtitle: restored.isDualSubtitle,
            };
          });
          setStatus({
            text: `✅ 기존 파싱 자막 ${restored.sentences.length}문장을 불러왔습니다.`,
            level: 'success',
            autoDismissMs: 2500,
          });
          if (!restored.isDualSubtitle) {
            startTranslationForVideo(vid, restored.sentences, 0, false);
          }
          setIsSubtitlesLoading(false);
          return;
        }

        if (!ytFromUrl) {
          setStatus({
            text: 'ℹ️ 웹 스트림 영상은 페이지 내 제공 자막을 활용합니다.',
            level: 'info',
            autoDismissMs: 3000,
          });
          setIsSubtitlesLoading(false);
          return;
        }
      }

      setStatus({ text: '🔄 원본 자막 재파싱 및 검증 중...', level: 'info' });

      try {
        const shouldBypassCache = forceRefresh || Boolean(preferredLang);
        if (shouldBypassCache) {
          await SrtManager.deleteSrt(vid);
        }
        YouTubeService.resetSubtitleRateLimit();
        const result = await YouTubeService.fetchSubtitles(vid, shouldBypassCache, preferredLang);
        if (result.hasCaptions && result.sentences.length > 0) {
          const validation = validateSubtitles(result.sentences, currentVideo.durationSeconds);
          const validSentences = validation.sanitizedSentences;
          const resolvedLang = result.sourceLanguage ?? preferredLang;

          setCurrentVideo((prev) => {
            if (prev.youtubeId !== vid && prev.id !== vid) return prev;
            return {
              ...prev,
              sentences: validSentences,
              hasPunctuation: validation.hasPunctuation,
              isManualCaption: result.isManual ?? false,
              captionQuality: validation.quality,
              sourceLanguage: resolvedLang ?? prev.sourceLanguage,
              availableTracks: result.availableTracks ?? prev.availableTracks,
            };
          });

          onSubtitlesSynced?.(vid, validSentences, resolvedLang, result.availableTracks);

          setStatus({
            text: `✅ 자막 ${validSentences.length}문장 파싱 완료! AI 번역을 시작합니다.`,
            level: 'success',
            autoDismissMs: 3000,
          });

          startTranslationForVideo(vid, validSentences, 0, true);
        } else {
          const sample = SAMPLE_VIDEOS.find((v) => v.youtubeId === vid || v.id === vid);
          if (sample && sample.sentences.length > 0 && !result.sourceLanguage) {
            const freshSentences = sample.sentences.map((s) => ({ ...s, ko: undefined }));
            setCurrentVideo((prev) => ({
              ...prev,
              sentences: freshSentences,
              hasPunctuation: sample.hasPunctuation ?? true,
              isManualCaption: sample.isManualCaption ?? true,
            }));
            setStatus({
              text: `✅ 추천 자막 ${freshSentences.length}문장 로드 완료!`,
              level: 'success',
              autoDismissMs: 2500,
            });
            startTranslationForVideo(vid, freshSentences, 0, true);
          } else {
            const is429 = result.error?.includes('429') || result.error?.includes('차단');
            setStatus({
              text: is429
                ? `⚠️ ${result.error}`
                : `⚠️ 자막을 불러오지 못했습니다: ${result.error || '자막 미지원 영상'}`,
              level: 'warning',
              autoDismissMs: is429 ? 6000 : 3500,
            });
          }
        }
      } catch (e: any) {
        setStatus({
          text: `⚠️ 자막 파싱 오류: ${e?.message || '네트워크 오류'}`,
          level: 'error',
          autoDismissMs: 3500,
        });
      } finally {
        setIsSubtitlesLoading(false);
      }
    },
    [currentVideo, onSubtitlesSynced, setCurrentVideo, setStatus, startTranslationForVideo]
  );

  const handleSelectPlayerSubtitleTrack = useCallback(
    async (langCode: string) => {
      await handleRetryFetchSubtitles(true, langCode);
    },
    [handleRetryFetchSubtitles]
  );

  const handleGenerateOnDeviceSubtitles = useCallback(async () => {
    const targetUri = currentVideo.localUri;
    const targetId = currentVideo.id;
    const targetTitle = currentVideo.title;

    if (!targetUri) {
      await handleRetryFetchSubtitles(true);
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setIsGeneratingOnDeviceSubtitles(true);
    setOnDeviceSubtitleStatus('🎙️ 온디바이스 음성인식 준비 중...');

    try {
      const generatedSentences = await generateOnDeviceSubtitles(targetUri, {
        lang: 'en-US',
        targetLang: 'ko',
        onStatusUpdate: (msg) => {
          setOnDeviceSubtitleStatus(`🎙️ ${msg}`);
        },
      });

      if (generatedSentences && generatedSentences.length > 0) {
        setCurrentVideo((prev) => {
          if (prev.id !== targetId) return prev;
          return {
            ...prev,
            sentences: generatedSentences,
            hasRealSubtitles: true,
            isDualSubtitle: true,
            sourceLanguage: 'en',
            isVirtualChunk: false,
            captionQuality: 'recommended',
          };
        });

        const baseName = getBaseFileName(targetTitle);

        try {
          const enSrtText = sentencesToMonoSrt(generatedSentences, 'en');
          const koSrtText = sentencesToMonoSrt(generatedSentences, 'ko');

          await StorageService.saveExportedFile({
            fileName: `${baseName}.en.srt`,
            format: 'srt',
            content: enSrtText,
            videoTitle: baseName,
            sentenceCount: generatedSentences.length,
            sentences: generatedSentences.map((s) => ({ ...s, ko: undefined })),
          });

          const latestList = await StorageService.saveExportedFile({
            fileName: `${baseName}.ko.srt`,
            format: 'srt',
            content: koSrtText,
            videoTitle: baseName,
            sentenceCount: generatedSentences.length,
            sentences: generatedSentences,
          });

          setExportedFiles(latestList);
        } catch (e) {
          console.warn('Save srt error:', e);
        }
      }
    } catch (err) {
      console.warn('Generate on-device subtitles error:', err);
      Alert.alert('자막 생성 실패', '온디바이스 음성 인식을 완료할 수 없습니다.');
    } finally {
      setIsGeneratingOnDeviceSubtitles(false);
      setOnDeviceSubtitleStatus('');
    }
  }, [
    currentVideo.localUri,
    currentVideo.id,
    currentVideo.title,
    handleRetryFetchSubtitles,
    setCurrentVideo,
    setExportedFiles,
  ]);

  const handleRegenerateSubtitles = useCallback(async () => {
    if (currentVideo.isLocalMedia && currentVideo.localUri) {
      const vid = currentVideo.youtubeId || currentVideo.id;
      // ⭐️ 로컬 미디어에 자막 파일(subtitleUri)이 연결되어 있는 경우, 저장소 캐시 삭제 후 파일에서 순수 원본 자막 직접 재로드
      if (currentVideo.subtitleUri) {
        setIsSubtitlesLoading(true);
        setStatus({ text: '🔄 로컬 자막 파일 다시 불러오는 중...', level: 'info' });
        try {
          await SrtManager.deleteSrt(vid);
          const ext = (currentVideo.subtitleUri.split('.').pop() || '').toLowerCase();
          const format = currentVideo.subtitleFormat || (ext === 'smi' ? 'smi' : ext === 'lrc' ? 'lrc' : 'srt');
          const freshSentences = await parseSubtitleFile(currentVideo.subtitleUri, format);
          if (freshSentences.length > 0) {
            const validation = validateSubtitles(freshSentences, currentVideo.durationSeconds);
            const sanitized = validation.isValid && validation.sanitizedSentences.length > 0
              ? validation.sanitizedSentences
              : freshSentences;
            setCurrentVideo((prev) => {
              if (prev.id !== currentVideo.id) return prev;
              return {
                ...prev,
                sentences: sanitized,
                isDualSubtitle: false,
                hasRealSubtitles: true,
                isVirtualChunk: false,
              };
            });
            setStatus({
              text: `✅ 로컬 자막 파일(${sanitized.length}문장)을 새로고침했습니다.`,
              level: 'success',
              autoDismissMs: 2500,
            });
            startTranslationForVideo(vid, sanitized, 0, true);
            setIsSubtitlesLoading(false);
            return;
          }
        } catch (err) {
          console.warn('[useSubtitleWorkflow] Failed to reload local subtitle file:', err);
        }
        setIsSubtitlesLoading(false);
      }

      await handleGenerateOnDeviceSubtitles();
      return;
    }
    await handleRetryFetchSubtitles(true);
  }, [
    currentVideo,
    handleGenerateOnDeviceSubtitles,
    handleRetryFetchSubtitles,
    setCurrentVideo,
    setIsSubtitlesLoading,
    setStatus,
    startTranslationForVideo,
  ]);

  return {
    isSubtitlesLoading,
    setIsSubtitlesLoading,
    isGeneratingOnDeviceSubtitles,
    onDeviceSubtitleStatus,
    handleRetryFetchSubtitles,
    handleSelectPlayerSubtitleTrack,
    handleGenerateOnDeviceSubtitles,
    handleRegenerateSubtitles,
  };
}
