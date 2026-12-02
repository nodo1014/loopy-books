import { useState, useCallback, useEffect, useRef } from 'react';
import { VideoData } from '../types';
import { StorageService } from '../services/storage';
import { SAMPLE_VIDEOS } from '../data/videos';
import { SettingsTab } from '../components/settings/types';

export interface UseAppModalStateProps {
  handleSelectVideoById: (
    id: string,
    meta?: any,
    autoPlay?: boolean,
    initialTime?: number,
    forcePlay?: boolean
  ) => void;
  isTranslating: boolean;
}

export function useAppModalState({
  handleSelectVideoById,
  isTranslating,
}: UseAppModalStateProps) {
  const [settingsModalVisible, setSettingsModalVisible] = useState<boolean>(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('general');
  const [exportModalVisible, setExportModalVisible] = useState<boolean>(false);
  const [isSubModalVisible, setIsSubModalVisible] = useState<boolean>(false);
  const [repeatCountModalVisible, setRepeatCountModalVisible] = useState<boolean>(false);
  const [quickSettingsModalVisible, setQuickSettingsModalVisible] = useState<boolean>(false);
  const [waveformQuickSettingsModalVisible, setWaveformQuickSettingsModalVisible] = useState<boolean>(false);
  const [onboardingModalVisible, setOnboardingModalVisible] = useState<boolean>(false);
  const [isTranslationHudDismissed, setIsTranslationHudDismissed] = useState<boolean>(false);
  const [closeCurrentBrowserTabRequest, setCloseCurrentBrowserTabRequest] = useState(0);
  const [isBrowserPlaylistVisible, setIsBrowserPlaylistVisible] = useState(false);
  const [isPlayerQueueVisible, setIsPlayerQueueVisible] = useState(false);
  const [isPlayerScriptVisible, setIsPlayerScriptVisible] = useState(false);

  // ⭐️ 번역 시작 시 HUD 자동 표시
  const prevIsTranslatingRef = useRef(isTranslating);
  useEffect(() => {
    if (isTranslating && !prevIsTranslatingRef.current) {
      setTimeout(() => {
        setIsTranslationHudDismissed(false);
      }, 0);
    }
    prevIsTranslatingRef.current = isTranslating;
  }, [isTranslating]);

  // ⭐️ 1분 온보딩 튜토리얼 핸들러
  const handleStartSampleExperience = useCallback(
    (sampleVideo?: VideoData) => {
      StorageService.setHasSeenOnboarding(true).catch(() => {});
      setOnboardingModalVisible(false);
      const target = sampleVideo || SAMPLE_VIDEOS[0];
      handleSelectVideoById(
        target.youtubeId,
        {
          title: target.title,
          channel: target.channel,
          thumb: target.thumb,
          duration: target.duration,
          durationSeconds: target.durationSeconds,
        },
        true,
        0,
        true
      );
    },
    [handleSelectVideoById]
  );

  const handleCloseOnboarding = useCallback(() => {
    setOnboardingModalVisible(false);
    StorageService.setHasSeenOnboarding(true).catch(() => {});
  }, []);

  return {
    settingsModalVisible,
    setSettingsModalVisible,
    settingsInitialTab,
    setSettingsInitialTab,
    exportModalVisible,
    setExportModalVisible,
    isSubModalVisible,
    setIsSubModalVisible,
    repeatCountModalVisible,
    setRepeatCountModalVisible,
    quickSettingsModalVisible,
    setQuickSettingsModalVisible,
    waveformQuickSettingsModalVisible,
    setWaveformQuickSettingsModalVisible,
    onboardingModalVisible,
    setOnboardingModalVisible,
    handleStartSampleExperience,
    handleCloseOnboarding,
    isTranslationHudDismissed,
    setIsTranslationHudDismissed,
    closeCurrentBrowserTabRequest,
    setCloseCurrentBrowserTabRequest,
    isBrowserPlaylistVisible,
    setIsBrowserPlaylistVisible,
    isPlayerQueueVisible,
    setIsPlayerQueueVisible,
    isPlayerScriptVisible,
    setIsPlayerScriptVisible,
  };
}
