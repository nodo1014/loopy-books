import { ActionSheetIOS, Alert, Platform } from 'react-native';

export interface ActionSheetOption {
  label: string;
  destructive?: boolean;
  selected?: boolean;
  onPress: () => void;
}

export interface ActionSheetConfig {
  title?: string;
  message?: string;
  options: ActionSheetOption[];
  cancelLabel?: string;
}

type ActionSheetListener = (config: ActionSheetConfig) => void;

const listeners = new Set<ActionSheetListener>();

export function subscribeWebActionSheet(listener: ActionSheetListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Show a single-button notice dialog across iOS, Android, and Web. */
export function showPlatformAlert(
  title: string,
  message?: string,
  onOk?: () => void
): void {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && typeof window.alert === 'function') {
      window.alert(message ? `${title}\n\n${message}` : title);
    }
    onOk?.();
    return;
  }
  Alert.alert(
    title,
    message,
    onOk ? [{ text: '확인', onPress: onOk }] : undefined
  );
}

/** Show a confirm/cancel dialog across iOS, Android, and Web. */
export function showPlatformConfirm({
  title,
  message,
  confirmLabel = '확인',
  cancelLabel = '취소',
  destructive = false,
  onConfirm,
}: {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
}): void {
  if (Platform.OS === 'web') {
    const promptText = message ? `${title}\n\n${message}` : title;
    const confirmed =
      typeof window !== 'undefined' && typeof window.confirm === 'function'
        ? window.confirm(promptText)
        : true;
    if (confirmed) {
      onConfirm();
    }
    return;
  }
  Alert.alert(title, message, [
    { text: cancelLabel, style: 'cancel' },
    {
      text: confirmLabel,
      style: destructive ? 'destructive' : 'default',
      onPress: onConfirm,
    },
  ]);
}

/** Show a multi-option action sheet across iOS, Android, and Web. */
export function showPlatformActionSheet(config: ActionSheetConfig): void {
  const { title, message, options, cancelLabel = '취소' } = config;
  if (options.length === 0) return;

  if (Platform.OS === 'ios') {
    const destructiveIndex = options.findIndex((opt) => opt.destructive);
    const labels = [...options.map((opt) => opt.label), cancelLabel];
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        message,
        options: labels,
        cancelButtonIndex: labels.length - 1,
        ...(destructiveIndex >= 0
          ? { destructiveButtonIndex: destructiveIndex }
          : {}),
      },
      (idx) => {
        const picked = options[idx];
        if (picked) picked.onPress();
      }
    );
    return;
  }

  if (Platform.OS === 'web') {
    for (const listener of listeners) {
      listener({ title, message, options, cancelLabel });
      return;
    }
    return;
  }

  Alert.alert(
    title || '',
    message,
    [
      ...options.map((opt) => ({
        text: opt.label,
        style: (opt.destructive ? 'destructive' : 'default') as
          | 'destructive'
          | 'default',
        onPress: opt.onPress,
      })),
      { text: cancelLabel, style: 'cancel' },
    ],
    { cancelable: true }
  );
}
