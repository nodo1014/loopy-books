export interface SleepTimerExpireOptions {
  autoStopMedia: boolean;
  grayscaleScreen: boolean;
}

type SleepTimerExpireCallback = (options: SleepTimerExpireOptions) => void;
type SleepTimerRestoreCallback = () => void;

const expireListeners: Set<SleepTimerExpireCallback> = new Set();
const restoreListeners: Set<SleepTimerRestoreCallback> = new Set();

let isAutoStopMediaEnabled = true; // 🌙 취침 예약(종료 시 미디어 자동 정지) 기본 ON
let isGrayscaleOnExpireEnabled = false; // 🖤 취침 예약(종료 시 화면 흑백화) 옵션 (기본 OFF)
let isCurrentlyGrayscale = false;

export const SleepTimerManager = {
  isAutoStopMediaEnabled(): boolean {
    return isAutoStopMediaEnabled;
  },
  setAutoStopMedia(enabled: boolean) {
    isAutoStopMediaEnabled = enabled;
  },
  isGrayscaleOnExpireEnabled(): boolean {
    return isGrayscaleOnExpireEnabled;
  },
  setGrayscaleOnExpire(enabled: boolean) {
    isGrayscaleOnExpireEnabled = enabled;
  },
  isCurrentlyGrayscale(): boolean {
    return isCurrentlyGrayscale;
  },
  registerExpireHandler(callback: SleepTimerExpireCallback): () => void {
    expireListeners.add(callback);
    return () => {
      expireListeners.delete(callback);
    };
  },
  registerRestoreHandler(callback: SleepTimerRestoreCallback): () => void {
    restoreListeners.add(callback);
    return () => {
      restoreListeners.delete(callback);
    };
  },
  triggerExpire() {
    if (isGrayscaleOnExpireEnabled) {
      isCurrentlyGrayscale = true;
    }
    expireListeners.forEach((callback) => {
      try {
        callback({
          autoStopMedia: isAutoStopMediaEnabled,
          grayscaleScreen: isGrayscaleOnExpireEnabled,
        });
      } catch (err) {
        console.warn('[SleepTimerManager] expire callback error:', err);
      }
    });
  },
  restoreScreen() {
    if (!isCurrentlyGrayscale) return;
    isCurrentlyGrayscale = false;
    restoreListeners.forEach((callback) => {
      try {
        callback();
      } catch (err) {
        console.warn('[SleepTimerManager] restore callback error:', err);
      }
    });
  },
};
