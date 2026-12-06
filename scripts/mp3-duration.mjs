import { Buffer } from 'node:buffer';
import { constants as zlibConstants, createInflateRaw } from 'node:zlib';

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const ZIP_FRAGMENT_PREFIX = '#zip=';
const ZIP_LOCAL_HEADER_SIG = 0x04034b50;
const MAX_REASONABLE_DURATION_SECONDS = 43200; // 12 hours
const MAX_DEFLATE_ENTRY_BYTES = 12_000_000;
const INITIAL_PROBE_BYTES = 16384;
const INITIAL_DEFLATE_PROBE_BYTES = 32768;
const ZIP_HEADER_PADDING_BYTES = 4096;
const MAX_FOLLOWUP_ID3_OFFSET = 10_000_000;

// versionBits: 3 = MPEG 1, 2 = MPEG 2, 0 = MPEG 2.5 (1 = reserved)
const SAMPLE_RATES_BY_VERSION = {
  3: [44100, 48000, 32000],
  2: [22050, 24000, 16000],
  0: [11025, 12000, 8000],
};

// layerBits: 3 = Layer I, 2 = Layer II, 1 = Layer III (0 = reserved)
const SAMPLES_PER_FRAME = {
  3: { 3: 384, 2: 1152, 1: 1152 },
  2: { 3: 384, 2: 1152, 1: 576 },
  0: { 3: 384, 2: 1152, 1: 576 },
};

const BITRATES_MPEG1 = {
  3: [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448, 0],
  2: [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384, 0],
  1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0],
};

const BITRATES_MPEG2 = {
  3: [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256, 0],
  2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0],
  1: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0],
};

/**
 * Normalizes supported byte-buffer inputs into a Node Buffer without copying when possible.
 * @param {Uint8Array|Buffer|null|undefined} chunkBytes
 * @returns {Buffer|null}
 */
function toBuffer(chunkBytes) {
  if (!chunkBytes) return null;
  if (Buffer.isBuffer(chunkBytes)) return chunkBytes;
  if (chunkBytes instanceof Uint8Array) {
    return Buffer.from(chunkBytes.buffer, chunkBytes.byteOffset, chunkBytes.byteLength);
  }
  return null;
}

/**
 * Returns the byte offset immediately after an optional ID3v2 tag, or 0 if none is present.
 * @param {Buffer} buf
 * @returns {number}
 */
function getId3v2TagEndOffset(buf) {
  if (buf.length < 10) return 0;
  if (buf[0] !== 0x49 || buf[1] !== 0x44 || buf[2] !== 0x33) return 0; // "ID3"
  const tagSize =
    ((buf[6] & 0x7f) << 21) |
    ((buf[7] & 0x7f) << 14) |
    ((buf[8] & 0x7f) << 7) |
    (buf[9] & 0x7f);
  return 10 + tagSize;
}

/**
 * Guards against non-MP3 audio containers (WAV, MP4/M4A, Ogg, FLAC) that could share byte patterns.
 * @param {Buffer} buf
 * @returns {boolean}
 */
function isUnsupportedContainerHeader(buf) {
  if (buf.length < 12) return false;
  const head4 = buf.toString('ascii', 0, 4);
  if (head4 === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE') return true;
  if (head4 === 'OggS' || head4 === 'fLaC') return true;
  if (buf.toString('ascii', 4, 8) === 'ftyp') return true;
  return false;
}

/**
 * Parses a 4-byte MPEG audio frame header at `pos`, returning null if invalid.
 * @param {Buffer} buf
 * @param {number} pos
 */
function parseMpegFrameHeader(buf, pos) {
  if (pos + 4 > buf.length) return null;
  if (buf[pos] !== 0xff || (buf[pos + 1] & 0xe0) !== 0xe0) return null;

  const b1 = buf[pos + 1];
  const b2 = buf[pos + 2];
  const b3 = buf[pos + 3];

  const versionBits = (b1 >> 3) & 0x03;
  const layerBits = (b1 >> 1) & 0x03;
  const bitrateIdx = (b2 >> 4) & 0x0f;
  const sampleRateIdx = (b2 >> 2) & 0x03;
  const paddingBit = (b2 >> 1) & 0x01;
  const channelMode = (b3 >> 6) & 0x03;

  if (versionBits === 1 || layerBits === 0) return null;
  if (bitrateIdx < 1 || bitrateIdx > 14 || sampleRateIdx > 2) return null;

  const sampleRate = SAMPLE_RATES_BY_VERSION[versionBits]?.[sampleRateIdx] || 0;
  const samplesPerFrame = SAMPLES_PER_FRAME[versionBits]?.[layerBits] || 0;
  const bitrateTable = versionBits === 3 ? BITRATES_MPEG1 : BITRATES_MPEG2;
  const bitrateKbps = bitrateTable[layerBits]?.[bitrateIdx] || 0;

  if (!sampleRate || !samplesPerFrame || !bitrateKbps) return null;

  const frameSize =
    layerBits === 3
      ? (Math.floor((12 * bitrateKbps * 1000) / sampleRate) + paddingBit) * 4
      : Math.floor(((samplesPerFrame / 8) * bitrateKbps * 1000) / sampleRate) + paddingBit;

  return {
    versionBits,
    channelMode,
    sampleRate,
    samplesPerFrame,
    bitrateKbps,
    frameSize,
  };
}

/**
 * Reads total frame count from a Xing, Info, or VBRI VBR header inside the first frame if present.
 * @param {Buffer} buf
 * @param {number} frameStart
 * @param {{ versionBits: number, channelMode: number }} frameHeader
 * @returns {number}
 */
function readVbrTotalFrames(buf, frameStart, frameHeader) {
  const isMono = frameHeader.channelMode === 3;
  const sideInfoBytes =
    frameHeader.versionBits === 3 ? (isMono ? 17 : 32) : isMono ? 9 : 17;

  const xingOffset = frameStart + 4 + sideInfoBytes;
  if (xingOffset + 12 <= buf.length) {
    const tag = buf.toString('ascii', xingOffset, xingOffset + 4);
    if (tag === 'Xing' || tag === 'Info') {
      const flags = buf.readUInt32BE(xingOffset + 4);
      if ((flags & 0x01) !== 0) {
        const totalFrames = buf.readUInt32BE(xingOffset + 8);
        if (totalFrames > 0) return totalFrames;
      }
    }
  }

  const vbriOffset = frameStart + 4 + 32;
  if (vbriOffset + 18 <= buf.length && buf.toString('ascii', vbriOffset, vbriOffset + 4) === 'VBRI') {
    const totalFrames = buf.readUInt32BE(vbriOffset + 14);
    if (totalFrames > 0) return totalFrames;
  }

  return 0;
}

/**
 * Parses MP3 duration in integer seconds from an initial audio byte chunk and optional total file size.
 * Supports ID3v2 header skipping, Xing/Info/VBRI VBR frame headers, and CBR bitrate calculation.
 * Returns 0 if headers are invalid or the computed duration is outside (0, 43200].
 *
 * @param {Uint8Array|Buffer} chunkBytes
 * @param {number} [totalFileBytes=0]
 * @returns {number}
 */
export function parseMp3DurationFromChunk(chunkBytes, totalFileBytes = 0) {
  const buf = toBuffer(chunkBytes);
  if (!buf || buf.length < 4) return 0;
  if (isUnsupportedContainerHeader(buf)) return 0;

  const id3EndOffset = getId3v2TagEndOffset(buf);
  if (id3EndOffset > buf.length - 4) return 0;

  for (let pos = id3EndOffset; pos <= buf.length - 4; pos += 1) {
    const frameHeader = parseMpegFrameHeader(buf, pos);
    if (!frameHeader) continue;

    const vbrFrames = readVbrTotalFrames(buf, pos, frameHeader);
    if (vbrFrames > 0) {
      const vbrSeconds = Math.round(
        (vbrFrames * frameHeader.samplesPerFrame) / frameHeader.sampleRate
      );
      return vbrSeconds > 0 && vbrSeconds <= MAX_REASONABLE_DURATION_SECONDS ? vbrSeconds : 0;
    }

    const totalBytes = Number.isFinite(totalFileBytes) && totalFileBytes > 0 ? totalFileBytes : 0;
    if (totalBytes > pos) {
      // If buffer covers at least one full frame, verify a valid consecutive MPEG frame to reject false syncs
      const nextPos = pos + frameHeader.frameSize;
      if (nextPos + 4 <= buf.length && !parseMpegFrameHeader(buf, nextPos)) {
        continue;
      }
      const audioBytes = totalBytes - pos;
      const cbrSeconds = Math.round((audioBytes * 8) / (frameHeader.bitrateKbps * 1000));
      return cbrSeconds > 0 && cbrSeconds <= MAX_REASONABLE_DURATION_SECONDS ? cbrSeconds : 0;
    }

    return 0;
  }

  return 0;
}

/**
 * Parses a `#zip=offset:...,csize:...,usize:...,method:...` URI into its range components.
 * @param {string} uri
 * @returns {{ zipUrl: string, offset: number, csize: number, usize: number, method: number } | null}
 */
function parseZipRangeTrackUri(uri) {
  if (!uri || typeof uri !== 'string') return null;
  const hashIdx = uri.indexOf(ZIP_FRAGMENT_PREFIX);
  if (hashIdx < 0) return null;

  const zipUrl = uri.slice(0, hashIdx).trim();
  if (!/^https?:\/\//i.test(zipUrl)) return null;

  const rawSpec = uri.slice(hashIdx + ZIP_FRAGMENT_PREFIX.length);
  const fields = {};
  for (const part of rawSpec.split(',')) {
    const [k, v] = part.split(':');
    if (k && v !== undefined) {
      const n = Number(v);
      if (Number.isFinite(n)) fields[k.trim()] = n;
    }
  }

  if (
    typeof fields.offset !== 'number' ||
    typeof fields.csize !== 'number' ||
    fields.offset < 0 ||
    fields.csize <= 0
  ) {
    return null;
  }

  return {
    zipUrl,
    offset: Math.floor(fields.offset),
    csize: Math.floor(fields.csize),
    usize:
      typeof fields.usize === 'number' && fields.usize > 0
        ? Math.floor(fields.usize)
        : Math.floor(fields.csize),
    method: typeof fields.method === 'number' ? Math.floor(fields.method) : 8,
  };
}

/**
 * Reads up to `maxBytes` from a Web ReadableStream response body, cancelling the remainder cleanly.
 * @param {Response} res
 * @param {number} maxBytes
 * @returns {Promise<Buffer>}
 */
async function readCappedResponseBuffer(res, maxBytes) {
  if (!res.body || typeof res.body.getReader !== 'function') {
    const full = Buffer.from(await res.arrayBuffer());
    return full.length > maxBytes ? full.subarray(0, maxBytes) : full;
  }

  const reader = res.body.getReader();
  const chunks = [];
  let collected = 0;

  try {
    while (collected < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const chunk = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
      const remaining = maxBytes - collected;
      if (chunk.length > remaining) {
        chunks.push(chunk.subarray(0, remaining));
        collected += remaining;
        break;
      }
      chunks.push(chunk);
      collected += chunk.length;
    }
  } finally {
    try {
      await reader.cancel();
    } catch {}
  }

  return Buffer.concat(chunks, collected);
}

/**
 * Executes a bounded HTTP Range GET request with timeout and automatic stream cleanup.
 * @param {string} url
 * @param {{ start: number, end: number, referer: string, timeoutMs: number, maxBytesFor200?: number }} options
 * @returns {Promise<{ ok: boolean, status: number, buffer: Buffer|null, totalBytes: number }>}
 */
async function fetchRangeChunk(
  url,
  { start, end, referer, timeoutMs, maxBytesFor200 = INITIAL_PROBE_BYTES }
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Range: `bytes=${start}-${end}`,
        Referer: referer,
        'User-Agent': DEFAULT_USER_AGENT,
      },
    });

    if (res.status === 206) {
      const contentRange = res.headers.get('content-range') || '';
      const crMatch = contentRange.match(/\/(\d+)\s*$/);
      const totalBytes = crMatch ? Number(crMatch[1]) : 0;
      const buffer = Buffer.from(await res.arrayBuffer());
      return { ok: true, status: 206, buffer, totalBytes };
    }

    if (res.status === 200) {
      const contentLength = Number(res.headers.get('content-length') || 0);
      const totalBytes = Number.isFinite(contentLength) && contentLength > 0 ? contentLength : 0;
      const buffer = await readCappedResponseBuffer(res, maxBytesFor200);
      return { ok: true, status: 200, buffer, totalBytes };
    }

    try {
      await res.body?.cancel();
    } catch {}
    return { ok: false, status: res.status, buffer: null, totalBytes: 0 };
  } catch {
    return { ok: false, status: 0, buffer: null, totalBytes: 0 };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Feeds a compressed deflate chunk into an active InflateRaw stream and flushes available output.
 * Safely handles truncated prefixes and completed deflate streams without throwing on EOF.
 * @param {import('node:zlib').InflateRaw} inflate
 * @param {Buffer} chunk
 * @param {number} maxOutputBytes
 * @returns {Promise<Buffer>}
 */
function inflatePartialRawChunk(inflate, chunk, maxOutputBytes) {
  return new Promise((resolve) => {
    const out = [];
    let total = 0;
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      inflate.off('data', onData);
      inflate.off('error', finish);
      inflate.off('end', finish);
      resolve(Buffer.concat(out, total));
    };

    const onData = (data) => {
      if (total >= maxOutputBytes) return;
      const remaining = maxOutputBytes - total;
      const take = data.length > remaining ? data.subarray(0, remaining) : data;
      out.push(take);
      total += take.length;
    };

    inflate.on('data', onData);
    inflate.on('error', finish);
    inflate.on('end', finish);
    inflate.write(chunk);
    try {
      inflate.flush(zlibConstants.Z_SYNC_FLUSH, finish);
    } catch {
      finish();
    }
  });
}

/**
 * Probes MP3 duration from a `#zip=offset:...,csize:...,usize:...,method:...` remote entry.
 * Uses partial HTTP Range + streaming inflate for DEFLATE entries to avoid downloading full MP3s.
 * @param {{ zipUrl: string, offset: number, csize: number, usize: number, method: number }} spec
 * @param {number} timeoutMs
 * @returns {Promise<number>}
 */
async function probeZipRangeMp3Duration(spec, timeoutMs) {
  const referer = `${new URL(spec.zipUrl).origin}/`;

  if (spec.method !== 0 && spec.method !== 8) {
    return 0;
  }
  if (spec.method === 8 && spec.csize > MAX_DEFLATE_ENTRY_BYTES) {
    return 0;
  }

  const initialProbeCap = spec.method === 0 ? INITIAL_PROBE_BYTES : INITIAL_DEFLATE_PROBE_BYTES;
  const payloadFetchBytes = Math.min(spec.csize, initialProbeCap);
  const end = spec.offset + ZIP_HEADER_PADDING_BYTES + payloadFetchBytes - 1;
  const res = await fetchRangeChunk(spec.zipUrl, {
    start: spec.offset,
    end,
    referer,
    timeoutMs,
    maxBytesFor200: ZIP_HEADER_PADDING_BYTES + payloadFetchBytes,
  });

  if (!res.ok || !res.buffer || (spec.offset > 0 && res.status !== 206)) {
    return 0;
  }
  if (res.buffer.length < 30 || res.buffer.readUInt32LE(0) !== ZIP_LOCAL_HEADER_SIG) {
    return 0;
  }

  const fnLen = res.buffer.readUInt16LE(26);
  const exLen = res.buffer.readUInt16LE(28);
  const dataStart = 30 + fnLen + exLen;
  if (dataStart >= res.buffer.length) return 0;

  const totalUncompressedBytes = spec.usize || spec.csize;

  if (spec.method === 0) {
    const chunk = res.buffer.subarray(dataStart, Math.min(res.buffer.length, dataStart + spec.csize));
    const directDuration = parseMp3DurationFromChunk(chunk, totalUncompressedBytes);
    if (directDuration > 0) return directDuration;

    const id3EndOffset = getId3v2TagEndOffset(chunk);
    if (
      id3EndOffset > chunk.length - 4 &&
      id3EndOffset < MAX_FOLLOWUP_ID3_OFFSET &&
      id3EndOffset < spec.csize &&
      res.status === 206
    ) {
      const followStart = spec.offset + dataStart + id3EndOffset;
      const followLen = Math.min(INITIAL_PROBE_BYTES, spec.csize - id3EndOffset);
      const followRes = await fetchRangeChunk(spec.zipUrl, {
        start: followStart,
        end: followStart + followLen - 1,
        referer,
        timeoutMs,
        maxBytesFor200: followLen,
      });
      if (followRes.ok && followRes.status === 206 && followRes.buffer && followRes.buffer.length >= 4) {
        const remainingBytes = totalUncompressedBytes > id3EndOffset ? totalUncompressedBytes - id3EndOffset : 0;
        return parseMp3DurationFromChunk(followRes.buffer, remainingBytes);
      }
    }
    return 0;
  }

  const comp1 = res.buffer.subarray(dataStart, Math.min(res.buffer.length, dataStart + spec.csize));
  if (comp1.length === 0) return 0;

  const inflate = createInflateRaw();
  try {
    const inflated1 = await inflatePartialRawChunk(inflate, comp1, MAX_DEFLATE_ENTRY_BYTES);
    const directDuration = parseMp3DurationFromChunk(inflated1, totalUncompressedBytes);
    if (directDuration > 0) return directDuration;

    const id3EndOffset = getId3v2TagEndOffset(inflated1);
    if (
      id3EndOffset > inflated1.length - 4 &&
      id3EndOffset < MAX_FOLLOWUP_ID3_OFFSET &&
      comp1.length < spec.csize &&
      res.status === 206
    ) {
      const targetCompBytes = Math.min(
        spec.csize,
        Math.max(
          comp1.length + INITIAL_DEFLATE_PROBE_BYTES,
          Math.ceil((id3EndOffset + INITIAL_PROBE_BYTES) * 1.05) + ZIP_HEADER_PADDING_BYTES
        )
      );
      if (targetCompBytes > comp1.length) {
        const followStart = spec.offset + dataStart + comp1.length;
        const followEnd = spec.offset + dataStart + targetCompBytes - 1;
        const followRes = await fetchRangeChunk(spec.zipUrl, {
          start: followStart,
          end: followEnd,
          referer,
          timeoutMs,
          maxBytesFor200: targetCompBytes - comp1.length,
        });
        if (followRes.ok && followRes.status === 206 && followRes.buffer && followRes.buffer.length > 0) {
          const comp2 = followRes.buffer.subarray(
            0,
            Math.min(followRes.buffer.length, spec.csize - comp1.length)
          );
          const remainingBudget = Math.max(0, MAX_DEFLATE_ENTRY_BYTES - inflated1.length);
          const inflated2 = await inflatePartialRawChunk(inflate, comp2, remainingBudget);
          const combined = Buffer.concat([inflated1, inflated2]);
          return parseMp3DurationFromChunk(combined, totalUncompressedBytes);
        }
      }
    }
    return 0;
  } finally {
    inflate.destroy();
  }
}

/**
 * Probes MP3 duration from a plain HTTP(S) MP3 URL via an initial Range request.
 * Performs one follow-up range request if an unusually large ID3v2 header exceeds the initial chunk.
 * @param {string} cleanUrl
 * @param {number} timeoutMs
 * @returns {Promise<number>}
 */
async function probePlainMp3Duration(cleanUrl, timeoutMs) {
  const referer = `${new URL(cleanUrl).origin}/`;
  const res = await fetchRangeChunk(cleanUrl, {
    start: 0,
    end: INITIAL_PROBE_BYTES - 1,
    referer,
    timeoutMs,
    maxBytesFor200: INITIAL_PROBE_BYTES,
  });

  if (!res.ok || !res.buffer || res.buffer.length < 4) return 0;

  const directDuration = parseMp3DurationFromChunk(res.buffer, res.totalBytes);
  if (directDuration > 0) return directDuration;

  const id3EndOffset = getId3v2TagEndOffset(res.buffer);
  if (
    id3EndOffset > res.buffer.length - 4 &&
    id3EndOffset < MAX_FOLLOWUP_ID3_OFFSET &&
    res.status === 206
  ) {
    const followUp = await fetchRangeChunk(cleanUrl, {
      start: id3EndOffset,
      end: id3EndOffset + INITIAL_PROBE_BYTES - 1,
      referer,
      timeoutMs,
      maxBytesFor200: INITIAL_PROBE_BYTES,
    });
    if (followUp.ok && followUp.buffer && followUp.buffer.length >= 4) {
      const totalBytes = followUp.totalBytes || res.totalBytes;
      const remainingBytes = totalBytes > id3EndOffset ? totalBytes - id3EndOffset : 0;
      return parseMp3DurationFromChunk(followUp.buffer, remainingBytes);
    }
  }

  return 0;
}

/**
 * Probes the real duration in seconds of a remote MP3 track (either plain HTTP(S) URL or `#zip=` URI).
 * Never throws; returns 0 on network, range, or parse failure.
 *
 * @param {string} audioUri
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<number>}
 */
export async function probeRemoteMp3DurationSeconds(audioUri, { timeoutMs = 8000 } = {}) {
  try {
    if (!audioUri || typeof audioUri !== 'string') return 0;
    const trimmed = audioUri.trim();
    if (!/^https?:\/\//i.test(trimmed)) return 0;

    const zipSpec = parseZipRangeTrackUri(trimmed);
    if (zipSpec) {
      return await probeZipRangeMp3Duration(zipSpec, timeoutMs);
    }

    const cleanUrl = trimmed.split('#')[0];
    return await probePlainMp3Duration(cleanUrl, timeoutMs);
  } catch {
    return 0;
  }
}
