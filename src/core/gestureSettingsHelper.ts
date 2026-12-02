import {
  GestureKey,
  PlayerGestureAction,
  PlayerGestureSettings,
  EarphoneRemoteKey,
  EarphoneRemoteSettings,
  EarphonePreset,
  DEFAULT_GESTURE_SETTINGS,
  DEFAULT_EARPHONE_SETTINGS,
  ACTION_METADATA,
  GESTURE_METADATA,
} from '../types/gestures';

/**
 * ⭐️ 제스처 동작 변경 (중복 허용)
 * - 다른 제스처에서 이미 사용 중인 동작이라도 기존 제스처를 변경하지 않고 그대로 할당합니다.
 */
export function setGestureAction(
  currentSettings: PlayerGestureSettings,
  targetKey: GestureKey,
  newAction: PlayerGestureAction
): PlayerGestureSettings {
  const currentAction = currentSettings[targetKey] ?? DEFAULT_GESTURE_SETTINGS[targetKey];

  if (currentAction === newAction) {
    return currentSettings;
  }

  return {
    ...currentSettings,
    [targetKey]: newAction,
  };
}

/**
 * ⭐️ 무선 이어폰 리모컨 키 변경 (중복 허용)
 */
export function setEarphoneAction(
  currentSettings: EarphoneRemoteSettings,
  targetKey: EarphoneRemoteKey,
  newAction: PlayerGestureAction
): EarphoneRemoteSettings {
  if (currentSettings[targetKey] === newAction) {
    return currentSettings;
  }

  return {
    ...currentSettings,
    preset: 'custom',
    [targetKey]: newAction,
  };
}

/**
 * ⭐️ 무선 이어폰 프리셋 적용
 */
export function getEarphonePresetSettings(preset: EarphonePreset): EarphoneRemoteSettings {
  if (preset === 'study') {
    return {
      preset: 'study',
      singleClick: 'togglePlay',
      doubleClick: 'nextSection',
      tripleClick: 'prevSection',
    };
  }
  if (preset === 'media') {
    return {
      preset: 'media',
      singleClick: 'togglePlay',
      doubleClick: 'nextTrack',
      tripleClick: 'prevTrack',
    };
  }
  return DEFAULT_EARPHONE_SETTINGS;
}

/**
 * ⭐️ 제스처 라벨 및 액션 라벨 반환
 */
export function getActionLabel(action: PlayerGestureAction): string {
  return ACTION_METADATA[action]?.label ?? action;
}

export function getGestureLabel(gestureKey: GestureKey): string {
  return GESTURE_METADATA[gestureKey]?.label ?? gestureKey;
}
