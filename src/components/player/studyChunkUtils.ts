import type { VadSegment } from '../../../modules/speater-vad/src';
import { findSegmentIndexAtTime } from '../../hooks/vadStudy/segmentMath';
import type { TranscriptCue, TranscriptWord } from '../../types/podcast';

export interface StudyChunk {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
  cueIndex: number;
  source: 'segment' | 'cue';
}

export interface StudySentence {
  id: string;
  index: number;
  startSec: number;
  endSec: number;
  text: string;
  words?: TranscriptWord[];
  timed: boolean;
}

export interface StudySubtitleWindow {
  sentences: StudySentence[];
  anchorLocalIndex: number;
  anchorIndex: number;
  isActivelySpeaking: boolean;
  hasTimedSentences: boolean;
  segmentLocalIndices: number[];
}

const ABBREVIATION_END_REGEX =
  /(?:^|\s)(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e|U\.S|U\.K|[A-Z])\.$/i;
const MIN_SPLIT_CUE_CHARS = 105;
const MIN_SENTENCE_PART_CHARS = 14;

function normalizeText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function splitIntoSentenceParts(text: string): string[] {
  if (text.length < MIN_SPLIT_CUE_CHARS) return [text];

  const parts: string[] = [];
  let start = 0;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const isCjkPunct = ch === '。' || ch === '？' || ch === '！';
    const isAsciiPunct = ch === '.' || ch === '?' || ch === '!';
    if (!isCjkPunct && !isAsciiPunct) continue;

    const next = text[i + 1] ?? '';
    if (isAsciiPunct && next && !/\s|["'”’)\]]/.test(next)) {
      continue;
    }

    // Consume closing quotes/brackets immediately following punctuation
    let end = i + 1;
    while (end < text.length && /["'”’)\]]/.test(text[end])) {
      end += 1;
    }

    // Must be followed by whitespace (unless CJK punctuation) or end of text
    if (!isCjkPunct && end < text.length && !/\s/.test(text[end])) {
      continue;
    }

    const candidate = text.slice(start, end).trim();
    if (!candidate) continue;

    if (ch === '.' && ABBREVIATION_END_REGEX.test(candidate)) {
      continue;
    }

    if (candidate.length < MIN_SENTENCE_PART_CHARS && parts.length > 0) {
      parts[parts.length - 1] = `${parts[parts.length - 1]} ${candidate}`.trim();
    } else {
      parts.push(candidate);
    }

    // Advance past whitespace
    let nextStart = end;
    while (nextStart < text.length && /\s/.test(text[nextStart])) {
      nextStart += 1;
    }
    start = nextStart;
    i = nextStart - 1;
  }

  const tail = text.slice(start).trim();
  if (tail) {
    if (tail.length < MIN_SENTENCE_PART_CHARS && parts.length > 0) {
      parts[parts.length - 1] = `${parts[parts.length - 1]} ${tail}`.trim();
    } else {
      parts.push(tail);
    }
  }

  return parts.length > 1 ? parts : [text];
}

function partitionWordsForParts(
  words: TranscriptWord[] | undefined,
  parts: string[]
): (TranscriptWord[] | undefined)[] {
  if (!words || words.length === 0 || parts.length <= 1) {
    return parts.map((_, idx) => (idx === 0 ? words : undefined));
  }

  const totalPartChars = parts.reduce((sum, p) => sum + p.length, 0) || 1;
  const result: TranscriptWord[][] = [];
  let wordCursor = 0;

  for (let pIdx = 0; pIdx < parts.length; pIdx += 1) {
    if (pIdx === parts.length - 1) {
      result.push(words.slice(wordCursor));
      break;
    }
    const targetWordsCount = Math.max(
      1,
      Math.round((parts[pIdx].length / totalPartChars) * words.length)
    );
    const slice = words.slice(wordCursor, wordCursor + targetWordsCount);
    result.push(slice);
    wordCursor += slice.length;
  }

  return result.map((w) => (w.length > 0 ? w : undefined));
}

/**
 * Normalizes raw TranscriptCues into crisp sentence-level StudySentences
 * so each highlight row corresponds cleanly to one spoken sentence.
 */
export function buildStudySentences(cues: TranscriptCue[]): StudySentence[] {
  const sentences: StudySentence[] = [];

  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i];
    const clean = normalizeText(cue.text);
    if (!clean) continue;

    const timed = cue.startSec >= 0;
    if (!timed) {
      sentences.push({
        id: `sent:${sentences.length}:untimed`,
        index: sentences.length,
        startSec: -1,
        endSec: -1,
        text: clean,
        timed: false,
      });
      continue;
    }

    const startSec = Math.max(0, cue.startSec);
    const endSec = Math.max(startSec + 0.15, cue.endSec);
    const parts = splitIntoSentenceParts(clean);

    if (parts.length === 1) {
      sentences.push({
        id: `sent:${sentences.length}:${startSec.toFixed(3)}`,
        index: sentences.length,
        startSec,
        endSec,
        text: clean,
        words: cue.words,
        timed: true,
      });
      continue;
    }

    const totalChars = parts.reduce((sum, p) => sum + p.length, 0) || 1;
    const duration = endSec - startSec;
    const wordGroups = partitionWordsForParts(cue.words, parts);
    let cursorSec = startSec;

    for (let pIdx = 0; pIdx < parts.length; pIdx += 1) {
      const part = parts[pIdx];
      const partWords = wordGroups[pIdx];
      const isLast = pIdx === parts.length - 1;
      const partDur = isLast
        ? Math.max(0.15, endSec - cursorSec)
        : Math.max(0.15, (part.length / totalChars) * duration);
      const partStart = partWords?.[0]?.startSec ?? cursorSec;
      const partEnd =
        partWords?.[partWords.length - 1]?.endSec ??
        Math.min(endSec, partStart + partDur);

      sentences.push({
        id: `sent:${sentences.length}:${partStart.toFixed(3)}`,
        index: sentences.length,
        startSec: partStart,
        endSec: Math.max(partStart + 0.15, partEnd),
        text: part,
        words: partWords,
        timed: true,
      });
      cursorSec = Math.min(endSec, partStart + partDur);
    }
  }

  return sentences;
}

export function findActiveSentenceIndex(
  sentences: StudySentence[],
  adjustedPosSec: number
): { activeIndex: number; anchorIndex: number; isActivelySpeaking: boolean } {
  let activeIndex = -1;
  let lastStartedIndex = -1;
  let firstTimedIndex = -1;

  for (let i = 0; i < sentences.length; i += 1) {
    const s = sentences[i];
    if (!s.timed) continue;
    if (firstTimedIndex < 0) firstTimedIndex = i;

    if (s.startSec <= adjustedPosSec + 0.05) {
      lastStartedIndex = i;
    }
    if (
      adjustedPosSec >= s.startSec - 0.04 &&
      adjustedPosSec <= s.endSec + 0.16
    ) {
      // Prefer the latest started overlapping cue for crisp transitions
      activeIndex = i;
    }
  }

  if (activeIndex >= 0) {
    return {
      activeIndex,
      anchorIndex: activeIndex,
      isActivelySpeaking: true,
    };
  }

  if (lastStartedIndex >= 0) {
    return {
      activeIndex: -1,
      anchorIndex: lastStartedIndex,
      isActivelySpeaking: false,
    };
  }

  return {
    activeIndex: -1,
    anchorIndex: Math.max(0, firstTimedIndex),
    isActivelySpeaking: false,
  };
}

/**
 * Resolves a fixed-size context window of sentences centered around the
 * current playback position so the learner can read past and upcoming lines
 * while the active sentence is highlighted.
 */
export function resolveStudySubtitleWindow(
  sentences: StudySentence[],
  segments: VadSegment[],
  positionSec: number,
  offsetSec = 0,
  maxBefore = 2,
  maxAfter = 3
): StudySubtitleWindow | null {
  if (sentences.length === 0) return null;

  const hasTimedSentences = sentences.some((s) => s.timed);
  const totalVisible = maxBefore + 1 + maxAfter;

  if (!hasTimedSentences) {
    const slice = sentences.slice(0, totalVisible);
    return {
      sentences: slice,
      anchorLocalIndex: 0,
      anchorIndex: 0,
      isActivelySpeaking: false,
      hasTimedSentences: false,
      segmentLocalIndices: [],
    };
  }

  const adjustedPos = Math.max(0, positionSec + offsetSec);
  const { anchorIndex, isActivelySpeaking } = findActiveSentenceIndex(
    sentences,
    adjustedPos
  );

  let startIdx = Math.max(0, anchorIndex - maxBefore);
  const endIdx = Math.min(sentences.length, startIdx + totalVisible);
  if (endIdx - startIdx < totalVisible) {
    startIdx = Math.max(0, endIdx - totalVisible);
  }

  const slice = sentences.slice(startIdx, endIdx);
  const anchorLocalIndex = anchorIndex - startIdx;

  const segmentLocalIndices: number[] = [];
  if (segments.length > 0) {
    const segIdx = findSegmentIndexAtTime(segments, positionSec);
    if (segIdx >= 0) {
      const seg = segments[segIdx];
      for (let i = 0; i < slice.length; i += 1) {
        const s = slice[i];
        if (!s.timed) continue;
        const sStartAudio = s.startSec - offsetSec;
        const sEndAudio = s.endSec - offsetSec;
        if (sStartAudio < seg.end + 0.08 && sEndAudio > seg.start - 0.08) {
          segmentLocalIndices.push(i);
        }
      }
    }
  }

  return {
    sentences: slice,
    anchorLocalIndex,
    anchorIndex,
    isActivelySpeaking,
    hasTimedSentences: true,
    segmentLocalIndices,
  };
}

/**
 * Resolves the active VAD segment (or fallback sentence) for the "replay" gesture
 * and for showing a time range when no transcript is available.
 */
export function resolveActiveStudyTarget(
  segments: VadSegment[],
  sentences: StudySentence[],
  positionSec: number,
  offsetSec = 0
): { startSec: number; endSec: number; source: 'segment' | 'sentence' } | null {
  if (segments.length > 0) {
    let segIdx = findSegmentIndexAtTime(segments, positionSec);
    if (segIdx < 0) {
      for (let i = segments.length - 1; i >= 0; i -= 1) {
        if (segments[i].start <= positionSec + 0.05) {
          segIdx = i;
          break;
        }
      }
    }
    if (segIdx < 0) segIdx = 0;
    const seg = segments[segIdx];
    return { startSec: seg.start, endSec: seg.end, source: 'segment' };
  }

  if (sentences.length > 0) {
    const adjustedPos = Math.max(0, positionSec + offsetSec);
    const { anchorIndex } = findActiveSentenceIndex(sentences, adjustedPos);
    const s = sentences[anchorIndex];
    if (s?.timed) {
      return {
        startSec: Math.max(0, s.startSec - offsetSec),
        endSec: Math.max(0, s.endSec - offsetSec),
        source: 'sentence',
      };
    }
  }

  return null;
}
