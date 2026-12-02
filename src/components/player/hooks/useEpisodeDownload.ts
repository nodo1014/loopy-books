import { useEffect, useState } from 'react';
import { Alert, Platform } from 'react-native';
import { subscribeDownloadsChange } from '../../../db/storage';
import {
  deleteDownloadedEpisode,
  downloadEpisode,
  getVerifiedLocalUri,
} from '../../../services/downloadService';
import type { PodcastEpisode } from '../../../types/podcast';

export interface UseEpisodeDownloadOptions {
  currentEpisode: PodcastEpisode | null;
}

export function useEpisodeDownload({ currentEpisode }: UseEpisodeDownloadOptions) {
  const [isDownloaded, setIsDownloaded] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);

  const episodeId = currentEpisode?.id ?? null;

  useEffect(() => {
    const sync = () => {
      setIsDownloaded(
        episodeId ? Boolean(getVerifiedLocalUri(episodeId)) : false
      );
    };
    sync();
    return subscribeDownloadsChange(sync);
  }, [episodeId]);

  const handleToggleDownload = async () => {
    if (!currentEpisode || isDownloading) return;
    if (isDownloaded) {
      const confirmMessage = `"${currentEpisode.title}" 오프라인 오디오 파일을 삭제하시겠습니까?`;
      if (Platform.OS === 'web') {
        const confirmed =
          typeof window !== 'undefined' && typeof window.confirm === 'function'
            ? window.confirm(confirmMessage)
            : true;
        if (confirmed) {
          deleteDownloadedEpisode(currentEpisode.id);
          setIsDownloaded(false);
        }
        return;
      }

      Alert.alert('다운로드 삭제', confirmMessage, [
        { text: '취소', style: 'cancel' },
        {
          text: '삭제',
          style: 'destructive',
          onPress: () => {
            deleteDownloadedEpisode(currentEpisode.id);
            setIsDownloaded(false);
          },
        },
      ]);
      return;
    }
    setIsDownloading(true);
    try {
      await downloadEpisode(currentEpisode);
      setIsDownloaded(true);
    } catch (err) {
      if (Platform.OS === 'web') {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : '다운로드에 실패했습니다.';
        if (typeof window !== 'undefined' && typeof window.alert === 'function') {
          window.alert(`다운로드 실패\n${msg}`);
        }
      } else {
        Alert.alert('다운로드 실패');
      }
    } finally {
      setIsDownloading(false);
    }
  };

  return {
    isDownloaded,
    isDownloading,
    handleToggleDownload,
  };
}
