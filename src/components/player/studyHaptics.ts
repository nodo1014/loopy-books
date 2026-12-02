import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

export type StudyHapticKind =
  | 'light'
  | 'medium'
  | 'success'
  | 'warning'
  | 'selection';

/**
 * Eyes-free study mode feedback.
 * Haptics are best-effort: unsupported devices/web silently ignore failures.
 */
export function fireStudyHaptic(kind: StudyHapticKind): void {
  if (Platform.OS === 'web') return;

  let promise: Promise<void>;
  switch (kind) {
    case 'medium':
      promise = Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      break;
    case 'success':
      promise = Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Success
      );
      break;
    case 'warning':
      promise = Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Warning
      );
      break;
    case 'selection':
      promise = Haptics.selectionAsync();
      break;
    case 'light':
    default:
      promise = Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      break;
  }

  void promise.catch(() => {
    // Haptics can be unavailable (web, unsupported hardware, battery saver).
  });
}
