import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { getSettingNumber, setSettingNumber } from '../db/storage';

const KEEP_AWAKE_SETTING_KEY = 'keepScreenAwake';
const KEEP_AWAKE_TAG = 'user-setting';

export function getKeepScreenAwakeSetting(): boolean {
  return getSettingNumber(KEEP_AWAKE_SETTING_KEY, 1) === 1;
}

export function applyKeepScreenAwake(enabled: boolean): void {
  if (enabled) {
    void activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
  } else {
    void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
  }
}

export function setKeepScreenAwakeSetting(enabled: boolean): void {
  setSettingNumber(KEEP_AWAKE_SETTING_KEY, enabled ? 1 : 0);
  applyKeepScreenAwake(enabled);
}
