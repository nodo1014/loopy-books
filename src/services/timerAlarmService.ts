import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import * as FileSystem from 'expo-file-system/legacy';
import { AudioModule } from 'expo-audio';

// 8000Hz 8-bit 모노 PCM WAV 포맷으로 인코딩된 경쾌한 2음 디지털 알람 ("삐-빅!") Base64 데이터
// - 1차 비프: 1046Hz (C6) 120ms
// - 무음 간격: 40ms
// - 2차 비프: 1318Hz (E6) 160ms
const BEEP_WAV_BASE64 = (() => {
  const sampleRate = 8000;
  const numChannels = 1;
  const bitsPerSample = 8;
  const duration = 0.36; // 360ms
  const numSamples = Math.floor(sampleRate * duration);
  const dataSize = numSamples;

  const buffer = new Uint8Array(44 + dataSize);

  // RIFF 헤더
  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      buffer[offset + i] = str.charCodeAt(i);
    }
  };
  const writeUint32LE = (offset: number, value: number) => {
    buffer[offset] = value & 0xff;
    buffer[offset + 1] = (value >> 8) & 0xff;
    buffer[offset + 2] = (value >> 16) & 0xff;
    buffer[offset + 3] = (value >> 24) & 0xff;
  };
  const writeUint16LE = (offset: number, value: number) => {
    buffer[offset] = value & 0xff;
    buffer[offset + 1] = (value >> 8) & 0xff;
  };

  writeString(0, 'RIFF');
  writeUint32LE(4, 36 + dataSize);
  writeString(8, 'WAVE');

  // fmt 서브청크
  writeString(12, 'fmt ');
  writeUint32LE(16, 16); // PCM 청크 크기
  writeUint16LE(20, 1); // PCM 포맷 (1)
  writeUint16LE(22, numChannels);
  writeUint32LE(24, sampleRate);
  writeUint32LE(28, sampleRate * numChannels * (bitsPerSample / 8));
  writeUint16LE(32, numChannels * (bitsPerSample / 8));
  writeUint16LE(34, bitsPerSample);

  // data 서브청크
  writeString(36, 'data');
  writeUint32LE(40, dataSize);

  // PCM 샘플 데이터 작성 (8비트 unsigned PCM: 128이 무음/중앙)
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;
    if (t < 0.12) {
      // 1차 비프: 1046Hz (C6)
      const env = Math.min(1, Math.min(t / 0.01, (0.12 - t) / 0.02));
      sample = Math.sin(2 * Math.PI * 1046 * t) * 0.7 * env;
    } else if (t >= 0.16 && t < 0.32) {
      // 2차 비프: 1318Hz (E6)
      const t2 = t - 0.16;
      const env = Math.min(1, Math.min(t2 / 0.01, (0.16 - t2) / 0.03));
      sample = Math.sin(2 * Math.PI * 1318 * t) * 0.75 * env;
    }
    const byteVal = Math.floor(128 + sample * 127);
    buffer[44 + i] = Math.max(0, Math.min(255, byteVal));
  }

  // Base64 인코딩
  let binary = '';
  const len = buffer.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(buffer[i]);
  }
  return typeof btoa === 'function' ? btoa(binary) : Buffer.from(binary, 'binary').toString('base64');
})();

let cachedWavFileUri: string | null = null;
let isPreparingFile = false;

// 네이티브용 WAV 캐시 파일 준비
async function ensureAlarmFileAsync(): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  if (cachedWavFileUri) return cachedWavFileUri;
  if (isPreparingFile) return null;

  try {
    isPreparingFile = true;
    const targetUri = `${FileSystem.cacheDirectory}timer_digital_alarm.wav`;
    const info = await FileSystem.getInfoAsync(targetUri);
    if (!info.exists) {
      await FileSystem.writeAsStringAsync(targetUri, BEEP_WAV_BASE64, {
        encoding: FileSystem.EncodingType.Base64,
      });
    }
    cachedWavFileUri = targetUri;
    return targetUri;
  } catch (error) {
    console.warn('[TimerAlarm] Failed to create alarm wav file:', error);
    return null;
  } finally {
    isPreparingFile = false;
  }
}

// 앱 실행 시 백그라운드에서 파일 미리 생성
void ensureAlarmFileAsync();

/**
 * ⭐️ 타이머 완료 시 디지털 알람음("삐-빅!") 및 햅틱 진동 재생
 */
export async function playTimerAlarmSound(): Promise<void> {
  // 1. 촉각 피드백 (연속 성공 햅틱)
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setTimeout(() => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    }, 180);
  } catch {}

  // 2. 청각 피드백: 웹 환경인 경우 Web Audio API로 0ms 레이턴시 비프 재생
  if (Platform.OS === 'web') {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const now = ctx.currentTime;

        // 1차 비프 (1046Hz)
        const osc1 = ctx.createOscillator();
        const gain1 = ctx.createGain();
        osc1.frequency.setValueAtTime(1046, now);
        gain1.gain.setValueAtTime(0.3, now);
        gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc1.connect(gain1);
        gain1.connect(ctx.destination);
        osc1.start(now);
        osc1.stop(now + 0.12);

        // 2차 비프 (1318Hz)
        const osc2 = ctx.createOscillator();
        const gain2 = ctx.createGain();
        osc2.frequency.setValueAtTime(1318, now + 0.16);
        gain2.gain.setValueAtTime(0.32, now + 0.16);
        gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
        osc2.connect(gain2);
        gain2.connect(ctx.destination);
        osc2.start(now + 0.16);
        osc2.stop(now + 0.32);
        return;
      }
    } catch {}
  }

  // 3. 청각 피드백: 네이티브 환경인 경우 캐시된 WAV 파일 재생
  try {
    const fileUri = await ensureAlarmFileAsync();
    if (!fileUri) return;

    const AudioPlayerClass = (AudioModule as unknown as {
      AudioPlayer: new (
        source: { uri: string },
        updateInterval: number,
        keepAudioSessionActive: boolean,
        preferredForwardBufferDuration: number,
        allowsExternalPlayback: boolean
      ) => { play: () => void; release: () => void };
    }).AudioPlayer;

    const player = new AudioPlayerClass({ uri: fileUri }, 500, false, 0, true);
    player.play();

    // 재생 완료 후(500ms) 메모리 해제
    setTimeout(() => {
      try {
        player.release();
      } catch {}
    }, 600);
  } catch (error) {
    console.warn('[TimerAlarm] Failed to play native audio alarm:', error);
  }
}
