import React from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import {
  requireNativeModule,
  requireNativeViewManager,
  type EventSubscription,
} from 'expo-modules-core';

export type SoundDetectionSensitivity =
  | 'noisy'
  | 'normal'
  | 'quiet';

export interface VadSegment {
  id: string;
  start: number;
  end: number;
}

export interface VadAnalysisResult {
  mediaKey: string;
  duration: number;
  sampleRate: number;
  noiseFloorDb: number;
  segments: VadSegment[];
}

export interface PartialSegmentsEvent {
  mediaKey: string;
  progress: number;
  segments: VadSegment[];
}

export interface AnalysisProgressEvent {
  mediaKey: string;
  progress: number;
}

export interface TranscriptionSegment {
  start: number;
  end: number;
  text: string;
}

export interface TranscriptionResult {
  vttText: string;
  srtText: string;
  sentences: TranscriptionSegment[];
  audioDuration?: number;
}

export interface TranscriptionProgressEvent {
  progress: number;
  statusText: string;
}

export interface TranscriptionPartialEvent {
  sentences: TranscriptionSegment[];
}

export interface DeviceCapabilityResult {
  isUltraLowMemoryDevice: boolean;
  isLowMemoryDevice: boolean;
  physicalMemoryGB: number;
  supportedLocales: Array<{
    identifier: string;
    displayName: string;
    supportsOnDevice: boolean;
  }>;
}

export interface TimelineSelectEvent {
  nativeEvent: {
    time: number;
    segmentIndex: number;
  };
}

export interface TimelineScrubEvent {
  nativeEvent: {
    time: number;
    phase: 'changed' | 'ended';
  };
}

export interface SpeaterTimelineViewProps {
  style?: StyleProp<ViewStyle>;
  mediaKey: string;
  segments: VadSegment[];
  currentTime: number;
  isPlaying: boolean;
  playbackRate: number;
  duration: number;
  isLight: boolean;
  segmentRepeatEnabled: boolean;
  abLoopStart: number;
  abLoopEnd: number;
  bookmarks: number[];
  visibleDuration?: number;
  /** iOS 내부용: setTimelineSegments로 전달한 세그먼트 버전 */
  segmentsVersion?: number;
  seekSnap?: { time: number; seq: number } | null;
  onSelectTime?: (event: TimelineSelectEvent) => void;
  onScrubTime?: (event: TimelineScrubEvent) => void;
  onLongPressWaveform?: () => void;
}

export interface HardwareKeyEvent {
  key: 'a' | 'd' | 's' | 'space' | 'left' | 'right' | 'escape';
  repeat?: boolean;
}

export type OnDeviceTranslationStatus = 'installed' | 'supported' | 'unsupported';

interface NativeSpeaterVadModule {
  analyzeAudioAsync(
    localUri: string,
    mediaKey: string,
    sensitivity: SoundDetectionSensitivity,
    targetDuration: number
  ): Promise<VadAnalysisResult>;
  resegmentAsync(
    mediaKey: string,
    sensitivity: SoundDetectionSensitivity,
    targetDuration: number
  ): Promise<VadSegment[]>;
  getCachedSegmentsAsync(
    mediaKey: string,
    sensitivity: SoundDetectionSensitivity,
    targetDuration: number
  ): Promise<VadSegment[] | null>;
  hasCachedWaveform(mediaKey: string): boolean;
  setTimelineSegments?(version: number, segments: VadSegment[]): void;
  cancelAnalysis(mediaKey?: string | null): void;
  clearCacheAsync(): Promise<void>;
  getDeviceCapabilityAsync(): Promise<DeviceCapabilityResult>;
  transcribeAudioAsync(
    localUri: string,
    localeIdentifier: string
  ): Promise<TranscriptionResult>;
  cancelTranscription(): void;
  prepareTranscriptionChunksAsync?(localUri: string): Promise<{
    chunks: { start: number; end: number }[];
    audioDuration: number;
  }>;
  exportChunkToWavAsync?(
    localUri: string,
    startSec: number,
    endSec: number
  ): Promise<string>;
  getTranslationStatusAsync?(
    sourceLang: string | null,
    targetLang: string,
    sampleText: string | null
  ): Promise<OnDeviceTranslationStatus>;
  prepareTranslationPackAsync?(
    sourceLang: string,
    targetLang: string
  ): Promise<OnDeviceTranslationStatus>;
  translateOnDeviceAsync?(
    texts: string[],
    sourceLang: string | null,
    targetLang: string,
    allowDownloadPrompt: boolean
  ): Promise<string[]>;
  addListener?: (
    eventName:
      | 'onPartialSegments'
      | 'onAnalysisProgress'
      | 'onTranscriptionProgress'
      | 'onTranscriptionPartial'
      | 'onHardwareKeyDown',
    listener: (event: any) => void
  ) => EventSubscription;
}

let cachedModule: NativeSpeaterVadModule | null | undefined;
let cachedView: React.ComponentType<SpeaterTimelineViewProps> | null | undefined;

const isNativePlatform = (): boolean => Platform.OS === 'ios' || Platform.OS === 'android';

function getNativeModule(): NativeSpeaterVadModule | null {
  if (!isNativePlatform()) return null;
  if (cachedModule !== undefined) return cachedModule;
  try {
    cachedModule = requireNativeModule<NativeSpeaterVadModule>('SpeaterVad');
  } catch {
    cachedModule = null;
  }
  return cachedModule;
}

function getNativeView(): React.ComponentType<SpeaterTimelineViewProps> | null {
  if (!isNativePlatform()) return null;
  if (cachedView !== undefined) return cachedView;
  try {
    cachedView = requireNativeViewManager<SpeaterTimelineViewProps>(
      'SpeaterVad',
      'SpeaterTimelineView'
    );
  } catch {
    cachedView = null;
  }
  return cachedView;
}

export const isSpeaterVadSupported = (): boolean => isNativePlatform() && getNativeModule() != null;

export async function analyzeAudioAsync(
  localUri: string,
  mediaKey: string,
  sensitivity: SoundDetectionSensitivity = 'normal',
  targetDuration = 3.0
): Promise<VadAnalysisResult | null> {
  const mod = getNativeModule();
  if (!mod) return null;
  return mod.analyzeAudioAsync(localUri, mediaKey, sensitivity, targetDuration);
}

export async function resegmentAsync(
  mediaKey: string,
  sensitivity: SoundDetectionSensitivity = 'normal',
  targetDuration = 3.0
): Promise<VadSegment[]> {
  const mod = getNativeModule();
  if (!mod) return [];
  return mod.resegmentAsync(mediaKey, sensitivity, targetDuration);
}

export async function getCachedSegmentsAsync(
  mediaKey: string,
  sensitivity: SoundDetectionSensitivity = 'normal',
  targetDuration = 3.0
): Promise<VadSegment[] | null> {
  const mod = getNativeModule();
  if (!mod) return null;
  return mod.getCachedSegmentsAsync(mediaKey, sensitivity, targetDuration);
}

export function hasCachedWaveform(mediaKey: string): boolean {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return mod.hasCachedWaveform(mediaKey);
  } catch {
    return false;
  }
}

export function cancelAnalysis(mediaKey?: string | null): void {
  const mod = getNativeModule();
  if (!mod) return;
  try {
    mod.cancelAnalysis(mediaKey ?? null);
  } catch {
    // ignore
  }
}

export async function clearVadCacheAsync(): Promise<void> {
  const mod = getNativeModule();
  if (!mod) return;
  await mod.clearCacheAsync();
}

export function addPartialSegmentsListener(
  listener: (event: PartialSegmentsEvent) => void
): EventSubscription | null {
  const mod = getNativeModule();
  if (!mod || typeof mod.addListener !== 'function') return null;
  return mod.addListener('onPartialSegments', listener);
}

/** 병렬 분석 청크 진행률 (0 ~ 0.98). 최종 1.0 은 analyzeAudioAsync resolve 시점에 설정된다. */
export function addAnalysisProgressListener(
  listener: (event: AnalysisProgressEvent) => void
): EventSubscription | null {
  const mod = getNativeModule();
  if (!mod || typeof mod.addListener !== 'function') return null;
  return mod.addListener('onAnalysisProgress', listener);
}

export async function getDeviceCapabilityAsync(): Promise<DeviceCapabilityResult | null> {
  const mod = getNativeModule();
  if (!mod || typeof mod.getDeviceCapabilityAsync !== 'function') return null;
  try {
    return await mod.getDeviceCapabilityAsync();
  } catch {
    return null;
  }
}

export async function transcribeAudioAsync(
  localUri: string,
  localeIdentifier = 'en-US'
): Promise<TranscriptionResult | null> {
  const mod = getNativeModule();
  if (!mod || typeof mod.transcribeAudioAsync !== 'function') return null;
  return mod.transcribeAudioAsync(localUri, localeIdentifier);
}

export function cancelTranscription(): void {
  const mod = getNativeModule();
  if (!mod || typeof mod.cancelTranscription !== 'function') return;
  try {
    mod.cancelTranscription();
  } catch {
    // ignore
  }
}

export async function prepareTranscriptionChunksAsync(
  localUri: string
): Promise<{ chunks: { start: number; end: number }[]; audioDuration: number } | null> {
  if (!isNativePlatform()) return null;
  const mod = getNativeModule();
  if (!mod || typeof mod.prepareTranscriptionChunksAsync !== 'function') return null;
  return mod.prepareTranscriptionChunksAsync(localUri);
}

export async function exportChunkToWavAsync(
  localUri: string,
  startSec: number,
  endSec: number
): Promise<string | null> {
  if (!isNativePlatform()) return null;
  const mod = getNativeModule();
  if (!mod || typeof mod.exportChunkToWavAsync !== 'function') return null;
  return mod.exportChunkToWavAsync(localUri, startSec, endSec);
}

export async function getTranslationStatusAsync(
  sourceLang: string | null,
  targetLang: string,
  sampleText: string | null = null
): Promise<OnDeviceTranslationStatus> {
  if (!isNativePlatform()) return 'unsupported';
  const mod = getNativeModule();
  if (!mod || typeof mod.getTranslationStatusAsync !== 'function') {
    return 'unsupported';
  }
  try {
    return await mod.getTranslationStatusAsync(sourceLang, targetLang, sampleText);
  } catch {
    return 'unsupported';
  }
}

export async function prepareTranslationPackAsync(
  sourceLang: string,
  targetLang: string
): Promise<OnDeviceTranslationStatus> {
  if (!isNativePlatform()) return 'unsupported';
  const mod = getNativeModule();
  if (!mod || typeof mod.prepareTranslationPackAsync !== 'function') {
    throw new Error('온디바이스 번역 네이티브 모듈을 사용할 수 없습니다.');
  }
  return mod.prepareTranslationPackAsync(sourceLang, targetLang);
}

export async function translateOnDeviceAsync(
  texts: string[],
  sourceLang: string | null,
  targetLang: string,
  allowDownloadPrompt = false
): Promise<string[]> {
  if (!isNativePlatform()) {
    throw new Error('온디바이스 번역은 iOS 18 이상 또는 Android 기기에서만 지원됩니다.');
  }
  const mod = getNativeModule();
  if (!mod || typeof mod.translateOnDeviceAsync !== 'function') {
    throw new Error('온디바이스 번역 네이티브 모듈을 사용할 수 없습니다.');
  }
  return mod.translateOnDeviceAsync(texts, sourceLang, targetLang, allowDownloadPrompt);
}

export function addTranscriptionProgressListener(
  listener: (event: TranscriptionProgressEvent) => void
): EventSubscription | null {
  const mod = getNativeModule();
  if (!mod || typeof mod.addListener !== 'function') return null;
  return mod.addListener('onTranscriptionProgress', listener);
}

export function addTranscriptionPartialListener(
  listener: (event: TranscriptionPartialEvent) => void
): EventSubscription | null {
  const mod = getNativeModule();
  if (!mod || typeof mod.addListener !== 'function') return null;
  return mod.addListener('onTranscriptionPartial', listener);
}

export function addHardwareKeyDownListener(
  listener: (event: HardwareKeyEvent) => void
): EventSubscription | null {
  const mod = getNativeModule();
  if (!mod || typeof mod.addListener !== 'function') return null;
  return mod.addListener('onHardwareKeyDown', listener);
}

// Expo Fabric 뷰는 어떤 prop이 바뀌어도 전체 props를 네이티브로 재변환/재전달한다.
// currentTime이 10Hz로 갱신될 때마다 수백~수천 개 segments 배열이 메인 스레드에서
// 변환·파싱·비교되어 파형 스크롤이 툭툭 끊기므로, iOS에서는 segments를 버전 단위로
// 한 번만 네이티브 저장소에 넘기고 prop에는 정수 버전만 싣는다.
let timelineSegmentsVersionSeq = Date.now() % 1_000_000_000;
let lastPublishedSegments: { segments: VadSegment[]; version: number } | null = null;

function publishTimelineSegments(segments: VadSegment[]): number {
  if (!isNativePlatform()) return -1;
  const mod = getNativeModule();
  if (!mod || typeof mod.setTimelineSegments !== 'function') return -1;
  if (lastPublishedSegments?.segments === segments) return lastPublishedSegments.version;
  timelineSegmentsVersionSeq += 1;
  // 동기 함수: Fabric 커밋이 메인 스레드에 도달하기 전에 저장이 끝난다
  mod.setTimelineSegments(timelineSegmentsVersionSeq, segments);
  lastPublishedSegments = { segments, version: timelineSegmentsVersionSeq };
  return timelineSegmentsVersionSeq;
}

export function SpeaterTimelineView(props: SpeaterTimelineViewProps): React.ReactElement {
  const NativeView = getNativeView();
  const { segments } = props;
  const segmentsVersion = React.useMemo(() => publishTimelineSegments(segments), [segments]);

  if (!NativeView) {
    return React.createElement(View, { style: props.style });
  }
  if (segmentsVersion >= 0) {
    const nativeProps: Omit<SpeaterTimelineViewProps, 'segments'> & { segments?: VadSegment[] } = {
      ...props,
      segmentsVersion,
    };
    delete nativeProps.segments;
    return React.createElement(NativeView, nativeProps as SpeaterTimelineViewProps);
  }
  return React.createElement(NativeView, props);
}
