import { TranscriptCue, TranscriptWord } from '../../types/podcast';
import { fetchTextWithTimeout } from './rssHttp';
import { parseTimestampToSec, stripHtml } from './xmlUtils';

const INLINE_VTT_TIMESTAMP_RE = /<((?:\d{1,2}:)?\d{2}:\d{2}[.,]\d{3})>/g;

function extractWordTimedVtt(
  rawBody: string,
  cueStartSec: number,
  cueEndSec: number
): { text: string; words?: TranscriptWord[] } {
  INLINE_VTT_TIMESTAMP_RE.lastIndex = 0;
  if (!INLINE_VTT_TIMESTAMP_RE.test(rawBody)) {
    return { text: stripHtml(rawBody) };
  }

  INLINE_VTT_TIMESTAMP_RE.lastIndex = 0;
  const parts = rawBody.split(INLINE_VTT_TIMESTAMP_RE);
  const rawWordEntries: { text: string; startSec: number }[] = [];
  let activeTime = Math.max(0, cueStartSec);

  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (i % 2 === 1) {
      activeTime = Math.max(0, parseTimestampToSec(part));
      continue;
    }
    const cleanedSegment = stripHtml(part);
    if (!cleanedSegment) continue;
    const tokens = cleanedSegment.split(/\s+/).filter(Boolean);
    for (const token of tokens) {
      rawWordEntries.push({ text: token, startSec: activeTime });
    }
  }

  if (rawWordEntries.length === 0) {
    return { text: stripHtml(rawBody.replace(INLINE_VTT_TIMESTAMP_RE, '')) };
  }

  const words: TranscriptWord[] = rawWordEntries.map((entry, idx) => {
    const next = rawWordEntries[idx + 1];
    const fallbackEnd = Math.max(entry.startSec + 0.1, cueEndSec);
    const endSec = next
      ? Math.max(entry.startSec + 0.04, next.startSec)
      : fallbackEnd;
    return {
      text: entry.text,
      startSec: entry.startSec,
      endSec,
    };
  });

  return {
    text: words.map((w) => w.text).join(' '),
    words,
  };
}

export function cleanTranscriptLine(raw: string): string {
  let s = raw
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[(music|applause|laughter|intro|outro|silence|cheering|음악|박수|웃음)[^\]]*\]/gi, ' ')
    .replace(/\((music|applause|laughter|음악|박수|웃음)[^)]*\)/gi, ' ')
    .replace(/[♪♬]+/g, ' ')
    .replace(/^[>\-–—•*]+\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  for (let pass = 0; pass < 2; pass += 1) {
    s = s
      .replace(
        /^(?:speaker\s*[_#-]?\s*\d*|speaker|host|guest|interviewer|narrator|moderator|announcer|화자\s*\d*|진행자|사회자|게스트)\s*:\s*/i,
        ''
      )
      .replace(
        /^(?:[A-Z][a-zA-Z.'-]{1,20}(?:\s+[A-Z][a-zA-Z.'-]{1,20}){0,2}|[가-힣]{2,6})\s*:\s*/,
        ''
      );
  }

  s = s.replace(/\s+/g, ' ').trim();
  if (
    /^(?:intro|outro|story transcript|transcript|language:\s*\w+|source:.*|this transcript was automatically.*|©.*)$/i.test(
      s
    )
  ) {
    return '';
  }
  return s;
}

export function dedupeTranscriptCues(cues: TranscriptCue[]): TranscriptCue[] {
  const result: TranscriptCue[] = [];
  let prevWords: string[] = [];
  let prevNormalized = '';

  for (const cue of cues) {
    let text = cleanTranscriptLine(cue.text);
    if (!text) continue;

    const normalized = text.toLowerCase();
    if (normalized === prevNormalized) continue;

    const words = text.split(' ');
    let trimmedWords = cue.words;
    if (trimmedWords && cleanTranscriptLine(cue.text) !== cue.text.replace(/\s+/g, ' ').trim()) {
      // Speaker prefix or annotation was stripped; drop word timings if lengths no longer match
      if (trimmedWords.length !== words.length) {
        trimmedWords = undefined;
      }
    }
    if (prevWords.length >= 3 && words.length >= 3) {
      const maxOverlap = Math.min(8, prevWords.length, words.length);
      for (let len = maxOverlap; len >= 3; len -= 1) {
        const tail = prevWords.slice(-len).join(' ').toLowerCase();
        const head = words.slice(0, len).join(' ').toLowerCase();
        if (tail === head) {
          text = words.slice(len).join(' ').trim();
          if (trimmedWords && trimmedWords.length > len) {
            trimmedWords = trimmedWords.slice(len);
          } else {
            trimmedWords = undefined;
          }
          break;
        }
      }
    }

    if (!text) continue;
    result.push({
      startSec: cue.startSec,
      endSec: cue.endSec,
      text,
      ...(trimmedWords && trimmedWords.length > 0 ? { words: trimmedWords } : {}),
    });
    prevWords = text.split(' ');
    prevNormalized = text.toLowerCase();
  }

  return result;
}

export function parseVttOrSrt(raw: string): TranscriptCue[] {
  const blocks = raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split(/\n{2,}/);

  const cues: TranscriptCue[] = [];
  const timeRegex =
    /((?:\d{1,2}:)?\d{2}:\d{2}[.,]\d{3})\s*-->\s*((?:\d{1,2}:)?\d{2}:\d{2}[.,]\d{3})/;

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) continue;

    const timeLineIdx = lines.findIndex((line) => timeRegex.test(line));
    if (timeLineIdx === -1) continue;

    const match = lines[timeLineIdx].match(timeRegex);
    if (!match) continue;

    const startSec = parseTimestampToSec(match[1]);
    const endSec = parseTimestampToSec(match[2]);
    const rawBody = lines.slice(timeLineIdx + 1).join(' ');
    const { text, words } = extractWordTimedVtt(rawBody, startSec, endSec);

    if (text) {
      cues.push({
        startSec,
        endSec,
        text,
        ...(words && words.length > 0 ? { words } : {}),
      });
    }
  }

  return dedupeTranscriptCues(cues);
}

export function parseJsonTranscript(raw: string): TranscriptCue[] {
  const data = JSON.parse(raw) as unknown;
  const list = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as { segments?: unknown[] }).segments)
      ? (data as { segments: unknown[] }).segments
      : [];

  const cues: TranscriptCue[] = [];

  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const startRaw = rec.startSec ?? rec.startTime ?? rec.start ?? 0;
    const endRaw = rec.endSec ?? rec.endTime ?? rec.end ?? startRaw;
    const textRaw = rec.text ?? rec.body ?? rec.content ?? '';

    const startSec = Number(startRaw);
    const endSec = Number(endRaw);
    const text = stripHtml(String(textRaw));

    if (!Number.isNaN(startSec) && text) {
      cues.push({
        startSec,
        endSec: Number.isNaN(endSec) ? startSec : endSec,
        text,
      });
    }
  }

  return dedupeTranscriptCues(cues);
}

export function parseTextOrHtmlTranscript(raw: string, mimeType = ''): TranscriptCue[] {
  const looksHtml =
    mimeType.includes('html') || /^\s*<!doctype|^\s*<html/i.test(raw);
  let targetHtml = raw;
  if (looksHtml) {
    const contentMatch = raw.match(
      /<div[^>]*class=["'][^"']*transcript-content[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
    );
    targetHtml = (contentMatch ? contentMatch[1] : raw)
      .replace(/<head\b[\s\S]*?<\/head>/gi, '')
      .replace(/<style\b[\s\S]*?<\/style>/gi, '')
      .replace(/<script\b[\s\S]*?<\/script>/gi, '')
      .replace(/<footer\b[\s\S]*?<\/footer>/gi, '');
  }

  const text = looksHtml ? stripHtml(targetHtml) : targetHtml;
  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length > 1);

  return dedupeTranscriptCues(
    lines.slice(0, 2000).map((line) => ({
      startSec: -1,
      endSec: -1,
      text: line,
    }))
  );
}

/**
 * Fetch and parse VTT, SRT, JSON, plain-text, or HTML transcripts into TranscriptCue[].
 */
export async function fetchTranscriptCues(
  url: string,
  type?: string
): Promise<TranscriptCue[]> {
  if (!url) return [];

  const raw = await fetchTextWithTimeout(url);
  const normalizedType = (type ?? '').toLowerCase();
  const looksJson =
    normalizedType.includes('json') ||
    url.toLowerCase().endsWith('.json') ||
    raw.trimStart().startsWith('{') ||
    raw.trimStart().startsWith('[');

  if (looksJson) {
    try {
      const cues = parseJsonTranscript(raw);
      if (cues.length > 0) return cues;
    } catch {
      // Fall through to VTT/SRT or plain text parser
    }
  }

  const timedCues = parseVttOrSrt(raw);
  if (timedCues.length > 0) {
    return timedCues;
  }

  return parseTextOrHtmlTranscript(raw, normalizedType);
}
