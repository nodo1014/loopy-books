// ==========================================================================
// LOOPY SHARED CORE ENGINE: SENTENCE SEGMENTATION & TIMING INTERPOLATION
// Shared between iOS Native, Android, Chrome Extension & Web
// Based on YouTube timedtext API & Word-Level Timing Interpolation
// ==========================================================================

import { Sentence } from '../types';

export interface RawSubtitleChunk {
  start: number;
  end: number;
  text: string;
}

export interface WordTiming {
  word: string;
  start: number;
  end: number;
}

const ABBREVIATIONS = new Set([
  'mr', 'mrs', 'ms', 'dr', 'prof', 'sr', 'jr', 'vs', 'etc',
  'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec',
  'e.g', 'i.e', 'u.s', 'u.k', 'a.m', 'p.m'
]);

const CLAUSE_CONJUNCTIONS = new Set([
  'and', 'but', 'because', 'when', 'which', 'who', 'that', 'where', 'while', 'so', 'although', 'since', 'if', 'as'
]);

const PROPER_NOUNS = new Map<string, string>([
  ['english', 'English'],
  ['korean', 'Korean'],
  ['korea', 'Korea'],
  ['america', 'America'],
  ['american', 'American'],
  ['japan', 'Japan'],
  ['japanese', 'Japanese'],
  ['china', 'China'],
  ['chinese', 'Chinese'],
  ['youtube', 'YouTube'],
  ['google', 'Google'],
  ['apple', 'Apple'],
  ['microsoft', 'Microsoft'],
  ['facebook', 'Facebook'],
  ['instagram', 'Instagram'],
  ['twitter', 'Twitter'],
  ['netflix', 'Netflix'],
  ['tiktok', 'TikTok'],
  ['android', 'Android'],
  ['ios', 'iOS'],
  ['iphone', 'iPhone'],
  ['ipad', 'iPad'],
  ['mac', 'Mac'],
  ['ai', 'AI'],
  ['tv', 'TV'],
  ['usa', 'USA'],
  ['uk', 'UK'],
  ['fbi', 'FBI'],
  ['ceo', 'CEO'],
  ['ok', 'OK']
]);

const QUESTION_STARTERS = new Set([
  'what', 'why', 'where', 'when', 'who', 'whom', 'whose', 'which', 'how',
  'is', 'are', 'am', 'was', 'were',
  'do', 'does', 'did',
  'can', 'could', 'would', 'should', 'will', 'shall',
  'have', 'has', 'had',
  "don't", "doesn't", "didn't", "can't", "couldn't", "won't", "wouldn't", "shouldn't",
  "isn't", "aren't", "wasn't", "weren't", "haven't", "hasn't", "hadn't"
]);

const DISCOURSE_STARTERS = new Set([
  'so', 'now', 'well', 'anyway', 'however', 'actually', 'basically',
  'first', 'second', 'finally', 'plus', 'also', 'meanwhile', 'furthermore',
  'okay', 'ok', 'right', 'yeah', 'obviously', 'clearly', 'honestly'
]);

const PRONOUN_STARTERS = new Set([
  'i', 'you', 'he', 'she', 'we', 'they', 'it', 'there', 'that', 'this',
  "i'm", "i've", "i'll", "i'd", "you're", "you've", "you'll", "you'd",
  "it's", "that's", "there's", "we're", "we've", "they're", "they've"
]);

/**
 * Capitalizes and normalizes English words (Truecasing)
 */
export function truecaseWord(word: string, isSentenceStart: boolean = false): string {
  if (!word) return '';
  const clean = word.toLowerCase().replace(/[^a-z0-9']/g, '');

  if (clean === 'i') return word.replace(/i/i, 'I');
  if (clean.startsWith("i'")) return 'I' + word.slice(1);
  if (PROPER_NOUNS.has(clean)) {
    const repl = PROPER_NOUNS.get(clean)!;
    return word.replace(new RegExp(clean, 'i'), repl);
  }

  if (isSentenceStart && word.length > 0) {
    return word.charAt(0).toUpperCase() + word.slice(1);
  }
  return word;
}

/**
 * Checks if a word ending with a dot is actually an abbreviation or initial
 */
function isAbbreviation(word: string): boolean {
  if (!word) return false;
  const clean = word.toLowerCase().replace(/[^a-z.]/g, '');
  if (ABBREVIATIONS.has(clean.replace(/\.$/, ''))) return true;
  // Check acronyms like U.S.A. or single capital letters like A.
  if (/^[a-z](\.[a-z])*\.?$/i.test(clean)) return true;
  // Check decimal numbers like 3.14
  if (/^\d+\.\d+$/.test(word)) return true;
  return false;
}

/**
 * ⭐️ 태그 및 엔티티 처리 (HTML/WebVTT 태그, HTML 엔티티, 화자 표시자 &gt;&gt; 등 제거)
 */
export function cleanSubtitleText(raw: string): string {
  if (!raw) return '';

  // ⭐️ Fast path for clean words without HTML entities, markup tags or double spaces
  if (!/[&<>[(\]♪♫🎵🎶♩♬>\\#]/.test(raw) && !/\s{2,}/.test(raw)) {
    return raw.trim();
  }

  let text = raw;

  // 1. Decode HTML entities (&amp;, &lt;, &gt;, &quot;, &#39;, &apos;, &nbsp;, etc.)
  text = text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#34;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)));

  // 2. Strip HTML / WebVTT formatting & timestamp tags (<font...>, </font>, <c>, </c>, <00:00:00.000>, <v Speaker>, etc.)
  text = text.replace(/<[^>]+>/g, '');

  // 3. Remove YouTube speaker turn indicators (>>, >>>, >, &gt;&gt;) and speaker prefixes (e.g. '>> John:')
  text = text.replace(/(?:^|\s)(?:>){1,3}\s*(?:[A-Za-z0-9_\s]+:\s*)?/g, ' ');

  // 4. Remove all square-bracketed non-verbal sound/SDH descriptions: [Music], [Applause], [Laughter], [Inaudible], [foreign language], [upbeat music], etc.
  text = text.replace(/\[[^\]]*\]/g, ' ');

  // 5. Remove parenthetical sound effects: (laughter), (applause), (music), (sighs), etc.
  text = text.replace(
    /\((?:laughter|applause|music|cheering|chuckle|sigh|whispering|cough|groan|screaming|gasp|crying|snicker|giggle|singing|sobbing|cheers|inaudible)\)/gi,
    ' '
  );

  // 6. Remove musical notes and symbols (♪, ♫, 🎵, 🎶, ♩, ♬)
  text = text.replace(/[♪♫🎵🎶♩♬]/g, '');

  // 5. Normalize whitespace and trim
  text = text.replace(/\s+/g, ' ').trim();

  return text;
}

export function areSubtitleTextsEquivalent(first: string, second: string): boolean {
  const normalize = (text: string) =>
    cleanSubtitleText(text)
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[\s\p{P}\p{S}]/gu, '');
  const normalizedFirst = normalize(first);
  return normalizedFirst.length > 0 && normalizedFirst === normalize(second);
}

/**
 * Step 1: Word-Level Timing Interpolation
 * Linearly interpolates timestamp boundaries for individual words within a subtitle chunk
 */
export function interpolateWordTimings(rawChunks: RawSubtitleChunk[]): WordTiming[] {
  const allWordTimings: WordTiming[] = [];

  rawChunks.forEach(chunk => {
    const text = cleanSubtitleText(chunk.text || '');
    if (!text) return;

    const words = text.split(/\s+/).filter(Boolean);
    if (words.length === 0) return;

    const duration = Math.max(0.2, chunk.end - chunk.start);
    const timePerWord = duration / words.length;

    words.forEach((word, idx) => {
      allWordTimings.push({
        word: word,
        start: chunk.start + (idx * timePerWord),
        end: chunk.start + ((idx + 1) * timePerWord)
      });
    });
  });

  return allWordTimings;
}

/**
 * Step 2: Convert Word Timings into Complete Grammatical Sentences
 */
export function convertToSentenceMode(
  rawChunks: RawSubtitleChunk[],
  maxWordsPerClause: number = 15,
  shortMergeWords: number = 3
): Sentence[] {
  if (!rawChunks || rawChunks.length === 0) return [];

  const words = interpolateWordTimings(rawChunks);
  if (words.length === 0) return [];

  const quality = checkSubtitlePunctuationQuality(rawChunks);
  if (quality.quality === 'unrecommended') {
    return restorePunctuationAndSentences(words);
  }

  const sentences: Sentence[] = [];
  let currentWords: WordTiming[] = [];
  let sentenceStart = words[0].start;

  words.forEach((item, index) => {
    currentWords.push(item);

    const wordStr = item.word;
    const isLastWord = index === words.length - 1;

    // Check speaker turn (>>)
    const hasSpeakerTurn = wordStr.startsWith('>>');

    // Check sentence end punctuation (. ? ! 。)
    const hasSentenceEnd = /[.?!。♪]$/.test(wordStr) && !isAbbreviation(wordStr);

    // Check if clause is getting too long (break at conjunctions/relative pronouns)
    const isLongClause = currentWords.length >= maxWordsPerClause;
    const isConjunction = CLAUSE_CONJUNCTIONS.has(wordStr.toLowerCase().replace(/[^a-z]/g, ''));

    if (hasSentenceEnd || hasSpeakerTurn || (isLongClause && isConjunction) || isLastWord) {
      if (currentWords.length > 0) {
        const sentenceText = cleanSubtitleText(currentWords.map(w => w.word).join(' '));
        const sentenceEnd = item.end;

        if (sentenceText) {
          sentences.push({
            id: sentences.length + 1,
            start: Math.round(sentenceStart * 100) / 100,
            end: Math.round(sentenceEnd * 100) / 100,
            text: sentenceText
          });
        }

        currentWords = [];
        if (!isLastWord) {
          sentenceStart = words[index + 1].start;
        }
      }
    }
  });

  // Step 3: Merge excessively short fragments into smaller neighbors, then split oversized run-on sentences
  const merged = mergeShortFragments(sentences, shortMergeWords);
  return splitOversizedSentences(merged, maxWordsPerClause);
}

/**
 * Step 2B: Convert Word Timings into Fixed 3-Second Chunks
 * Specifically designed for unrecommended old auto-captions with NO punctuation.
 * Ensures rock-solid -3s / +3s stepping and reliable 3-second looping.
 */
export function convertToFixedTimeChunks(
  rawChunks: RawSubtitleChunk[],
  chunkDuration: number = 3.0
): Sentence[] {
  if (!rawChunks || rawChunks.length === 0) return [];

  const words = interpolateWordTimings(rawChunks);
  if (words.length === 0) return [];

  const maxTime = words[words.length - 1].end;
  const totalChunks = Math.ceil(maxTime / chunkDuration);
  const sentences: Sentence[] = [];

  let wordIdx = 0;
  for (let i = 0; i < totalChunks; i++) {
    const chunkStart = Math.round(i * chunkDuration * 100) / 100;
    const chunkEnd = Math.round((i + 1) * chunkDuration * 100) / 100;

    const chunkWordStrings: string[] = [];
    while (wordIdx < words.length && words[wordIdx].start < chunkEnd) {
      if (words[wordIdx].start >= chunkStart) {
        chunkWordStrings.push(words[wordIdx].word);
      }
      wordIdx++;
    }

    const text = chunkWordStrings.join(' ').replace(/^>>\s*/, '').trim();

    if (text) {
      sentences.push({
        id: sentences.length + 1,
        start: chunkStart,
        end: chunkEnd,
        text: text
      });
    }
  }

  return sentences;
}

/**
 * Estimates the natural phonological duration of an English word (in seconds)
 * based on character length and syllable approximations.
 * Used to detect YouTube ASR's artificially stretched word durations and uncover hidden pauses.
 */
export function estimateExpectedWordDuration(word: string): number {
  if (!word) return 0.25;
  const clean = word.toLowerCase().replace(/[^a-z0-9']/g, '');
  const len = clean.length;
  if (len <= 2) return 0.20; // "to", "in", "it", "so", "a", "i"
  if (len <= 5) return 0.28; // "today", "show", "cool", "want"
  if (len <= 8) return 0.38; // "actually", "english", "matters"
  if (len <= 12) return 0.48; // "everyone", "important", "effectively"
  return 0.58; // 13+ characters
}

/**
 * ⭐️ Word-Preserving Punctuation & Sentence Restoration Engine
 * Specifically designed for unpunctuated YouTube ASR auto-captions.
 * Uses acoustic pause gaps from word timestamps, hidden pause detection (via abnormal word duration),
 * and linguistic boundary cues to restore natural grammatical sentences, periods, question marks, and truecasing
 * while 100% preserving word timing synchronization for the looper.
 */
export function restorePunctuationAndSentences(words: WordTiming[]): Sentence[] {
  if (!words || words.length === 0) return [];

  const sentences: Sentence[] = [];
  let currentWords: WordTiming[] = [];
  let sentenceStart = words[0].start;

  for (let i = 0; i < words.length; i++) {
    const item = words[i];
    if (currentWords.length === 0) {
      sentenceStart = item.start;
    }
    currentWords.push(item);

    const next = words[i + 1];
    const isLastWord = !next;

    // ⭐️ YouTube ASR Stretched Duration & Hidden Pause Detection:
    // If YouTube stretched the word to fill silence up to the next word start,
    // rawSpan will be abnormally large even if explicit gap is 0.
    const rawSpan = next ? next.start - item.start : Math.max(0.25, item.end - item.start);
    const expectedDur = estimateExpectedWordDuration(item.word);
    const hiddenPause = Math.max(0, rawSpan - expectedDur);
    const explicitGap = next ? Math.max(0, next.start - item.end) : 0;
    const effectivePause = Math.max(explicitGap, hiddenPause);
    const timeToNextStart = next ? next.start - item.start : Infinity;

    let shouldBreak = isLastWord;

    if (!isLastWord) {
      const nextClean = next.word.toLowerCase().replace(/[^a-z0-9']/g, '');
      const count = currentWords.length;
      const currentDuration = item.end - sentenceStart;

      // 1. Clear acoustic pause (speech silence >= 0.38s or start gap >= 0.65s)
      const hasMajorPause = effectivePause >= 0.38 || timeToNextStart >= 0.65;
      if (hasMajorPause && count >= 3) {
        shouldBreak = true;
      }
      // 2. Moderate pause (silence >= 0.22s or start gap >= 0.48s) + sentence starter
      else if ((effectivePause >= 0.22 || timeToNextStart >= 0.48) && count >= 3) {
        const isNextStarter =
          DISCOURSE_STARTERS.has(nextClean) ||
          PRONOUN_STARTERS.has(nextClean) ||
          QUESTION_STARTERS.has(nextClean);
        if (isNextStarter) {
          shouldBreak = true;
        }
      }
      // 3. Conjunction break for long clauses (count >= 9 words or duration >= 5.0s)
      else if ((count >= 9 || currentDuration >= 5.0) && (effectivePause >= 0.16 || timeToNextStart >= 0.40)) {
        if (CLAUSE_CONJUNCTIONS.has(nextClean) || DISCOURSE_STARTERS.has(nextClean)) {
          shouldBreak = true;
        }
      }
      // 4. Soft ceiling (count >= 14 words or duration >= 8.0s)
      else if (count >= 14 || currentDuration >= 8.0) {
        if (effectivePause >= 0.15 || CLAUSE_CONJUNCTIONS.has(nextClean) || PRONOUN_STARTERS.has(nextClean)) {
          shouldBreak = true;
        }
      }
      // 5. Hard ceiling (count >= 18 words or duration >= 10.0s)
      else if (count >= 18 || currentDuration >= 10.0) {
        shouldBreak = true;
      }
    }

    if (shouldBreak) {
      if (currentWords.length > 0) {
        const firstClean = currentWords[0].word.toLowerCase().replace(/[^a-z0-9']/g, '');
        const lastClean = currentWords[currentWords.length - 1].word.toLowerCase().replace(/[^a-z0-9']/g, '');

        const isQuestion =
          QUESTION_STARTERS.has(firstClean) ||
          lastClean === 'right' ||
          (currentWords.length >= 2 && firstClean === 'you' && currentWords[1].word.toLowerCase() === 'know');

        const endPunctuation = isQuestion ? '?' : '.';

        const formattedWords = currentWords.map((w, idx) => {
          let text = truecaseWord(w.word, idx === 0);
          if (idx === currentWords.length - 1) {
            if (!/[.?!]$/.test(text)) {
              text += endPunctuation;
            }
          } else if (idx === 0 && DISCOURSE_STARTERS.has(w.word.toLowerCase()) && currentWords.length > 2) {
            if (!/[,.?!]$/.test(text)) {
              text += ',';
            }
          }
          return text;
        });

        const sentenceText = cleanSubtitleText(formattedWords.join(' '));
        const lastWordExpectedDur = estimateExpectedWordDuration(item.word);
        const naturalLastWordEnd = item.start + lastWordExpectedDur + 0.12;
        const sentenceEnd = next
          ? Math.min(next.start - 0.03, Math.max(naturalLastWordEnd, item.end))
          : Math.max(naturalLastWordEnd, item.end + 0.25);

        if (sentenceText) {
          sentences.push({
            id: sentences.length + 1,
            start: Math.round(sentenceStart * 100) / 100,
            end: Math.round(Math.max(sentenceStart + 0.2, sentenceEnd) * 100) / 100,
            text: sentenceText
          });
        }

        currentWords = [];
      }
    }
  }

  const merged = mergeShortFragments(sentences, 3);
  return splitOversizedSentences(merged, 20);
}

/**
 * Merges tiny fragments (e.g. 1-2 words or connector leads) into the neighboring sentence
 */
function mergeShortFragments(sentences: Sentence[], minWords: number = 3): Sentence[] {
  if (sentences.length <= 1) return sentences;

  const result: Sentence[] = [];
  for (let i = 0; i < sentences.length; i++) {
    const cur = sentences[i];
    const words = cur.text.split(/\s+/).filter(Boolean);
    const wordCount = words.length;

    // Never merge into a question or exclamation
    const prev = result[result.length - 1];
    const prevIsComplete = prev && /[?!]$/.test(prev.text.trim());

    // Connectors that naturally continue a thought
    const isContinuation = /^(and|but|or|so|because|then|with|to|that|which|as|while|since)\b/i.test(cur.text.trim());

    // Do not merge if current sentence is a clear starter
    const isStarter = /^(well|now|actually|basically|first|so|why|what|how|who|where|when|i|you|he|she|we|they|it)\b/i.test(cur.text.trim());

    const shouldMerge =
      !prevIsComplete &&
      result.length > 0 &&
      ((wordCount <= minWords && isContinuation) || (wordCount <= 2 && !isStarter));

    if (shouldMerge) {
      // Merge with previous sentence
      const cleanPrevText = prev.text.replace(/[.?!]$/, '');
      const cleanCurText = isContinuation
        ? cur.text.charAt(0).toLowerCase() + cur.text.slice(1)
        : cur.text;
      prev.text = cleanPrevText + ' ' + cleanCurText;
      prev.end = cur.end;
    } else {
      cur.id = result.length + 1;
      result.push(cur);
    }
  }

  return result;
}

/**
 * ⭐️ Splits excessively long sentences into natural, shadowing-friendly clauses.
 * When a sentence exceeds maxWords (e.g. 16-18 words), it finds natural syntactic
 * boundary points (semicolons, commas + conjunctions like "and/but/or/because",
 * relative pronouns, or transitional clauses like "as opposed to") and splits them,
 * interpolating the timestamps proportionally.
 */
export function splitOversizedSentences(sentences: Sentence[], maxWords: number = 24): Sentence[] {
  if (!sentences || sentences.length === 0) return [];

  const SPLIT_CONNECTORS = [
    /\s*;\s*/i,
    /\s*—\s*/,
    /,\s+(?=and\b|but\b|or\b|because\b|so\b|when\b|while\b|which\b|who\b|that\b|as opposed to\b|if\b)/i,
    /,\s+/i,
    /\s+(?=because\b|although\b|as opposed to\b|whereas\b|in order to\b)/i,
    /\s+(?=and\b|but\b|or\b|when\b|while\b|so\b)\s*/i
  ];

  function splitSingle(s: Sentence, depth: number = 0): Sentence[] {
    // ⭐️ Prevent deep recursion and stack overflow
    if (depth >= 4) return [s];

    const words = s.text.trim().split(/\s+/).filter(Boolean);
    if (words.length <= maxWords) {
      return [s];
    }

    const midWord = Math.floor(words.length / 2);
    let bestCharOffset = -1;

    for (const pattern of SPLIT_CONNECTORS) {
      let searchPos = 0;
      let closestDist = Infinity;
      let matchedOffset = -1;

      while (searchPos < s.text.length) {
        const remaining = s.text.slice(searchPos);
        const m = remaining.match(pattern);
        if (!m || m.index === undefined) break;

        const actualIdx = searchPos + m.index + m[0].length;
        const leftWords = s.text.slice(0, actualIdx).trim().split(/\s+/).length;
        const dist = Math.abs(leftWords - midWord);

        // Ensure neither split side is unnaturally tiny (>= 4 words)
        if (leftWords >= 4 && words.length - leftWords >= 4 && dist < closestDist) {
          closestDist = dist;
          matchedOffset = actualIdx;
        }

        searchPos += m.index + Math.max(1, m[0].length);
      }

      if (matchedOffset !== -1) {
        bestCharOffset = matchedOffset;
        break;
      }
    }

    if (bestCharOffset !== -1) {
      let text1 = s.text.slice(0, bestCharOffset).trim();
      let text2 = s.text.slice(bestCharOffset).trim();

      // ⭐️ Safety guard: ensure both splits actually divided the text
      if (!text1 || !text2 || text1 === s.text || text2 === s.text) {
        return [s];
      }

      const words1 = text1.split(/\s+/).length;
      const totalWords = words1 + text2.split(/\s+/).length;
      if (words1 === 0 || words1 >= words.length) {
        return [s];
      }

      // ⭐️ Ensure clean punctuation and capitalization on both split halves
      text1 = text1.replace(/[,;—\s]+$/, '');
      if (!/[.?!]$/.test(text1)) {
        text1 += '.';
      }

      text2 = text2.replace(/^[,;—\s]+/, '');
      if (text2.length > 0) {
        text2 = text2.charAt(0).toUpperCase() + text2.slice(1);
      }
      if (!/[.?!]$/.test(text2)) {
        const origEnd = s.text.match(/[.?!]$/)?.[0] || '.';
        text2 += origEnd;
      }

      const ratio = words1 / Math.max(1, totalWords);
      const duration = Math.max(0.4, s.end - s.start);
      const splitTime = Math.round((s.start + duration * ratio) * 100) / 100;

      const sub1: Sentence = {
        id: s.id,
        start: s.start,
        end: splitTime,
        text: text1
      };
      const sub2: Sentence = {
        id: s.id,
        start: splitTime,
        end: s.end,
        text: text2
      };

      return [...splitSingle(sub1, depth + 1), ...splitSingle(sub2, depth + 1)];
    }

    return [s];
  }

  const result: Sentence[] = [];
  sentences.forEach(s => {
    const parts = splitSingle(s);
    parts.forEach(p => result.push(p));
  });

  return result.map((s, idx) => ({ ...s, id: idx + 1 }));
}

/**
 * Parses YouTube JSON3 while preserving the real per-word offsets
 * (`segs[].tOffsetMs`). `dDurationMs` is a rolling-caption window duration,
 * not the end of the spoken sentence, so it must not be used as the cue end.
 *
 * This is the parser used for the on-device InnerTube transcript.
 */
export function parseYouTubeJson3Exact(json: any): Sentence[] {
  if (!json || !Array.isArray(json.events)) return [];

  const rawWords: { text: string; start: number }[] = [];

  for (const ev of json.events) {
    if (!ev || ev.tStartMs === undefined || !Array.isArray(ev.segs)) continue;

    const eventStart = Number(ev.tStartMs) / 1000;
    if (!Number.isFinite(eventStart)) continue;

    const hasOffsets = ev.segs.some(
      (seg: any) => typeof seg?.tOffsetMs === 'number' && Number.isFinite(seg.tOffsetMs)
    );

    // Manual captions often contain one line per event with only cue-level
    // timing. In that case distribute the words over the cue duration.
    if (!hasOffsets) {
      const text = cleanSubtitleText(
        ev.segs.map((seg: any) => (typeof seg?.utf8 === 'string' ? seg.utf8 : '')).join(' ')
      );
      const words = text.split(/\s+/).filter(Boolean);
      if (words.length === 0) continue;

      const cueDuration = Number(ev.dDurationMs) > 0
        ? Number(ev.dDurationMs) / 1000
        : words.length * 0.32;
      const step = Math.max(0.18, Math.min(1.2, cueDuration / words.length));

      words.forEach((word, index) => {
        rawWords.push({ text: word, start: eventStart + index * step });
      });
      continue;
    }

    let cursor = eventStart;
    let fallbackCursor = eventStart;

    for (const seg of ev.segs) {
      const utf8 = typeof seg?.utf8 === 'string' ? seg.utf8 : '';
      if (!utf8) continue;

      if (typeof seg?.tOffsetMs === 'number' && Number.isFinite(seg.tOffsetMs)) {
        cursor = eventStart + seg.tOffsetMs / 1000;
        fallbackCursor = cursor;
      } else {
        cursor = fallbackCursor;
      }

      const cleaned = cleanSubtitleText(utf8);
      if (!cleaned) continue;

      const parts = cleaned.split(/\s+/).filter(Boolean);
      if (parts.length === 0) continue;

      // ASR segs are normally one word. If a seg contains several words,
      // spread them over a short nominal duration inside the segment.
      const perWord = parts.length > 1 ? 0.28 : 0;
      parts.forEach((word, index) => {
        rawWords.push({ text: word, start: cursor + index * perWord });
      });

      fallbackCursor = cursor + Math.max(0.28, parts.length * perWord);
    }
  }

  if (rawWords.length === 0) return [];

  // Rolling windows can repeat a word at the same timestamp; drop exact dupes.
  rawWords.sort((a, b) => a.start - b.start);
  const deduped: { text: string; start: number }[] = [];
  for (const word of rawWords) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.text === word.text && Math.abs(prev.start - word.start) < 0.03) {
      continue;
    }
    deduped.push(word);
  }

  const words: WordTiming[] = deduped.map((word, index) => {
    const next = deduped[index + 1];
    const gap = next ? next.start - word.start : Infinity;
    const nominalDur = Math.max(0.18, Math.min(0.55, 0.08 + word.text.length * 0.045));
    const end = next
      ? Math.min(next.start, word.start + Math.max(nominalDur, gap * 0.75))
      : word.start + 0.35;

    return {
      word: word.text,
      start: word.start,
      end
    };
  });

  // ⭐️ Check if raw transcript already has standard punctuation (. ? ! 。)
  const sampleWords = words.slice(0, 150);
  const sampleText = sampleWords.map(w => w.word).join(' ');
  const punctMatches = sampleText.match(/[.?!。]/g);
  const punctCount = punctMatches ? punctMatches.length : 0;
  const isPrePunctuated = punctCount >= 3 && (punctCount / sampleWords.length) >= 0.015;

  if (!isPrePunctuated) {
    // ⭐️ Unpunctuated ASR: Restore natural sentences, question marks, and truecasing
    return restorePunctuationAndSentences(words);
  }

  const MAX_WORDS_PER_SENTENCE = 20;
  const MAX_SENTENCE_DURATION = 12.0;
  const PAUSE_THRESHOLD = 0.65;

  const sentences: Sentence[] = [];
  let currentWords: WordTiming[] = [];
  let sentenceStart = words[0].start;

  for (let i = 0; i < words.length; i++) {
    const item = words[i];
    if (currentWords.length === 0) {
      sentenceStart = item.start;
    }
    currentWords.push(item);

    const next = words[i + 1];
    const pause = next ? next.start - item.end : Infinity;
    const hasSentenceEnd = /[.?!。♪]$/.test(item.word) && !isAbbreviation(item.word);
    const isTooLong =
      currentWords.length >= MAX_WORDS_PER_SENTENCE ||
      item.end - sentenceStart >= MAX_SENTENCE_DURATION;
    const isLastWord = !next;

    if (hasSentenceEnd || pause > PAUSE_THRESHOLD || isTooLong || isLastWord) {
      const text = cleanSubtitleText(currentWords.map(word => word.word).join(' '));

      if (text) {
        const end = next
          ? Math.min(next.start - 0.03, item.end + 0.2)
          : item.end + 0.3;

        sentences.push({
          id: sentences.length + 1,
          start: Math.round(sentenceStart * 100) / 100,
          end: Math.round(Math.max(sentenceStart + 0.1, end) * 100) / 100,
          text
        });
      }

      currentWords = [];
    }
  }

  return splitOversizedSentences(sentences, 24);
}

/**
 * Legacy entry point kept for callers that still pass raw JSON3.
 * The implementation now uses exact word offsets.
 */
export function parseYouTubeJson3(json: any): Sentence[] {
  return parseYouTubeJson3Exact(json);
}

/**
 * Parse YouTube XML timedtext format: <transcript><text start="1.5" dur="2.1">...</text></transcript>
 */
export function parseYouTubeXml(xmlString: string): Sentence[] {
  const chunks: RawSubtitleChunk[] = [];
  const regex = /<text\s+start="([\d.]+)"(?:\s+dur="([\d.]+)")?[^>]*>([\s\S]*?)<\/text>/gi;
  let match;

  while ((match = regex.exec(xmlString)) !== null) {
    const start = parseFloat(match[1]);
    const dur = match[2] ? parseFloat(match[2]) : 2.0;
    const text = cleanSubtitleText(match[3] || '');

    if (text) {
      chunks.push({
        start: start,
        end: start + dur,
        text: text
      });
    }
  }

  return convertToSentenceMode(chunks);
}

/**
 * Detects whether the subtitles have proper sentence punctuation (. ? ! 。)
 * Old pre-2025 YouTube auto-captions have zero punctuation, resulting in long run-on text.
 */
export function checkSubtitlePunctuationQuality(rawChunks: RawSubtitleChunk[]): {
  hasPunctuation: boolean;
  quality: 'recommended' | 'unrecommended' | 'none';
} {
  if (!rawChunks || rawChunks.length === 0) {
    return { hasPunctuation: false, quality: 'none' };
  }

  const fullText = rawChunks.map(c => c.text).join(' ');
  const words = fullText.split(/\s+/).filter(Boolean);
  if (words.length < 10) {
    return { hasPunctuation: true, quality: 'recommended' };
  }

  // Count punctuation marks (. ? ! 。)
  const punctuationMatches = fullText.match(/[.?!。]/g);
  const punctCount = punctuationMatches ? punctuationMatches.length : 0;

  // Ratio of punctuation per words
  const ratio = (punctCount / words.length) * 100;

  // If less than 1.5% punctuation marks, it's an old unpunctuated auto-caption!
  if (ratio < 1.5 && punctCount < 3) {
    return { hasPunctuation: false, quality: 'unrecommended' };
  }

  return { hasPunctuation: true, quality: 'recommended' };
}
