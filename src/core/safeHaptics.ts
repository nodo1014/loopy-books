import { LogBox } from 'react-native';
import * as Haptics from 'expo-haptics';

/**
 * Android Expo Go 등 Haptics 네이티브 모듈이 비활성화된 환경에서
 * UnavailabilityError / Uncaught (in promise) LogBox 경고가 화면을 가리지 않도록 무시합니다.
 */
LogBox.ignoreLogs([
  /expo-haptics/i,
  /UnavailabilityError.*Haptic/i,
  /Uncaught \(in promise.*Haptic/i,
  /Possible Unhandled Promise Rejection.*Haptic/i,
]);

export const ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle;
export const NotificationFeedbackType = Haptics.NotificationFeedbackType;
export const AndroidHaptics = Haptics.AndroidHaptics;

export async function impactAsync(
  style: Haptics.ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle.Medium
): Promise<void> {
  try {
    await Haptics.impactAsync(style);
  } catch {}
}

export async function notificationAsync(
  type: Haptics.NotificationFeedbackType = Haptics.NotificationFeedbackType.Success
): Promise<void> {
  try {
    await Haptics.notificationAsync(type);
  } catch {}
}

export async function selectionAsync(): Promise<void> {
  try {
    await Haptics.selectionAsync();
  } catch {}
}

export async function performAndroidHapticsAsync(type: Haptics.AndroidHaptics): Promise<void> {
  try {
    await Haptics.performAndroidHapticsAsync(type);
  } catch {}
}
