import { VideoData } from '../types';

export interface LoopTimeRange {
  start: number;
  end: number;
}

/**
 * 실제 자막 구간이 존재하는지 판별합니다.
 */
export function hasVideoSegments(
  video: Pick<VideoData, 'sentences' | 'isVirtualChunk'>,
  hasSubtitles: boolean
): boolean {
  const sentences = video.sentences;
  return Boolean(
    sentences &&
      sentences.length > 0 &&
      !video.isVirtualChunk &&
      sentences[0]?.text !== '자막 준비 중...' &&
      (hasSubtitles ||
        sentences.some((s) => Boolean(s.text && s.text.trim().length > 0)))
  );
}

/**
 * 자막/구간이 없는 미디어에서 자동 반복을 켤 때
 * 현재 재생 시점에서 설정 시간(기본 3초)만큼 뒤로 간 구간 [curTime - intervalSec, ...]을 계산합니다.
 */
export function computeBackwardLoopRange(
  curTime: number,
  intervalSec: number = 3,
  durationSeconds: number = 0
): LoopTimeRange {
  const safeInterval = intervalSec > 0 ? intervalSec : 3;
  const safeCur = Math.max(0, Number.isFinite(curTime) ? curTime : 0);
  const start = Math.max(0, safeCur - safeInterval);
  const rawEnd = start + safeInterval;
  const end =
    durationSeconds > 0
      ? Math.min(durationSeconds, Math.max(start + 0.3, rawEnd))
      : rawEnd;
  return { start, end };
}

/**
 * 자막/구간이 없는 미디어에서 지정 시점부터 설정 시간(기본 3초) 길이의 반복 구간을 계산합니다.
 */
export function computeForwardLoopRange(
  startTime: number,
  intervalSec: number = 3,
  durationSeconds: number = 0
): LoopTimeRange {
  const safeInterval = intervalSec > 0 ? intervalSec : 3;
  const start = Math.max(0, Number.isFinite(startTime) ? startTime : 0);
  const rawEnd = start + safeInterval;
  const end =
    durationSeconds > 0
      ? Math.min(durationSeconds, Math.max(start + 0.3, rawEnd))
      : rawEnd;
  return { start, end };
}
