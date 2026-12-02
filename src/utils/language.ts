export const ANY_LETTER_REGEX =
  /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u0600-\u06FF\u0900-\u097F\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/;

export const NON_LATIN_REGEX =
  /[\u0370-\u03FF\u0400-\u04FF\u0600-\u06FF\u0900-\u097F\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/;

export const CJK_REGEX =
  /[\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF]/;

export const LATIN_DIACRITIC_REGEX = /[\u00C0-\u024F\u1E00-\u1EFF]/;

/**
 * Returns true if the text contains CJK (Chinese, Japanese, Korean) characters.
 */
export function isCjkText(text: string): boolean {
  return CJK_REGEX.test(text);
}

/**
 * Returns true if the text appears to be in a different language than targetLang.
 */
export function needsTranslation(
  text?: string | null,
  targetLang = 'ko',
  sourceLangHint?: string,
  assumeForeignLatinWhenNoHint = false
): boolean {
  if (!text || typeof text !== 'string') return false;
  const clean = text.trim();
  if (!clean || !ANY_LETTER_REGEX.test(clean)) return false;

  const baseTarget = (targetLang || 'ko').split(/[-_]/)[0].toLowerCase();
  const hint = (sourceLangHint || '').split(/[-_]/)[0].toLowerCase();

  switch (baseTarget) {
    case 'ko': {
      const hangul = clean.match(/[\uAC00-\uD7AF]/g);
      if (!hangul || hangul.length === 0) return true;
      const latin = clean.match(/[A-Za-z]/g);
      // Mixed-script paragraphs that are overwhelmingly English with a tiny Korean tag still need translation
      if (latin && latin.length > hangul.length * 4) return true;
      return false;
    }
    case 'ja':
      if (/[\u3040-\u30FF]/.test(clean)) return false;
      if (hint === 'ja' && !/[\uAC00-\uD7AF]/.test(clean)) return false;
      return true;
    case 'zh':
      if (/[\u4E00-\u9FFF]/.test(clean) && !/[\u3040-\u30FF\uAC00-\uD7AF]/.test(clean)) {
        return false;
      }
      return true;
    case 'ru':
      return !/[\u0400-\u04FF]/.test(clean);
    case 'ar':
      return !/[\u0600-\u06FF]/.test(clean);
    case 'th':
      return !/[\u0E00-\u0E7F]/.test(clean);
    case 'hi':
      return !/[\u0900-\u097F]/.test(clean);
    default:
      if (NON_LATIN_REGEX.test(clean)) return true;
      if (hint && hint !== 'ambient') return hint !== baseTarget;
      if (baseTarget === 'en') return LATIN_DIACRITIC_REGEX.test(clean);
      return assumeForeignLatinWhenNoHint;
  }
}

/**
 * Returns true if the text contains foreign script letters and lacks Hangul.
 */
export function needsKoreanTranslation(text?: string | null): boolean {
  return needsTranslation(text, 'ko');
}
