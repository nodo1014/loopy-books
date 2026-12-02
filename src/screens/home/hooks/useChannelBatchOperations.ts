import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActionSheetIOS, Alert, Platform } from 'react-native';
import type {
  BatchDownloadBanner,
  BatchDownloadSheetProps,
  BatchSheetState,
} from '../../../components/BatchDownloadSheet';
import { usePro } from '../../../context/ProContext';
import { downloadBatch } from '../../../services/downloadService';
import {
  fetchPodcastEpisodesPage,
  YearCount,
} from '../../../services/rssParser';
import { PodcastChannel, PodcastEpisode } from '../../../types/podcast';

export const BATCH_DOWNLOAD_PRO_TITLE = '일괄 다운로드 (Pro 전용)';
export const BATCH_DOWNLOAD_PRO_DESC =
  '여러 에피소드를 한 번에 로컬에 저장하고 보관함에서 원하는 폴더로 정리·내보낼 수 있습니다.';

interface UseChannelBatchOperationsParams {
  selectedChannel: PodcastChannel | null;
  episodes: PodcastEpisode[];
  epTotal: number;
  epSort: 'newest' | 'oldest';
  epQuery: string;
  epYear: string;
  epYears: YearCount[];
  setEpYear: (y: string) => void;
  loadChannelPage: (
    channel: PodcastChannel,
    page: number,
    sort: 'newest' | 'oldest',
    epSearch: string,
    yearFilter: string
  ) => Promise<void>;
  refreshEpisodeBadges: () => void;
}

export function useChannelBatchOperations({
  selectedChannel,
  episodes,
  epTotal,
  epSort,
  epQuery,
  epYear,
  epYears,
  setEpYear,
  loadChannelPage,
  refreshEpisodeBadges,
}: UseChannelBatchOperationsParams) {
  const { isPro, openProGate } = usePro();
  const [downloadingIds, setDownloadingIds] = useState<Set<string>>(new Set());
  const [selectMode, setSelectMode] = useState(false);
  const [selectedEpIds, setSelectedEpIds] = useState<Set<string>>(new Set());
  const selectedEpisodesMapRef = useRef<Map<string, PodcastEpisode>>(new Map());
  const [sheetState, setSheetState] = useState<BatchSheetState | null>(null);
  const [banner, setBanner] = useState<BatchDownloadBanner | null>(null);
  const bannerIdRef = useRef(0);

  useEffect(() => {
    const map = selectedEpisodesMapRef.current;
    for (const id of Array.from(map.keys())) {
      if (!selectedEpIds.has(id)) {
        map.delete(id);
      }
    }
    for (const ep of episodes) {
      if (selectedEpIds.has(ep.id)) {
        map.set(ep.id, ep);
      }
    }
  }, [episodes, selectedEpIds]);

  const getSelectedEpisodes = useCallback((): PodcastEpisode[] => {
    const result: PodcastEpisode[] = [];
    const seen = new Set<string>();
    for (const ep of selectedEpisodesMapRef.current.values()) {
      if (selectedEpIds.has(ep.id) && !seen.has(ep.id)) {
        result.push(ep);
        seen.add(ep.id);
      }
    }
    for (const ep of episodes) {
      if (selectedEpIds.has(ep.id) && !seen.has(ep.id)) {
        result.push(ep);
        seen.add(ep.id);
      }
    }
    return result;
  }, [episodes, selectedEpIds]);

  const dismissSheet = useCallback(() => {
    setSheetState(null);
  }, []);

  const dismissBanner = useCallback(() => {
    setBanner(null);
  }, []);

  const showBanner = useCallback(
    (title: string, message: string, tone: 'info' | 'success' | 'error' = 'info') => {
      bannerIdRef.current += 1;
      setBanner({
        id: bannerIdRef.current,
        title,
        message,
        tone,
      });
    },
    []
  );

  const showNotice = useCallback((title: string, message: string) => {
    if (Platform.OS === 'web') {
      setSheetState({
        kind: 'notice',
        title,
        message,
      });
    } else {
      Alert.alert(title, message);
    }
  }, []);

  const executeBatchDownload = useCallback(
    async (targets: PodcastEpisode[]) => {
      if (targets.length === 0) return;
      if (targets.length > 1) {
        const startMsg = `${targets.length}개 에피소드가 대기열에 추가되었습니다.\n하단 '다운로드' 탭에서 실시간 진행 상황을 확인할 수 있습니다.`;
        if (Platform.OS === 'web') {
          showBanner('다운로드 시작', startMsg, 'info');
        } else {
          Alert.alert('다운로드 시작', startMsg);
        }
      }
      await downloadBatch(targets, (epId, state) => {
        if (state === 'start') {
          setDownloadingIds((prev) => new Set(prev).add(epId));
        } else {
          setDownloadingIds((prev) => {
            const next = new Set(prev);
            next.delete(epId);
            return next;
          });
          refreshEpisodeBadges();
        }
      });
    },
    [refreshEpisodeBadges, showBanner]
  );

  const runBatchDownload = useCallback(
    async (
      targets: PodcastEpisode[],
      options?: {
        skipProGate?: boolean;
        fromBatchAction?: boolean;
        onStarted?: () => void;
      }
    ) => {
      if (targets.length === 0) return;

      const startDownload = () => {
        if (selectMode || options?.fromBatchAction) {
          setSelectMode(false);
          setSelectedEpIds(new Set());
        }
        options?.onStarted?.();
        return executeBatchDownload(targets);
      };

      const shouldGate =
        !isPro &&
        !options?.skipProGate &&
        (options?.fromBatchAction || selectMode || targets.length > 1);

      if (shouldGate) {
        openProGate(BATCH_DOWNLOAD_PRO_TITLE, BATCH_DOWNLOAD_PRO_DESC, () => {
          void startDownload();
        });
        return;
      }

      await startDownload();
    },
    [executeBatchDownload, isPro, openProGate, selectMode]
  );

  const openBatchMenuUnlocked = useCallback(() => {
    if (!selectedChannel || episodes.length === 0) return;
    const hasFilter = Boolean(epYear || epQuery);
    const options = [
      '선택 다운로드',
      `현재 페이지 (${episodes.length}화)`,
      ...(hasFilter
        ? [
            `${epYear ? `${epYear}년 ` : ''}필터 에피소드 (${epTotal}화)`,
            '채널 전체 다운로드 (모든 연도)',
          ]
        : [`전체 다운로드 (${epTotal}화)`]),
    ];

    const promptAndDownload = (targets: PodcastEpisode[], label: string) => {
      if (targets.length === 0) {
        showNotice('다운로드', '다운로드할 에피소드가 없습니다.');
        return;
      }
      if (targets.length > 50) {
        if (Platform.OS === 'ios') {
          Alert.alert(
            `${label} 다운로드`,
            '용량이 클 수 있습니다. 진행할까요?',
            [
              { text: '취소', style: 'cancel' },
              {
                text: '다운로드',
                onPress: () => void executeBatchDownload(targets),
              },
            ]
          );
        } else {
          setSheetState({
            kind: 'confirm',
            title: `${label} 다운로드`,
            message: '다운로드 용량이 클 수 있습니다. 계속 진행할까요?',
            confirmLabel: '다운로드 시작',
            onConfirm: () => {
              void executeBatchDownload(targets);
            },
          });
        }
      } else {
        void executeBatchDownload(targets);
      }
    };

    const handlePick = async (idx: number) => {
      try {
        if (idx === 0) {
          setSelectMode(true);
          setSelectedEpIds(new Set());
        } else if (idx === 1) {
          void executeBatchDownload(episodes);
        } else if (hasFilter && idx === 2) {
          const res = await fetchPodcastEpisodesPage(
            selectedChannel.feedUrl,
            selectedChannel.id,
            selectedChannel.title,
            selectedChannel.artworkUrl,
            { page: 0, pageSize: Math.max(epTotal, 1000), sort: epSort, query: epQuery, year: epYear }
          );
          promptAndDownload(res.episodes, `${epYear ? `${epYear}년 ` : ''}필터 ${res.episodes.length}화`);
        } else {
          // Channel ALL episodes (ignoring year & search filters)
          const res = await fetchPodcastEpisodesPage(
            selectedChannel.feedUrl,
            selectedChannel.id,
            selectedChannel.title,
            selectedChannel.artworkUrl,
            { page: 0, pageSize: 10000, sort: 'newest', query: '', year: '' }
          );
          promptAndDownload(res.episodes, `채널 전체 ${res.episodes.length}화`);
        }
      } catch (err) {
        console.warn('openBatchMenu handlePick error:', err);
        showNotice('다운로드 오류', '에피소드 목록을 불러올 수 없습니다.');
      }
    };

    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: [...options, '취소'], cancelButtonIndex: options.length },
        (idx) => {
          if (idx < options.length) void handlePick(idx);
        }
      );
    } else {
      setSheetState({
        kind: 'menu',
        title: '에피소드 일괄 다운로드',
        message: '오프라인 청취를 위해 한 번에 다운로드합니다.',
        options: options.map((label, idx) => ({
          id: `batch-${idx}`,
          label,
          onPress: () => handlePick(idx),
        })),
      });
    }
  }, [
    epQuery,
    epSort,
    epTotal,
    epYear,
    episodes,
    executeBatchDownload,
    selectedChannel,
    showNotice,
  ]);

  const openBatchMenu = useCallback(() => {
    if (!selectedChannel || episodes.length === 0) return;
    if (!isPro) {
      openProGate(BATCH_DOWNLOAD_PRO_TITLE, BATCH_DOWNLOAD_PRO_DESC, () => {
        openBatchMenuUnlocked();
      });
      return;
    }
    openBatchMenuUnlocked();
  }, [episodes.length, isPro, openBatchMenuUnlocked, openProGate, selectedChannel]);

  const openYearPicker = useCallback(() => {
    if (!selectedChannel || epYears.length === 0) return;
    const allCount = epYears.reduce((sum, item) => sum + item.count, 0);
    const options = [
      `전체 연도 (${allCount})`,
      ...epYears.map((y) => `${y.year}년 (${y.count})`),
    ];

    const selectYearIdx = (idx: number) => {
      const nextYear = idx === 0 ? '' : epYears[idx - 1].year;
      setEpYear(nextYear);
      void loadChannelPage(selectedChannel, 0, epSort, epQuery, nextYear);
    };

    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: [...options, '취소'], cancelButtonIndex: options.length },
        (idx) => {
          if (idx >= options.length) return;
          selectYearIdx(idx);
        }
      );
    } else {
      setSheetState({
        kind: 'menu',
        title: '연도 선택',
        options: options.map((label, idx) => ({
          id: idx === 0 ? 'year-all' : `year-${epYears[idx - 1].year}`,
          label,
          active: idx === 0 ? epYear === '' : epYears[idx - 1].year === epYear,
          onPress: () => selectYearIdx(idx),
        })),
      });
    }
  }, [epQuery, epSort, epYear, epYears, loadChannelPage, selectedChannel, setEpYear]);

  const batchSheetProps: BatchDownloadSheetProps = useMemo(
    () => ({
      sheetState,
      onDismiss: dismissSheet,
      banner,
      onDismissBanner: dismissBanner,
    }),
    [banner, dismissBanner, dismissSheet, sheetState]
  );

  return {
    downloadingIds,
    setDownloadingIds,
    selectMode,
    setSelectMode,
    selectedEpIds,
    setSelectedEpIds,
    getSelectedEpisodes,
    runBatchDownload,
    openBatchMenu,
    openYearPicker,
    setSheetState,
    showBanner,
    showNotice,
    batchSheetProps,
  };
}
