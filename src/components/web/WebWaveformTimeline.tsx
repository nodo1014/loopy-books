import React, { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import type {
  SpeaterTimelineViewProps,
  VadSegment,
} from '../../../modules/speater-vad/src';
import { getWebWaveformData } from '../../services/webVadService';

const DEFAULT_VISIBLE_DURATION = 10;
const TRACK_HEIGHT = 48;
const BOX_HEIGHT = 22;
const MAX_BAR_HEIGHT = 22;
const BAR_STEP_PX = 2.5;
const BAR_WIDTH_PX = 1.5;
const SNAP_TOLERANCE_SEC = 0.28;
const FORWARD_SNAP_THRESHOLD = 0.45;
const BACKWARD_SNAP_THRESHOLD = 0.8;
const SLEW_WINDOW_SEC = 0.5;
const MAX_INTERP_ELAPSED_SEC = 0.75;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function binarySearchSegmentIndex(
  segments: VadSegment[],
  time: number
): number {
  if (segments.length === 0) return -1;
  let low = 0;
  let high = segments.length - 1;
  let candidate = -1;

  while (low <= high) {
    const mid = (low + high) >> 1;
    const seg = segments[mid];
    if (time >= seg.start && time < seg.end) {
      return mid;
    }
    if (time < seg.start) {
      if (time >= seg.start - 0.02) {
        candidate = mid;
      }
      high = mid - 1;
    } else {
      if (time < seg.end + 0.02 && candidate < 0) {
        candidate = mid;
      }
      low = mid + 1;
    }
  }
  return candidate;
}

function lowerVisibleSegmentIndex(
  segments: VadSegment[],
  minVisibleSec: number
): number {
  if (segments.length === 0) return 0;
  let low = 0;
  let high = segments.length - 1;
  let startIdx = 0;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (segments[mid].end < minVisibleSec) {
      low = mid + 1;
    } else {
      startIdx = mid;
      high = mid - 1;
    }
  }
  return startIdx;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function WebWaveformTimeline({
  style,
  mediaKey,
  segments,
  currentTime,
  isPlaying,
  playbackRate,
  duration,
  isLight,
  segmentRepeatEnabled,
  abLoopStart,
  abLoopEnd,
  bookmarks,
  visibleDuration = DEFAULT_VISIBLE_DURATION,
  seekSnap,
  onSelectTime,
  onScrubTime,
}: SpeaterTimelineViewProps) {
  const hostRef = useRef<React.ComponentRef<typeof View>>(null);

  const stateRef = useRef({
    mediaKey,
    segments,
    currentTime,
    isPlaying,
    playbackRate,
    duration,
    isLight,
    segmentRepeatEnabled,
    abLoopStart,
    abLoopEnd,
    bookmarks,
    visibleDuration,
    onSelectTime,
    onScrubTime,
  });

  const clockRef = useRef({
    hasLanded: false,
    lastEngineTime: currentTime,
    lastEngineAtMs: 0,
    lastReceivedEngineTime: -1,
    driftCorrection: 0,
    lastSnapSeq: -1,
    seekGraceUntilMs: 0,
    isScrubbing: false,
    scrubTime: currentTime,
  });

  const dirtyRef = useRef(true);
  const peakCacheRef = useRef<{ key: string; peak: number }>({
    key: '',
    peak: 1,
  });

  useEffect(() => {
    const prev = stateRef.current;
    stateRef.current = {
      mediaKey,
      segments,
      currentTime,
      isPlaying,
      playbackRate,
      duration,
      isLight,
      segmentRepeatEnabled,
      abLoopStart,
      abLoopEnd,
      bookmarks,
      visibleDuration,
      onSelectTime,
      onScrubTime,
    };

    const clock = clockRef.current;
    const nowMs = Date.now();
    if (clock.lastEngineAtMs === 0) {
      clock.lastEngineAtMs = nowMs;
      clock.lastEngineTime = currentTime;
    }

    const computeProjected = (atMs: number): number => {
      if (!prev.isPlaying) return clock.lastEngineTime;
      const elapsed = Math.min(
        MAX_INTERP_ELAPSED_SEC,
        Math.max(0, (atMs - clock.lastEngineAtMs) / 1000)
      );
      return (
        clock.lastEngineTime +
        elapsed * (prev.playbackRate + clock.driftCorrection)
      );
    };

    if (prev.isPlaying !== isPlaying) {
      clock.lastEngineTime = computeProjected(nowMs);
      clock.lastEngineAtMs = nowMs;
      clock.driftCorrection = 0;
      dirtyRef.current = true;
    }

    if (Math.abs(currentTime - clock.lastReceivedEngineTime) > 0.0005) {
      clock.lastReceivedEngineTime = currentTime;
      if (nowMs < clock.seekGraceUntilMs) {
        if (Math.abs(currentTime - clock.lastEngineTime) <= 0.2) {
          clock.lastEngineTime = currentTime;
          clock.lastEngineAtMs = nowMs;
          clock.driftCorrection = 0;
          clock.seekGraceUntilMs = 0;
        }
      } else if (!clock.hasLanded || !isPlaying) {
        clock.hasLanded = true;
        clock.lastEngineTime = currentTime;
        clock.lastEngineAtMs = nowMs;
        clock.driftCorrection = 0;
      } else {
        const projected = computeProjected(nowMs);
        const error = currentTime - projected;
        if (
          error > FORWARD_SNAP_THRESHOLD ||
          error < -BACKWARD_SNAP_THRESHOLD
        ) {
          clock.lastEngineTime = currentTime;
          clock.driftCorrection = 0;
        } else {
          clock.lastEngineTime = projected;
          clock.driftCorrection = Math.max(
            -playbackRate * 0.6,
            Math.min(playbackRate * 0.35, error / SLEW_WINDOW_SEC)
          );
        }
        clock.lastEngineAtMs = nowMs;
      }
      dirtyRef.current = true;
    }

    if (
      prev.mediaKey !== mediaKey ||
      prev.segments !== segments ||
      prev.isLight !== isLight ||
      prev.segmentRepeatEnabled !== segmentRepeatEnabled ||
      prev.abLoopStart !== abLoopStart ||
      prev.abLoopEnd !== abLoopEnd ||
      prev.bookmarks !== bookmarks ||
      prev.visibleDuration !== visibleDuration ||
      prev.duration !== duration
    ) {
      dirtyRef.current = true;
    }
  });

  useEffect(() => {
    if (!seekSnap) return;
    const clock = clockRef.current;
    if (seekSnap.seq > clock.lastSnapSeq) {
      clock.lastSnapSeq = seekSnap.seq;
      clock.hasLanded = false;
      clock.lastEngineTime = seekSnap.time;
      clock.lastEngineAtMs = Date.now();
      clock.driftCorrection = 0;
      clock.seekGraceUntilMs = Date.now() + 650;
      dirtyRef.current = true;
    }
  }, [seekSnap]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const hostEl = hostRef.current as unknown as HTMLElement | null;
    if (!hostEl || typeof hostEl.appendChild !== 'function') return;

    const canvas = document.createElement('canvas');
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'pointer';
    hostEl.appendChild(canvas);

    let width = Math.max(1, hostEl.clientWidth || 300);
    let height = Math.max(1, hostEl.clientHeight || TRACK_HEIGHT);
    const syncCanvasSize = () => {
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      width = Math.max(1, hostEl.clientWidth || 300);
      height = Math.max(1, hostEl.clientHeight || TRACK_HEIGHT);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      dirtyRef.current = true;
    };
    syncCanvasSize();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        syncCanvasSize();
      });
      resizeObserver.observe(hostEl);
    }

    const getMaxTimelineDuration = (): number => {
      const st = stateRef.current;
      const lastSegEnd =
        st.segments.length > 0 ? st.segments[st.segments.length - 1].end : 0;
      const wfDur = getWebWaveformData(st.mediaKey)?.duration ?? 0;
      return Math.max(st.duration, lastSegEnd, wfDur, 1);
    };

    const getAnchorTime = (): number => {
      const clock = clockRef.current;
      const st = stateRef.current;
      if (clock.isScrubbing) return clock.scrubTime;
      if (!st.isPlaying) return clock.lastEngineTime;
      if (!clock.hasLanded && Date.now() < clock.seekGraceUntilMs) {
        return clock.lastEngineTime;
      }
      const elapsedSec = Math.min(
        MAX_INTERP_ELAPSED_SEC,
        Math.max(0, (Date.now() - clock.lastEngineAtMs) / 1000)
      );
      return clamp(
        clock.lastEngineTime +
          elapsedSec * (st.playbackRate + clock.driftCorrection),
        0,
        getMaxTimelineDuration()
      );
    };

    const getEffectivePeak = (mediaKeyVal: string, amps: Float32Array): number => {
      const cacheKey = `${mediaKeyVal}:${amps.length}`;
      if (peakCacheRef.current.key === cacheKey) {
        return peakCacheRef.current.peak;
      }
      let maxAmp = 0.04;
      for (let i = 0; i < amps.length; i += 1) {
        if (amps[i] > maxAmp) maxAmp = amps[i];
      }
      peakCacheRef.current = { key: cacheKey, peak: maxAmp };
      return maxAmp;
    };

    const draw = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const st = stateRef.current;
      const visDur = Math.max(2, st.visibleDuration || DEFAULT_VISIBLE_DURATION);
      const anchorTime = getAnchorTime();
      const centerX = width * 0.5;
      const pxPerSec = Math.max(2, width / visDur);
      const halfWindowSec = centerX / pxPerSec;
      const minVisSec = anchorTime - halfWindowSec;
      const maxVisSec = anchorTime + halfWindowSec;
      const baselineY = height - 2;
      const blockTop = Math.max(0, baselineY - MAX_BAR_HEIGHT);
      const activeIdx = binarySearchSegmentIndex(st.segments, anchorTime);
      const activeSeg =
        activeIdx >= 0 ? (st.segments[activeIdx] ?? null) : null;

      // 1. Track background + border (1:1 SpeaterTimelineView)
      ctx.fillStyle = st.isLight ? '#EFEFF4' : '#101012';
      ctx.fillRect(0, 0, width, height);

      // 2. AB loop range tint
      if (st.abLoopEnd > st.abLoopStart && st.abLoopStart >= 0) {
        const aX = centerX + (st.abLoopStart - anchorTime) * pxPerSec;
        const bX = centerX + (st.abLoopEnd - anchorTime) * pxPerSec;
        const rangeW = Math.max(2, bX - aX);
        ctx.fillStyle = 'rgba(255, 59, 48, 0.12)';
        ctx.fillRect(aX, 0, rangeW, height);
        if (anchorTime >= st.abLoopStart && anchorTime <= st.abLoopEnd) {
          const progW = clamp((anchorTime - st.abLoopStart) * pxPerSec, 0, rangeW);
          ctx.fillStyle = 'rgba(255, 59, 48, 0.16)';
          ctx.fillRect(aX, 0, progW, height);
        }
      }

      // 3. Top segment duration boxes ("%.1fs", y = 2..24)
      const startSegIdx = lowerVisibleSegmentIndex(st.segments, minVisSec);
      const activeBoxBg = st.isLight ? '#D9E8FC' : '#3A3A3C';
      const inactiveBoxBg = st.isLight ? '#FFFFFF' : '#2C2C2E';
      const activeBoxProgress = st.isLight
        ? 'rgba(20, 115, 242, 0.28)'
        : 'rgba(56, 189, 248, 0.38)';
      const boxBorderColor = st.isLight
        ? 'rgba(0, 0, 0, 0.08)'
        : 'rgba(255, 255, 255, 0.12)';
      const blockMargin = 1.5;

      for (let i = startSegIdx; i < st.segments.length; i += 1) {
        const seg = st.segments[i];
        if (seg.start > maxVisSec) break;
        const segDur = Math.max(0, seg.end - seg.start);
        const rawW = segDur * pxPerSec;
        const boxW = Math.max(4, rawW - blockMargin);
        const boxX =
          centerX + (seg.start - anchorTime) * pxPerSec + blockMargin * 0.5;
        if (boxX + boxW < -4 || boxX > width + 4) continue;

        const isActiveBox = i === activeIdx;
        drawRoundedRectPath(ctx, boxX, 2, boxW, BOX_HEIGHT, 4);
        ctx.fillStyle = isActiveBox ? activeBoxBg : inactiveBoxBg;
        ctx.fill();

        if (isActiveBox && segDur > 0) {
          const fillRatio = clamp((anchorTime - seg.start) / segDur, 0, 1);
          if (fillRatio > 0) {
            ctx.save();
            ctx.clip();
            ctx.fillStyle = activeBoxProgress;
            ctx.fillRect(boxX, 2, boxW * fillRatio, BOX_HEIGHT);
            ctx.restore();
          }
        }

        ctx.strokeStyle = boxBorderColor;
        ctx.lineWidth = 0.8;
        drawRoundedRectPath(ctx, boxX, 2, boxW, BOX_HEIGHT, 4);
        ctx.stroke();

        if (boxW >= 14) {
          const label = `${segDur.toFixed(1)}s`;
          ctx.save();
          ctx.beginPath();
          ctx.rect(boxX + 4, 2, Math.max(0, boxW - 8), BOX_HEIGHT);
          ctx.clip();
          ctx.fillStyle = isActiveBox
            ? st.isLight
              ? '#171A1F'
              : '#FFFFFF'
            : st.isLight
              ? '#6B7280'
              : 'rgba(255, 255, 255, 0.65)';
          ctx.font = `${isActiveBox ? '600' : '500'} 10px system-ui, -apple-system, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, boxX + boxW * 0.5, 2 + BOX_HEIGHT * 0.5);
          ctx.restore();
        }
      }

      // 4. Bottom waveform block backgrounds & dividers (y = 24..46)
      const inactiveSegBg = st.isLight ? '#FFFFFF' : '#222226';
      const dividerColor = st.isLight
        ? 'rgba(0, 0, 0, 0.08)'
        : 'rgba(255, 255, 255, 0.25)';

      for (let i = startSegIdx; i < st.segments.length; i += 1) {
        const seg = st.segments[i];
        if (seg.start > maxVisSec + 4) break;
        const sx = centerX + (seg.start - anchorTime) * pxPerSec;
        const ex = centerX + (seg.end - anchorTime) * pxPerSec;
        if (ex < -4 || sx > width + 4) continue;
        const segW = Math.max(2, ex - sx);
        const isActive = i === activeIdx;

        if (isActive) {
          ctx.fillStyle = st.isLight
            ? 'rgba(20, 115, 242, 0.12)'
            : st.segmentRepeatEnabled
              ? '#28282C'
              : 'rgba(255, 255, 255, 0.08)';
          ctx.fillRect(sx, blockTop, segW, MAX_BAR_HEIGHT);

          if (centerX > sx) {
            const playedW = Math.max(0, Math.min(ex, centerX) - sx);
            if (playedW > 0) {
              ctx.fillStyle = st.isLight
                ? 'rgba(20, 115, 242, 0.10)'
                : st.segmentRepeatEnabled
                  ? 'rgba(56, 189, 248, 0.24)'
                  : 'rgba(255, 255, 255, 0.14)';
              ctx.fillRect(sx, blockTop, playedW, MAX_BAR_HEIGHT);
            }
          }

          if (st.isLight) {
            ctx.strokeStyle = 'rgba(20, 115, 242, 0.50)';
            ctx.lineWidth = 0.8;
            ctx.strokeRect(sx, blockTop, segW, MAX_BAR_HEIGHT);
          }
        } else {
          ctx.fillStyle = inactiveSegBg;
          ctx.fillRect(sx, blockTop, segW, MAX_BAR_HEIGHT);
          if (st.isLight) {
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.08)';
            ctx.lineWidth = 0.6;
            ctx.strokeRect(sx, blockTop, segW, MAX_BAR_HEIGHT);
          }
        }

        ctx.fillStyle = dividerColor;
        ctx.fillRect(ex - 0.75, blockTop, 0.75, MAX_BAR_HEIGHT);
      }

      // 5. Baseline
      ctx.fillStyle = st.isLight
        ? 'rgba(0, 0, 0, 0.12)'
        : 'rgba(255, 255, 255, 0.20)';
      ctx.fillRect(0, baselineY - 0.4, width, 0.8);

      // 6. Time-anchored waveform bars inside bottom 22px (active segment ONLY highlighted)
      const waveform = getWebWaveformData(st.mediaKey);
      if (waveform && waveform.amplitudes.length > 0 && waveform.duration > 0) {
        const fps = waveform.framesPerSecond;
        const totalFrames = waveform.amplitudes.length;
        const effectivePeak = getEffectivePeak(st.mediaKey, waveform.amplitudes);
        const framesPerBucket = Math.max(
          1,
          Math.round((BAR_STEP_PX / pxPerSec) * fps)
        );
        const bucketDurSec = framesPerBucket / fps;
        const firstBucket = Math.max(0, Math.floor(minVisSec / bucketDurSec));
        const lastBucket = Math.min(
          Math.floor(totalFrames / framesPerBucket),
          Math.ceil(maxVisSec / bucketDurSec)
        );

        const inactiveBarColor = st.isLight
          ? 'rgba(0, 0, 0, 0.38)'
          : 'rgba(255, 255, 255, 0.52)';
        const activePlayedColor = st.isLight
          ? 'rgba(20, 115, 242, 1)'
          : '#38BDF8';
        const activeUnplayedColor = st.isLight
          ? 'rgba(0, 0, 0, 0.75)'
          : 'rgba(255, 255, 255, 0.35)';

        for (let b = firstBucket; b <= lastBucket; b += 1) {
          const bucketStartSec = b * bucketDurSec;
          if (bucketStartSec > waveform.duration) break;
          const bx = centerX + (bucketStartSec - anchorTime) * pxPerSec;
          if (bx + BAR_WIDTH_PX < 0 || bx > width) continue;

          const fStart = b * framesPerBucket;
          const fEnd = Math.min(totalFrames, fStart + framesPerBucket);
          let peakAmp = 0;
          for (let f = fStart; f < fEnd; f += 1) {
            const val = waveform.amplitudes[f] ?? 0;
            if (val > peakAmp) peakAmp = val;
          }

          const normAmp = Math.min(1, Math.max(0, peakAmp) / effectivePeak);
          if (normAmp <= 0.015) continue;
          const displayAmp = Math.pow(normAmp, 0.82);
          const barH = Math.max(1.5, displayAmp * (MAX_BAR_HEIGHT - 1));

          const bucketMidSec = bucketStartSec + bucketDurSec * 0.5;
          const inActiveSegment =
            activeSeg !== null &&
            bucketMidSec >= activeSeg.start &&
            bucketMidSec < activeSeg.end;

          if (inActiveSegment) {
            ctx.fillStyle =
              bucketMidSec <= anchorTime
                ? activePlayedColor
                : activeUnplayedColor;
          } else {
            ctx.fillStyle = inactiveBarColor;
          }
          ctx.fillRect(bx, baselineY - barH, BAR_WIDTH_PX, barH);
        }
      }

      // 7. Top/bottom rulers & ticks
      ctx.fillStyle = st.isLight
        ? 'rgba(0, 0, 0, 0.10)'
        : 'rgba(255, 255, 255, 0.12)';
      ctx.fillRect(0, 0, width, 0.6);
      ctx.fillRect(0, height - 0.6, width, 0.6);

      const tickSpacing = visDur <= 12 ? 1 : visDur <= 28 ? 2 : 5;
      const majorSpacing = visDur <= 12 ? 5 : 10;
      const firstTick = Math.ceil(Math.max(0, minVisSec) / tickSpacing) * tickSpacing;
      ctx.fillStyle = st.isLight
        ? 'rgba(0, 0, 0, 0.25)'
        : 'rgba(255, 255, 255, 0.25)';
      for (let t = firstTick; t <= maxVisSec; t += tickSpacing) {
        const tickX = centerX + (t - anchorTime) * pxPerSec;
        if (tickX < 0 || tickX > width) continue;
        const isMajor = Math.abs(t % majorSpacing) < 0.01;
        const tickH = isMajor ? 5 : 3;
        ctx.fillRect(tickX - 0.35, 0, 0.7, tickH);
        ctx.fillRect(tickX - 0.35, height - tickH, 0.7, tickH);
      }

      // 8. AB markers & bookmarks
      const markRed = '#FF3B30';
      const drawPin = (pinTime: number) => {
        if (pinTime < minVisSec - 2 || pinTime > maxVisSec + 2) return;
        const mx = centerX + (pinTime - anchorTime) * pxPerSec;
        ctx.fillStyle = markRed;
        ctx.fillRect(mx - 0.75, 5.5, 1.5, Math.max(0, height - 5.5));
        ctx.beginPath();
        ctx.moveTo(mx - 3.5, 0);
        ctx.lineTo(mx + 3.5, 0);
        ctx.lineTo(mx, 5.5);
        ctx.closePath();
        ctx.fill();
      };
      if (st.abLoopEnd > st.abLoopStart && st.abLoopStart >= 0) {
        drawPin(st.abLoopStart);
        drawPin(st.abLoopEnd);
      }
      for (const bm of st.bookmarks) {
        drawPin(bm);
      }

      // 9. Central fixed playhead (halo + core)
      ctx.fillStyle = st.isLight
        ? 'rgba(20, 115, 242, 0.22)'
        : clockRef.current.isScrubbing
          ? 'rgba(0, 122, 255, 0.35)'
          : 'rgba(255, 255, 255, 0.35)';
      ctx.fillRect(centerX - 2, 0, 4, height);

      ctx.fillStyle = st.isLight
        ? 'rgba(20, 115, 242, 1)'
        : clockRef.current.isScrubbing
          ? '#38BDF8'
          : '#FFFFFF';
      ctx.fillRect(centerX - 1, 0, 2, height);
    };

    // Pointer interaction (tap segment -> seg.start, drag -> scrub with boundary snap)
    let pointerDown = false;
    let startClientX = 0;
    let startAnchorTime = 0;
    let dragged = false;
    let lastScrubEmitAt = 0;

    const onPointerDown = (e: PointerEvent) => {
      pointerDown = true;
      dragged = false;
      startClientX = e.clientX;
      startAnchorTime = getAnchorTime();
      clockRef.current.scrubTime = startAnchorTime;
      dirtyRef.current = true;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore pointer capture issues
      }
    };

    const computeScrubCandidate = (dx: number): number => {
      const st = stateRef.current;
      const visDur = Math.max(2, st.visibleDuration || DEFAULT_VISIBLE_DURATION);
      const pxPerSec = Math.max(2, width / visDur);
      const maxDur = getMaxTimelineDuration();
      let candidate = clamp(startAnchorTime - dx / pxPerSec, 0, maxDur);
      for (const seg of st.segments) {
        if (Math.abs(seg.start - candidate) <= SNAP_TOLERANCE_SEC * 0.45) {
          candidate = seg.start;
          break;
        }
      }
      return candidate;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!pointerDown) return;
      const dx = e.clientX - startClientX;
      if (!dragged && Math.abs(dx) > 4) {
        dragged = true;
        clockRef.current.isScrubbing = true;
      }
      if (!dragged) return;

      const candidate = computeScrubCandidate(dx);
      clockRef.current.scrubTime = candidate;
      dirtyRef.current = true;

      const now = Date.now();
      if (now - lastScrubEmitAt >= 120) {
        lastScrubEmitAt = now;
        stateRef.current.onScrubTime?.({
          nativeEvent: { time: candidate, phase: 'changed' },
        });
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!pointerDown) return;
      pointerDown = false;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      const st = stateRef.current;
      const visDur = Math.max(2, st.visibleDuration || DEFAULT_VISIBLE_DURATION);
      const pxPerSec = Math.max(2, width / visDur);
      const maxDur = getMaxTimelineDuration();

      if (dragged) {
        const finalTime = computeScrubCandidate(e.clientX - startClientX);
        clockRef.current.isScrubbing = false;
        clockRef.current.hasLanded = false;
        clockRef.current.lastEngineTime = finalTime;
        clockRef.current.lastEngineAtMs = Date.now();
        clockRef.current.driftCorrection = 0;
        clockRef.current.seekGraceUntilMs = Date.now() + 650;
        dirtyRef.current = true;
        st.onScrubTime?.({
          nativeEvent: { time: finalTime, phase: 'ended' },
        });
        return;
      }

      const rect = canvas.getBoundingClientRect();
      const offsetX = e.clientX - rect.left;
      const tappedTime = clamp(
        startAnchorTime + (offsetX - width * 0.5) / pxPerSec,
        0,
        maxDur
      );
      const matchIdx = binarySearchSegmentIndex(st.segments, tappedTime);
      const targetTime =
        matchIdx >= 0 ? st.segments[matchIdx].start : tappedTime;

      clockRef.current.hasLanded = false;
      clockRef.current.lastEngineTime = targetTime;
      clockRef.current.lastEngineAtMs = Date.now();
      clockRef.current.driftCorrection = 0;
      clockRef.current.seekGraceUntilMs = Date.now() + 650;
      dirtyRef.current = true;
      st.onSelectTime?.({
        nativeEvent: { time: targetTime, segmentIndex: matchIdx },
      });
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);

    let rafId = 0;
    const renderLoop = () => {
      const shouldAnimate =
        stateRef.current.isPlaying || clockRef.current.isScrubbing;
      if (shouldAnimate || dirtyRef.current) {
        dirtyRef.current = false;
        draw();
      }
      rafId = window.requestAnimationFrame(renderLoop);
    };
    rafId = window.requestAnimationFrame(renderLoop);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      if (canvas.parentElement === hostEl) {
        hostEl.removeChild(canvas);
      }
    };
  }, []);

  return <View ref={hostRef} style={[styles.root, style]} />;
}

const styles = StyleSheet.create({
  root: {
    width: '100%',
    height: TRACK_HEIGHT,
    overflow: 'hidden',
  },
});
