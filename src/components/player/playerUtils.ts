import type { TranscriptCue } from '../../types/podcast';
import { isCjkText } from '../../utils/language';
import { showPlatformActionSheet } from '../../utils/platformAlert';

export const PLAYER_RATES = [1.0, 1.5] as const;
export const STUDY_PLAYER_RATES = [0.7, 1.0] as const;
export const TIMERS: (number | null)[] = [null, 15, 30, 60];
export const TRANSLATE_BATCH_SIZE = 24;

// CJK 문자는 사각 틀을 꽉 채워 영문 대비 시각적으로 커 보이므로 약 91%(-9%) 비율로 조정
export const CJK_FONT_SCALE = 0.91;

export interface ScriptTypography {
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  isCjk: boolean;
}

export function getScriptTypography({
  isLarge = false,
  isSmall,
  text,
}: {
  isLarge?: boolean;
  isSmall?: boolean;
  text?: string;
}): ScriptTypography {
  const isCjk = Boolean(text && isCjkText(text));
  // 기본값: 보통(Latin 18.5px / 30px, CJK 17px / 28px)
  // 크게: Latin 22px / 36px, CJK 20px / 33px
  const large = isLarge ?? (isSmall !== undefined ? !isSmall : false);
  const baseFontSize = large ? 22 : 18.5;
  const baseLineHeight = large ? 36 : 30;

  if (isCjk) {
    return {
      fontSize: large ? 20 : 17, // 22 * 0.91 ≈ 20, 18.5 * 0.91 ≈ 17
      lineHeight: large ? 33 : 28, // 36 * 0.91 ≈ 33, 30 * 0.91 ≈ 28
      letterSpacing: -0.25,
      isCjk: true,
    };
  }

  return {
    fontSize: baseFontSize,
    lineHeight: baseLineHeight,
    letterSpacing: large ? -0.35 : -0.3,
    isCjk: false,
  };
}

export function formatRateLabel(value: number): string {
  if (Math.abs(value - 1.0) < 0.05) return '1x';
  if (Math.abs(value - 2.0) < 0.05) return '2x';
  return `${Number(value.toFixed(2))}x`;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface TranscriptBlockItem {
  id: string;
  text: string;
  startSec: number;
  endSec: number;
  charOffset: number;
  cues: TranscriptCue[];
}

export function groupCuesIntoBlockItems(cueList: TranscriptCue[]): TranscriptBlockItem[] {
  if (cueList.length === 0) return [];
  const blocks: TranscriptBlockItem[] = [];
  let buf = '';
  let bufCues: TranscriptCue[] = [];
  let totalChars = 0;

  const flushBlock = () => {
    if (!buf) return;
    let startSec = -1;
    let endSec = -1;
    for (const c of bufCues) {
      if (c.startSec >= 0) {
        if (startSec < 0 || c.startSec < startSec) startSec = c.startSec;
        if (c.endSec > endSec) endSec = c.endSec;
      }
    }
    const charOffset = totalChars;
    totalChars += buf.length + 2; // '\n\n'
    blocks.push({
      id: `blk_${blocks.length}_${Math.round(startSec * 100)}`,
      text: buf,
      startSec,
      endSec: endSec >= startSec ? endSec : startSec,
      charOffset,
      cues: bufCues,
    });
    buf = '';
    bufCues = [];
  };

  for (const cue of cueList) {
    const line = cue.text.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    const normalizedCue: TranscriptCue =
      line === cue.text ? cue : { ...cue, text: line };

    if (cue.startSec < 0 && line.length >= 160) {
      flushBlock();
      const charOffset = totalChars;
      totalChars += line.length + 2;
      blocks.push({
        id: `blk_${blocks.length}_untimed`,
        text: line,
        startSec: -1,
        endSec: -1,
        charOffset,
        cues: [normalizedCue],
      });
      continue;
    }

    buf = buf ? `${buf} ${line}` : line;
    bufCues.push(normalizedCue);
    if (buf.length >= 200 && /[.!?。]$/.test(line)) {
      flushBlock();
    }
  }
  flushBlock();
  return blocks;
}

export function groupCuesIntoParagraphs(cueList: TranscriptCue[]): string[] {
  return groupCuesIntoBlockItems(cueList).map((b) => b.text);
}

export function buildTranscriptPrintHtml({
  channelTitle,
  title,
  sectionLabel,
  fontSizePx,
  lineHeightVal,
  paragraphs,
  lang,
}: {
  channelTitle: string;
  title: string;
  sectionLabel: string;
  fontSizePx: number;
  lineHeightVal: number;
  paragraphs: string[];
  lang: string;
}): string {
  const paragraphsHtml = paragraphs
    .map((p) => `<p>${escapeHtml(p)}</p>`)
    .join('');
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
  @page { margin: 18mm 20mm; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Noto Sans KR", "Apple SD Gothic Neo", sans-serif;
    color: #111827;
    margin: 0;
    padding: 0;
  }
  .meta {
    font-size: 12px;
    color: #6B7280;
    margin-bottom: 6px;
  }
  h1 {
    font-size: 20px;
    line-height: 1.35;
    margin: 0 0 6px 0;
  }
  .badge {
    display: inline-block;
    font-size: 11px;
    font-weight: 600;
    color: #0EA5E9;
    background: #E0F2FE;
    padding: 3px 8px;
    border-radius: 999px;
    margin-bottom: 18px;
  }
  hr {
    border: 0;
    border-top: 1px solid #E5E7EB;
    margin: 0 0 18px 0;
  }
  p {
    font-size: ${fontSizePx}px;
    line-height: ${lineHeightVal};
    margin: 0 0 14px 0;
    word-break: keep-all;
  }
</style>
</head>
<body>
  <div class="meta">${escapeHtml(channelTitle)}</div>
  <h1>${escapeHtml(title)}</h1>
  <div class="badge">${sectionLabel}</div>
  <hr />
  ${paragraphsHtml}
</body>
</html>`;
}

export function cyclePlaybackRate(
  currentRate: number,
  setPlaybackRate: (rate: number) => Promise<void>,
  studyModeActive = false
): void {
  if (studyModeActive) {
    const nextRate = Math.abs(currentRate - 0.7) < 0.05 ? 1.0 : 0.7;
    void setPlaybackRate(nextRate);
    return;
  }
  const nextRate = Math.abs(currentRate - 1.5) < 0.05 ? 1.0 : 1.5;
  void setPlaybackRate(nextRate);
}

export function pickSleepTimer(
  setSleepTimer: (minutes: number | null) => void
): void {
  const labels = ['끔', '15분', '30분', '60분'];
  showPlatformActionSheet({
    title: '취침 타이머',
    options: TIMERS.map((m, i) => ({
      label: labels[i],
      onPress: () => setSleepTimer(m),
    })),
  });
}
