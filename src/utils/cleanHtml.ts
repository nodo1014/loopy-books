const NAMED_HTML_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  middot: '·',
  bull: '•',
  hellip: '…',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  lsaquo: '‹',
  rsaquo: '›',
  laquo: '«',
  raquo: '»',
  larr: '←',
  uarr: '↑',
  rarr: '→',
  darr: '↓',
  harr: '↔',
  lArr: '⇐',
  uArr: '⇑',
  rArr: '⇒',
  dArr: '⇓',
  hArr: '⇔',
  times: '×',
  divide: '÷',
  plusmn: '±',
  deg: '°',
  tilde: '~',
  circ: '^',
  copy: '©',
  reg: '®',
  trade: '™',
  check: '✓',
  star: '☆',
  starf: '★',
};

/**
 * Decodes standard HTML entities and unicode decimal/hex characters (&amp;, &quot;, &#51221;, etc.)
 */
export function decodeHtmlEntities(text?: string): string {
  if (!text) return '';
  let str = text;
  // If double-encoded (e.g. &amp;#51221; or &amp;darr;), first pass decodes &amp;
  if (str.includes('&amp;')) {
    str = str.replace(/&amp;/g, '&');
  }
  return str
    .replace(/&#39;|&#039;/g, "'")
    .replace(/&#8216;|&#8217;/g, "'")
    .replace(/&#8220;|&#8221;/g, '"')
    .replace(/&#8211;|&#8212;/g, '—')
    .replace(/&#8230;/g, '...')
    // Decimal entities: &#51221; etc.
    .replace(/&#([0-9]+);?/g, (_, dec: string) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 ? String.fromCharCode(code) : '';
    })
    // Hexadecimal entities: &#x...;
    .replace(/&#x([0-9a-fA-F]+);?/gi, (_, hex: string) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCharCode(code) : '';
    })
    // Named entities: &darr;, &lsquo;, &nbsp;, etc.
    .replace(/&([a-zA-Z]+);/g, (full, name: string) => {
      if (Object.prototype.hasOwnProperty.call(NAMED_HTML_ENTITIES, name)) {
        return NAMED_HTML_ENTITIES[name];
      }
      const lower = name.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(NAMED_HTML_ENTITIES, lower)) {
        return NAMED_HTML_ENTITIES[lower];
      }
      return full;
    })
    .trim();
}

/**
 * Clean and format HTML descriptions from podcast RSS feeds.
 * Converts block/line-break tags to newlines, strips remaining HTML tags,
 * and decodes standard HTML entities and unicode decimal/hex characters.
 */
export function cleanHtmlDescription(html?: string): string {
  if (!html) return '';

  const withoutTags = html
    // Line breaks and paragraph breaks
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/div>/gi, '\n\n')
    .replace(/<li>/gi, '• ')
    .replace(/<\/li>/gi, '\n')
    // Strip all remaining HTML tags
    .replace(/<[^>]+>/g, '');

  return decodeHtmlEntities(withoutTags)
    // Collapse excessive consecutive blank lines
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
