import type { TranscriptCue } from '../types/podcast';
import type {
  SoundDetectionSensitivity,
  VadSegment,
} from '../../modules/speater-vad/src';

export type { SoundDetectionSensitivity, VadSegment };

export type RepeatPauseMode = '0' | 'auto';
export type WaveformWindowOption = 'auto' | 10 | 20 | 40;

export const DEFAULT_VAD_SENSITIVITY: SoundDetectionSensitivity = 'normal';
export const DEFAULT_VAD_TARGET_INTERVAL = 3;
export const DEFAULT_VAD_REPEAT_PAUSE: RepeatPauseMode = '0';
export const DEFAULT_VAD_WAVEFORM_WINDOW: WaveformWindowOption = 'auto';

export const SENSITIVITY_OPTIONS: Array<{
  value: SoundDetectionSensitivity;
  label: string;
  description: string;
}> = [
  { value: 'noisy', label: '시끄러움 (-32dB)', description: '음악·효과음·배경 소음이 섞인 방송' },
  { value: 'normal', label: '표준 (-38dB)', description: '일반 어학 교재 · 회화 MP3 (권장)' },
  { value: 'quiet', label: '조용함 (-44dB)', description: '작은 숨소리까지 세밀히 포착' },
];

export const TARGET_INTERVAL_OPTIONS: Array<{
  value: number;
  label: string;
  shortLabel: string;
}> = [
  { value: 3, label: '표준 (약 3초)', shortLabel: '3초' },
  { value: 4, label: '여유 (약 4초)', shortLabel: '4초' },
  { value: 5, label: '길게 (약 5초)', shortLabel: '5초' },
];

export const REPEAT_PAUSE_OPTIONS: Array<{
  value: RepeatPauseMode;
  label: string;
  shortLabel: string;
}> = [
  { value: '0', label: '0 (바로 반복)', shortLabel: '0' },
  { value: 'auto', label: '자동 (구간 길이 + 1초)', shortLabel: '자동' },
];

export const WAVEFORM_WINDOW_OPTIONS: Array<{
  value: WaveformWindowOption;
  label: string;
  shortLabel: string;
}> = [
  { value: 'auto', label: '자동 (기기/방향 맞춤)', shortLabel: '자동' },
  { value: 10, label: '10초 (10s)', shortLabel: '10s' },
  { value: 20, label: '20초 (20s)', shortLabel: '20s' },
  { value: 40, label: '40초 (40s)', shortLabel: '40s' },
];

export function getSensitivityLabel(value: SoundDetectionSensitivity): string {
  return SENSITIVITY_OPTIONS.find((o) => o.value === value)?.label ?? '표준 (-38dB)';
}

export function getTargetIntervalLabel(seconds: number): string {
  return TARGET_INTERVAL_OPTIONS.find((o) => o.value === seconds)?.label ?? '표준 (약 3초)';
}

export function getRepeatPauseLabel(mode: RepeatPauseMode): string {
  return REPEAT_PAUSE_OPTIONS.find((o) => o.value === mode)?.label ?? '0 (바로 반복)';
}

export function getWaveformWindowLabel(option: WaveformWindowOption): string {
  return WAVEFORM_WINDOW_OPTIONS.find((o) => o.value === option)?.label ?? '자동 (기기/방향 맞춤)';
}

export function resolveWaveformWindowDuration(
  option: WaveformWindowOption,
  width: number,
  height: number
): number {
  if (typeof option === 'number') {
    return option;
  }
  const isLandscape = width > height;
  const isTablet = Math.min(width, height) >= 600;

  if (isTablet) {
    return isLandscape ? 30 : 20;
  }
  return isLandscape ? 20 : 10;
}

export function getAutoWaveformDurationInfo(width: number, height: number): {
  duration: number;
  description: string;
} {
  const isLandscape = width > height;
  const isTablet = Math.min(width, height) >= 600;

  if (isTablet) {
    return isLandscape
      ? { duration: 30, description: '태블릿 가로 · 30s' }
      : { duration: 20, description: '태블릿 세로 · 20s' };
  }
  return isLandscape
    ? { duration: 20, description: '스마트폰 가로 · 20s' }
    : { duration: 10, description: '스마트폰 세로 · 10s' };
}

/**
 * Stable waveform cache key.
 *
 * The raw audio URL carries CDN signatures / tracking query strings that change
 * between sessions. Including them re-analysed the same episode and produced
 * duplicate cache entries, so only the URL *path* is used.
 *
 * The `v2|` prefix invalidates keys produced by the previous format.
 */
export function getVadMediaKey(episode: { id: string; audioUrl?: string }): string {
  const raw = episode.audioUrl ?? '';
  const path = raw.split('#')[0].split('?')[0];
  return `v2|${episode.id}|${path}`;
}

export function timedCuesToVadSegments(
  cues: TranscriptCue[],
  fallbackDurationSec: number
): VadSegment[] {
  const timed = cues.filter((c) => c.startSec >= 0);
  if (timed.length === 0) return [];

  const result: VadSegment[] = [];
  for (let i = 0; i < timed.length; i += 1) {
    const cur = timed[i];
    const next = timed[i + 1];
    const start = Math.max(0, cur.startSec);
    let end = cur.endSec > start ? cur.endSec : next ? Math.max(start + 0.3, next.startSec) : start + 4.0;
    if (fallbackDurationSec > 0) {
      end = Math.min(fallbackDurationSec, end);
    }
    if (end - start >= 0.15) {
      result.push({
        id: `cue_${i}_${Math.round(start * 1000)}`,
        start,
        end,
      });
    }
  }
  return result;
}
