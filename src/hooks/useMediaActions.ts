import { useState, useCallback } from 'react';
import * as Haptics from 'expo-haptics';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { PageContentInfo } from '../types';

interface UseMediaActionsProps {
  browserRef: React.RefObject<any>;
  showHud?: (title: string, subtitle?: string) => void;
}

export function useMediaActions({ browserRef }: UseMediaActionsProps) {
  // ⭐️ 스마트 브라우저 페이지 컨텍스트 감지 (VOD vs 일반 웹)
  const [pageContentInfo, setPageContentInfo] = useState<PageContentInfo>({
    contentType: 'web',
    url: 'https://m.youtube.com',
  });
  const [isSmartHubModalVisible, setIsSmartHubModalVisible] = useState(false);
  const [isChatHidden, setIsChatHidden] = useState(false);

  const handleCaptureFrame = useCallback(() => {
    if (browserRef.current?.captureFrame) {
      browserRef.current.captureFrame();
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    }
  }, [browserRef]);

  const handleToggleChat = useCallback(() => {
    const next = !isChatHidden;
    setIsChatHidden(next);
    browserRef.current?.toggleChat?.(next);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  }, [isChatHidden, browserRef]);

  const handleSyncLive = useCallback(() => {
    browserRef.current?.syncLive?.();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, [browserRef]);

  const handleVideoFrameCaptured = useCallback(
    async (dataUrl: string, _title: string, _time: number) => {
      try {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        if (dataUrl && dataUrl.startsWith('data:image')) {
          try {
            const base64Data = dataUrl.replace(/^data:image\/[a-z]+;base64,/, '');
            const tempUri = `${FileSystem.cacheDirectory || ''}capture_${Date.now()}.jpg`;
            await FileSystem.writeAsStringAsync(tempUri, base64Data, {
              encoding: FileSystem.EncodingType.Base64,
            });
            if (await Sharing.isAvailableAsync()) {
              await Sharing.shareAsync(tempUri);
            }
          } catch (shareErr) {
            console.log('[Capture] Direct share error/cancelled:', shareErr);
          }
        }
      } catch {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
    },
    []
  );

  return {
    pageContentInfo,
    setPageContentInfo,
    isSmartHubModalVisible,
    setIsSmartHubModalVisible,
    handleCaptureFrame,
    handleVideoFrameCaptured,
    handleToggleChat,
    handleSyncLive,
    isChatHidden,
  };
}
