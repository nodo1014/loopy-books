import { env, pipeline } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';

env.allowLocalModels = false;
env.useBrowserCache = typeof self.caches !== 'undefined';

const MODEL_REPOS = {
  tiny: 'onnx-community/whisper-tiny',
  base: 'onnx-community/whisper-base',
  small: 'onnx-community/whisper-small',
  'large-v3-turbo': 'onnx-community/whisper-large-v3-turbo',
};

const SLICE_SEC = 60;
const WASM_SLICE_SEC = 30;
const TRANSFORMERS_CACHE_NAME = 'transformers-cache';
const MODEL_MARKER_PREFIX = 'https://podnyangi.local/whisper-cached/';

let cachedPipeline = null;
let cachedPipelineKey = '';
const cancelledJobIds = new Set();

function dtypeMatchesFile(filePath, dtypeToken) {
  const lower = filePath.toLowerCase();
  if (dtypeToken === 'fp16') return lower.endsWith('_fp16.onnx');
  if (dtypeToken === 'q4f16') return lower.endsWith('_q4f16.onnx');
  if (dtypeToken === 'q4') return lower.endsWith('_q4.onnx');
  if (dtypeToken === 'q8') {
    return (
      lower.endsWith('_q8.onnx') ||
      lower.endsWith('_quantized.onnx') ||
      lower.endsWith('_int8.onnx')
    );
  }
  return (
    lower.endsWith('.onnx') &&
    !/_(fp16|q4f16|q4|q8|quantized|int8|uint8|bnb4)\.onnx$/.test(lower)
  );
}

async function checkModelCached(repoId, dtype, pipelineKey) {
  if (typeof self.caches === 'undefined') {
    return { cached: false, cacheAvailable: false };
  }
  try {
    const cache = await self.caches.open(TRANSFORMERS_CACHE_NAME);
    const keys = await cache.keys();
    const markerUrl = `${MODEL_MARKER_PREFIX}${encodeURIComponent(pipelineKey)}`;
    let hasMarker = false;
    const repoOnnxPaths = [];

    for (const req of keys) {
      const url = req.url || '';
      if (url === markerUrl) {
        hasMarker = true;
        continue;
      }
      if (!url.includes(`/${repoId}/`)) continue;
      const cleanPath = url.split('?')[0].split('#')[0];
      if (cleanPath.endsWith('.onnx')) {
        repoOnnxPaths.push(cleanPath);
      }
    }

    if (hasMarker && repoOnnxPaths.length >= 2) {
      return { cached: true, cacheAvailable: true };
    }

    const encDtype = typeof dtype === 'string' ? dtype : dtype?.encoder_model;
    const decDtype = typeof dtype === 'string' ? dtype : dtype?.decoder_model_merged;
    const hasEncoder = repoOnnxPaths.some(
      (p) => p.includes('encoder_model') && dtypeMatchesFile(p, encDtype)
    );
    const hasDecoder = repoOnnxPaths.some(
      (p) => p.includes('decoder_model') && dtypeMatchesFile(p, decDtype)
    );
    return { cached: hasEncoder && hasDecoder, cacheAvailable: true };
  } catch {
    return { cached: false, cacheAvailable: true };
  }
}

async function markModelCached(pipelineKey) {
  if (typeof self.caches === 'undefined') return;
  try {
    const cache = await self.caches.open(TRANSFORMERS_CACHE_NAME);
    const markerUrl = `${MODEL_MARKER_PREFIX}${encodeURIComponent(pipelineKey)}`;
    await cache.put(markerUrl, new Response('1', { status: 200 }));
  } catch {
    // Non-fatal
  }
}

async function detectWebGpu() {
  try {
    if (typeof navigator === 'undefined' || !navigator.gpu) {
      return { supported: false, hasF16: false };
    }
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter || adapter.isFallbackAdapter || adapter.info?.isFallbackAdapter) {
      return { supported: false, hasF16: false };
    }
    const hasF16 = Boolean(adapter.features && adapter.features.has('shader-f16'));
    return { supported: true, hasF16 };
  } catch {
    return { supported: false, hasF16: false };
  }
}

function resolveDtype(modelId, device, hasF16) {
  if (device === 'webgpu') {
    if (hasF16) {
      return { encoder_model: 'fp16', decoder_model_merged: 'q4' };
    }
    // Without shader-f16 (e.g. AMD Vega iGPU / non-f16 WebGPU drivers),
    // 4-bit encoder quantization degrades/breaks feature extraction.
    // Keep encoder at fp32 except large-v3-turbo (whose fp32 encoder is >2.4GB).
    return modelId === 'large-v3-turbo'
      ? { encoder_model: 'q4', decoder_model_merged: 'q4' }
      : { encoder_model: 'fp32', decoder_model_merged: 'q4' };
  }
  return 'q8';
}

async function getTranscriber(modelId, device, hasF16, jobId) {
  const repoId = MODEL_REPOS[modelId] || MODEL_REPOS.small;
  const dtype = resolveDtype(modelId, device, hasF16);
  const nextKey = `${repoId}:${device}:${JSON.stringify(dtype)}`;

  if (cachedPipeline && cachedPipelineKey === nextKey) {
    return cachedPipeline;
  }

  if (cachedPipeline && typeof cachedPipeline.dispose === 'function') {
    try {
      await cachedPipeline.dispose();
    } catch {
      // Ignore disposal errors when switching models
    }
  }
  cachedPipeline = null;
  cachedPipelineKey = '';

  const fileTotals = new Map();
  let lastProgressAt = 0;

  const cacheState = await checkModelCached(repoId, dtype, nextKey);
  const isCached = cacheState.cached;

  self.postMessage({
    type: 'progress',
    jobId,
    progress: 0.16,
    statusText: isCached
      ? `캐시된 Whisper ${modelId} 모델 불러오는 중 (${device.toUpperCase()})...`
      : `Whisper ${modelId} 모델 준비 중 (${device.toUpperCase()})...`,
  });

  const transcriber = await pipeline('automatic-speech-recognition', repoId, {
    device,
    dtype,
    progress_callback: (info) => {
      if (!info || cancelledJobIds.has(jobId)) return;
      if (info.status === 'progress' && info.file) {
        const loaded = typeof info.loaded === 'number' ? info.loaded : 0;
        const total = typeof info.total === 'number' && info.total > 0 ? info.total : 0;
        if (total > 0) {
          fileTotals.set(info.file, { loaded, total });
        }
        let sumLoaded = 0;
        let sumTotal = 0;
        for (const item of fileTotals.values()) {
          sumLoaded += item.loaded;
          sumTotal += item.total;
        }
        const ratio =
          sumTotal > 0
            ? Math.min(1, sumLoaded / sumTotal)
            : typeof info.progress === 'number'
              ? Math.min(1, info.progress / 100)
              : 0;
        const now = Date.now();
        if (now - lastProgressAt >= 120 || ratio >= 0.99) {
          lastProgressAt = now;
          const pct = Math.round(ratio * 100);
          const statusText = isCached
            ? `캐시된 모델 불러오는 중... ${pct}%`
            : !cacheState.cacheAvailable
              ? `모델 다운로드 중... ${pct}% (HTTP 환경 캐시 미지원)`
              : `모델 다운로드 중... ${pct}%`;
          self.postMessage({
            type: 'progress',
            jobId,
            progress: 0.16 + 0.22 * ratio,
            statusText,
          });
        }
      } else if (info.status === 'ready') {
        self.postMessage({
          type: 'progress',
          jobId,
          progress: 0.39,
          statusText: `Whisper ${modelId} 로드 완료`,
        });
      }
    },
  });

  await markModelCached(nextKey);
  cachedPipeline = transcriber;
  cachedPipelineKey = nextKey;
  return transcriber;
}

function normalizeChunks(output, sliceStartSec, sliceEndSec) {
  const sentences = [];
  const chunks = Array.isArray(output?.chunks) ? output.chunks : [];

  for (const chunk of chunks) {
    const text = String(chunk?.text || '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const ts = Array.isArray(chunk?.timestamp) ? chunk.timestamp : [];
    const relStart = typeof ts[0] === 'number' && Number.isFinite(ts[0]) ? Math.max(0, ts[0]) : 0;
    const relEnd =
      typeof ts[1] === 'number' && Number.isFinite(ts[1])
        ? Math.max(relStart + 0.3, ts[1])
        : Math.max(relStart + 0.5, sliceEndSec - sliceStartSec);
    sentences.push({
      start: Number((sliceStartSec + relStart).toFixed(2)),
      end: Number(Math.min(sliceEndSec, sliceStartSec + relEnd).toFixed(2)),
      text,
    });
  }

  if (sentences.length === 0) {
    const fallbackText = String(output?.text || '').replace(/\s+/g, ' ').trim();
    if (fallbackText) {
      sentences.push({
        start: Number(sliceStartSec.toFixed(2)),
        end: Number(sliceEndSec.toFixed(2)),
        text: fallbackText,
      });
    }
  }

  return sentences;
}

async function runTranscription(payload) {
  const {
    jobId,
    pcm16k,
    sampleRate,
    modelId,
    language,
    forceDevice,
    startOffset = 0,
    initialSentences = [],
  } = payload;
  const totalSamples = pcm16k.length;
  const totalSec = totalSamples / sampleRate;

  const gpu = forceDevice === 'wasm' ? { supported: false, hasF16: false } : await detectWebGpu();
  let activeDevice = forceDevice === 'wasm' ? 'wasm' : gpu.supported ? 'webgpu' : 'wasm';
  let transcriber = null;

  try {
    transcriber = await getTranscriber(modelId, activeDevice, gpu.hasF16, jobId);
  } catch (err) {
    if (activeDevice === 'webgpu') {
      // Terminate/recreate worker from main thread so transformers.js's internal
      // webInitChain/webInferenceChain is never left in a rejected state.
      self.postMessage({
        type: 'fallback_wasm',
        jobId,
        nextOffset: startOffset,
        sentences: Array.isArray(initialSentences) ? initialSentences : [],
        reason: err instanceof Error ? err.message : String(err),
      });
      return;
    }
    throw err;
  }

  if (cancelledJobIds.has(jobId)) {
    self.postMessage({ type: 'cancelled', jobId });
    return;
  }

  const allSentences = Array.isArray(initialSentences) ? initialSentences.slice() : [];
  let offset =
    Number.isFinite(startOffset) && startOffset > 0
      ? Math.min(startOffset, totalSamples)
      : 0;

  while (offset < totalSamples) {
    if (cancelledJobIds.has(jobId)) {
      self.postMessage({ type: 'cancelled', jobId });
      return;
    }

    const sliceSec = activeDevice === 'wasm' ? WASM_SLICE_SEC : SLICE_SEC;
    const endOffset = Math.min(offset + sliceSec * sampleRate, totalSamples);
    const slice = pcm16k.subarray(offset, endOffset);
    const sliceStartSec = offset / sampleRate;
    const sliceEndSec = endOffset / sampleRate;

    const progressBefore = 0.4 + 0.58 * (sliceStartSec / Math.max(1, totalSec));
    self.postMessage({
      type: 'progress',
      jobId,
      progress: progressBefore,
      statusText: `음성 인식 중 (${activeDevice.toUpperCase()}) · ${Math.floor(sliceStartSec / 60)}분/${Math.max(1, Math.ceil(totalSec / 60))}분`,
    });

    const inferOpts = {
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: true,
      task: 'transcribe',
      ...(language && language !== 'auto' ? { language } : {}),
    };

    let output;
    try {
      output = await transcriber(slice, inferOpts);
    } catch (inferErr) {
      if (activeDevice === 'webgpu') {
        self.postMessage({
          type: 'fallback_wasm',
          jobId,
          nextOffset: offset,
          sentences: allSentences.slice(),
          reason: inferErr instanceof Error ? inferErr.message : String(inferErr),
        });
        return;
      }
      throw inferErr;
    }

    if (cancelledJobIds.has(jobId)) {
      self.postMessage({ type: 'cancelled', jobId });
      return;
    }

    const sliceSentences = normalizeChunks(output, sliceStartSec, sliceEndSec);
    if (sliceSentences.length > 0) {
      allSentences.push(...sliceSentences);
    }

    const progressAfter = 0.4 + 0.58 * Math.min(1, sliceEndSec / Math.max(1, totalSec));
    self.postMessage({
      type: 'partial',
      jobId,
      sentences: allSentences.slice(),
      progress: progressAfter,
      statusText: `음성 인식 중 (${activeDevice.toUpperCase()}) · ${Math.round(progressAfter * 100)}%`,
    });

    offset = endOffset;
  }

  self.postMessage({
    type: 'done',
    jobId,
    sentences: allSentences,
    audioDuration: totalSec,
    backend: activeDevice,
  });
}

self.onmessage = async (event) => {
  const msg = event.data;
  if (!msg || !msg.type) return;

  if (msg.type === 'cancel') {
    if (msg.jobId) {
      cancelledJobIds.add(msg.jobId);
    }
    return;
  }

  if (msg.type === 'transcribe') {
    const { jobId } = msg;
    cancelledJobIds.delete(jobId);
    try {
      await runTranscription(msg);
    } catch (err) {
      if (cancelledJobIds.has(jobId)) {
        self.postMessage({ type: 'cancelled', jobId });
      } else {
        self.postMessage({
          type: 'error',
          jobId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    } finally {
      cancelledJobIds.delete(jobId);
    }
  }
};
