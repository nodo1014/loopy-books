import type { VadSegment } from '../../../modules/speater-vad/src';

export function findSegmentIndexAtTime(
  segments: VadSegment[],
  timeSec: number
): number {
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    if (timeSec >= seg.start && timeSec < seg.end) {
      return i;
    }
  }
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    if (timeSec >= seg.start - 0.05 && timeSec <= seg.end + 0.05) {
      return i;
    }
  }
  return -1;
}

export function findBestLockSegmentIndex(
  segments: VadSegment[],
  timeSec: number
): number {
  const exact = findSegmentIndexAtTime(segments, timeSec);
  if (exact >= 0) return exact;
  for (let i = 0; i < segments.length; i += 1) {
    if (segments[i].start > timeSec) {
      return i;
    }
  }
  return segments.length > 0 ? segments.length - 1 : -1;
}
