import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { useAudioPlayer } from 'expo-audio';
import {
  getSettingBool,
  getSettingNumber,
  setSettingBool,
  setSettingNumber,
} from '../../db/storage';
import { ensurePlayerSetup } from '../../services/playerService';
import {
  getSttLanguageSetting,
  setSttLanguageSetting,
  type SttLanguageCode,
} from '../../services/sttLanguageConfig';
import {
  getEarphoneRemoteModeSetting,
  getKeyboardArrowsModeSetting,
  getKeyboardSecondaryModeSetting,
  getKeyboardShortcutsEnabledSetting,
  setEarphoneRemoteModeSetting,
  setKeyboardArrowsModeSetting,
  setKeyboardSecondaryModeSetting,
  setKeyboardShortcutsEnabledSetting,
  type EarphoneRemoteMode,
  type KeyboardArrowsMode,
  type KeyboardSecondaryMode,
} from '../../services/remoteControlConfig';
import type { PodcastChannel } from '../../types/podcast';
import {
  DEFAULT_QUICK_LOOP_SEC,
  DEFAULT_SKIP_FORWARD_SEC,
} from './types';

interface UsePlayerSettingsArgs {
  player: ReturnType<typeof useAudioPlayer>;
  currentChannelRef: React.MutableRefObject<PodcastChannel | null>;
}

export function usePlayerSettings({
  player,
  currentChannelRef,
}: UsePlayerSettingsArgs) {
  const [rate, setRate] = useState(1.0);
  const globalRateRef = useRef(1.0);
  const playerRef = useRef(player);
  useLayoutEffect(() => {
    playerRef.current = player;
  });

  const [quickLoopSec, setQuickLoopSecState] = useState(() => {
    const val = getSettingNumber('quickLoopSec', DEFAULT_QUICK_LOOP_SEC);
    if (val === 5) {
      setSettingNumber('quickLoopSec', DEFAULT_QUICK_LOOP_SEC);
      return DEFAULT_QUICK_LOOP_SEC;
    }
    return val;
  });
  const [skipForwardSec, setSkipForwardSecState] = useState(() => {
    const val = getSettingNumber('skipForwardSec', DEFAULT_SKIP_FORWARD_SEC);
    if (val === 15) {
      setSettingNumber('skipForwardSec', DEFAULT_SKIP_FORWARD_SEC);
      return DEFAULT_SKIP_FORWARD_SEC;
    }
    return val;
  });
  const [waveformVisible, setWaveformVisibleState] = useState(
    () => getSettingBool('waveform_visible', true)
  );
  const [volumeSliderVisible, setVolumeSliderVisibleState] = useState(
    () => getSettingBool('volume_slider_visible', false)
  );
  const [autoTranscribeEnabled, setAutoTranscribeEnabledState] = useState(
    () => getSettingBool('auto_transcribe_enabled', true)
  );
  const [autoSaveTranscribedAudio, setAutoSaveTranscribedAudioState] = useState(
    () => getSettingBool('auto_save_transcribed_audio', false)
  );
  const [sttLanguage, setSttLanguageState] = useState<SttLanguageCode>(
    () => getSttLanguageSetting()
  );
  const [earphoneRemoteMode, setEarphoneRemoteModeState] =
    useState<EarphoneRemoteMode>(() => getEarphoneRemoteModeSetting());
  const [keyboardShortcutsEnabled, setKeyboardShortcutsEnabledState] = useState(
    () => getKeyboardShortcutsEnabledSetting()
  );
  const [keyboardArrowsMode, setKeyboardArrowsModeState] =
    useState<KeyboardArrowsMode>(() => getKeyboardArrowsModeSetting());
  const [keyboardSecondaryMode, setKeyboardSecondaryModeState] =
    useState<KeyboardSecondaryMode>(() => getKeyboardSecondaryModeSetting());
  const [volume, setVolumeState] = useState(1.0);

  const setQuickLoopSec = useCallback((sec: number) => {
    setQuickLoopSecState(sec);
    setSettingNumber('quickLoopSec', sec);
  }, []);

  const setSkipForwardSec = useCallback((sec: number) => {
    setSkipForwardSecState(sec);
    setSettingNumber('skipForwardSec', sec);
  }, []);

  const setWaveformVisible = useCallback((visible: boolean) => {
    setWaveformVisibleState(visible);
    setSettingBool('waveform_visible', visible);
  }, []);

  const setVolumeSliderVisible = useCallback((visible: boolean) => {
    setVolumeSliderVisibleState(visible);
    setSettingBool('volume_slider_visible', visible);
  }, []);

  const setAutoTranscribeEnabled = useCallback((enabled: boolean) => {
    setAutoTranscribeEnabledState(enabled);
    setSettingBool('auto_transcribe_enabled', enabled);
  }, []);

  const setAutoSaveTranscribedAudio = useCallback((enabled: boolean) => {
    setAutoSaveTranscribedAudioState(enabled);
    setSettingBool('auto_save_transcribed_audio', enabled);
  }, []);

  const setSttLanguage = useCallback((lang: SttLanguageCode) => {
    setSttLanguageState(lang);
    setSttLanguageSetting(lang);
  }, []);

  const setEarphoneRemoteMode = useCallback((mode: EarphoneRemoteMode) => {
    setEarphoneRemoteModeState(mode);
    setEarphoneRemoteModeSetting(mode);
  }, []);

  const setKeyboardShortcutsEnabled = useCallback((enabled: boolean) => {
    setKeyboardShortcutsEnabledState(enabled);
    setKeyboardShortcutsEnabledSetting(enabled);
  }, []);

  const setKeyboardArrowsMode = useCallback((mode: KeyboardArrowsMode) => {
    setKeyboardArrowsModeState(mode);
    setKeyboardArrowsModeSetting(mode);
  }, []);

  const setKeyboardSecondaryMode = useCallback(
    (mode: KeyboardSecondaryMode) => {
      setKeyboardSecondaryModeState(mode);
      setKeyboardSecondaryModeSetting(mode);
    },
    []
  );

  const setVolume = useCallback(
    (nextVol: number) => {
      const clamped = Math.min(1, Math.max(0, nextVol));
      setVolumeState(clamped);
      playerRef.current.volume = clamped;
    },
    []
  );

  const setPlaybackRate = useCallback(
    async (nextRate: number) => {
      globalRateRef.current = nextRate;
      setRate(nextRate);
      await ensurePlayerSetup();
      playerRef.current.shouldCorrectPitch = true;
      playerRef.current.setPlaybackRate(nextRate);
    },
    []
  );

  const syncChannelPlaybackRate = useCallback(
    (_channel: PodcastChannel) => {
      // 채널 전용 배속 설정 제거: 일관된 전역 배속 유지 (배속 꼬임 버그 차단)
    },
    []
  );

  return {
    rate,
    setRate,
    globalRateRef,
    quickLoopSec,
    setQuickLoopSec,
    skipForwardSec,
    setSkipForwardSec,
    waveformVisible,
    setWaveformVisible,
    volumeSliderVisible,
    setVolumeSliderVisible,
    autoTranscribeEnabled,
    setAutoTranscribeEnabled,
    autoSaveTranscribedAudio,
    setAutoSaveTranscribedAudio,
    sttLanguage,
    setSttLanguage,
    earphoneRemoteMode,
    setEarphoneRemoteMode,
    keyboardShortcutsEnabled,
    setKeyboardShortcutsEnabled,
    keyboardArrowsMode,
    setKeyboardArrowsMode,
    keyboardSecondaryMode,
    setKeyboardSecondaryMode,
    volume,
    setVolume,
    setPlaybackRate,
    syncChannelPlaybackRate,
  };
}
