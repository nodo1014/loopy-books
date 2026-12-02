import {
  getSettingBool,
  getSettingString,
  setSettingBool,
  setSettingString,
} from '../db/settings';

export type EarphoneRemoteMode = 'segment' | 'repeat_next' | 'skip';
export type KeyboardArrowsMode = 'seek' | 'study';
export type KeyboardSecondaryMode = 'repeat' | 'replay';

export const DEFAULT_EARPHONE_REMOTE_MODE: EarphoneRemoteMode = 'segment';
export const DEFAULT_KEYBOARD_SHORTCUTS_ENABLED = true;
export const DEFAULT_KEYBOARD_ARROWS_MODE: KeyboardArrowsMode = 'seek';
export const DEFAULT_KEYBOARD_SECONDARY_MODE: KeyboardSecondaryMode = 'repeat';

const KEY_EARPHONE_REMOTE_MODE = 'earphone_remote_mode';
const KEY_KEYBOARD_SHORTCUTS_ENABLED = 'keyboard_shortcuts_enabled';
const KEY_KEYBOARD_ARROWS_MODE = 'keyboard_arrows_mode';
const KEY_KEYBOARD_SECONDARY_MODE = 'keyboard_secondary_mode';

export const EARPHONE_REMOTE_OPTIONS: {
  value: EarphoneRemoteMode;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    value: 'segment',
    label: '문장/구간 이동 (기본)',
    shortLabel: '구간 이동',
    description: '2번 탭: 다음 구간 · 3번 탭: 이전 구간',
  },
  {
    value: 'repeat_next',
    label: '다음 구간 · 구간 반복 토글',
    shortLabel: '다음·반복',
    description: '2번 탭: 다음 구간 · 3번 탭: 현재 구간 반복 켜기/끄기',
  },
  {
    value: 'skip',
    label: '항상 시간 이동 (되감기/앞으로)',
    shortLabel: '시간 이동',
    description: '어학모드에서도 초 단위 되감기·건너뛰기 유지',
  },
];

export const KEYBOARD_ARROWS_OPTIONS: {
  value: KeyboardArrowsMode;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    value: 'seek',
    label: '항상 시간 이동 (A/D는 구간)',
    shortLabel: '시간 이동',
    description: '←/→는 되감기·앞으로, A/D는 구간 이동',
  },
  {
    value: 'study',
    label: '어학모드 시 구간 이동',
    shortLabel: '구간 이동',
    description: '어학모드에서 ←/→도 A/D와 같이 구간 이동',
  },
];

export const KEYBOARD_SECONDARY_OPTIONS: {
  value: KeyboardSecondaryMode;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    value: 'repeat',
    label: '현재 구간 연속 반복 켜기/끄기',
    shortLabel: '구간 반복',
    description: 'S 키로 현재 구간 반복 재생 토글',
  },
  {
    value: 'replay',
    label: '현재 구간 처음부터 다시 듣기',
    shortLabel: '다시 듣기',
    description: 'S 키로 현재 구간 시작 지점으로 이동',
  },
];

export function getEarphoneRemoteLabel(mode: EarphoneRemoteMode): string {
  return (
    EARPHONE_REMOTE_OPTIONS.find((o) => o.value === mode)?.shortLabel ?? '구간 이동'
  );
}

export function getKeyboardArrowsLabel(mode: KeyboardArrowsMode): string {
  return (
    KEYBOARD_ARROWS_OPTIONS.find((o) => o.value === mode)?.shortLabel ?? '시간 이동'
  );
}

export function getKeyboardSecondaryLabel(mode: KeyboardSecondaryMode): string {
  return (
    KEYBOARD_SECONDARY_OPTIONS.find((o) => o.value === mode)?.shortLabel ??
    '구간 반복'
  );
}

export function getEarphoneRemoteModeSetting(): EarphoneRemoteMode {
  const raw = getSettingString(
    KEY_EARPHONE_REMOTE_MODE,
    DEFAULT_EARPHONE_REMOTE_MODE
  );
  if (raw === 'repeat_next' || raw === 'skip' || raw === 'segment') {
    return raw;
  }
  return DEFAULT_EARPHONE_REMOTE_MODE;
}

export function setEarphoneRemoteModeSetting(mode: EarphoneRemoteMode): void {
  setSettingString(KEY_EARPHONE_REMOTE_MODE, mode);
}

export function getKeyboardShortcutsEnabledSetting(): boolean {
  return getSettingBool(
    KEY_KEYBOARD_SHORTCUTS_ENABLED,
    DEFAULT_KEYBOARD_SHORTCUTS_ENABLED
  );
}

export function setKeyboardShortcutsEnabledSetting(enabled: boolean): void {
  setSettingBool(KEY_KEYBOARD_SHORTCUTS_ENABLED, enabled);
}

export function getKeyboardArrowsModeSetting(): KeyboardArrowsMode {
  const raw = getSettingString(
    KEY_KEYBOARD_ARROWS_MODE,
    DEFAULT_KEYBOARD_ARROWS_MODE
  );
  if (raw === 'study' || raw === 'seek') {
    return raw;
  }
  return DEFAULT_KEYBOARD_ARROWS_MODE;
}

export function setKeyboardArrowsModeSetting(mode: KeyboardArrowsMode): void {
  setSettingString(KEY_KEYBOARD_ARROWS_MODE, mode);
}

export function getKeyboardSecondaryModeSetting(): KeyboardSecondaryMode {
  const raw = getSettingString(
    KEY_KEYBOARD_SECONDARY_MODE,
    DEFAULT_KEYBOARD_SECONDARY_MODE
  );
  if (raw === 'replay' || raw === 'repeat') {
    return raw;
  }
  return DEFAULT_KEYBOARD_SECONDARY_MODE;
}

export function setKeyboardSecondaryModeSetting(
  mode: KeyboardSecondaryMode
): void {
  setSettingString(KEY_KEYBOARD_SECONDARY_MODE, mode);
}
