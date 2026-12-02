import { ExportedFileItem, Sentence } from '../types';
import { extractAudioMetadata } from '../../modules/apple-media-converter';
import { lrcToSentences } from './lrcParser';
import { detectLanguage } from '../services/translation';
import { getBaseFileName, isMatchingSubtitleName } from './localSubtitleMatcher';
import { resolvePlayableLocalUri } from './localMediaUriResolver';
import { isValidImageThumbUri } from '../components/libraryUtils';
import { isValidYouTubeVideoId } from './mediaUrlUtils';
import { YouTubeService } from '../services/youtube';

export function isImageFileName(fileName: string): boolean {
  const ext = (fileName.split('.').pop() || '').toLowerCase();
  return ['jpg', 'jpeg', 'png', 'webp', 'bmp'].includes(ext);
}

export interface ResolvedAudioMeta {
  thumb?: string;
  lyricsText?: string;
  artist?: string;
  album?: string;
  sentences?: Sentence[];
  sourceLanguage?: string;
  isDualSubtitle?: boolean;
}

/**
 * 🎵 오디오 미디어 파일(MP3, M4A 등)의 임베디드 메타데이터(커버아트, 가사, 아티스트, 앨범)
 * 및 폴더 내 동반 이미지(cover.jpg, folder.jpg)를 고속 해석합니다.
 */
export async function resolveAudioMetadataAndArtwork(
  mediaItem: ExportedFileItem,
  allCandidateFiles?: ExportedFileItem[]
): Promise<ResolvedAudioMeta> {
  let thumb = isValidImageThumbUri(mediaItem.thumb) ? mediaItem.thumb : undefined;
  let lyricsText = mediaItem.lyricsText;
  let artist = mediaItem.artist;
  let album = mediaItem.album;
  let sentences: Sentence[] | undefined;
  let sourceLanguage: string | undefined;
  let isDualSubtitle: boolean | undefined;

  // 1. 네이티브 AVURLAsset 기반 초고속 메타데이터 / 커버아트 / 가사 추출 (로컬 경로 보정 적용)
  if (mediaItem.fileUri && (!thumb || !lyricsText || !artist || !album)) {
    try {
      const resolvedUri = await resolvePlayableLocalUri(mediaItem.fileUri);
      if (resolvedUri) {
        const meta = await extractAudioMetadata(resolvedUri);
        if (meta.success) {
          if (!thumb && meta.artworkUri && isValidImageThumbUri(meta.artworkUri)) {
            thumb = meta.artworkUri;
          }
          if (!lyricsText && meta.lyrics) {
            lyricsText = meta.lyrics;
          }
          if (!artist && meta.artist) {
            artist = meta.artist;
          }
          if (!album && meta.album) {
            album = meta.album;
          }
        }
      }
    } catch (err) {
      console.warn('[AudioMetadata] Native metadata extraction failed:', err);
    }
  }

  // 2. 동반 커버 이미지 탐색 (동일 폴더의 cover.jpg, folder.jpg, {fileName}.jpg 등)
  if (!thumb && allCandidateFiles && allCandidateFiles.length > 0) {
    const companionImg = allCandidateFiles.find((f) => {
      if (!isImageFileName(f.fileName)) return false;
      if (mediaItem.folderId && f.folderId !== mediaItem.folderId) return false;
      const base = getBaseFileName(f.fileName).toLowerCase();
      if (base === 'cover' || base === 'folder' || base === 'album' || base === 'front') {
        return true;
      }
      return isMatchingSubtitleName(mediaItem.fileName, f.fileName);
    });

    if (companionImg?.fileUri) {
      const resolvedImgUri = await resolvePlayableLocalUri(companionImg.fileUri);
      if (resolvedImgUri && isValidImageThumbUri(resolvedImgUri)) {
        thumb = resolvedImgUri;
      }
    }
  }

  // 3. YouTube 또는 웹 출처 비디오 ID / URL로부터 썸네일 폴백
  if (!thumb) {
    if (mediaItem.youtubeId && isValidYouTubeVideoId(mediaItem.youtubeId)) {
      thumb = `https://img.youtube.com/vi/${mediaItem.youtubeId}/hqdefault.jpg`;
    } else if (mediaItem.url) {
      const extractedYt = YouTubeService.extractVideoId(mediaItem.url);
      if (extractedYt && isValidYouTubeVideoId(extractedYt)) {
        thumb = `https://img.youtube.com/vi/${extractedYt}/hqdefault.jpg`;
      }
    }
  }

  // 4. 내장 가사가 존재하는 경우: LRC 포맷 검사 후 동기화 자막(Sentence[])으로 변환
  if (lyricsText && lyricsText.trim()) {
    const parsed = lrcToSentences(lyricsText);
    if (parsed.length > 0) {
      sentences = parsed;
      const sample = sentences.slice(0, 10).map((s) => s.text).join(' ');
      sourceLanguage = detectLanguage(sample);
      isDualSubtitle = sentences.some((s) => Boolean(s.ko && s.ko.trim() && s.ko.trim() !== s.text.trim()));
    }
  }

  return {
    thumb,
    lyricsText,
    artist,
    album,
    sentences,
    sourceLanguage,
    isDualSubtitle,
  };
}
