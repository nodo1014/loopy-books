import * as FileSystem from 'expo-file-system/legacy';
import { Sentence, VideoData, ExportedFileItem, HistoryItem } from '../types';
import { smiToSentences } from './smiParser';
import { srtToSentences } from './srtManager';
import { lrcToSentences } from './lrcParser';
import { detectLanguage } from '../services/translation';
import {
  getBaseFileName,
  getCleanMediaBaseName,
  detectSubtitleFileLanguageHint,
  isMatchingSubtitleName,
  findMatchingDualSrtFiles,
  findAutoMatchingSubtitle,
  resolveLocalSubtitleSentences as resolveLocalSubtitlesInternal,
} from './localSubtitleMatcher';
import { resolveAudioMetadataAndArtwork } from './audioMetadataHelper';
import { resolveLocalAudioSpec } from './audioSpecHelper';
import { isValidImageThumbUri } from '../components/libraryUtils';

export { resolvePlayableLocalUri, checkLocalFileExists } from './localMediaUriResolver';
export {
  getBaseFileName,
  getCleanMediaBaseName,
  detectSubtitleFileLanguageHint,
  isMatchingSubtitleName,
  findMatchingDualSrtFiles,
  findAutoMatchingSubtitle,
};

/**
 * Detect media type from filename or MIME type.
 */
export function detectMediaType(
  fileName: string,
  _mimeType?: string
): 'video' | 'audio' | 'subtitle' | 'document' {
  const ext = (fileName.split('.').pop() || '').toLowerCase();
  if (['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', '3gp'].includes(ext)) {
    return 'video';
  }
  if (['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'opus'].includes(ext)) {
    return 'audio';
  }
  if (['srt', 'smi', 'vtt', 'lrc'].includes(ext)) {
    return 'subtitle';
  }
  return 'document';
}

/**
 * Read and parse subtitle file content (SRT, SMI, or LRC) into standard Sentence[] array.
 */
export async function parseSubtitleFile(
  fileUri: string,
  format?: 'srt' | 'smi' | 'lrc'
): Promise<Sentence[]> {
  if (!fileUri) return [];
  try {
    const ext = (fileUri.split('.').pop() || '').toLowerCase();
    const detectedFormat = format || (ext === 'smi' ? 'smi' : ext === 'lrc' ? 'lrc' : 'srt');

    // Read raw text
    const content = await FileSystem.readAsStringAsync(fileUri, {
      encoding: FileSystem.EncodingType.UTF8,
    });

    if (detectedFormat === 'smi') {
      return smiToSentences(content);
    } else if (detectedFormat === 'lrc') {
      return lrcToSentences(content);
    } else {
      return srtToSentences(content);
    }
  } catch (error) {
    console.warn('[LocalMediaManager] Failed to parse subtitle file:', error);
    return [];
  }
}

/**
 * Load Sentence[] from an ExportedFileItem whether backed by fileUri, raw content, or pre-parsed sentences.
 */
export async function loadSentencesFromSubtitleItem(item: ExportedFileItem): Promise<Sentence[]> {
  const ext = (item.fileName.split('.').pop() || '').toLowerCase();
  const format: 'srt' | 'smi' | 'lrc' =
    item.format === 'smi' || ext === 'smi'
      ? 'smi'
      : item.format === 'lrc' || ext === 'lrc'
      ? 'lrc'
      : 'srt';

  if (item.fileUri) {
    const parsed = await parseSubtitleFile(item.fileUri, format);
    if (parsed.length > 0) return parsed;
  }

  if (item.content && item.content.trim()) {
    const parsed =
      format === 'smi'
        ? smiToSentences(item.content)
        : format === 'lrc'
        ? lrcToSentences(item.content)
        : srtToSentences(item.content);
    if (parsed.length > 0) return parsed;
  }

  if (item.sentences && item.sentences.length > 0) {
    return item.sentences;
  }

  return [];
}

/**
 * Resolve local subtitle sentences for a media or subtitle file.
 */
export async function resolveLocalSubtitleSentences(
  targetFileName: string,
  primarySubtitleItem?: ExportedFileItem,
  allCandidateFiles?: ExportedFileItem[],
  folderId?: string | null
) {
  return resolveLocalSubtitlesInternal(
    targetFileName,
    primarySubtitleItem,
    allCandidateFiles,
    folderId,
    loadSentencesFromSubtitleItem
  );
}

/**
 * Construct unified VideoData from local media item and optional paired subtitle file.
 * Automatically extracts embedded cover art, artist, and lyrics for audio files.
 */
export async function buildVideoDataFromLocalMedia(
  mediaItem: ExportedFileItem,
  subtitleItem?: ExportedFileItem,
  allCandidateFiles?: ExportedFileItem[]
): Promise<VideoData> {
  const mediaType: 'video' | 'audio' =
    mediaItem.mediaType || (mediaItem.format === 'audio' ? 'audio' : 'video');

  // 1-A. 동일 이름의 자막/가사 파일(SRT, SMI, LRC) 탐색 및 병합
  const resolved = await resolveLocalSubtitleSentences(
    mediaItem.fileName,
    subtitleItem,
    allCandidateFiles,
    mediaItem.folderId
  );

  let sentences: Sentence[] = resolved.sentences;
  let sourceLanguage: string | undefined = resolved.sourceLanguage;
  let isDualSubtitle: boolean = resolved.isDualSubtitle;
  const resolvedSubItem = resolved.resolvedSubtitleItem || subtitleItem;

  // 1-B. 후보군에 없지만 mediaItem 자체에 연결된 자막 경로/문장이 있는 경우 폴백 (파일명 무결성 검증)
  if (sentences.length === 0) {
    if (mediaItem.pairedSubtitleUri) {
      const subFileName = decodeURIComponent(mediaItem.pairedSubtitleUri.split('/').pop() || '');
      if (isMatchingSubtitleName(mediaItem.fileName, subFileName)) {
        sentences = await parseSubtitleFile(
          mediaItem.pairedSubtitleUri,
          mediaItem.pairedSubtitleFormat || 'srt'
        );
      }
    } else if (
      mediaItem.sentences &&
      mediaItem.sentences.length > 0 &&
      mediaItem.sentences.some((s) => Boolean(s.text && s.text.trim().length > 0))
    ) {
      // 텍스트가 있는 실제 자막 문장만 복원합니다 (과거 빈 세그먼트 캐시 방어)
      sentences = mediaItem.sentences;
    }

    if (sentences.length > 0) {
      const sample = sentences.slice(0, 12).map((s) => s.text).join(' ');
      const detected = detectLanguage(sample);
      sourceLanguage = detected;
      if (detected === 'ko') {
        sentences = sentences.map((s) => (!s.ko || !s.ko.trim() ? { ...s, ko: s.text } : s));
        isDualSubtitle = true;
      } else {
        isDualSubtitle = sentences.some(
          (s) => Boolean(s.ko && s.ko.trim() && s.ko.trim() !== s.text.trim())
        );
      }
    }
  }

  // 1-C. 🎵 오디오 미디어인 경우: 내장 앨범아트 / 아티스트 / 가사 (ID3 / MP4) 및 폴더 내 커버 이미지 추출
  let thumbUri = isValidImageThumbUri(mediaItem.thumb) ? mediaItem.thumb : '';
  let lyricsText = mediaItem.lyricsText;
  let artist = mediaItem.artist;
  let album = mediaItem.album;

  if (mediaType === 'audio') {
    const audioMeta = await resolveAudioMetadataAndArtwork(mediaItem, allCandidateFiles);
    if (!thumbUri && audioMeta.thumb) {
      thumbUri = audioMeta.thumb;
    }
    if (!lyricsText && audioMeta.lyricsText) {
      lyricsText = audioMeta.lyricsText;
    }
    if (!artist && audioMeta.artist) {
      artist = audioMeta.artist;
    }
    if (!album && audioMeta.album) {
      album = audioMeta.album;
    }
    if (sentences.length === 0 && audioMeta.sentences && audioMeta.sentences.length > 0) {
      sentences = audioMeta.sentences;
      sourceLanguage = audioMeta.sourceLanguage;
      isDualSubtitle = Boolean(audioMeta.isDualSubtitle);
    }
  }

  const durationSec = mediaItem.durationSeconds || 0;

  // 1-D. 🎧 오디오 코덱 / 비트레이트 / 채널 스펙 해석
  let audioSpec = mediaItem.audioSpec;
  if (!audioSpec && mediaItem.fileUri) {
    try {
      audioSpec = await resolveLocalAudioSpec(
        mediaItem.fileUri,
        durationSec,
        mediaItem.fileSize,
        mediaItem.fileName,
        mediaItem
      );
    } catch {}
  }

  const hasRealSubtitles = sentences.length > 0;
  if (!hasRealSubtitles) {
    sentences = [];
  }

  const isLive = Boolean(mediaItem.isLive || mediaItem.duration === 'LIVE');
  const durationLabel = isLive
    ? 'LIVE'
    : mediaItem.duration ||
      (durationSec > 0
        ? `${Math.floor(durationSec / 60)}:${String(Math.floor(durationSec % 60)).padStart(2, '0')}`
        : '0:00');
  const isWebVideo = Boolean(
    mediaItem.id?.startsWith('web-') ||
      mediaItem.url ||
      mediaItem.fileUri?.startsWith('http')
  );

  const resolvedFormat: 'srt' | 'smi' | 'lrc' =
    resolvedSubItem?.format === 'smi'
      ? 'smi'
      : resolvedSubItem?.format === 'lrc'
      ? 'lrc'
      : mediaItem.pairedSubtitleFormat || 'srt';

  return {
    id: mediaItem.id,
    youtubeId: mediaItem.id,
    localUri: mediaItem.fileUri,
    streamUrl: mediaItem.fileUri,
    mediaType,
    isLocalMedia: !isWebVideo,
    title: mediaItem.videoTitle || mediaItem.fileName,
    channel: artist || mediaItem.channel || (isWebVideo ? '웹 비디오' : '내 파일'),
    views: isWebVideo ? '웹 스트림' : album ? `${artist ? artist + ' • ' : ''}${album}` : '로컬 재생',
    duration: durationLabel,
    durationSeconds: isLive ? 0 : durationSec,
    thumb: thumbUri || '',
    avatar: '',
    sentences,
    hasPunctuation: true,
    isManualCaption:
      mediaItem.isManualCaption !== undefined ? mediaItem.isManualCaption : hasRealSubtitles,
    captionQuality: mediaItem.captionQuality || (hasRealSubtitles ? 'recommended' : 'none'),
    hasRealSubtitles,
    isVirtualChunk: !hasRealSubtitles,
    isDualSubtitle,
    sourceLanguage,
    isShorts: false,
    subtitleUri: resolvedSubItem?.fileUri || (
      mediaItem.pairedSubtitleUri &&
      isMatchingSubtitleName(mediaItem.fileName, decodeURIComponent(mediaItem.pairedSubtitleUri.split('/').pop() || ''))
        ? mediaItem.pairedSubtitleUri
        : undefined
    ),
    subtitleFormat: resolvedFormat,
    url: mediaItem.url,
    isLive,
    lyricsText,
    artist,
    album,
    audioSpec,
  };
}

/**
 * Convert local media play event into HistoryItem for home screen and history tracking.
 */
export function buildHistoryItemFromLocalMedia(
  mediaItem: ExportedFileItem,
  lastTime: number = 0,
  subtitleItem?: ExportedFileItem
): Omit<HistoryItem, 'id' | 'lastViewedAt'> {
  const mediaType = mediaItem.mediaType || (mediaItem.format === 'audio' ? 'audio' : 'video');
  const isWebVideo = Boolean(
    mediaItem.id?.startsWith('web-') ||
      mediaItem.url ||
      mediaItem.fileUri?.startsWith('http')
  );
  const isLive = Boolean(mediaItem.isLive || mediaItem.duration === 'LIVE');
  return {
    youtubeId: mediaItem.id,
    title: mediaItem.videoTitle || mediaItem.fileName,
    channel: mediaItem.artist || mediaItem.channel || (isWebVideo ? '웹 비디오' : '내 파일'),
    duration: isLive ? 'LIVE' : mediaItem.duration || '0:00',
    durationSeconds: isLive ? 0 : mediaItem.durationSeconds || 0,
    thumb: isValidImageThumbUri(mediaItem.thumb) ? mediaItem.thumb : undefined,
    lastTime: Math.round(lastTime),
    localUri: mediaItem.fileUri,
    mediaType,
    isLocalMedia: !isWebVideo,
    subtitleUri: subtitleItem?.fileUri || mediaItem.pairedSubtitleUri,
    subtitleFormat:
      subtitleItem?.format === 'smi'
        ? 'smi'
        : subtitleItem?.format === 'lrc'
        ? 'lrc'
        : mediaItem.pairedSubtitleFormat,
    url: mediaItem.url,
    isLive,
    lyricsText: mediaItem.lyricsText,
    artist: mediaItem.artist,
    album: mediaItem.album,
  };
}
