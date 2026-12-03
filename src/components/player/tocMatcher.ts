import type { PodcastEpisode } from '../../types/podcast';

type UnitKind =
  | 'unit'
  | 'lesson'
  | 'chapter'
  | 'day'
  | 'moment'
  | 'pattern'
  | 'step'
  | 'round'
  | 'part'
  | 'section'
  | 'episode'
  | 'q'
  | 'principle'
  | 'number';

type SectionScope = 'input' | 'output' | null;

interface StructuredMarker {
  kind: UnitKind;
  num: number;
}

interface ParsedEpisode {
  index: number;
  rawTitle: string;
  sectionTag: SectionScope;
  markers: StructuredMarker[];
  primaryNumber: number | null;
  normalizedFull: string;
  normalizedCompact: string;
  meaningfulWords: string[];
  meaningfulWordSet: Set<string>;
}

const SECTION_ONLY_KINDS = new Set<UnitKind>([
  'part',
  'chapter',
  'section',
  'principle',
]);

const FINER_UNIT_KINDS = new Set<UnitKind>([
  'unit',
  'lesson',
  'day',
  'moment',
  'pattern',
  'step',
  'round',
  'q',
  'number',
]);

const NON_MATCHABLE_LINE_RE =
  /^(?:★\s*차례\s*★|차례|목차|preface(?:\s+머리말)?|intro(?:\s|$)|how\s+to\s+(?:use|read)\b|머리말|일러두기|이\s*책의\s*(?:구성|학습법)|등장인물\s*소개|부록|스크립트\s*북|스피킹\s*코칭|스크립트\s*정답과\s*표현\s*정리)$/i;

const KOREAN_SECTION_HEADER_RE =
  /^(?:첫|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*번째\s*시간\b/;

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'into',
  'your',
  'you',
  'are',
  'how',
  'what',
  'when',
  'where',
  'why',
  'unit',
  'lesson',
  'chapter',
  'part',
  'day',
  'step',
  'round',
  'moment',
  'pattern',
  'section',
  'track',
  'audio',
  'mp3',
  'review',
  'practice',
]);

const KEYWORD_PATTERNS: { kind: UnitKind; regex: RegExp }[] = [
  { kind: 'unit', regex: /(?:^|[\s[\]_(|.\-])(?:unit|유닛)\s*\.?\s*(\d{1,3})(?!\d)/gi },
  { kind: 'lesson', regex: /(?:^|[\s[\]_(|.\-])(?:lesson|레슨)\s*\.?\s*(\d{1,3})(?!\d)/gi },
  { kind: 'chapter', regex: /(?:^|[\s[\]_(|.\-])(?:chapter|chap\.?|ch\.?)\s*\.?\s*(\d{1,3})(?!\d)/gi },
  { kind: 'chapter', regex: /제\s*(\d{1,3})\s*[장부편]/g },
  { kind: 'lesson', regex: /제\s*(\d{1,3})\s*과/g },
  { kind: 'day', regex: /(?:^|[\s[\]_(|.\-])(?:day|데이)\s*\.?\s*(\d{1,3})(?!\s*[-~]\s*\d)(?!\d)/gi },
  { kind: 'moment', regex: /(?:^|[\s[\]_(|.\-])(?:moment)\s*\.?\s*(\d{1,3})(?!\d)/gi },
  { kind: 'pattern', regex: /(?:^|[\s[\]_(|.\-])(?:pattern)\s*\.?\s*(\d{1,3})(?!\d)/gi },
  { kind: 'step', regex: /(?:^|[\s[\]_(|.\-])(?:step)\s*\.?\s*(\d{1,3})(?!\d)/gi },
  { kind: 'round', regex: /(?:^|[\s[\]_(|.\-])(?:round)\s*\.?\s*(\d{1,3})(?!\d)/gi },
  { kind: 'part', regex: /(?:^|[\s[\]_(|.\-])(?:part|파트)\s*\.?\s*(\d{1,3})(?!\d)/gi },
  { kind: 'section', regex: /(?:^|[\s[\]_(|.\-])(?:section)\s*\.?\s*(\d{1,3})(?!\d)/gi },
  { kind: 'episode', regex: /(?:^|[\s[\]_(|.\-])(?:episode|ep)\s*\.?\s*(\d{1,3})(?!\d)/gi },
  { kind: 'q', regex: /(?:^|[\s[\]_(|.\-])q\.?\s*(\d{1,3})(?!\d)/gi },
  { kind: 'principle', regex: /(?:^|\s)원리\s*(\d{1,3})(?!\d)/g },
];

function extractExplicitMarkers(text: string, includeShorthand: boolean): StructuredMarker[] {
  const markers: StructuredMarker[] = [];
  const seen = new Set<string>();

  const pushMarker = (kind: UnitKind, num: number) => {
    if (!Number.isFinite(num) || num <= 0) return;
    const key = `${kind}:${num}`;
    if (seen.has(key)) return;
    seen.add(key);
    markers.push({ kind, num });
  };

  for (const { kind, regex } of KEYWORD_PATTERNS) {
    regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      pushMarker(kind, Number.parseInt(match[1], 10));
    }
  }

  if (includeShorthand) {
    const mMatch = text.match(/(?:^|[\s[\]_(\-])M(\d{1,3})(?!\d)/i);
    if (mMatch) pushMarker('moment', Number.parseInt(mMatch[1], 10));

    const inMatch = text.match(/(?:^|[\s[\]_(\-])IN(\d{1,3})(?!\d)/i);
    if (inMatch) pushMarker('day', Number.parseInt(inMatch[1], 10));

    const outMatch = text.match(/(?:^|[\s[\]_(\-])OUT(\d{1,3})(?!\d)/i);
    if (outMatch) pushMarker('day', Number.parseInt(outMatch[1], 10));

    const uMatch = text.match(/(?:^|[\s[\]_(\-])U(\d{1,3})(?!\d)/i);
    if (uMatch) pushMarker('unit', Number.parseInt(uMatch[1], 10));
  }

  // Korean "에피소드 ... 1" pattern in TOC lines like "... 에피소드 만들기 1"
  const koEpMatch = text.match(/에피소드[^\d]{0,12}(\d{1,3})\b/);
  if (koEpMatch) {
    pushMarker('episode', Number.parseInt(koEpMatch[1], 10));
  }

  return markers;
}

function extractLeadingNumber(line: string): number | null {
  const rangeMatch = line.match(/^\s*\d{1,3}\s*[-~]\s*\d{1,3}/);
  if (rangeMatch) return null;

  const match = line.match(/^\s*(\d{1,3})(?:\s*[.)|:\-–—]|\s+)/);
  if (!match) return null;
  const num = Number.parseInt(match[1], 10);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function detectSectionTag(text: string): SectionScope {
  if (/^\s*\[?\s*input\s*\]?/i.test(text) || /(?:^|[\s[\]_(\-])IN\d{1,3}(?!\d)/i.test(text)) {
    return 'input';
  }
  if (/^\s*\[?\s*output\s*\]?/i.test(text) || /(?:^|[\s[\]_(\-])OUT\d{1,3}(?!\d)/i.test(text)) {
    return 'output';
  }
  return null;
}

function detectTocSectionHeader(line: string): SectionScope {
  const trimmed = line.trim();
  if (/^input(?:\s|$)/i.test(trimmed)) return 'input';
  if (/^output(?:\s|$)/i.test(trimmed)) return 'output';
  return null;
}

function stripBracketPrefix(title: string): string {
  let result = title.trim();
  while (result.startsWith('[')) {
    const closeIdx = result.indexOf(']');
    if (closeIdx === -1) break;
    result = result.slice(closeIdx + 1).trim();
  }
  return result;
}

function findCommonEpisodePrefix(episodes: PodcastEpisode[]): string {
  if (episodes.length < 3) return '';
  const stripped = episodes.map((ep) => stripBracketPrefix(ep.title));
  const firstWords = stripped[0].split(/\s+/);
  let sharedCount = 0;

  for (let w = 0; w < firstWords.length - 1; w++) {
    const candidatePrefix = firstWords.slice(0, w + 1).join(' ');
    const matches = stripped.filter((t) => t.startsWith(candidatePrefix + ' ')).length;
    if (matches >= Math.ceil(episodes.length * 0.6)) {
      sharedCount = w + 1;
    } else {
      break;
    }
  }

  return sharedCount > 0 ? firstWords.slice(0, sharedCount).join(' ') : '';
}

function extractEpisodePrimaryNumber(
  epTitle: string,
  commonPrefix: string,
  markers: StructuredMarker[]
): number | null {
  let body = stripBracketPrefix(epTitle);
  if (commonPrefix && body.startsWith(commonPrefix)) {
    body = body.slice(commonPrefix.length).trim();
  }

  // If episode is explicitly tagged as a non-track number like EPISODE1 or Directions, don't treat it as bare unit number
  if (markers.some((m) => m.kind === 'episode')) {
    return null;
  }

  // Handle patterns like "01_1_", "01-1", "001", "1", "Unit01_01", "Part1_1"
  const leadingTrackMatch = body.match(/^0*(\d{1,3})(?:[_\-.\s]|$)/);
  if (leadingTrackMatch) {
    const num = Number.parseInt(leadingTrackMatch[1], 10);
    if (Number.isFinite(num) && num > 0) return num;
  }

  const trailingTrackMatch = body.match(/(?:^|[\s_\-])0*(\d{1,3})$/);
  if (trailingTrackMatch) {
    const num = Number.parseInt(trailingTrackMatch[1], 10);
    if (Number.isFinite(num) && num > 0) return num;
  }

  return null;
}

function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9가-힣ぁ-んァ-ヶ一-龥]+/g, ' ')
    .trim();
}

function extractMeaningfulWords(normalized: string): string[] {
  if (!normalized) return [];
  return normalized
    .split(/\s+/)
    .filter((word) => word.length >= 2 && !STOP_WORDS.has(word) && !/^\d+$/.test(word));
}

function buildParsedEpisodes(episodes: PodcastEpisode[]): ParsedEpisode[] {
  const commonPrefix = findCommonEpisodePrefix(episodes);

  return episodes.map((ep, index) => {
    const rawTitle = ep.title || '';
    const sectionTag = detectSectionTag(rawTitle);
    const markers = extractExplicitMarkers(rawTitle, true);
    const primaryNumber = extractEpisodePrimaryNumber(rawTitle, commonPrefix, markers);

    let textForOverlap = stripBracketPrefix(rawTitle);
    if (commonPrefix && textForOverlap.startsWith(commonPrefix)) {
      textForOverlap = textForOverlap.slice(commonPrefix.length).trim();
    }
    const normalizedFull = normalizeForMatch(textForOverlap);
    const normalizedCompact = normalizedFull.replace(/\s+/g, '');
    const meaningfulWords = extractMeaningfulWords(normalizedFull);

    return {
      index,
      rawTitle,
      sectionTag,
      markers,
      primaryNumber,
      normalizedFull,
      normalizedCompact,
      meaningfulWords,
      meaningfulWordSet: new Set(meaningfulWords),
    };
  });
}

function findFirstByExplicitMarker(
  candidates: ParsedEpisode[],
  marker: StructuredMarker
): number | null {
  for (const ep of candidates) {
    if (ep.markers.some((m) => m.kind === marker.kind && m.num === marker.num)) {
      return ep.index;
    }
  }
  return null;
}

function findFirstByPrimaryNumber(
  candidates: ParsedEpisode[],
  num: number
): number | null {
  for (const ep of candidates) {
    if (ep.primaryNumber === num) {
      return ep.index;
    }
  }
  return null;
}

function findBestByTextOverlap(
  line: string,
  candidates: ParsedEpisode[]
): number | null {
  const strippedLine = line
    .replace(
      /^(?:unit|lesson|chapter|chap\.?|ch\.?|day|moment|pattern|step|round|part|section|제\s*\d+\s*[장부편과]|q\.?)\s*\.?\s*\d{0,3}\s*[.)|:\-–—]?\s*/i,
      ''
    )
    .replace(/^\d{1,3}\s*[.)|:\-–—]\s*/, '');

  const normalizedLine = normalizeForMatch(strippedLine);
  if (!normalizedLine) return null;

  const lineWords = extractMeaningfulWords(normalizedLine);
  const lineCompact = normalizedLine.replace(/\s+/g, '');

  let bestIndex: number | null = null;
  let bestScore = 0;

  for (const ep of candidates) {
    if (!ep.normalizedFull) continue;

    let uniqueSharedCount = 0;
    const seenLineWords = new Set<string>();
    for (const w of lineWords) {
      if (!seenLineWords.has(w) && ep.meaningfulWordSet.has(w)) {
        seenLineWords.add(w);
        uniqueSharedCount += 1;
      }
    }

    const hasLongSubstring =
      (lineCompact.length >= 6 && ep.normalizedCompact.includes(lineCompact)) ||
      (ep.normalizedCompact.length >= 6 && lineCompact.includes(ep.normalizedCompact));

    if (uniqueSharedCount < 2 && !hasLongSubstring) {
      continue;
    }

    const score = uniqueSharedCount * 10 + (hasLongSubstring ? 8 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = ep.index;
    }
  }

  return bestIndex;
}

/**
 * Match table-of-contents lines to 0-based episode indices.
 * Maps multi-part units (e.g. Unit 01_1, Unit 01_2) to the first episode of that unit,
 * avoids false positives on top-level section headers, and returns null for unmatched lines.
 */
export function matchTocLinesToEpisodes(
  tocLines: string[],
  episodes: PodcastEpisode[]
): (number | null)[] {
  if (tocLines.length === 0 || episodes.length === 0) {
    return tocLines.map(() => null);
  }

  const parsedEpisodes = buildParsedEpisodes(episodes);
  const hasInputTag = parsedEpisodes.some((ep) => ep.sectionTag === 'input');
  const hasOutputTag = parsedEpisodes.some((ep) => ep.sectionTag === 'output');

  const parsedLines = tocLines.map((rawLine) => {
    const trimmed = rawLine.trim();
    const explicitMarkers = extractExplicitMarkers(trimmed, false);
    const leadingNum =
      explicitMarkers.length === 0 ? extractLeadingNumber(trimmed) : null;
    const markers: StructuredMarker[] =
      explicitMarkers.length > 0
        ? explicitMarkers
        : leadingNum !== null
        ? [{ kind: 'number', num: leadingNum }]
        : [];
    return { trimmed, markers };
  });

  const hasFinerUnitsInToc = parsedLines.some((item) =>
    item.markers.some((m) => FINER_UNIT_KINDS.has(m.kind))
  );

  let maxSectionHeaderNum = 0;
  for (const item of parsedLines) {
    for (const m of item.markers) {
      if (SECTION_ONLY_KINDS.has(m.kind) && m.num > maxSectionHeaderNum) {
        maxSectionHeaderNum = m.num;
      }
    }
  }

  let currentSection: SectionScope = null;

  return parsedLines.map(({ trimmed, markers }) => {
    if (!trimmed) return null;

    const sectionHeader = detectTocSectionHeader(trimmed);
    if (sectionHeader) {
      currentSection = sectionHeader;
      return null;
    }

    if (
      NON_MATCHABLE_LINE_RE.test(trimmed) ||
      KOREAN_SECTION_HEADER_RE.test(trimmed)
    ) {
      currentSection = null;
      return null;
    }
    if (
      hasFinerUnitsInToc &&
      markers.length > 0 &&
      markers.every((m) => SECTION_ONLY_KINDS.has(m.kind))
    ) {
      currentSection = null;
    }

    const useSectionScope =
      (currentSection === 'input' && hasInputTag) ||
      (currentSection === 'output' && hasOutputTag);

    const scopedCandidates = useSectionScope
      ? parsedEpisodes.filter((ep) => ep.sectionTag === currentSection)
      : parsedEpisodes;

    // 1. Try explicit keyword+number marker match (e.g. Unit 01 -> Unit01_01, PART 1 -> PART1_1, MOMENT 01 -> M01)
    for (const marker of markers) {
      if (marker.kind === 'number') continue;
      const explicitIdx = findFirstByExplicitMarker(scopedCandidates, marker);
      if (explicitIdx !== null) {
        return explicitIdx;
      }
    }

    // 2. For leaf unit kinds (or top-level chapter/part when no finer TOC units exist and track ratio is reasonable),
    // try matching the episode's primary track/unit number
    for (const marker of markers) {
      if (marker.kind === 'episode') continue;
      const isSectionOnly = SECTION_ONLY_KINDS.has(marker.kind);
      if (isSectionOnly) {
        if (hasFinerUnitsInToc) continue;
        if (maxSectionHeaderNum > 0 && episodes.length > maxSectionHeaderNum * 3) {
          continue;
        }
      }
      const numIdx = findFirstByPrimaryNumber(scopedCandidates, marker.num);
      if (numIdx !== null) {
        return numIdx;
      }
    }

    // 3. Fallback to strong normalized text overlap, skipping pure section headers when finer units exist
    const isOnlySectionHeader =
      markers.length > 0 && markers.every((m) => SECTION_ONLY_KINDS.has(m.kind));
    if (isOnlySectionHeader && hasFinerUnitsInToc) {
      return null;
    }

    return findBestByTextOverlap(trimmed, scopedCandidates);
  });
}
