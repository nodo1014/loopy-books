import { SentenceBookmark, VideoData } from '../types';
import { cleanSubtitleText } from './sentenceSplitter';

export interface LatestMediaBookmark {
  id: string;
  text: string;
  start: number;
}

/**
 * ⭐️ 현재 재생 중인 미디어에서 가장 최근에 북마크한 문장 1개(영문/원문) 추출
 */
export function getLatestMediaBookmark(
  sentenceBookmarks: SentenceBookmark[] | undefined,
  video: VideoData | undefined
): LatestMediaBookmark | null {
  if (!sentenceBookmarks || sentenceBookmarks.length === 0 || !video) {
    return null;
  }

  const candidateIds = new Set<string>();
  if (video.youtubeId) candidateIds.add(video.youtubeId);
  if (video.id) candidateIds.add(video.id);
  if (candidateIds.size === 0) return null;

  const matching = sentenceBookmarks.filter((b) => candidateIds.has(b.videoId));
  if (matching.length === 0) return null;

  // 최신 생성순 정렬 (createdAt 내림차순 → ID 13자리 타임스탬프 내림차순 → 기존 순서 유지)
  const sorted = [...matching].sort((a, b) => {
    const tA = a.createdAt ? Date.parse(a.createdAt) : NaN;
    const tB = b.createdAt ? Date.parse(b.createdAt) : NaN;
    const validA = Number.isFinite(tA) ? tA : 0;
    const validB = Number.isFinite(tB) ? tB : 0;
    if (validA > 0 && validB > 0 && validA !== validB) {
      return validB - validA;
    }
    const idMatchA = a.id?.match(/\d{13}/);
    const idMatchB = b.id?.match(/\d{13}/);
    const idA = idMatchA ? parseInt(idMatchA[0], 10) : 0;
    const idB = idMatchB ? parseInt(idMatchB[0], 10) : 0;
    return idB - idA;
  });

  for (const item of sorted) {
    const cleaned = cleanSubtitleText(item.text || '').replace(/\s+/g, ' ').trim();
    if (cleaned.length > 0) {
      return {
        id: item.id,
        text: cleaned,
        start: item.start,
      };
    }
  }

  return null;
}
