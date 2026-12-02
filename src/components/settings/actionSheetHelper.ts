import { ActionSheetIOS, Alert, Platform } from 'react-native';

export interface ActionSheetOption<T> {
  label: string;
  value: T;
  destructive?: boolean;
}

export interface ActionSheetRequest<T> {
  id: number;
  title?: string;
  message?: string;
  options: readonly ActionSheetOption<T>[];
  currentValue?: T;
  cancelLabel?: string;
  onSelect: (value: T) => void;
}

type ActionSheetHandler = (request: ActionSheetRequest<any>) => void;

let activeHandler: ActionSheetHandler | null = null;
let nextRequestId = 1;

/** ActionSheetHost 마운트 시 Android/Web 공용 시트 핸들러를 등록합니다. */
export function registerActionSheetHandler(handler: ActionSheetHandler): () => void {
  activeHandler = handler;
  return () => {
    if (activeHandler === handler) {
      activeHandler = null;
    }
  };
}

export function showActionSheet<T>({
  title,
  message,
  options,
  currentValue,
  cancelLabel = '취소',
  onSelect,
}: {
  title?: string;
  message?: string;
  options: readonly ActionSheetOption<T>[];
  currentValue?: T;
  /** 취소 버튼 문구 (기본 '취소'). 되돌리기로 오해될 수 있는 곳에서는 '닫기' 사용 */
  cancelLabel?: string;
  onSelect: (value: T) => void;
}) {
  const optionLabels = options.map((opt) => (opt.value === currentValue ? `✓ ${opt.label}` : opt.label));
  const cancelButtonIndex = optionLabels.length;
  const allLabels = [...optionLabels, cancelLabel];

  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        message,
        options: allLabels,
        cancelButtonIndex,
        destructiveButtonIndex: options.findIndex((opt) => opt.destructive) >= 0
          ? options.findIndex((opt) => opt.destructive)
          : undefined,
      },
      (buttonIndex) => {
        if (buttonIndex >= 0 && buttonIndex < options.length) {
          onSelect(options[buttonIndex].value);
        }
      }
    );
  } else if (activeHandler) {
    activeHandler({
      id: nextRequestId++,
      title,
      message,
      options,
      currentValue,
      cancelLabel,
      onSelect,
    });
  } else {
    // Fallback when ActionSheetHost is not mounted
    Alert.alert(
      title || '선택',
      message,
      [
        ...options.map((opt) => ({
          text: opt.value === currentValue ? `✓ ${opt.label}` : opt.label,
          onPress: () => onSelect(opt.value),
          style: opt.destructive ? ('destructive' as const) : ('default' as const),
        })),
        { text: cancelLabel, style: 'cancel' as const },
      ]
    );
  }
}
