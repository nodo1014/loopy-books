import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateRawSync } from 'node:zlib';

interface Mp3DurationModule {
  parseMp3DurationFromChunk: (chunkBytes: Uint8Array, totalFileBytes?: number) => number;
  probeRemoteMp3DurationSeconds: (
    audioUri: string,
    options?: { timeoutMs?: number }
  ) => Promise<number>;
}

async function loadMp3DurationModule(): Promise<Mp3DurationModule> {
  const modUrl = pathToFileURL(path.resolve(process.cwd(), 'scripts/mp3-duration.mjs')).href;
  const dynamicImport = new Function('u', 'return import(u)') as (
    u: string
  ) => Promise<Mp3DurationModule>;
  return dynamicImport(modUrl);
}

function buildSynchsafeInt(size: number): [number, number, number, number] {
  return [
    (size >> 21) & 0x7f,
    (size >> 14) & 0x7f,
    (size >> 7) & 0x7f,
    size & 0x7f,
  ];
}

function buildLocalZipEntry(filename: string, payload: Buffer, method: number): Buffer {
  const nameBuf = Buffer.from(filename, 'utf8');
  const header = Buffer.alloc(30 + nameBuf.length);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(0, 6);
  header.writeUInt16LE(method, 8);
  header.writeUInt32LE(payload.length, 18); // csize
  header.writeUInt32LE(payload.length, 22); // usize (caller overrides if compressed)
  header.writeUInt16LE(nameBuf.length, 26);
  header.writeUInt16LE(0, 28);
  nameBuf.copy(header, 30);
  return Buffer.concat([header, payload]);
}

test('parseMp3DurationFromChunk skips ID3v2 header and calculates MPEG1 Layer III CBR duration', async () => {
  const { parseMp3DurationFromChunk } = await loadMp3DurationModule();

  const id3PayloadSize = 128;
  const id3TotalSize = 10 + id3PayloadSize;
  const buf = Buffer.alloc(id3TotalSize + 512, 0);

  // ID3v2.3 header
  buf.write('ID3', 0, 'ascii');
  buf[3] = 3;
  buf[4] = 0;
  buf[5] = 0;
  const [s0, s1, s2, s3] = buildSynchsafeInt(id3PayloadSize);
  buf[6] = s0;
  buf[7] = s1;
  buf[8] = s2;
  buf[9] = s3;

  // Decoy MPEG sync inside ID3v2 tag (32 kbps) - must be ignored
  buf[24] = 0xff;
  buf[25] = 0xfb;
  buf[26] = 0x10;
  buf[27] = 0x00;

  // Real MPEG 1 Layer III, 128 kbps (idx 9), 44100 Hz (idx 0), Stereo at offset 138
  // Frame size = Math.floor(144 * 128000 / 44100) = 417 bytes
  buf[id3TotalSize] = 0xff;
  buf[id3TotalSize + 1] = 0xfb;
  buf[id3TotalSize + 2] = 0x90;
  buf[id3TotalSize + 3] = 0x00;

  // Consecutive second frame at id3TotalSize + 417
  const secondFrameOffset = id3TotalSize + 417;
  buf[secondFrameOffset] = 0xff;
  buf[secondFrameOffset + 1] = 0xfb;
  buf[secondFrameOffset + 2] = 0x90;
  buf[secondFrameOffset + 3] = 0x00;

  const audioBytes = 1_600_000; // 1,600,000 * 8 / 128,000 = 100s
  const duration = parseMp3DurationFromChunk(buf, id3TotalSize + audioBytes);
  assert.equal(duration, 100);

  // False sync without consecutive second frame at pos + frameSize must be rejected
  const falseSyncBuf = Buffer.alloc(512, 0);
  falseSyncBuf[0] = 0xff;
  falseSyncBuf[1] = 0xfb;
  falseSyncBuf[2] = 0x90;
  falseSyncBuf[3] = 0x00;
  assert.equal(parseMp3DurationFromChunk(falseSyncBuf, 1_600_000), 0);
});

test('parseMp3DurationFromChunk calculates duration from Xing and Info VBR headers', async () => {
  const { parseMp3DurationFromChunk } = await loadMp3DurationModule();

  // MPEG 1 Layer III, 128 kbps, 44100 Hz, Stereo -> side-info = 32 bytes
  const xingBuf = Buffer.alloc(256, 0);
  xingBuf[0] = 0xff;
  xingBuf[1] = 0xfb;
  xingBuf[2] = 0x90;
  xingBuf[3] = 0x00;
  xingBuf.write('Xing', 4 + 32, 'ascii');
  xingBuf.writeUInt32BE(0x00000001, 4 + 32 + 4); // frames flag
  xingBuf.writeUInt32BE(5000, 4 + 32 + 8); // 5000 * 1152 / 44100 = 130.61s -> 131s
  assert.equal(parseMp3DurationFromChunk(xingBuf, 0), 131);

  // MPEG 2 Layer III, 64 kbps, 22050 Hz, Mono (channelMode = 3) -> side-info = 9 bytes
  const infoBuf = Buffer.alloc(128, 0);
  infoBuf[0] = 0xff;
  infoBuf[1] = 0xf3; // versionBits=2 (MPEG2), layerBits=1 (Layer III)
  infoBuf[2] = 0x80; // bitrateIdx=8 (64 kbps), sampleRateIdx=0 (22050 Hz)
  infoBuf[3] = 0xc0; // channelMode=3 (Mono)
  infoBuf.write('Info', 4 + 9, 'ascii');
  infoBuf.writeUInt32BE(0x00000001, 4 + 9 + 4);
  infoBuf.writeUInt32BE(2296, 4 + 9 + 8); // 2296 * 576 / 22050 = 59.98s -> 60s
  assert.equal(parseMp3DurationFromChunk(infoBuf, 0), 60);
});

test('parseMp3DurationFromChunk returns 0 for invalid, garbage, or out-of-range inputs', async () => {
  const { parseMp3DurationFromChunk } = await loadMp3DurationModule();

  assert.equal(parseMp3DurationFromChunk(Buffer.alloc(0), 100000), 0);

  const garbage = Buffer.from('not an mp3 file at all 1234567890', 'utf8');
  assert.equal(parseMp3DurationFromChunk(garbage, 500000), 0);

  // Invalid MPEG versionBits=1 (reserved): 0xFF 0xEB
  const reservedVersion = Buffer.from([0xff, 0xeb, 0x90, 0x00, 0x00, 0x00]);
  assert.equal(parseMp3DurationFromChunk(reservedVersion, 500000), 0);

  // Invalid bitrateIdx=15 (0xF0): 0xFF 0xFB 0xF0 0x00
  const badBitrate = Buffer.from([0xff, 0xfb, 0xf0, 0x00, 0x00, 0x00]);
  assert.equal(parseMp3DurationFromChunk(badBitrate, 500000), 0);

  // RIFF/WAVE header containing sync-like bytes should return 0
  const wavBuf = Buffer.alloc(64, 0);
  wavBuf.write('RIFF', 0, 'ascii');
  wavBuf.write('WAVE', 8, 'ascii');
  wavBuf[20] = 0xff;
  wavBuf[21] = 0xfb;
  wavBuf[22] = 0x90;
  wavBuf[23] = 0x00;
  assert.equal(parseMp3DurationFromChunk(wavBuf, 500000), 0);

  // Out-of-bounds (> 43200 seconds) should return 0
  const hugeXing = Buffer.alloc(128, 0);
  hugeXing[0] = 0xff;
  hugeXing[1] = 0xfb;
  hugeXing[2] = 0x90;
  hugeXing[3] = 0x00;
  hugeXing.write('Xing', 36, 'ascii');
  hugeXing.writeUInt32BE(0x01, 40);
  hugeXing.writeUInt32BE(2_000_000, 44); // > 52,000s
  assert.equal(parseMp3DurationFromChunk(hugeXing, 0), 0);
});

test('probeRemoteMp3DurationSeconds handles plain HTTP Range and #zip STORED/DEFLATE URIs safely', async () => {
  const { probeRemoteMp3DurationSeconds } = await loadMp3DurationModule();
  const originalFetch = globalThis.fetch;

  // Build synthetic MPEG1 128kbps MP3 with Xing header (45 seconds: 1723 * 1152 / 44100 = 45.01s)
  const mp3Chunk = Buffer.alloc(512, 0);
  mp3Chunk[0] = 0xff;
  mp3Chunk[1] = 0xfb;
  mp3Chunk[2] = 0x90;
  mp3Chunk[3] = 0x00;
  mp3Chunk.write('Xing', 36, 'ascii');
  mp3Chunk.writeUInt32BE(0x01, 40);
  mp3Chunk.writeUInt32BE(1723, 44);

  const storedEntry = buildLocalZipEntry('track1.mp3', mp3Chunk, 0);
  const deflatedPayload = deflateRawSync(mp3Chunk);
  const deflatedEntry = buildLocalZipEntry('track2.mp3', deflatedPayload, 8);

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    const headers = (init?.headers || {}) as Record<string, string>;
    assert.ok(headers.Referer, 'Expected Referer header');
    assert.ok(headers['User-Agent'], 'Expected User-Agent header');

    if (url === 'https://cdn.example.com/audio/01.mp3') {
      return new Response(new Uint8Array(mp3Chunk), {
        status: 206,
        headers: { 'Content-Range': `bytes 0-${mp3Chunk.length - 1}/720000` },
      });
    }
    if (url === 'https://cdn.example.com/books/stored.zip') {
      return new Response(new Uint8Array(storedEntry), {
        status: 206,
        headers: { 'Content-Range': `bytes 0-${storedEntry.length - 1}/100000` },
      });
    }
    if (url === 'https://cdn.example.com/books/deflated.zip') {
      return new Response(new Uint8Array(deflatedEntry), {
        status: 206,
        headers: { 'Content-Range': `bytes 0-${deflatedEntry.length - 1}/100000` },
      });
    }
    return new Response(null, { status: 404 });
  }) as typeof fetch;

  try {
    assert.equal(await probeRemoteMp3DurationSeconds('https://cdn.example.com/audio/01.mp3'), 45);
    assert.equal(
      await probeRemoteMp3DurationSeconds(
        `https://cdn.example.com/books/stored.zip#zip=offset:0,csize:${mp3Chunk.length},usize:${mp3Chunk.length},method:0`
      ),
      45
    );
    assert.equal(
      await probeRemoteMp3DurationSeconds(
        `https://cdn.example.com/books/deflated.zip#zip=offset:0,csize:${deflatedPayload.length},usize:${mp3Chunk.length},method:8`
      ),
      45
    );
    assert.equal(await probeRemoteMp3DurationSeconds('https://cdn.example.com/missing.mp3'), 0);
    assert.equal(await probeRemoteMp3DurationSeconds('not-a-valid-url'), 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('parseMp3DurationFromChunk handles VBRI headers and large ID3v2 follow-up boundary', async () => {
  const { parseMp3DurationFromChunk, probeRemoteMp3DurationSeconds } =
    await loadMp3DurationModule();

  // VBRI header at frameStart + 4 + 32 (totalFrames = 2000 -> ~52s at 44.1kHz)
  const vbriBuf = Buffer.alloc(64, 0);
  vbriBuf[0] = 0xff;
  vbriBuf[1] = 0xfb;
  vbriBuf[2] = 0x90;
  vbriBuf[3] = 0x00;
  vbriBuf.write('VBRI', 36, 'ascii');
  vbriBuf.writeUInt32BE(2000, 36 + 14);
  assert.equal(parseMp3DurationFromChunk(vbriBuf, 100000), 52);

  // Follow-up Range probe when ID3v2 ends at initialBuf.length - 2 (off-by-3 boundary)
  const initialLen = 16384;
  const id3TagSize = initialLen - 2 - 10; // id3EndOffset = 16382 = initialLen - 2
  const firstChunk = Buffer.alloc(initialLen, 0);
  firstChunk.write('ID3', 0, 'ascii');
  firstChunk[3] = 3;
  const [s0, s1, s2, s3] = buildSynchsafeInt(id3TagSize);
  firstChunk[6] = s0;
  firstChunk[7] = s1;
  firstChunk[8] = s2;
  firstChunk[9] = s3;

  const followChunk = Buffer.alloc(64, 0);
  followChunk[0] = 0xff;
  followChunk[1] = 0xfb;
  followChunk[2] = 0x90;
  followChunk[3] = 0x00;
  followChunk.write('Xing', 4 + 32, 'ascii');
  followChunk.writeUInt32BE(0x01, 4 + 32 + 4);
  followChunk.writeUInt32BE(1500, 4 + 32 + 8); // ~39s

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    const range = (init?.headers as Record<string, string> | undefined)?.Range || '';
    if (range === 'bytes=0-16383') {
      return new Response(new Uint8Array(firstChunk), {
        status: 206,
        headers: { 'Content-Range': 'bytes 0-16383/100000' },
      });
    }
    if (range === `bytes=${initialLen - 2}-${initialLen - 2 + 16383}`) {
      return new Response(new Uint8Array(followChunk), {
        status: 206,
        headers: { 'Content-Range': `bytes ${initialLen - 2}-${initialLen - 2 + 63}/100000` },
      });
    }
    return new Response(null, { status: 404 });
  }) as typeof fetch;

  try {
    assert.equal(await probeRemoteMp3DurationSeconds('https://cdn.example.com/audio/large-id3.mp3'), 39);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
