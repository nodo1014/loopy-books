import { Sentence } from '../types';
import { cleanHtmlText } from './smiParser';

export interface LrcMetadata {
  title?: string;
  artist?: string;
  album?: string;
  author?: string;
  offsetMs?: number;
}

export interface LrcParseResult {
  sentences: Sentence[];
  metadata: LrcMetadata;
}

/**
 * Detect whether a given string contains Korean Hangul characters.
 */
function containsKorean(text: string): boolean {
  return /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/.test(text);
}

/**
 * Parse LRC (.lrc) synchronized lyric format into standard Sentence[] array.
 * Supports standard [mm:ss.xx], multiple timestamps per line, and meta tags ([ti:], [ar:], etc.)
 */
export function lrcToSentences(lrcContent: string): Sentence[] {
  return parseLrc(lrcContent).sentences;
}

export function parseLrc(lrcContent: string): LrcParseResult {
  if (!lrcContent || !lrcContent.trim()) {
    return { sentences: [], metadata: {} };
  }

  const metadata: LrcMetadata = {};
  const entries: { start: number; text: string }[] = [];

  const lines = lrcContent.split(/\r?\n/);
  const timeRegex = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;
  const tagRegex = /^\[([a-zA-Z]{2,8}):(.*)\]$/;

  let offsetSec = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // 1. Metadata tags like [ti:Title], [ar:Artist], [al:Album], [offset:+500]
    const tagMatch = trimmed.match(tagRegex);
    if (tagMatch) {
      const key = tagMatch[1].toLowerCase();
      const val = tagMatch[2].trim();
      if (key === 'ti') metadata.title = val;
      else if (key === 'ar') metadata.artist = val;
      else if (key === 'al') metadata.album = val;
      else if (key === 'by') metadata.author = val;
      else if (key === 'offset') {
        const parsedOffset = parseInt(val, 10);
        if (!isNaN(parsedOffset)) {
          metadata.offsetMs = parsedOffset;
          offsetSec = parsedOffset / 1000;
        }
      }
      continue;
    }

    // 2. Timestamps on lyrics line (may have multiple timestamps on one line)
    timeRegex.lastIndex = 0;
    const timestamps: number[] = [];
    let match: RegExpExecArray | null;

    while ((match = timeRegex.exec(trimmed)) !== null) {
      const min = parseInt(match[1], 10);
      const sec = parseInt(match[2], 10);
      let frac = 0;
      if (match[3]) {
        frac = parseFloat('0.' + match[3]);
      }
      const totalSec = min * 60 + sec + frac;
      timestamps.push(totalSec);
    }

    if (timestamps.length === 0) continue;

    // The lyric text is everything after the last timestamp
    const textPart = cleanHtmlText(trimmed.replace(timeRegex, '').trim());
    if (!textPart) continue;

    for (const t of timestamps) {
      const adjusted = Math.max(0, t + offsetSec);
      entries.push({ start: adjusted, text: textPart });
    }
  }

  if (entries.length === 0) {
    return { sentences: [], metadata };
  }

  // Sort by start timestamp ascending
  entries.sort((a, b) => a.start - b.start);

  // Group entries with identical or near-identical start times (within 0.25s)
  // (e.g. English line + Korean translation line with the same timestamp)
  const grouped: { start: number; text: string; ko?: string }[] = [];
  for (let i = 0; i < entries.length; i++) {
    const curr = entries[i];
    const prev = grouped[grouped.length - 1];

    if (prev && Math.abs(curr.start - prev.start) <= 0.25) {
      if (containsKorean(curr.text) && !containsKorean(prev.text)) {
        prev.ko = curr.text;
      } else if (!containsKorean(curr.text) && containsKorean(prev.text)) {
        prev.ko = prev.text;
        prev.text = curr.text;
      } else {
        prev.text = `${prev.text} / ${curr.text}`;
      }
    } else {
      const isKo = containsKorean(curr.text);
      grouped.push({
        start: curr.start,
        text: curr.text,
        ko: isKo ? curr.text : undefined,
      });
    }
  }

  // Build final Sentence[] with appropriate end times
  const sentences: Sentence[] = [];
  for (let i = 0; i < grouped.length; i++) {
    const item = grouped[i];
    const nextItem = grouped[i + 1];

    let end: number;
    if (nextItem) {
      end = nextItem.start;
      if (end - item.start > 12) {
        end = item.start + 8;
      }
    } else {
      end = item.start + 4.5;
    }
    if (end <= item.start) {
      end = item.start + 2.0;
    }

    sentences.push({
      id: i + 1,
      start: Math.round(item.start * 100) / 100,
      end: Math.round(end * 100) / 100,
      text: item.text,
      ko: item.ko,
    });
  }

  return { sentences, metadata };
}
