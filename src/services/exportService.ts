import JSZip from 'jszip';
import { Platform, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Sentence, SentenceBookmark, HighValueSentence, ExportedFileItem } from '../types';
import { formatTime } from '../data/videos';
import { isLearningWorthySentence } from '../core/quizEngine';
import { StorageService } from './storage';

// ⭐️ Safe lazy native module loaders: prevents crash if custom iOS/Android dev binary was built before adding these packages
let FileSystemModule: any = null;
let SharingModule: any = null;
let PrintModule: any = null;

try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  FileSystemModule = require('expo-file-system/legacy');
} catch {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    FileSystemModule = require('expo-file-system');
  } catch {
    // Native module not present in current binary
  }
}

try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SharingModule = require('expo-sharing');
} catch {
  // Native module not present in current binary
}

try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  PrintModule = require('expo-print');
} catch {
  // Native module not present in current binary
}

export type ExportFormat = 'txt' | 'csv' | 'pdf' | 'epub';
export type ExportScope = 'all' | 'bookmarks' | 'quiz';
export type ExportLanguage = 'dual' | 'en' | 'ko';

export interface ExportOptions {
  format: ExportFormat;
  scope: ExportScope;
  language: ExportLanguage;
  includeTimestamps: boolean;
  includeSentenceNumbers: boolean; // ⭐️ 문장 인덱스 번호 (기본값: false)
  includeVocabulary: boolean;      // ⭐️ 핵심 어휘 (기본값: false)
  isClozeWorksheet?: boolean;      // PDF 전용: 빈칸 채우기 시험지 모드
}

/**
 * XML/XHTML 특수문자 이스케이프
 */
function escapeXml(str: string): string {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * CSV 특수문자 이스케이프
 */
function escapeCsv(str: string): string {
  if (!str) return '""';
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * 웹 브라우저용 가상 파일 다운로드 트리거
 */
function downloadWebFile(dataUri: string, filename: string): void {
  if (typeof document !== 'undefined') {
    const link = document.createElement('a');
    link.href = dataUri;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}

/**
 * Speater 스타일 문장 필터링 (전체 / 북마크만 / 퀴즈 핵심 문장만)
 */
export function filterSentences(
  sentences: Sentence[],
  scope: ExportScope,
  bookmarks: SentenceBookmark[] = [],
  highValueDB?: Map<number, HighValueSentence>,
  videoId?: string
): Sentence[] {
  if (scope === 'bookmarks') {
    return sentences.filter(s =>
      bookmarks.some(b =>
        (!videoId || b.videoId === videoId) &&
        Math.abs(b.start - s.start) < 0.1 &&
        Math.abs(b.end - s.end) < 0.1
      )
    );
  }

  if (scope === 'quiz') {
    return sentences.filter(s => highValueDB?.has(s.id) || isLearningWorthySentence(s));
  }

  return sentences;
}

/**
 * 1. TXT 포맷 생성 (메모장, 옵시디언, 노션 스터디용)
 */
export function generateTxt(
  sentences: Sentence[],
  video: { title: string; channel?: string },
  options: ExportOptions,
  highValueDB?: Map<number, HighValueSentence>
): string {
  const dateStr = new Date().toLocaleDateString('ko-KR');
  const scopeLabel = options.scope === 'bookmarks' ? '⭐ 북마크 문장' : options.scope === 'quiz' ? '🎯 핵심 학습 문장' : '전체 자막';

  let content = `====================================================\n`;
  content += `📚 ${video.title}\n`;
  if (video.channel) content += `채널: ${video.channel}\n`;
  content += `분류: ${scopeLabel} (${sentences.length}개 구간)\n`;
  content += `작성일: ${dateStr} | Loopy Player Speater Export\n`;
  content += `====================================================\n\n`;

  sentences.forEach((s, idx) => {
    const timeTag = options.includeTimestamps ? `[${formatTime(s.start)} ~ ${formatTime(s.end)}] ` : '';
    const numTag = options.includeSentenceNumbers ? `#${idx + 1} ` : '';
    const hv = highValueDB?.get(s.id);
    const vocabTag = options.includeVocabulary && hv?.targetWordClean ? `\n   🎯 핵심 어휘: ${hv.targetWordClean}` : '';

    if (options.language === 'en') {
      content += `${numTag}${timeTag}${s.text}${vocabTag}\n\n`;
    } else if (options.language === 'ko') {
      content += `${numTag}${timeTag}${s.ko || '(해석 없음)'}${vocabTag}\n\n`;
    } else {
      // dual
      content += `${numTag}${timeTag}${s.text}`;
      if (s.ko) {
        content += `\n   ↪ ${s.ko}`;
      }
      content += `${vocabTag}\n\n`;
    }
  });

  return content;
}

/**
 * 2. CSV 포맷 생성 (Anki 플래시카드, 퀴즈렛, Excel, Numbers)
 */
export function generateCsv(
  sentences: Sentence[],
  video: { title: string },
  options: ExportOptions,
  highValueDB?: Map<number, HighValueSentence>
): string {
  const headers: string[] = [];
  if (options.includeSentenceNumbers) headers.push('번호');
  if (options.includeTimestamps) {
    headers.push('시작시간', '종료시간', '재생시간(초)');
  }
  if (options.language !== 'ko') headers.push('영어 원문 (English)');
  if (options.language !== 'en') headers.push('한국어 번역 (Korean)');
  if (options.includeVocabulary) headers.push('핵심 어휘 (Target Word)');

  const rows = sentences.map((s, idx) => {
    const hv = highValueDB?.get(s.id);
    const keyWord = hv ? hv.targetWordClean : '';
    const cols: (string | number)[] = [];

    if (options.includeSentenceNumbers) cols.push(idx + 1);
    if (options.includeTimestamps) {
      cols.push(
        escapeCsv(formatTime(s.start)),
        escapeCsv(formatTime(s.end)),
        (s.end - s.start).toFixed(1)
      );
    }
    if (options.language !== 'ko') cols.push(escapeCsv(s.text));
    if (options.language !== 'en') cols.push(escapeCsv(s.ko || ''));
    if (options.includeVocabulary) cols.push(escapeCsv(keyWord));

    return cols.join(',');
  });

  // UTF-8 BOM(\uFEFF)으로 엑셀/넘버스 한글 깨짐 방지
  return '\uFEFF' + [headers.join(','), ...rows].join('\n');
}

/**
 * 3. PDF용 HTML 생성 (A4 프린트 및 GoodNotes/아이패드 필기용)
 */
export function generatePdfHtml(
  sentences: Sentence[],
  video: { title: string; channel?: string },
  options: ExportOptions,
  highValueDB?: Map<number, HighValueSentence>,
  bookmarks: SentenceBookmark[] = []
): string {
  const dateStr = new Date().toLocaleDateString('ko-KR');
  const isCloze = !!options.isClozeWorksheet;

  // 빈칸 워크시트 모드일 경우 각 문장의 타겟 단어 치환 및 정답 리스트 준비
  const answerKeys: { num: number; word: string; sentenceIdx: number }[] = [];

  const rowsHtml = sentences.map((s, idx) => {
    const isBookmarked = bookmarks.some(b => Math.abs(b.start - s.start) < 0.1);
    const hv = highValueDB?.get(s.id);

    let displayEnHtml = escapeXml(s.text);
    if (isCloze && hv && hv.targetWordClean) {
      const escapedTarget = hv.targetWordClean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`\\b${escapedTarget}\\b`, 'i');
      if (regex.test(displayEnHtml)) {
        const len = hv.targetWordClean.length;
        const blankHtml = `<span class="cloze-blank">(${'_'.repeat(len)})</span>`;
        displayEnHtml = displayEnHtml.replace(regex, blankHtml);
        answerKeys.push({ num: answerKeys.length + 1, word: hv.targetWordClean, sentenceIdx: idx + 1 });
      }
    }

    const numCell = options.includeSentenceNumbers
      ? `<td class="col-num">#${idx + 1}${isBookmarked ? ' ⭐' : ''}</td>`
      : (isBookmarked ? `<td class="col-num">⭐</td>` : '');
    const vocabTag = options.includeVocabulary && hv?.targetWordClean
      ? `<div style="font-size: 11px; color: #2563eb; margin-top: 4px; font-weight: 700;">🎯 핵심 어휘: ${escapeXml(hv.targetWordClean)}</div>`
      : '';

    return `
      <tr class="script-row ${isBookmarked ? 'row-bookmarked' : ''}">
        ${numCell}
        ${options.includeTimestamps ? `<td class="col-time">${formatTime(s.start)} - ${formatTime(s.end)}</td>` : ''}
        <td class="col-content">
          ${options.language !== 'ko' ? `<div class="en-text">${displayEnHtml}</div>` : ''}
          ${options.language !== 'en' && s.ko ? `<div class="ko-text">${escapeXml(s.ko)}</div>` : ''}
          ${vocabTag}
        </td>
        ${isCloze ? `<td class="col-memo"></td>` : ''}
      </tr>
    `;
  }).join('\n');

  // 빈칸 문제 정답지 섹션
  let answerKeySection = '';
  if (isCloze && answerKeys.length > 0) {
    const keysHtml = answerKeys.map(k => `
      <div class="answer-item">
        <span class="answer-num">[Q${k.num} / #${k.sentenceIdx}]</span>
        <span class="answer-word">${escapeXml(k.word)}</span>
      </div>
    `).join('');

    answerKeySection = `
      <div class="answer-key-box">
        <h3 class="answer-title">📝 Answer Key & Vocabulary List (정답 및 핵심 어휘)</h3>
        <div class="answer-grid">
          ${keysHtml}
        </div>
      </div>
    `;
  }

  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <title>${escapeXml(video.title)} - ${isCloze ? '영어 퀴즈 워크시트' : '영어 학습 스크립트북'}</title>
  <style>
    @page {
      size: A4;
      margin: 16mm 14mm 16mm 14mm;
    }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", "Segoe UI", Roboto, sans-serif;
      margin: 0;
      padding: 0;
      color: #111827;
      background: #ffffff;
      font-size: 13px;
      line-height: 1.45;
    }
    .header {
      border-bottom: 2px solid #1e293b;
      padding-bottom: 12px;
      margin-bottom: 20px;
    }
    .header-top {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      margin-bottom: 6px;
    }
    .title {
      font-size: 20px;
      font-weight: 800;
      margin: 0;
      color: #0f172a;
      letter-spacing: -0.5px;
    }
    .meta-tag {
      font-size: 11px;
      color: #475569;
      font-weight: 600;
    }
    .sub-meta {
      font-size: 11px;
      color: #64748b;
      display: flex;
      gap: 16px;
    }
    .worksheet-info-row {
      display: flex;
      justify-content: flex-end;
      gap: 24px;
      margin-top: 8px;
      font-size: 11.5px;
      font-weight: 600;
      color: #334155;
    }
    .info-field {
      border-bottom: 1px solid #94a3b8;
      min-width: 100px;
      display: inline-block;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 24px;
    }
    th {
      text-align: left;
      padding: 8px 10px;
      background: #f1f5f9;
      font-size: 11px;
      font-weight: 700;
      color: #475569;
      border-top: 1px solid #cbd5e1;
      border-bottom: 1px solid #cbd5e1;
    }
    .script-row {
      border-bottom: 1px solid #e2e8f0;
      page-break-inside: avoid;
    }
    .script-row:nth-child(even) {
      background: #f8fafc;
    }
    .row-bookmarked {
      background: #fffbeb !important;
      border-left: 3px solid #f59e0b;
    }
    td {
      padding: 9px 10px;
      vertical-align: top;
    }
    .col-num {
      width: 48px;
      font-weight: 700;
      color: #64748b;
      font-size: 11px;
      white-space: nowrap;
    }
    .col-time {
      width: 95px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 11px;
      color: #059669;
      font-weight: 600;
      white-space: nowrap;
    }
    .col-content {
      line-height: 1.5;
    }
    .col-memo {
      width: 90px;
      border-left: 1px dashed #cbd5e1;
    }
    .en-text {
      font-weight: 600;
      color: #0f172a;
      font-size: 13.5px;
      margin-bottom: 2px;
    }
    .cloze-blank {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 13.5px;
      font-weight: 700;
      letter-spacing: 1.5px;
      color: #0f172a;
      display: inline-block;
      margin: 0 2px;
    }
    .ko-text {
      color: #475569;
      font-size: 12px;
    }
    .answer-key-box {
      page-break-before: always;
      margin-top: 30px;
      border: 1.5px solid #cbd5e1;
      border-radius: 8px;
      padding: 16px 20px;
      background: #f8fafc;
    }
    .answer-title {
      font-size: 14px;
      font-weight: 800;
      color: #1e293b;
      margin: 0 0 12px 0;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 6px;
    }
    .answer-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px 12px;
    }
    .answer-item {
      font-size: 12px;
      display: flex;
      gap: 6px;
    }
    .answer-num {
      color: #64748b;
      font-weight: 700;
    }
    .answer-word {
      color: #2563eb;
      font-weight: 700;
    }
  </style>
</head>
<body>
  <div class="header">
    <div class="header-top">
      <h1 class="title">📖 ${escapeXml(video.title)}</h1>
      <span class="meta-tag">Loopy Player Speater Export</span>
    </div>
    <div class="sub-meta">
      <span>채널: ${escapeXml(video.channel || 'YouTube Video')}</span>
      <span>구간: 총 ${sentences.length}개</span>
      <span>발행일: ${dateStr}</span>
    </div>
    ${isCloze ? `
    <div class="worksheet-info-row">
      <span>학습자: <span class="info-field"></span></span>
      <span>일자: <span class="info-field"></span></span>
      <span>점수: <span class="info-field"></span></span>
    </div>
    ` : ''}
  </div>

  <table>
    <thead>
      <tr>
        <th>번호</th>
        ${options.includeTimestamps ? `<th>타임코드</th>` : ''}
        <th>${isCloze ? '빈칸 문장 (English & Korean)' : '한영 대역 스크립트'}</th>
        ${isCloze ? `<th>필기/정답</th>` : ''}
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  ${answerKeySection}
</body>
</html>`;
}

/**
 * 4. EPUB e-book 패키지 생성 (Apple 도서, 킨들, 구글북스 호환 IDPF 표준)
 */
export async function buildEpubZip(
  sentences: Sentence[],
  video: { title: string; channel?: string },
  options: ExportOptions,
  highValueDB?: Map<number, HighValueSentence>,
  bookmarks: SentenceBookmark[] = []
): Promise<JSZip> {
  const zip = new JSZip();
  const bookUuid = `loopy-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  const dateIso = new Date().toISOString().replace(/\.[0-9]+Z$/, 'Z');
  const safeTitle = escapeXml(video.title);
  const safeAuthor = escapeXml(video.channel || 'Loopy Player');

  // 1. mimetype (IDPF 규격: STORE 압축 없음)
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  // 2. META-INF/container.xml
  const metaInf = zip.folder('META-INF')!;
  metaInf.file(
    'container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
  );

  // 3. OEBPS 폴더
  const oebps = zip.folder('OEBPS')!;

  // 3-1. CSS 스타일시트 (Apple Books & Kindle 정통 전자책 타이포그래피)
  const css = `
@charset "UTF-8";
body {
  margin: 1.8em 1.4em;
  padding: 0;
  font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Helvetica Neue", Bookerly, Charter, Georgia, serif;
  line-height: 1.8;
  color: #111111;
}
@media (prefers-color-scheme: dark) {
  body {
    color: #e5e5e5;
  }
  .ko-text {
    color: #9ca3af !important;
  }
  .sent-num, .time-tag {
    color: #71717a !important;
  }
}
.header {
  border-bottom: 1px solid rgba(128, 128, 128, 0.25);
  padding-bottom: 1.5em;
  margin-bottom: 2.2em;
  text-align: center;
}
.book-title {
  font-size: 1.65em;
  font-weight: 800;
  margin: 0 0 0.35em 0;
  line-height: 1.35;
  letter-spacing: -0.02em;
}
.book-meta {
  font-size: 0.9em;
  opacity: 0.65;
  margin: 0;
}
.passage {
  margin-bottom: 1.35em;
  text-align: justify;
}
.sent-num {
  font-size: 0.75em;
  color: #888888;
  font-weight: 700;
  margin-right: 0.35em;
  vertical-align: super;
}
.time-tag {
  font-size: 0.72em;
  color: #888888;
  font-family: monospace;
  margin-left: 0.4em;
}
.star-mark {
  color: #f59e0b;
  font-size: 0.8em;
  margin-right: 0.25em;
}
.en-text {
  font-size: 1.05em;
  font-weight: 400;
  margin: 0;
  letter-spacing: -0.01em;
}
.ko-text {
  font-size: 0.92em;
  color: #555555;
  margin: 0.25em 0 0 0;
  line-height: 1.65;
}
.vocab-badge {
  display: inline-block;
  font-size: 0.75em;
  padding: 0.12em 0.45em;
  border-radius: 4px;
  background-color: rgba(37, 99, 235, 0.1);
  color: #2563eb;
  font-weight: 600;
  margin-top: 0.3em;
}
`;
  oebps.file('style.css', css);

  // 3-2. XHTML 문장 본문: 텍스트 전자책처럼 유려한 단락 레이아웃
  const sentenceCardsHtml = sentences.map((s, idx) => {
    const isBookmarked = bookmarks.some(b => Math.abs(b.start - s.start) < 0.1);
    const hv = highValueDB?.get(s.id);

    const numTag = options.includeSentenceNumbers ? `<sup class="sent-num">#${idx + 1}</sup>` : '';
    const starTag = isBookmarked ? `<span class="star-mark">⭐</span>` : '';
    const timeTag = options.includeTimestamps ? `<span class="time-tag">[${formatTime(s.start)}]</span>` : '';
    const vocabTag = options.includeVocabulary && hv?.targetWordClean
      ? `<div class="vocab-badge">🎯 어휘: ${escapeXml(hv.targetWordClean)}</div>`
      : '';

    if (options.language === 'en') {
      return `
    <p class="passage">
      ${starTag}${numTag}<span class="en-text">${escapeXml(s.text)}</span>${timeTag}
      ${vocabTag}
    </p>`;
    } else if (options.language === 'ko') {
      return `
    <p class="passage">
      ${starTag}${numTag}<span class="ko-text">${escapeXml(s.ko || s.text)}</span>${timeTag}
      ${vocabTag}
    </p>`;
    } else {
      // dual (대역 본문: 영문 아래 은은한 한글 번역)
      return `
    <div class="passage">
      <p class="en-text">${starTag}${numTag}${escapeXml(s.text)}${timeTag}</p>
      ${s.ko ? `<p class="ko-text">${escapeXml(s.ko)}</p>` : ''}
      ${vocabTag}
    </div>`;
    }
  }).join('\n');

  const chapterXhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="ko">
<head>
  <meta charset="UTF-8"/>
  <title>${safeTitle}</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
  <div class="header">
    <h1 class="book-title">📖 ${safeTitle}</h1>
    <p class="book-meta">저작자/채널: ${safeAuthor} • 총 ${sentences.length}개 구간 • Speater e-Book</p>
  </div>
  <div class="content">
    ${sentenceCardsHtml}
  </div>
</body>
</html>`;
  oebps.file('chapter1.xhtml', chapterXhtml);

  // 3-3. EPUB 3 Navigation Document (nav.xhtml)
  const navXhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="ko">
<head>
  <meta charset="UTF-8"/>
  <title>목차</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>목차</h1>
    <ol>
      <li><a href="chapter1.xhtml">${safeTitle} - 전체 학습 스크립트</a></li>
    </ol>
  </nav>
</body>
</html>`;
  oebps.file('nav.xhtml', navXhtml);

  // 3-4. EPUB 2 NCX Table of Contents (킨들 및 구형 리더기 호환)
  const ncx = `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="urn:uuid:${bookUuid}"/>
    <meta name="dtb:depth" content="1"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
  </head>
  <docTitle><text>${safeTitle}</text></docTitle>
  <navMap>
    <navPoint id="navPoint-1" playOrder="1">
      <navLabel><text>${safeTitle} - 학습 스크립트</text></navLabel>
      <content src="chapter1.xhtml"/>
    </navPoint>
  </navMap>
</ncx>`;
  oebps.file('toc.ncx', ncx);

  // 3-5. OEBPS/content.opf (메타데이터 및 매니페스트)
  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="BookID" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>${safeTitle}</dc:title>
    <dc:language>ko</dc:language>
    <dc:identifier id="BookID">urn:uuid:${bookUuid}</dc:identifier>
    <dc:creator>${safeAuthor}</dc:creator>
    <dc:publisher>Loopy Player</dc:publisher>
    <dc:date>${dateIso}</dc:date>
    <meta property="dcterms:modified">${dateIso}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="style" href="style.css" media-type="text/css"/>
    <item id="chapter1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine toc="ncx">
    <itemref idref="chapter1"/>
  </spine>
</package>`;
  oebps.file('content.opf', opf);

  return zip;
}

/**
 * 🌟 안전한 공유/복사 헬퍼: expo-sharing 네이티브 모듈 유무에 따라 RN Share 및 Clipboard로 자동 폴백
 */
async function safeShareFileOrText(
  fileUri: string | null,
  textContent: string | null,
  title: string,
  mimeType: string,
  uti: string
): Promise<{ success: boolean; error?: string }> {
  // 1. expo-sharing 네이티브 모듈이 런타임에 있는 경우 최우선 사용
  if (SharingModule && fileUri) {
    try {
      const isAvail = await SharingModule.isAvailableAsync?.();
      if (isAvail) {
        await SharingModule.shareAsync(fileUri, {
          mimeType,
          dialogTitle: title,
          UTI: uti
        });
        return { success: true };
      }
    } catch (e: any) {
      console.warn('[ExportService] expo-sharing unavailable, falling back:', e?.message);
    }
  }

  // 2. React Native 코어 Share (모든 기본 React Native 빌드에 기본 내장)
  try {
    if (fileUri && Platform.OS === 'ios') {
      const result = await Share.share({
        url: fileUri,
        title
      });
      if (result.action !== Share.dismissedAction) {
        return { success: true };
      }
    } else if (textContent) {
      const result = await Share.share({
        message: textContent,
        title
      });
      if (result.action !== Share.dismissedAction) {
        return { success: true };
      }
    }
  } catch (e: any) {
    console.warn('[ExportService] RN Share failed, falling back to clipboard:', e?.message);
  }

  // 3. 클립보드 복사 폴백
  if (textContent) {
    try {
      await Clipboard.setStringAsync(textContent);
      return { success: true, error: '공유창 대신 스크립트이 클립보드에 복사되었습니다.' };
    } catch (e: any) {
      console.warn('[ExportService] Clipboard fallback failed:', e?.message);
    }
  }

  return { success: false, error: '공유 기능을 완료할 수 없습니다.' };
}

/**
 * 🌟 통합 내보내기 & 공유 실행기 (모바일 OS 공유 시트 / 웹 다운로드 완벽 호환)
 */
export async function exportAndShare(
  sentences: Sentence[],
  video: { title: string; channel?: string; youtubeId?: string },
  options: ExportOptions,
  bookmarks: SentenceBookmark[] = [],
  highValueDB?: Map<number, HighValueSentence>
): Promise<{ success: boolean; filePath?: string; error?: string }> {
  try {
    const filtered = filterSentences(sentences, options.scope, bookmarks, highValueDB, video.youtubeId);
    if (!filtered || filtered.length === 0) {
      return { success: false, error: '선택한 범위에 해당하는 자막 문장이 없습니다.' };
    }

    const cleanTitle = (video.title || 'study_script')
      .replace(/[\\/:*?"<>|#%&={}\[\]+]/g, '_')
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .slice(0, 30);

    const timestamp = Date.now();

    // 1. PDF 인쇄 및 공유
    if (options.format === 'pdf') {
      const html = generatePdfHtml(filtered, video, options, highValueDB, bookmarks);

      if (Platform.OS === 'web') {
        if (PrintModule?.printAsync) {
          await PrintModule.printAsync({ html });
        } else if (typeof window !== 'undefined') {
          const printWindow = window.open('', '_blank');
          if (printWindow) {
            printWindow.document.write(html);
            printWindow.document.close();
            printWindow.print();
          }
        }
        return { success: true };
      }

      if (!PrintModule?.printToFileAsync) {
        // Fallback: print module missing from dev binary
        const txtFallback = generateTxt(filtered, video, options, highValueDB);
        await safeShareFileOrText(null, txtFallback, `${video.title} - 학습 스크립트`, 'text/plain', 'public.plain-text');
        return {
          success: true,
          error: '현재 앱 빌드에 PDF 모듈이 없어 텍스트 스크립트으로 대체 공유되었습니다. PDF를 이용하시려면 개발 빌드를 다시 실행(npx expo run:ios)해 주세요.'
        };
      }

      const { uri } = await PrintModule.printToFileAsync({ html });
      const shareRes = await safeShareFileOrText(uri, null, `${video.title} - PDF 학습지`, 'application/pdf', 'com.adobe.pdf');
      return { success: shareRes.success, filePath: uri, error: shareRes.error };
    }

    // 2. EPUB 전자책 생성 및 공유
    if (options.format === 'epub') {
      const zip = await buildEpubZip(filtered, video, options, highValueDB, bookmarks);
      const base64Data = await zip.generateAsync({ type: 'base64' });
      const filename = `${cleanTitle}_${timestamp}.epub`;

      if (Platform.OS === 'web') {
        downloadWebFile(`data:application/epub+zip;base64,${base64Data}`, filename);
        return { success: true };
      }

      if (!FileSystemModule?.cacheDirectory) {
        // Fallback: file-system module missing from dev binary
        const txtFallback = generateTxt(filtered, video, options, highValueDB);
        await safeShareFileOrText(null, txtFallback, `${video.title} - 전자책 스크립트`, 'text/plain', 'public.plain-text');
        return {
          success: true,
          error: '현재 앱 빌드에 파일 저장 모듈이 없어 텍스트 스크립트으로 대체 공유되었습니다. EPUB 저장을 이용하시려면 개발 빌드를 다시 실행(npx expo run:ios)해 주세요.'
        };
      }

      const fileUri = `${FileSystemModule.cacheDirectory}${filename}`;
      await FileSystemModule.writeAsStringAsync(fileUri, base64Data, {
        encoding: FileSystemModule.EncodingType.Base64
      });

      const shareRes = await safeShareFileOrText(
        fileUri,
        null,
        `${video.title} - EPUB 전자책`,
        'application/epub+zip',
        'org.idpf.epub-container'
      );
      return { success: shareRes.success, filePath: fileUri, error: shareRes.error };
    }

    // 3. CSV 스프레드시트 생성 및 공유
    if (options.format === 'csv') {
      const csvData = generateCsv(filtered, video, options, highValueDB);
      const filename = `${cleanTitle}_${timestamp}.csv`;

      if (Platform.OS === 'web') {
        const encoded = encodeURIComponent(csvData);
        downloadWebFile(`data:text/csv;charset=utf-8,${encoded}`, filename);
        return { success: true };
      }

      let fileUri: string | null = null;
      if (FileSystemModule?.cacheDirectory) {
        try {
          fileUri = `${FileSystemModule.cacheDirectory}${filename}`;
          await FileSystemModule.writeAsStringAsync(fileUri, csvData, {
            encoding: FileSystemModule.EncodingType.UTF8
          });
        } catch {
          fileUri = null;
        }
      }

      const shareRes = await safeShareFileOrText(
        fileUri,
        csvData,
        `${video.title} - CSV 단어장`,
        'text/csv',
        'public.comma-separated-values-text'
      );
      return { success: shareRes.success, filePath: fileUri || undefined, error: shareRes.error };
    }

    // 4. TXT 텍스트 스크립트 생성 및 공유
    if (options.format === 'txt') {
      const txtData = generateTxt(filtered, video, options, highValueDB);
      const filename = `${cleanTitle}_${timestamp}.txt`;

      if (Platform.OS === 'web') {
        const encoded = encodeURIComponent(txtData);
        downloadWebFile(`data:text/plain;charset=utf-8,${encoded}`, filename);
        return { success: true };
      }

      let fileUri: string | null = null;
      if (FileSystemModule?.cacheDirectory) {
        try {
          fileUri = `${FileSystemModule.cacheDirectory}${filename}`;
          await FileSystemModule.writeAsStringAsync(fileUri, txtData, {
            encoding: FileSystemModule.EncodingType.UTF8
          });
        } catch {
          fileUri = null;
        }
      }

      const shareRes = await safeShareFileOrText(
        fileUri,
        txtData,
        `${video.title} - 텍스트 스크립트`,
        'text/plain',
        'public.plain-text'
      );
      return { success: shareRes.success, filePath: fileUri || undefined, error: shareRes.error };
    }

    return { success: false, error: '지원되지 않는 내보내기 형식입니다.' };
  } catch (err: any) {
    console.error('Export error:', err);
    return { success: false, error: err?.message || '내보내기 작업 중 오류가 발생했습니다.' };
  }
}

/**
 * ⭐️ 자막을 로컬 내장 디렉토리에 파일로 생성하고, 보관함(StorageService)에 즉시 저장
 */
export async function exportAndSaveToLibrary(
  sentences: Sentence[],
  video: { title: string; channel?: string; youtubeId?: string },
  options: ExportOptions,
  bookmarks: SentenceBookmark[] = [],
  highValueDB?: Map<number, HighValueSentence>
): Promise<{ success: boolean; fileItem?: ExportedFileItem; error?: string }> {
  try {
    const filtered = filterSentences(sentences, options.scope, bookmarks, highValueDB, video.youtubeId);
    if (!filtered || filtered.length === 0) {
      return { success: false, error: '선택한 범위에 해당하는 자막 문장이 없습니다.' };
    }

    const cleanTitle = (video.title || 'study_script')
      .replace(/[\\/:*?"<>|#%&={}\[\]+]/g, '_')
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .slice(0, 30);

    const timestamp = Date.now();
    const baseDir = FileSystemModule?.documentDirectory || FileSystemModule?.cacheDirectory || '';

    // 1. PDF 인쇄 및 저장
    if (options.format === 'pdf') {
      const html = generatePdfHtml(filtered, video, options, highValueDB, bookmarks);
      let fileUri: string | undefined = undefined;

      if (PrintModule?.printToFileAsync) {
        try {
          const { uri } = await PrintModule.printToFileAsync({ html });
          fileUri = uri;
        } catch {}
      }

      const fileName = `${cleanTitle}_${timestamp}.pdf`;
      const saved = await StorageService.saveExportedFile({
        fileName,
        format: 'pdf',
        fileUri,
        fileSize: '약 150 KB',
        videoTitle: video.title,
        sentenceCount: filtered.length,
        sentences: filtered,
        youtubeId: video.youtubeId
      });

      return { success: true, fileItem: saved[0] };
    }

    // 2. EPUB 전자책 생성 및 저장
    if (options.format === 'epub') {
      const zip = await buildEpubZip(filtered, video, options, highValueDB, bookmarks);
      const base64Data = await zip.generateAsync({ type: 'base64' });
      const fileName = `${cleanTitle}_${timestamp}.epub`;
      let fileUri: string | undefined = undefined;

      if (FileSystemModule && baseDir) {
        fileUri = `${baseDir}${fileName}`;
        try {
          await FileSystemModule.writeAsStringAsync(fileUri, base64Data, {
            encoding: FileSystemModule.EncodingType.Base64
          });
        } catch {}
      }

      const saved = await StorageService.saveExportedFile({
        fileName,
        format: 'epub',
        fileUri,
        fileSize: `${Math.round((base64Data.length * 0.75) / 1024)} KB`,
        videoTitle: video.title,
        sentenceCount: filtered.length,
        sentences: filtered,
        youtubeId: video.youtubeId
      });

      return { success: true, fileItem: saved[0] };
    }

    // 3. CSV 스프레드시트 생성 및 저장
    if (options.format === 'csv') {
      const csvData = generateCsv(filtered, video, options, highValueDB);
      const fileName = `${cleanTitle}_${timestamp}.csv`;
      let fileUri: string | undefined = undefined;

      if (FileSystemModule && baseDir) {
        fileUri = `${baseDir}${fileName}`;
        try {
          await FileSystemModule.writeAsStringAsync(fileUri, csvData, {
            encoding: FileSystemModule.EncodingType.UTF8
          });
        } catch {}
      }

      const saved = await StorageService.saveExportedFile({
        fileName,
        format: 'csv',
        fileUri,
        content: csvData,
        fileSize: `${Math.max(1, Math.round(csvData.length / 1024))} KB`,
        videoTitle: video.title,
        sentenceCount: filtered.length,
        sentences: filtered,
        youtubeId: video.youtubeId
      });

      return { success: true, fileItem: saved[0] };
    }

    // 4. TXT 텍스트 스크립트 생성 및 저장
    if (options.format === 'txt') {
      const txtData = generateTxt(filtered, video, options, highValueDB);
      const fileName = `${cleanTitle}_${timestamp}.txt`;
      let fileUri: string | undefined = undefined;

      if (FileSystemModule && baseDir) {
        fileUri = `${baseDir}${fileName}`;
        try {
          await FileSystemModule.writeAsStringAsync(fileUri, txtData, {
            encoding: FileSystemModule.EncodingType.UTF8
          });
        } catch {}
      }

      const saved = await StorageService.saveExportedFile({
        fileName,
        format: 'txt',
        fileUri,
        content: txtData,
        fileSize: `${Math.max(1, Math.round(txtData.length / 1024))} KB`,
        videoTitle: video.title,
        sentenceCount: filtered.length,
        sentences: filtered,
        youtubeId: video.youtubeId
      });

      return { success: true, fileItem: saved[0] };
    }

    return { success: false, error: '지원되지 않는 형식입니다.' };
  } catch (err: any) {
    console.error('Export and save error:', err);
    return { success: false, error: err?.message || '저장 작업 중 오류가 발생했습니다.' };
  }
}

/**
 * ⭐️ 보관함에서 파일을 다른 앱으로 열거나 공유하는 함수
 */
export async function shareExportedFile(file: ExportedFileItem): Promise<{ success: boolean; error?: string }> {
  const mimeTypes: Record<string, string> = {
    pdf: 'application/pdf',
    epub: 'application/epub+zip',
    csv: 'text/csv',
    txt: 'text/plain',
    srt: 'application/x-subrip'
  };
  const utis: Record<string, string> = {
    pdf: 'com.adobe.pdf',
    epub: 'org.idpf.epub-container',
    csv: 'public.comma-separated-values-text',
    txt: 'public.plain-text',
    srt: 'public.plain-text'
  };

  const mime = mimeTypes[file.format] || 'text/plain';
  const uti = utis[file.format] || 'public.plain-text';

  return safeShareFileOrText(file.fileUri || null, file.content || null, file.fileName, mime, uti);
}
