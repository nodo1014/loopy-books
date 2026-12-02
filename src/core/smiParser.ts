import { Sentence } from '../types';

/**
 * Clean HTML tags and decode common entities in subtitle lines.
 */
export function cleanHtmlText(text: string): string {
  if (!text) return '';
  return text
    .replace(/<br\s*[\/]?>/gi, ' ')
    .replace(/<[^>]+>/g, '') // Remove remaining HTML tags
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Detect whether a given string contains Korean Hangul characters.
 */
function containsKorean(text: string): boolean {
  return /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/.test(text);
}

interface SmiSyncBlock {
  startMs: number;
  classes: Record<string, string>; // e.g. { KRCC: "안녕하세요", ENCC: "Hello" }
  defaultText: string;
}

/**
 * Parse SAMI (.smi) subtitle format text into standard Sentence[] array.
 * Full dual subtitle extraction: maps primary foreign language to `text` and Korean to `ko`.
 */
export function smiToSentences(smiContent: string): Sentence[] {
  if (!smiContent || !smiContent.trim()) return [];

  // Normalize line endings
  const normalized = smiContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Regex to match <SYNC Start=12345> tags (case-insensitive)
  const syncRegex = /<SYNC\s+Start\s*=\s*([0-9]+)[^>]*>([\s\S]*?)(?=(?:<SYNC\s+Start\s*=\s*[0-9]+[^>]*>|<\/BODY>|$))/gi;

  const rawBlocks: SmiSyncBlock[] = [];
  let match: RegExpExecArray | null;

  while ((match = syncRegex.exec(normalized)) !== null) {
    const startMs = parseInt(match[1], 10);
    const bodyContent = match[2];
    if (isNaN(startMs)) continue;

    // Parse <P Class=XXX> inside this sync block
    const pRegex = /<P\s+Class\s*=\s*['"]?([A-Za-z0-9_-]+)['"]?[^>]*>([\s\S]*?)(?=(?:<P\s+Class|<\/BODY>|$))/gi;
    const classes: Record<string, string> = {};
    let pMatch: RegExpExecArray | null;

    while ((pMatch = pRegex.exec(bodyContent)) !== null) {
      const className = pMatch[1].toUpperCase();
      const text = cleanHtmlText(pMatch[2]);
      if (text) {
        classes[className] = text;
      }
    }

    // If no <P Class=...> was found, clean the whole body as default text
    const defaultText = cleanHtmlText(bodyContent);

    rawBlocks.push({
      startMs,
      classes,
      defaultText
    });
  }

  if (rawBlocks.length === 0) return [];

  // Sort blocks by timestamp just in case
  rawBlocks.sort((a, b) => a.startMs - b.startMs);

  const sentences: Sentence[] = [];

  for (let i = 0; i < rawBlocks.length; i++) {
    const curr = rawBlocks[i];
    const next = i + 1 < rawBlocks.length ? rawBlocks[i + 1] : null;

    // If all class values and defaultText are empty (common in SMI for clearing subtitle)
    const hasAnyContent = Object.keys(curr.classes).length > 0 || curr.defaultText.length > 0;
    if (!hasAnyContent) continue;

    const startSec = Math.max(0, curr.startMs / 1000);
    let endSec = next ? Math.max(startSec + 0.5, next.startMs / 1000) : startSec + 4.0;

    // Cap excessive subtitle duration to 12 seconds max
    if (endSec - startSec > 12) {
      endSec = startSec + 5.0;
    }

    // Determine English/Foreign text and Korean text
    let enText = '';
    let koText: string | undefined = undefined;

    const classKeys = Object.keys(curr.classes);
    if (classKeys.length > 0) {
      // Find Korean class (KRCC, KR, KO, KOREAN, or content containing Korean)
      const krKey = classKeys.find(k =>
        k.includes('KR') || k.includes('KO') || containsKorean(curr.classes[k])
      );
      if (krKey) {
        koText = curr.classes[krKey];
      }

      // Find English / Foreign class (ENCC, EGCC, EN, ENGLISH, or non-Korean class)
      const enKey = classKeys.find(k =>
        (k.includes('EN') || k.includes('EG') || !containsKorean(curr.classes[k])) && k !== krKey
      );
      if (enKey) {
        enText = curr.classes[enKey];
      }

      // Fallback: If enText is still empty, pick whatever is available
      if (!enText && krKey) {
        enText = curr.classes[krKey];
        koText = undefined; // Single language Korean subtitle
      } else if (!enText && classKeys.length > 0) {
        enText = curr.classes[classKeys[0]];
      }
    } else {
      // Only default text exists
      if (containsKorean(curr.defaultText)) {
        enText = curr.defaultText;
      } else {
        enText = curr.defaultText;
      }
    }

    // Avoid pushing empty or whitespace-only lines
    if (!enText && !koText) continue;

    sentences.push({
      id: sentences.length + 1,
      start: Math.round(startSec * 10) / 10,
      end: Math.round(endSec * 10) / 10,
      text: enText || koText || '',
      ko: koText && enText !== koText ? koText : undefined
    });
  }

  return sentences;
}
