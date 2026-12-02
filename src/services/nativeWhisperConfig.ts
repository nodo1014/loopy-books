import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import type { DeviceCapabilityResult } from '../../modules/speater-vad/src';

export type NativeWhisperModelId = 'tiny' | 'base' | 'small';

export interface NativeWhisperModelOption {
  id: NativeWhisperModelId;
  label: string;
  shortLabel: string;
  filename: string;
  sizeLabel: string;
  minBytes: number;
  url: string;
  qualityLabel: string;
}

const HF_BASE_URL = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main';

export const NATIVE_WHISPER_MODELS: NativeWhisperModelOption[] = [
  {
    id: 'tiny',
    label: 'Whisper Tiny',
    shortLabel: 'Tiny',
    filename: 'ggml-tiny-q5_1.bin',
    sizeLabel: '~31MB',
    minBytes: 28_000_000,
    url: `${HF_BASE_URL}/ggml-tiny-q5_1.bin`,
    qualityLabel: '초경량 · 3GB 미만 기기 전용',
  },
  {
    id: 'base',
    label: 'Whisper Base',
    shortLabel: 'Base',
    filename: 'ggml-base-q5_1.bin',
    sizeLabel: '~57MB',
    minBytes: 52_000_000,
    url: `${HF_BASE_URL}/ggml-base-q5_1.bin`,
    qualityLabel: '4GB 이하 기기 전용',
  },
  {
    id: 'small',
    label: 'Whisper Small',
    shortLabel: 'Small',
    filename: 'ggml-small-q5_1.bin',
    sizeLabel: '~181MB',
    minBytes: 170_000_000,
    url: `${HF_BASE_URL}/ggml-small-q5_1.bin`,
    qualityLabel: '6GB+ 기기 고정확도',
  },
];

const MODEL_DIR_NAME = 'whisper_models';
const inFlightDownloads = new Map<NativeWhisperModelId, Promise<string>>();

export function getNativeWhisperModelMeta(
  id: NativeWhisperModelId
): NativeWhisperModelOption {
  return (
    NATIVE_WHISPER_MODELS.find((m) => m.id === id) ?? NATIVE_WHISPER_MODELS[1]
  );
}

/**
 * 네이티브 앱에서는 OOM/안정성을 위해 기기 물리 RAM 기준으로 모델을 강제 제한합니다.
 * - < 3.0GB (2GB 기기): tiny
 * - < 5.5GB (iPhone XS 등 3~4GB 기기) 또는 cap 미확인 시: base
 * - >= 5.5GB (6GB+ 기기): small
 */
export function getNativeWhisperModelId(
  cap?: Pick<
    DeviceCapabilityResult,
    'isLowMemoryDevice' | 'isUltraLowMemoryDevice'
  > | null
): NativeWhisperModelId {
  if (!cap) return 'base';
  if (cap.isUltraLowMemoryDevice) return 'tiny';
  if (cap.isLowMemoryDevice) return 'base';
  return 'small';
}

function getModelDir(): Directory {
  const dir = new Directory(Paths.document, MODEL_DIR_NAME);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

export function getNativeWhisperModelPathIfCached(
  id: NativeWhisperModelId
): string | null {
  if (Platform.OS === 'web') return null;
  try {
    const meta = getNativeWhisperModelMeta(id);
    const file = new File(getModelDir(), meta.filename);
    return file.exists && (file.size ?? 0) >= meta.minBytes ? file.uri : null;
  } catch {
    return null;
  }
}

export async function ensureNativeWhisperModelDownloaded(
  id: NativeWhisperModelId,
  onStatus?: (msg: string) => void
): Promise<string> {
  const existing = getNativeWhisperModelPathIfCached(id);
  if (existing) return existing;

  const meta = getNativeWhisperModelMeta(id);
  const inFlight = inFlightDownloads.get(id);
  if (inFlight) {
    onStatus?.(`${meta.label} (${meta.sizeLabel}) 다운로드 중...`);
    return inFlight;
  }

  onStatus?.(`${meta.label} (${meta.sizeLabel}) 모델 다운로드 중...`);

  const task = (async () => {
    const destFile = new File(getModelDir(), meta.filename);
    try {
      if (destFile.exists && (destFile.size ?? 0) < meta.minBytes) {
        destFile.delete();
      }
      const downloaded = await File.downloadFileAsync(meta.url, destFile, {
        idempotent: true,
      });
      if (!downloaded.exists || (downloaded.size ?? 0) < meta.minBytes) {
        try {
          if (downloaded.exists) downloaded.delete();
        } catch {
          // ignore cleanup error
        }
        throw new Error(
          `${meta.label} 모델 파일이 손상되었거나 다운로드가 완료되지 않았습니다.`
        );
      }
      return downloaded.uri;
    } catch (err: any) {
      try {
        if (destFile.exists && (destFile.size ?? 0) < meta.minBytes) {
          destFile.delete();
        }
      } catch {
        // ignore cleanup error
      }
      throw new Error(
        err?.message ||
          `${meta.label} 모델 다운로드에 실패했습니다. 네트워크 연결을 확인해 주세요.`
      );
    }
  })().finally(() => {
    if (inFlightDownloads.get(id) === task) {
      inFlightDownloads.delete(id);
    }
  });

  inFlightDownloads.set(id, task);
  return task;
}
