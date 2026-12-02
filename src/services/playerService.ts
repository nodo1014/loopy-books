import { Platform } from 'react-native';
import {
  requestNotificationPermissionsAsync,
  setAudioModeAsync,
} from 'expo-audio';

let inFlightSetup: Promise<void> | null = null;
let setupCompleted = false;
let notificationPermissionRequested = false;

export function isPlayerSetupCompleted(): boolean {
  return setupCompleted;
}

export function ensurePlayerSetup(force = false): Promise<void> {
  if (Platform.OS === 'android' && !notificationPermissionRequested) {
    notificationPermissionRequested = true;
    void requestNotificationPermissionsAsync().catch(() => {
      // Non-fatal: Android <= 12 or user dismissed prompt
    });
  }

  if (setupCompleted && !force) {
    return Promise.resolve();
  }
  if (inFlightSetup && !force) {
    return inFlightSetup;
  }

  const run = setAudioModeAsync({
    playsInSilentMode: true,
    shouldPlayInBackground: true,
    interruptionMode: 'doNotMixPersistent',
  })
    .then(() => {
      setupCompleted = true;
    })
    .catch((err) => {
      setupCompleted = false;
      if (__DEV__) {
        console.warn('[playerService] setAudioModeAsync failed:', err);
      }
    })
    .finally(() => {
      if (inFlightSetup === run) {
        inFlightSetup = null;
      }
    });

  inFlightSetup = run;
  return run;
}
