import { Platform, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import type { PodcastChannel, PodcastEpisode, YearCount } from '../../../types/podcast';
import {
  showPlatformActionSheet,
  showPlatformAlert,
  type ActionSheetOption,
} from '../../../utils/platformAlert';

async function shareOrCopyLink(title: string, message: string): Promise<void> {
  try {
    await Share.share({ title, message });
  } catch {
    if (Platform.OS === 'web') {
      try {
        await Clipboard.setStringAsync(message);
        showPlatformAlert('복사 완료', '공유 링크가 클립보드에 복사되었습니다.');
      } catch {
        // ignore
      }
    }
  }
}

interface ShowMenuParams {
  channel: PodcastChannel;
  subscribed: boolean;
  onToggleSubscribe: () => void;
  onPlayFirst?: () => void;
  onOpenBatchMenu?: () => void;
  onOpenSettings: () => void;
  onRefreshFeed: () => void;
}

export function openShowActionSheet({
  channel,
  subscribed,
  onToggleSubscribe,
  onPlayFirst,
  onOpenBatchMenu,
  onOpenSettings,
  onRefreshFeed,
}: ShowMenuParams) {
  const options: ActionSheetOption[] = [
    {
      label: subscribed ? '팔로우 취소' : '팔로우',
      destructive: subscribed,
      onPress: onToggleSubscribe,
    },
    ...(onPlayFirst ? [{ label: '첫 에피소드 재생', onPress: onPlayFirst }] : []),
    ...(onOpenBatchMenu
      ? [{ label: '에피소드 일괄 다운로드...', onPress: onOpenBatchMenu }]
      : []),
    {
      label: '쇼 공유하기...',
      onPress: () => {
        void shareOrCopyLink(
          channel.title,
          `${channel.title} - ${channel.author}\n${channel.feedUrl}`
        );
      },
    },
    {
      label: 'RSS 링크 복사',
      onPress: () => {
        if (!channel.feedUrl) return;
        void Clipboard.setStringAsync(channel.feedUrl).then(() => {
          showPlatformAlert('복사 완료', 'RSS 피드 주소가 클립보드에 복사되었습니다.');
        });
      },
    },
    { label: '피드 새로고침', onPress: onRefreshFeed },
    { label: '재생 및 채널 설정', onPress: onOpenSettings },
  ];

  showPlatformActionSheet({
    title: channel.title,
    message: channel.author || undefined,
    options,
  });
}

interface EpisodeMenuParams {
  episode: PodcastEpisode;
  channelTitle?: string;
  isCurrentPlaying: boolean;
  isFav: boolean;
  isDownloaded: boolean;
  onTogglePlay: () => void;
  onPlayNext: () => void;
  onAddToQueue: () => void;
  onToggleFav: () => void;
  onToggleDownload: () => void;
  onMarkPlayedToggle?: () => void;
}

export function openEpisodeActionSheet({
  episode,
  channelTitle,
  isCurrentPlaying,
  isFav,
  isDownloaded,
  onTogglePlay,
  onPlayNext,
  onAddToQueue,
  onToggleFav,
  onToggleDownload,
  onMarkPlayedToggle,
}: EpisodeMenuParams) {
  const options: ActionSheetOption[] = [
    {
      label: isCurrentPlaying ? '일시정지' : '에피소드 재생',
      onPress: onTogglePlay,
    },
    { label: '다음에 재생', onPress: onPlayNext },
    { label: '대기열 끝에 추가', onPress: onAddToQueue },
    {
      label: isFav ? '보관함에서 삭제' : '에피소드 저장 (보관)',
      destructive: isFav && !isDownloaded,
      onPress: onToggleFav,
    },
    {
      label: isDownloaded ? '다운로드 삭제' : '에피소드 다운로드',
      destructive: isDownloaded,
      onPress: onToggleDownload,
    },
    ...(onMarkPlayedToggle
      ? [{ label: '재생 상태 변경', onPress: onMarkPlayedToggle }]
      : []),
    {
      label: '에피소드 공유하기...',
      onPress: () => {
        void shareOrCopyLink(
          episode.title,
          `${episode.title}${channelTitle ? ` - ${channelTitle}` : ''}\n${episode.audioUrl}`
        );
      },
    },
    {
      label: '오디오 링크 복사',
      onPress: () => {
        if (!episode.audioUrl) return;
        void Clipboard.setStringAsync(episode.audioUrl).then(() => {
          showPlatformAlert('복사 완료', '에피소드 오디오 주소가 복사되었습니다.');
        });
      },
    },
  ];

  showPlatformActionSheet({
    title: episode.title,
    message: channelTitle || undefined,
    options,
  });
}

interface SortFilterMenuParams {
  currentSort: 'newest' | 'oldest';
  epYears: YearCount[];
  currentYear: string;
  onSelectSort: (sort: 'newest' | 'oldest') => void;
  onSelectYear: (year: string) => void;
}

export function openSortFilterActionSheet({
  epYears,
  currentYear,
  onSelectSort,
  onSelectYear,
}: SortFilterMenuParams) {
  const options: ActionSheetOption[] = [
    {
      label: '정주행 모드 ✓',
      selected: true,
      onPress: () => onSelectSort('oldest'),
    },
    ...epYears.map((y) => ({
      label: `${y.year}년 (${y.count}화)${currentYear === y.year ? ' ✓' : ''}`,
      selected: currentYear === y.year,
      onPress: () => onSelectYear(y.year),
    })),
    ...(currentYear
      ? [{ label: '연도 필터 해제 (전체)', onPress: () => onSelectYear('') }]
      : []),
  ];

  showPlatformActionSheet({
    title: '트랙 정렬',
    options,
  });
}
