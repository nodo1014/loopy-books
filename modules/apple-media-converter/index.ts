import { Platform } from 'react-native';
import { requireNativeModule } from 'expo-modules-core';

export interface MediaInspectResult {
  success: boolean;
  isPlayable: boolean;
  canRemux: boolean;
  hasVideo: boolean;
  hasAudio: boolean;
  videoCodec?: string;
  audioCodec?: string;
  duration?: number;
  width?: number;
  height?: number;
  frameRate?: number;
  sampleRate?: number;
  channels?: number;
  bitrate?: number;
  bitDepth?: number;
  error?: string;
}

export interface RemuxResult {
  success: boolean;
  outputUri?: string;
  filePath?: string;
  fileName?: string;
  fileSize?: number;
  duration?: number;
  format?: string;
  error?: string;
}

export interface AudioExtractResult {
  success: boolean;
  outputUri?: string;
  filePath?: string;
  fileName?: string;
  fileSize?: number;
  duration?: number;
  format?: string;
  bitrate?: string;
  error?: string;
}

export interface AudioBoostResult {
  success: boolean;
  outputUri?: string;
  filePath?: string;
  fileName?: string;
  fileSize?: number;
  duration?: number;
  gainDb?: number;
  error?: string;
}

export interface AudioMetadataResult {
  success: boolean;
  title?: string;
  artist?: string;
  album?: string;
  artworkUri?: string;
  lyrics?: string;
  audioCodec?: string;
  sampleRate?: number;
  channels?: number;
  bitrate?: number;
  bitDepth?: number;
  error?: string;
}

// 네이티브 모듈 로드 (안전한 폴백 제공)
let NativeModule: any = null;
try {
  if (Platform.OS === 'ios') {
    NativeModule = requireNativeModule('AppleMediaConverter');
  }
} catch {
  NativeModule = null;
}

/**
 * 애플 비디오툴박스 / AVFoundation 네이티브 하드웨어 모듈 사용 가능 여부
 */
export function isAppleMediaConverterAvailable(): boolean {
  return NativeModule !== null;
}

/**
 * 1. 미디어 코덱 및 하드웨어 가속 가능 여부 검사
 */
export async function inspectMedia(fileUri: string): Promise<MediaInspectResult> {
  if (!fileUri || typeof fileUri !== 'string') {
    return {
      success: false,
      isPlayable: false,
      canRemux: false,
      hasVideo: false,
      hasAudio: false,
      error: '유효하지 않은 파일 경로',
    };
  }

  // ⭐️ 원격 스트리밍 주소(HTTP/HTTPS)는 AVFoundation 로컬 파일 분석 대상이 아니므로 건너뜁니다.
  if (fileUri.startsWith('http://') || fileUri.startsWith('https://')) {
    return {
      success: true,
      isPlayable: true,
      canRemux: false,
      hasVideo: true,
      hasAudio: true,
    };
  }

  if (NativeModule?.inspectMediaAsync) {
    try {
      return await NativeModule.inspectMediaAsync(fileUri);
    } catch (e: any) {
      return {
        success: false,
        isPlayable: false,
        canRemux: false,
        hasVideo: false,
        hasAudio: false,
        error: e?.message || '검사 중 오류 발생',
      };
    }
  }

  // JS 폴백 (확장자 기반 추론)
  const ext = (fileUri.split('.').pop() || '').toLowerCase();
  const isDirectPlayable = ['mp4', 'm4v', 'mov', 'mp3', 'm4a', 'wav'].includes(ext);
  const isRemuxCandidate = ['mkv', 'avi', 'ts', 'webm', 'flv'].includes(ext);

  return {
    success: true,
    isPlayable: isDirectPlayable,
    canRemux: isRemuxCandidate,
    hasVideo: !['mp3', 'm4a', 'wav', 'flac', 'aac'].includes(ext),
    hasAudio: true,
    videoCodec: isDirectPlayable ? 'h264/hevc' : 'unknown',
    audioCodec: 'aac/pcm',
  };
}

/**
 * 2. 애플 비디오툴박스 초고속 리먹스 (Passthrough: 재인코딩 0%, 100% 무손실)
 * MKV, AVI, TS, WebM 등 컨테이너 속 H.264/HEVC 스트림을 MP4/MOV로 수 초 내 변환
 */
export async function remuxToMp4(
  inputUri: string,
  outputFileName?: string
): Promise<RemuxResult> {
  if (NativeModule?.remuxToMp4Async) {
    try {
      return await NativeModule.remuxToMp4Async(inputUri, outputFileName || null);
    } catch (e: any) {
      return {
        success: false,
        error: e?.message || '비디오툴박스 리먹스 처리 오류',
      };
    }
  }

  return {
    success: false,
    error: '현재 환경에서 애플 비디오툴박스 하드웨어 모듈을 지원하지 않습니다.',
  };
}

/**
 * 3. 재생 불가 미디어에서 초고속 128k 음원 추출 (M4A / MP3)
 * 영상 코덱 미지원 시 오디오 트랙을 고속 분리하여 즉시 어학 학습 가능하도록 변환
 */
export async function extractAudio128k(
  inputUri: string,
  outputFileName?: string,
  format: 'm4a' | 'mp3' = 'mp3'
): Promise<AudioExtractResult> {
  if (NativeModule?.extractAudio128kAsync) {
    try {
      return await NativeModule.extractAudio128kAsync(inputUri, outputFileName || null, format);
    } catch (e: any) {
      return {
        success: false,
        error: e?.message || '음원 추출 처리 오류',
      };
    }
  }

  return {
    success: false,
    error: '현재 환경에서 애플 하드웨어 음원 추출 모듈을 지원하지 않습니다.',
  };
}

/**
 * 4. ⭐️ 마이크 녹음 음량 보정 + 선명도 향상 (아이폰 후처리)
 * 저역 컷 + 프레즌스 EQ + 컴프레서 + 마스터 게인(+dB)을 적용해
 * 실제 재생 음량에 가깝고 맑은 오디오(m4a)로 다시 저장합니다.
 */
export async function boostAudioForClarity(
  inputUri: string,
  outputFileName?: string,
  gainDb: number = 4
): Promise<AudioBoostResult> {
  if (NativeModule?.boostAudioAsync) {
    try {
      return await NativeModule.boostAudioAsync(inputUri, outputFileName || null, gainDb);
    } catch (e: any) {
      return {
        success: false,
        error: e?.message || '음량 보정 처리 오류',
      };
    }
  }

  return {
    success: false,
    error: '현재 환경에서 애플 음량 보정 모듈을 지원하지 않습니다.',
  };
}

/**
 * 5. ⭐️ 오디오 파일 메타데이터 & 앨범아트 & 가사 고속 추출 (AVURLAsset 기반)
 * MP3(ID3 APIC/USLT), M4A(MP4 covr/©lyr), FLAC, WAV 헤더에서 초고속 추출
 */
export async function extractAudioMetadata(
  fileUri: string
): Promise<AudioMetadataResult> {
  if (!fileUri || typeof fileUri !== 'string') {
    return {
      success: false,
      error: '유효하지 않은 파일 경로입니다.',
    };
  }

  if (NativeModule?.extractAudioMetadataAsync) {
    try {
      return await NativeModule.extractAudioMetadataAsync(fileUri);
    } catch (e: any) {
      return {
        success: false,
        error: e?.message || '오디오 메타데이터 추출 중 오류 발생',
      };
    }
  }

  return {
    success: false,
    error: '현재 환경에서 네이티브 메타데이터 추출 모듈을 지원하지 않습니다.',
  };
}

/**
 * 7. ⭐️ iOS ReplayKit 시스템 화면 방송/공유 피커 즉시 호출 (xpeater 방식)
 * Voice Recorder Pro 등에서 사용하는 시스템 오디오 직접 캡처 시스템 다이얼로그를 호출합니다.
 */
export async function triggerSystemBroadcastPicker(
  preferredExtension?: string
): Promise<{ success: boolean; error?: string }> {
  if (Platform.OS !== 'ios') {
    return { success: false, error: 'iOS에서만 지원되는 기능입니다.' };
  }

  if (NativeModule?.triggerSystemBroadcastPickerAsync) {
    try {
      return await NativeModule.triggerSystemBroadcastPickerAsync(preferredExtension || null);
    } catch (e: any) {
      return { success: false, error: e?.message || '화면 방송 피커 호출 실패' };
    }
  }

  return {
    success: false,
    error: '현재 환경에서 화면 방송 피커 네이티브 모듈을 지원하지 않습니다.',
  };
}

export interface InAppAudioRecordStartResult {
  success: boolean;
  cancelled?: boolean;
  filePath?: string;
  outputUri?: string;
  error?: string;
}

export interface InAppAudioRecordStopResult {
  success: boolean;
  discarded?: boolean;
  empty?: boolean;
  filePath?: string;
  outputUri?: string;
  fileSize?: number;
  durationMs?: number;
  bufferCount?: number;
  totalBytes?: number;
  peakAmplitude?: number;
  isSilent?: boolean;
  audioFormat?: string;
  error?: string;
}

/**
 * 8. ⭐️ ReplayKit 인앱 순수 디지털 오디오 직결 녹음 시작 (AAC 256kbps 44.1kHz Stereo)
 * - 마이크 비활성화 후 오직 앱 내부 오디오(.audioApp)만 AVAssetWriter로 직결
 * - 사용자가 화면 녹화 권한 팝업을 거절하거나 취소할 경우 cancelled: true 반환
 */
export async function startInAppAudioRecording(
  destinationUri?: string
): Promise<InAppAudioRecordStartResult> {
  if (Platform.OS !== 'ios') {
    return { success: false, error: 'iOS에서만 지원되는 기능입니다.' };
  }

  if (NativeModule?.startInAppAudioRecordingAsync) {
    try {
      return await NativeModule.startInAppAudioRecordingAsync(destinationUri || null);
    } catch (e: any) {
      return { success: false, error: e?.message || '인앱 녹음 시작 실패' };
    }
  }

  return {
    success: false,
    error: '현재 빌드에서 인앱 디지털 녹음 네이티브 모듈을 지원하지 않습니다.',
  };
}

/**
 * 9. ⭐️ ReplayKit 인앱 순수 디지털 오디오 직결 녹음 종료 및 M4A 파일 완성
 */
export async function stopInAppAudioRecording(
  discard: boolean = false
): Promise<InAppAudioRecordStopResult> {
  if (Platform.OS !== 'ios') {
    return { success: false, error: 'iOS에서만 지원되는 기능입니다.' };
  }

  if (NativeModule?.stopInAppAudioRecordingAsync) {
    try {
      return await NativeModule.stopInAppAudioRecordingAsync(discard);
    } catch (e: any) {
      return { success: false, error: e?.message || '인앱 녹음 종료 실패' };
    }
  }

  return {
    success: false,
    error: '현재 빌드에서 인앱 디지털 녹음 네이티브 모듈을 지원하지 않습니다.',
  };
}

/**
 * 10. ⭐️ ReplayKit 인앱 순수 디지털 녹음 취소 (파일 삭제)
 */
export async function cancelInAppAudioRecording(): Promise<{ success: boolean; error?: string }> {
  if (Platform.OS !== 'ios') {
    return { success: false, error: 'iOS에서만 지원되는 기능입니다.' };
  }

  if (NativeModule?.cancelInAppAudioRecordingAsync) {
    try {
      return await NativeModule.cancelInAppAudioRecordingAsync();
    } catch (e: any) {
      return { success: false, error: e?.message || '인앱 녹음 취소 실패' };
    }
  }

  return {
    success: false,
    error: '현재 빌드에서 인앱 디지털 녹음 네이티브 모듈을 지원하지 않습니다.',
  };
}

/**
 * 11. 현재 인앱 디지털 녹음 진행 여부 확인
 */
export function isInAppAudioRecordingActive(): boolean {
  if (Platform.OS !== 'ios' || !NativeModule?.isInAppAudioRecordingActive) {
    return false;
  }
  try {
    return Boolean(NativeModule.isInAppAudioRecordingActive());
  } catch {
    return false;
  }
}

export interface InAppAudioCapturePocResult {
  success: boolean;
  cancelled?: boolean;
  bufferCount?: number;
  totalBytes?: number;
  peakAmplitude?: number;
  isSilent?: boolean;
  fileSize?: number;
  outputUri?: string;
  audioFormat?: string;
  note?: string;
  error?: string;
  requestedDuration?: number;
  actualDuration?: number;
}

/**
 * 8. ⭐️ ReplayKit 인앱 순수 디지털 오디오 캡처 5초 PoC 테스트
 * - 마이크 비활성화 후 오직 `.audioApp` 버퍼만 수신
 * - AAC 고음질 256kbps로 임시 M4A 생성 후 수신 버퍼 수 및 무음 여부 정밀 반환
 */
export async function testInAppAudioCapture(
  durationSeconds: number = 5.0
): Promise<InAppAudioCapturePocResult> {
  if (Platform.OS !== 'ios') {
    return { success: false, error: 'iOS에서만 지원되는 기능입니다.' };
  }

  if (NativeModule?.testInAppAudioCaptureAsync) {
    try {
      return await NativeModule.testInAppAudioCaptureAsync(durationSeconds);
    } catch (e: any) {
      return { success: false, error: e?.message || '인앱 캡처 테스트 실패' };
    }
  }

  return {
    success: false,
    error: '현재 빌드에서 인앱 캡처 네이티브 모듈을 지원하지 않습니다 (개발 빌드 필요).',
  };
}
