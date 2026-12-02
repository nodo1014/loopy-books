import * as FileSystem from 'expo-file-system/legacy';
import { AudioSpecInfo, ExportedFileItem } from '../types';
import { inspectMedia, isAppleMediaConverterAvailable } from '../../modules/apple-media-converter';

/**
 * 4CC 또는 코덱 문자열을 읽기 쉬운 정규 오디오 코덱명으로 정규화합니다.
 */
export function formatAudioCodec(rawCodec?: string, fileNameOrExt?: string): string {
  const c = (rawCodec || '').toLowerCase().trim();
  if (c.includes('mp4a') || c.includes('aac')) return 'AAC';
  if (c.includes('alac')) return 'ALAC';
  if (c.includes('flac')) return 'FLAC';
  if (c.includes('mp3') || c.includes('.mp3') || c.includes('mpg3')) return 'MP3';
  if (c.includes('lpcm') || c.includes('pcm') || c.includes('raw')) return 'PCM';
  if (c.includes('opus')) return 'Opus';
  if (c.includes('vorb')) return 'Vorbis';
  if (c.includes('wav')) return 'WAV';

  if (fileNameOrExt) {
    const ext = (fileNameOrExt.split('.').pop() || '').toLowerCase().trim();
    if (ext === 'm4a' || ext === 'aac') return 'AAC';
    if (ext === 'mp3') return 'MP3';
    if (ext === 'flac') return 'FLAC';
    if (ext === 'wav') return 'WAV';
    if (ext === 'ogg' || ext === 'opus') return 'Opus';
    if (ext.length >= 2 && ext.length <= 4) return ext.toUpperCase();
  }

  return rawCodec && rawCodec !== 'none' ? rawCodec.toUpperCase() : 'Audio';
}

/**
 * 샘플 레이트(Hz)를 kHz 문자열로 포맷팅합니다.
 */
export function formatSampleRate(hz?: number): string | undefined {
  if (!hz || hz <= 0 || isNaN(hz)) return undefined;
  const khz = hz / 1000;
  if (khz === 44.1) return '44.1kHz';
  if (khz === 48) return '48kHz';
  if (khz === 96) return '96kHz (Hi-Res)';
  if (khz === 192) return '192kHz (Hi-Res)';
  if (khz === 88.2) return '88.2kHz';
  return Number.isInteger(khz) ? `${khz}kHz` : `${khz.toFixed(1)}kHz`;
}

/**
 * 오디오 채널 수를 Mono / Stereo / 5.1ch 로 포맷팅합니다.
 */
export function formatChannels(channels?: number): string | undefined {
  if (!channels || channels <= 0) return undefined;
  if (channels === 1) return 'Mono';
  if (channels === 2) return 'Stereo';
  if (channels === 6) return '5.1ch';
  if (channels === 8) return '7.1ch';
  return `${channels}ch`;
}

/**
 * 전송률(bps)을 kbps 또는 Lossless 로 포맷팅합니다.
 */
export function formatBitrate(bps?: number, isLossless?: boolean): string | undefined {
  if (isLossless) return 'Lossless';
  if (!bps || bps <= 0 || isNaN(bps)) return undefined;
  const kbps = Math.round(bps / 1000);
  if (kbps <= 0) return undefined;
  // 일반적인 MP3/AAC 표준 비트레이트에 맞춤 보정 (e.g. 317k -> 320k)
  if (kbps >= 305 && kbps <= 335) return '320kbps';
  if (kbps >= 240 && kbps <= 270) return '256kbps';
  if (kbps >= 180 && kbps <= 210) return '192kbps';
  if (kbps >= 150 && kbps <= 175) return '160kbps';
  if (kbps >= 120 && kbps <= 140) return '128kbps';
  if (kbps >= 90 && kbps <= 105) return '96kbps';
  return `${kbps}kbps`;
}

/**
 * 파일 크기 문자열(e.g. "8.5 MB", "720 KB") 또는 바이트 수를 숫자 바이트로 변환합니다.
 */
function parseBytes(size?: string | number): number | undefined {
  if (typeof size === 'number' && size > 0) return size;
  if (typeof size !== 'string' || !size.trim()) return undefined;

  const match = size.trim().match(/^([0-9.]+)\s*([a-zA-Z]+)?$/);
  if (!match) return undefined;

  const val = parseFloat(match[1]);
  if (isNaN(val)) return undefined;

  const unit = (match[2] || 'b').toLowerCase();
  if (unit.startsWith('g')) return val * 1024 * 1024 * 1024;
  if (unit.startsWith('m')) return val * 1024 * 1024;
  if (unit.startsWith('k')) return val * 1024;
  return val;
}

/**
 * 오디오 스펙 객체 및 모노크롬 뱃지 라벨을 빌드합니다.
 */
export function buildAudioSpec(params: {
  codec?: string;
  sampleRate?: number;
  channels?: number;
  bitrate?: number;
  bitDepth?: number;
  fileName?: string;
  sourcePrefix?: string;
}): AudioSpecInfo {
  const normCodec = formatAudioCodec(params.codec, params.fileName);
  const isLossless = normCodec === 'FLAC' || normCodec === 'ALAC' || normCodec === 'PCM' || normCodec === 'WAV';
  const sr = formatSampleRate(params.sampleRate);
  const ch = formatChannels(params.channels);
  const br = formatBitrate(params.bitrate, isLossless);
  const bd = params.bitDepth && params.bitDepth > 0 ? `${params.bitDepth}-bit` : undefined;

  const parts: string[] = [];
  if (params.sourcePrefix) {
    parts.push(params.sourcePrefix);
  }
  parts.push(normCodec);

  if (bd && sr) {
    parts.push(`${bd}/${sr}`);
  } else {
    if (br) parts.push(br);
    if (sr) parts.push(sr);
  }

  if (ch) parts.push(ch);

  return {
    codec: normCodec,
    bitrate: br,
    sampleRate: sr,
    channels: ch,
    bitDepth: bd,
    label: parts.join(' • '),
  };
}

/**
 * 🎵 로컬 미디어 파일에서 오디오 코덱/비트레이트/채널 스펙을 고속 추출합니다.
 */
export async function resolveLocalAudioSpec(
  fileUri: string,
  durationSec?: number,
  fileSize?: string | number,
  fileName?: string,
  cachedItem?: ExportedFileItem
): Promise<AudioSpecInfo> {
  if (cachedItem?.audioSpec) {
    return cachedItem.audioSpec;
  }

  let audioCodec: string | undefined;
  let sampleRate: number | undefined;
  let channels: number | undefined;
  let bitrate: number | undefined;
  let bitDepth: number | undefined;
  let inspectDuration = 0;

  // 1. 네이티브 AVFoundation 모듈 검사
  if (isAppleMediaConverterAvailable() && fileUri) {
    try {
      const res = await inspectMedia(fileUri);
      if (res.success) {
        audioCodec = res.audioCodec;
        sampleRate = res.sampleRate;
        channels = res.channels;
        bitrate = res.bitrate;
        bitDepth = res.bitDepth;
        if (res.duration && res.duration > 0) {
          inspectDuration = res.duration;
        }
      }
    } catch {}
  }

  // 2. 비트레이트 누락 시 (아직 네이티브 모듈을 리빌드하지 않은 상태에서도 100% 동작)
  //    실제 디스크 파일 크기(bytes)와 재생 시간(초)으로 역산
  const dur = (durationSec && durationSec > 0) ? durationSec : inspectDuration;
  if ((!bitrate || bitrate <= 0) && fileUri) {
    let bytes = parseBytes(fileSize);
    if (!bytes || bytes <= 0) {
      try {
        const fileInfo = await FileSystem.getInfoAsync(fileUri);
        if (fileInfo.exists && typeof fileInfo.size === 'number' && fileInfo.size > 0) {
          bytes = fileInfo.size;
        }
      } catch {}
    }

    if (bytes && bytes > 0 && dur > 0) {
      bitrate = Math.round((bytes * 8) / dur);
    }
  }

  // 3. 코덱 정보 누락 시 파일 확장자 기반 자동 보정
  if (!audioCodec || audioCodec === 'none' || audioCodec.trim() === '') {
    audioCodec = formatAudioCodec(undefined, fileName || fileUri);
  }

  // 4. 기본 채널 (없으면 음악 파일 특성상 Stereo 기본값 부여)
  if (!channels || channels <= 0) {
    channels = 2;
  }

  return buildAudioSpec({
    codec: audioCodec,
    sampleRate,
    channels,
    bitrate,
    bitDepth,
    fileName: fileName || fileUri,
  });
}

/**
 * 🌐 유튜브 스트리밍 오디오 포맷 목록에서 최고 품질 오디오 스펙을 추출합니다.
 */
export function extractYouTubeAudioSpec(adaptiveFormats?: any[]): AudioSpecInfo | undefined {
  if (!Array.isArray(adaptiveFormats) || adaptiveFormats.length === 0) {
    return undefined;
  }

  const audioFormats = adaptiveFormats.filter(
    (f) =>
      (typeof f.mimeType === 'string' && f.mimeType.startsWith('audio/')) ||
      (typeof f.audioChannels === 'number' && f.audioChannels > 0)
  );

  if (audioFormats.length === 0) {
    return undefined;
  }

  // 비트레이트가 가장 높은 최고 음질 오디오 스트림 선택
  audioFormats.sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
  const best = audioFormats[0];

  const mime = (best.mimeType || '').toLowerCase();
  const codec = mime.includes('opus') ? 'Opus' : mime.includes('mp4a') ? 'AAC' : 'Audio';
  const srHz = parseInt(best.audioSampleRate, 10) || undefined;
  const chCount = best.audioChannels || 2;
  const brBps = best.bitrate || undefined;

  return buildAudioSpec({
    codec,
    sampleRate: srHz,
    channels: chCount,
    bitrate: brBps,
    sourcePrefix: 'YouTube',
  });
}
