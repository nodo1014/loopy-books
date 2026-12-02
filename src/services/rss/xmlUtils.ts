import { XMLParser } from 'fast-xml-parser';

export const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
});

export const REQUEST_TIMEOUT_MS = 20000;
export const MAX_PARSED_ITEMS = 60;

/**
 * Trim huge RSS feeds (e.g. 1,000+ episodes / 3MB+) after the first N items
 * so Hermes JS parses them in milliseconds instead of stalling.
 */
export function trimRssToMaxItems(xml: string, maxItems: number): string {
  let pos = 0;
  let count = 0;
  while (count < maxItems) {
    const idx = xml.indexOf('</item>', pos);
    if (idx === -1) {
      return xml;
    }
    pos = idx + '</item>'.length;
    count += 1;
  }
  const hasClosingChannel = xml.indexOf('</channel>', pos) !== -1;
  if (!hasClosingChannel) {
    return xml;
  }
  return `${xml.slice(0, pos)}</channel></rss>`;
}

export function toArray<T>(value: T | T[] | undefined | null): T[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

export function decodeHtmlEntities(text: string): string {
  if (!text) return '';
  let str = text;
  if (str.includes('&amp;')) {
    str = str.replace(/&amp;/g, '&');
  }
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&#039;/gi, "'")
    .replace(/&#8216;|&#8217;/g, "'")
    .replace(/&#8220;|&#8221;/g, '"')
    .replace(/&#8211;|&#8212;/g, '—')
    .replace(/&#8230;/g, '...')
    .replace(/&#([0-9]+);?/g, (_, dec: string) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 ? String.fromCharCode(code) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);?/gi, (_, hex: string) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCharCode(code) : '';
    })
    .trim();
}

export function getText(value: unknown): string {
  if (value == null) return '';
  let str = '';
  if (typeof value === 'string' || typeof value === 'number') {
    str = String(value).trim();
  } else if (typeof value === 'object' && '#text' in value) {
    const text = (value as { '#text'?: unknown })['#text'];
    str = text != null ? String(text).trim() : '';
  }
  if (!str) return '';
  return decodeHtmlEntities(str);
}

export function getAttr(value: unknown, attr: string): string {
  if (value && typeof value === 'object') {
    const key = `@_${attr}`;
    const record = value as Record<string, unknown>;
    if (record[key] != null) {
      return decodeHtmlEntities(String(record[key]).trim());
    }
  }
  return '';
}

/**
 * Strip HTML tags and decode common entities cleanly.
 */
export function stripHtml(input: string): string {
  if (!input) return '';

  const withoutTags = input
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  const decoded = decodeHtmlEntities(withoutTags);

  return decoded
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * Parse iTunes duration strings ("HH:MM:SS", "MM:SS", or seconds) into seconds.
 */
export function parseDurationSec(raw: unknown): number {
  const str = getText(raw);
  if (!str) return 0;

  if (/^\d+(\.\d+)?$/.test(str)) {
    return Math.max(0, Math.round(Number(str)));
  }

  const parts = str.split(':').map((p) => Number(p.trim()));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) {
    return 0;
  }

  if (parts.length === 3) {
    return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
  }
  if (parts.length === 2) {
    return Math.round(parts[0] * 60 + parts[1]);
  }
  return 0;
}

export function normalizePublishedAt(raw: unknown): string {
  const str = getText(raw);
  if (!str) return new Date().toISOString();
  const parsed = Date.parse(str);
  return Number.isNaN(parsed) ? str : new Date(parsed).toISOString();
}

export function parseTimestampToSec(ts: string): number {
  const clean = ts.trim().replace(',', '.');
  const parts = clean.split(':').map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n))) return 0;

  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] ?? 0;
}
