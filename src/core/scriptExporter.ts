import { Sentence } from '../types';
import { formatSrtTimestamp } from './srtManager';
import { formatTime } from '../data/videos';

export interface ExportOptions {
  includeKorean?: boolean;
  includeTimestamps?: boolean;
}

export const ScriptExporter = {
  /**
   * 1. SRT (SubRip Text) Format
   * Universal subtitle format for media players & YouTube
   */
  toSrt(sentences: Sentence[]): string {
    return sentences.map((s, idx) => {
      const num = idx + 1;
      const timeRange = `${formatSrtTimestamp(s.start)} --> ${formatSrtTimestamp(s.end)}`;
      const textLines = s.ko ? `${s.text}\n${s.ko}` : s.text;
      return `${num}\n${timeRange}\n${textLines}\n`;
    }).join('\n');
  },

  /**
   * 2. TXT (Plain Text / Study Script)
   * Clean text for Notion, Obsidian, Apple Notes, etc.
   */
  toTxt(sentences: Sentence[], title: string, options: ExportOptions = { includeKorean: true, includeTimestamps: true }): string {
    const header = `====================================================\n📚 ${title} - 학습 스크립트\n총 ${sentences.length}개 문장 구간\n====================================================\n\n`;

    const body = sentences.map((s, idx) => {
      const timeTag = options.includeTimestamps ? `[${formatTime(s.start)} ~ ${formatTime(s.end)}] ` : '';
      const numTag = `#${idx + 1} `;
      let line = `${numTag}${timeTag}${s.text}`;
      if (options.includeKorean && s.ko) {
        line += `\n   ↪ ${s.ko}`;
      }
      return line;
    }).join('\n\n');

    return header + body;
  },

  /**
   * 3. CSV (Excel, Apple Numbers, Anki Deck Import)
   * Separated columns: Index, StartTime, EndTime, Duration, EnglishSentence, KoreanTranslation
   */
  toCsv(sentences: Sentence[], title: string): string {
    const escapeCsv = (str: string) => `"${(str || '').replace(/"/g, '""')}"`;

    const headers = ['구간번호', '시작시간', '종료시간', '재생시간(초)', '영어 스크립트 (English)', '한국어 번역 (Korean)'];
    const rows = sentences.map((s, idx) => [
      idx + 1,
      escapeCsv(formatTime(s.start)),
      escapeCsv(formatTime(s.end)),
      (s.end - s.start).toFixed(1),
      escapeCsv(s.text),
      escapeCsv(s.ko || '')
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map(r => r.join(','))
    ].join('\n');

    // UTF-8 BOM for Excel Korean support
    return '\uFEFF' + csvContent;
  },

  /**
   * 4. HTML Printable Document (Print to PDF / eBook)
   * Beautifully styled typography for printing study books
   */
  toHtmlPrint(sentences: Sentence[], video: { title: string; channel?: string; url?: string }): string {
    const rowsHtml = sentences.map((s, idx) => `
      <tr class="script-row">
        <td class="col-num">#${idx + 1}</td>
        <td class="col-time">${formatTime(s.start)} - ${formatTime(s.end)}</td>
        <td class="col-content">
          <div class="en-text">${s.text}</div>
          ${s.ko ? `<div class="ko-text">${s.ko}</div>` : ''}
        </td>
      </tr>
    `).join('\n');

    return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <title>${video.title} - 영어 학습 스크립트북</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 0; padding: 40px; color: #111827; background: #ffffff; }
    .header { border-bottom: 2px solid #111827; padding-bottom: 20px; margin-bottom: 30px; }
    .title { font-size: 24px; font-weight: 800; margin: 0 0 8px 0; }
    .meta { font-size: 13px; color: #6b7280; }
    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; padding: 10px 12px; background: #f3f4f6; font-size: 12px; color: #4b5563; border-bottom: 1px solid #e5e7eb; }
    .script-row { border-bottom: 1px solid #f3f4f6; }
    .script-row:nth-child(even) { background: #fafafa; }
    td { padding: 14px 12px; vertical-align: top; }
    .col-num { width: 50px; font-weight: 700; color: #9ca3af; font-size: 13px; }
    .col-time { width: 100px; font-family: monospace; font-size: 12px; color: #22c55e; font-weight: 700; }
    .col-content { font-size: 15px; line-height: 1.5; }
    .en-text { font-weight: 600; color: #111827; margin-bottom: 4px; }
    .ko-text { color: #6b7280; font-size: 13px; }
    @media print {
      body { padding: 20px; }
      .script-row { page-break-inside: avoid; }
    }
  </style>
</head>
<body>
  <div class="header">
    <h1 class="title">📖 ${video.title}</h1>
    <div class="meta">${video.channel || 'YouTube Video'} • 총 ${sentences.length}개 구간 • Loopy Player 어학 스크립트</div>
  </div>
  <table>
    <thead>
      <tr>
        <th>번호</th>
        <th>구간 타임</th>
        <th>한영 대역 스크립트 (English / Korean)</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>
</body>
</html>`;
  }
};
