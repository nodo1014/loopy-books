/**
 * Decodes standard HTML entities and unicode decimal/hex characters (&amp;, &quot;, &#51221;, etc.)
 */
export function decodeHtmlEntities(text?: string): string {
  if (!text) return '';
  let str = text;
  // If double-encoded (e.g. &amp;#51221;), first pass decodes &amp;
  if (str.includes('&amp;')) {
    str = str.replace(/&amp;/g, '&');
  }
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&#039;/g, "'")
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
