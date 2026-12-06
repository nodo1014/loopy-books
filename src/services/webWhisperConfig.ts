import { Platform } from 'react-native';
import { getSettingString, setSettingString } from '../db/storage';
import { resolveSttLanguage } from './sttLanguageConfig';
import type { PodcastEpisode } from '../types/podcast';

export type WebWhisperModelId = 'tiny' | 'base' | 'small' | 'large-v3-turbo';

export interface WebWhisperModelOption {
  id: WebWhisperModelId;
  label: string;
  shortLabel: string;
  sizeLabel: string;
  qualityLabel: string;
  description: string;
  userChoiceOnly?: boolean;
}

export const WEB_WHISPER_MODELS: WebWhisperModelOption[] = [
  {
    id: 'tiny',
    label: 'Whisper Tiny',
    shortLabel: 'Tiny',
    sizeLabel: '~41MB',
    qualityLabel: '초경량 · 모바일 적합',
    description: '가장 빠르고 가볍지만 한국어 오탈자가 다소 많습니다.',
  },
  {
    id: 'base',
    label: 'Whisper Base',
    shortLabel: 'Base',
    sizeLabel: '~77MB',
    qualityLabel: '균형 · 일반 PC 권장',
    description: '가벼운 용량으로 영어와 짧은 한국어를 무난히 인식합니다.',
  },
  {
    id: 'small',
    label: 'Whisper Small',
    shortLabel: 'Small',
    sizeLabel: '~249MB',
    qualityLabel: '고정확도 · 추천',
    description: '한국어·영어 어학 교재 모두 실사용 가능한 추천 모델입니다.',
  },
  {
    id: 'large-v3-turbo',
    label: 'Whisper Large v3 Turbo',
    shortLabel: 'Turbo',
    sizeLabel: '~1.5GB',
    qualityLabel: '최고 품질 · 사용자 선택 전용 (WebGPU)',
    description: '고성능 데스크톱 GPU(Mac/외장 GPU)에서 직접 선택 시 사용합니다.',
    userChoiceOnly: true,
  },
];

export const WEB_WHISPER_STANDARD_MODELS: WebWhisperModelOption[] =
  WEB_WHISPER_MODELS.filter((m) => !m.userChoiceOnly);

const WEB_WHISPER_MODEL_SETTING_KEY = 'web_whisper_model';

const modelChangeListeners = new Set<() => void>();

export function subscribeWebWhisperModelChange(listener: () => void): () => void {
  modelChangeListeners.add(listener);
  return () => {
    modelChangeListeners.delete(listener);
  };
}

export function isMobileWebBrowser(): boolean {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
}

let cachedWebGpuPromise: Promise<boolean> | null = null;

export function detectWebGpuSupportAsync(): Promise<boolean> {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') {
    return Promise.resolve(false);
  }
  if (!cachedWebGpuPromise) {
    cachedWebGpuPromise = (async () => {
      try {
        const nav = navigator as Navigator & {
          gpu?: {
            requestAdapter: () => Promise<unknown | null>;
          };
        };
        if (!nav.gpu) return false;
        const adapter = (await nav.gpu.requestAdapter()) as {
          isFallbackAdapter?: boolean;
          info?: { isFallbackAdapter?: boolean };
        } | null;
        if (!adapter || adapter.isFallbackAdapter || adapter.info?.isFallbackAdapter) {
          return false;
        }
        return true;
      } catch {
        return false;
      }
    })();
  }
  return cachedWebGpuPromise;
}

export function getDefaultWebWhisperModelId(hasWebGpu = false): WebWhisperModelId {
  if (isMobileWebBrowser()) {
    const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }) : null;
    return nav?.deviceMemory && nav.deviceMemory <= 2 ? 'tiny' : 'base';
  }
  return hasWebGpu ? 'small' : 'base';
}

export function getWebWhisperModelId(hasWebGpu = false): WebWhisperModelId {
  try {
    const raw = getSettingString(WEB_WHISPER_MODEL_SETTING_KEY, '');
    if (WEB_WHISPER_MODELS.some((m) => m.id === raw)) {
      return raw as WebWhisperModelId;
    }
  } catch {
    // DB may not be initialized yet
  }
  return getDefaultWebWhisperModelId(hasWebGpu);
}

export function setWebWhisperModelId(modelId: WebWhisperModelId): void {
  setSettingString(WEB_WHISPER_MODEL_SETTING_KEY, modelId);
  modelChangeListeners.forEach((cb) => cb());
}

export function getWebWhisperModelMeta(modelId: WebWhisperModelId): WebWhisperModelOption {
  return (
    WEB_WHISPER_MODELS.find((m) => m.id === modelId) ??
    WEB_WHISPER_MODELS[2]
  );
}

export function resolveWhisperLanguageFromEpisode(
  episode: PodcastEpisode | null,
  sourceLangHint?: string | null
): {
  locale: string;
  whisperLanguage: string;
  label: string;
  isKorean: boolean;
} {
  const resolved = resolveSttLanguage(episode, sourceLangHint);
  return {
    locale: resolved.locale,
    whisperLanguage: resolved.whisperLanguage,
    label: resolved.label,
    isKorean: resolved.isKorean,
  };
}

/**
 * Inspect Browser Cache Storage (`transformers-cache`) to report which Whisper
 * models already have ONNX weights cached locally on this origin.
 */
export async function getCachedWebWhisperModelsAsync(): Promise<Set<WebWhisperModelId>> {
  const cached = new Set<WebWhisperModelId>();
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !('caches' in window)) {
    return cached;
  }
  try {
    const cache = await window.caches.open('transformers-cache');
    const keys = await cache.keys();
    for (const model of WEB_WHISPER_MODELS) {
      const repoSegment = `/onnx-community/whisper-${model.id}/`;
      let onnxCount = 0;
      for (const req of keys) {
        const cleanUrl = (req.url || '').split('?')[0]?.split('#')[0] ?? '';
        if (cleanUrl.includes(repoSegment) && cleanUrl.endsWith('.onnx')) {
          if (model.id === 'large-v3-turbo' && cleanUrl.includes('_q4f16.onnx')) {
            continue;
          }
          if (model.id !== 'large-v3-turbo' && cleanUrl.endsWith('/encoder_model_q4.onnx')) {
            continue;
          }
          onnxCount += 1;
          if (onnxCount >= 2) {
            cached.add(model.id);
            break;
          }
        }
      }
    }
  } catch {
    // Ignore Cache Storage errors
  }
  return cached;
}
