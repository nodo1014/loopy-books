import { useState, useMemo, useEffect, useCallback } from 'react';
import * as Haptics from 'expo-haptics';
import { Trackmark, VideoData, AppScreen } from '../types';
import { formatTime } from '../data/videos';
import { cleanSubtitleText } from '../core/sentenceSplitter';
import { StorageService } from '../services/storage';
import { YouTubeService } from '../services/youtube';
import { ThumbnailService } from '../services/thumbnailService';

interface UseTrackmarksProps {
  currentVideo: VideoData;
  currentSentenceIndex: number;
  currentTime: number;
  currentTimeRef?: React.MutableRefObject<number>;
  performSeek: (time: number) => void;
  handleJumpToSentence: (idx: number) => void;
  handleSelectVideoById: (
    videoId: string,
    customSentences?: any,
    autoPlay?: boolean,
    seekToTime?: number
  ) => void;
  setIsPlaying?: (isPlaying: boolean) => void;
  activeScreen?: AppScreen;
  browserDetectedVideoId?: string;
  showHud?: (title: string, subtitle?: string) => void;
  setStatus?: (status: any) => void;
}

export function useTrackmarks({
  currentVideo,
  currentSentenceIndex,
  currentTime,
  currentTimeRef,
  performSeek,
  handleJumpToSentence,
  handleSelectVideoById,
  setIsPlaying,
  activeScreen,
  browserDetectedVideoId,
  showHud,
  setStatus,
}: UseTrackmarksProps) {
  const [allTrackmarks, setAllTrackmarks] = useState<Trackmark[]>([]);
  const [trackmarkModalVisible, setTrackmarkModalVisible] = useState<boolean>(false);

  // Load trackmarks from persistent storage on mount
  useEffect(() => {
    StorageService.getTrackmarks().then(setAllTrackmarks);
  }, []);

  // YouTube 챕터 자동 추출 -> 트랙마크 등록 콜백 및 홈 진입 시 트랙마크 동기화
  useEffect(() => {
    if (activeScreen === 'home') {
      StorageService.getTrackmarks().then(setAllTrackmarks).catch(() => {});
    }
  }, [activeScreen]);

  // ⭐️ 현재 재생 중인 영상의 트랙마크만 엄격히 필터링 (다른 영상의 트랙마크가 섞이지 않음)
  const currentTrackmarks = useMemo<Trackmark[]>(() => {
    if (!currentVideo) return [];
    const vid = currentVideo.id;
    const yid = currentVideo.youtubeId;
    return allTrackmarks
      .filter(tm => tm.videoId === vid || (yid && tm.videoId === yid))
      .map((tm, idx) => ({ ...tm, index: idx + 1 }));
  }, [allTrackmarks, currentVideo]);

  // ⭐️ Add Trackmark Function (왼쪽 끝 뒤집힌 삼각형 ▽ 클릭 시 실행)
  const handleAddTrackmark = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const liveTime = currentTimeRef?.current ?? currentTime;
    const curSentence = currentVideo.sentences[currentSentenceIndex];
    const now = new Date();
    const yy = String(now.getFullYear()).slice(-2);
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    const dateStr = `${yy}.${mm}.${dd} ${hh}:${min}`;

    const vid = currentVideo.youtubeId || currentVideo.id;
    const isYt = Boolean(vid && YouTubeService.extractVideoId(vid) && !currentVideo.isLocalMedia);
    const mediaUri = currentVideo.localUri || currentVideo.streamUrl;

    // ⭐️ 1단계: 즉시 표시용 초기 썸네일 (YouTube인 경우 시간대별 스냅샷, 로컬 영상은 대표 썸네일)
    const initialThumb = isYt && vid
      ? YouTubeService.getTimeframeThumbnail(vid, liveTime, currentVideo.durationSeconds)
      : currentVideo.thumb;

    const newTm: Trackmark = {
      id: Date.now(),
      videoId: vid,
      videoTitle: currentVideo.title,
      channel: currentVideo.channel,
      thumb: initialThumb,
      index: currentTrackmarks.length + 1,
      time: liveTime,
      timeLabel: formatTime(liveTime),
      dateLabel: dateStr,
      text: curSentence ? cleanSubtitleText(curSentence.text).slice(0, 30) + '...' : `${formatTime(liveTime)} 마킹 지점`,
      sentenceIndex: currentSentenceIndex,
      sentenceId: curSentence?.id
    };

    setAllTrackmarks(prev => {
      const updated = [...prev, newTm];
      StorageService.saveTrackmark(newTm);
      return updated;
    });

    // ⭐️ 2단계: 백그라운드에서 해당 지점(liveTime) 1:1 정사각 고화질 비디오 프레임 추출 후 썸네일 자동 교체
    // (로컬 비디오는 mediaUri에서 해당 지점 프레임 직접 캡처, YouTube는 HLS 스트림을 통해 캡처)
    const tmId = newTm.id;
    const tmTime = liveTime;
    const durationSec = currentVideo.durationSeconds;

    if (vid && !vid.startsWith('web-')) {
      setTimeout(async () => {
        try {
          const exactThumb = await ThumbnailService.captureExactFrame(vid || '', tmTime, durationSec, mediaUri);
          if (exactThumb && exactThumb !== initialThumb) {
            await StorageService.updateTrackmarkThumb(tmId, exactThumb);
            setAllTrackmarks(prev =>
              prev.map(item => (item.id === tmId ? { ...item, thumb: exactThumb } : item))
            );
          }
        } catch (e) {
          console.warn('[useTrackmarks] captureExactFrame error:', e);
        }
      }, 50);
    }
  };

  // ⭐️ 현재 재생지점 뒤(또는 현재 구간) 트랙마크 삭제 (휴지통 버튼 클릭 시)
  const handleDeleteCurrentTrackmark = () => {
    if (currentTrackmarks.length === 0) return;
    const curSentence = currentVideo.sentences[currentSentenceIndex];

    // 1. 현재 문장에 속한 트랙마크 우선 검색
    let targetTm = currentTrackmarks.find(
      tm => tm.sentenceIndex === currentSentenceIndex ||
            (curSentence && (curSentence.id === tm.sentenceId || (tm.time >= curSentence.start && tm.time <= curSentence.end)))
    );

    // 2. 현재 재생 시간 기준 바로 뒤(시간상 이전/방금 지난 지점) 트랙마크 검색
    const liveTime = currentTimeRef?.current ?? currentTime;
    if (!targetTm) {
      let maxPrecedingTime = -Infinity;
      currentTrackmarks.forEach(tm => {
        if (tm.time <= liveTime + 0.3 && tm.time > maxPrecedingTime) {
          maxPrecedingTime = tm.time;
          targetTm = tm;
        }
      });
    }

    // 3. 이전 지점에도 없다면, 현재 재생 시간 이후의 가장 가까운 트랙마크 검색
    if (!targetTm) {
      let minNextTime = Infinity;
      currentTrackmarks.forEach(tm => {
        if (tm.time >= liveTime && tm.time < minNextTime) {
          minNextTime = tm.time;
          targetTm = tm;
        }
      });
    }

    if (targetTm) {
      const targetId = (targetTm as Trackmark).id;
      setAllTrackmarks(prev => {
        const updated = prev.filter(tm => tm.id !== targetId);
        StorageService.saveAllTrackmarks(updated);
        return updated;
      });
    }
  };

  // ⭐️ 트랙마크 개별 삭제 (모달 리스트 등에서 ID로 삭제)
  const handleDeleteTrackmark = (id: number) => {
    setAllTrackmarks(prev => {
      const updated = prev.filter(t => t.id !== id);
      StorageService.removeTrackmark(id);
      return updated;
    });
  };

  // ⭐️ 트랙마크 다중 선택 삭제
  const handleDeleteTrackmarks = (ids: number[]) => {
    if (!ids || ids.length === 0) return;
    const idSet = new Set(ids);
    setAllTrackmarks(prev => {
      const updated = prev.filter(t => !idSet.has(t.id));
      ids.forEach(id => StorageService.removeTrackmark(id));
      return updated;
    });
  };

  // Jump to Trackmark & ensure playback starts
  const handleSelectTrackmark = (tm: Trackmark) => {
    const idx = currentVideo.sentences.findIndex(s => tm.time >= s.start && tm.time <= s.end);
    if (idx !== -1) {
      handleJumpToSentence(idx);
    } else {
      performSeek(tm.time);
    }
    setIsPlaying?.(true);
  };

  // Play trackmark from Review or Bookmark screen
  const handlePlayTrackmark = (trackmark: Trackmark) => {
    const vid = trackmark.videoId || currentVideo.youtubeId || currentVideo.id;
    const effectiveThumb = ThumbnailService.getEffectiveThumb(trackmark.thumb, trackmark.videoId, trackmark.time);
    handleSelectVideoById(
      vid,
      {
        title: trackmark.videoTitle,
        thumb: effectiveThumb,
        channel: trackmark.channel
      },
      true,
      trackmark.time
    );
  };

  // ⭐️ YouTube 챕터 타임스탬프를 트랙마크로 일괄 가져오기 (중복 방지 & 시간순 정렬 & 제목 자가복구)
  const handleImportChapters = useCallback((
    videoId: string,
    videoTitle: string,
    chapters: { time: number; title: string; timeStr?: string }[],
    channel?: string,
    thumb?: string
  ): number => {
    if (!videoId || !chapters || chapters.length === 0) return 0;

    const existingForVideo = allTrackmarks.filter(
      tm => tm.videoId === videoId || (currentVideo?.youtubeId === videoId && tm.videoId === currentVideo.id)
    );

    const now = new Date();
    const yy = String(now.getFullYear()).slice(-2);
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    const dateStr = `${yy}.${mm}.${dd} ${hh}:${min}`;

    // ⭐️ 기존에 'xx:xx 구간' 또는 'xx 챕터' 등 더미 제목으로 저장되어 있던 트랙마크는 새 곡명으로 자가 갱신(Self-Healing)
    let healedCount = 0;
    const modifiedExisting = existingForVideo.map(tm => {
      const matchedCh = chapters.find(ch => Math.abs(tm.time - ch.time) < 1.0);
      if (matchedCh && matchedCh.title && !matchedCh.title.endsWith('구간') && !matchedCh.title.endsWith('챕터')) {
        const isDummy = !tm.text || tm.text.endsWith('구간') || tm.text.endsWith('챕터') || tm.text.endsWith('마킹 지점');
        if (isDummy && tm.text !== matchedCh.title) {
          healedCount++;
          return {
            ...tm,
            text: matchedCh.title,
            videoTitle: videoTitle || tm.videoTitle,
          };
        }
      }
      return tm;
    });

    const newMarks: Trackmark[] = [];

    chapters.forEach((ch, chIdx) => {
      const isDuplicate =
        modifiedExisting.some(tm => Math.abs(tm.time - ch.time) < 1.0) ||
        newMarks.some(nm => Math.abs(nm.time - ch.time) < 1.0);

      if (!isDuplicate) {
        const matchingSentenceIdx = currentVideo?.sentences?.findIndex(
          s => ch.time >= s.start && ch.time <= s.end
        );
        const matchingSentence =
          matchingSentenceIdx !== undefined && matchingSentenceIdx !== -1
            ? currentVideo.sentences[matchingSentenceIdx]
            : undefined;

        newMarks.push({
          id: Date.now() + Math.floor(Math.random() * 100000) + chIdx,
          videoId: videoId,
          videoTitle: videoTitle || currentVideo?.title || 'YouTube Video',
          channel: channel || currentVideo?.channel || '',
          thumb:
            (videoId ? YouTubeService.getTimeframeThumbnail(videoId, ch.time, currentVideo?.durationSeconds) : undefined) ||
            thumb ||
            currentVideo?.thumb ||
            (videoId ? `https://img.youtube.com/vi/${videoId}/mqdefault.jpg` : undefined),
          index: 0,
          time: ch.time,
          timeLabel: ch.timeStr || formatTime(ch.time),
          dateLabel: dateStr,
          text: ch.title || `${ch.timeStr || formatTime(ch.time)} 챕터`,
          sentenceIndex: matchingSentenceIdx !== -1 ? matchingSentenceIdx : undefined,
          sentenceId: matchingSentence?.id
        });
      }
    });

    if (newMarks.length === 0 && healedCount === 0) return 0;

    const addedCount = newMarks.length + healedCount;

    setAllTrackmarks(prev => {
      const prevExisting = prev.filter(
        tm => tm.videoId === videoId || (currentVideo?.youtubeId === videoId && tm.videoId === currentVideo.id)
      );
      // 기존 목록 중 치유된 항목을 반영
      const healedBase = prevExisting.map(tm => {
        const healed = modifiedExisting.find(m => m.id === tm.id);
        return healed || tm;
      });
      const finalNew = newMarks.filter(nm => !healedBase.some(tm => Math.abs(tm.time - nm.time) < 1.0));
      if (finalNew.length === 0 && healedCount === 0) return prev;

      const otherVideosMarks = prev.filter(
        tm => tm.videoId !== videoId && !(currentVideo?.youtubeId === videoId && tm.videoId === currentVideo.id)
      );
      const mergedThisVideo = [...healedBase, ...finalNew].sort((a, b) => a.time - b.time);
      const reindexedThisVideo = mergedThisVideo.map((tm, idx) => ({ ...tm, index: idx + 1 }));

      const updated = [...otherVideosMarks, ...reindexedThisVideo];
      StorageService.saveAllTrackmarks(updated);
      return updated;
    });

    return addedCount;
  }, [allTrackmarks, currentVideo]);

  const handleChaptersExtracted = useCallback(
    (
      videoId: string,
      videoTitle: string,
      chapters: { index: number; title: string; timeStr: string; time: number }[]
    ) => {
      const addedCount = handleImportChapters(videoId, videoTitle, chapters);
      if (addedCount > 0) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        showHud?.(`📍 챕터 ${addedCount}개 자동 등록`, '트랙마크로 바로 이동 가능');
        setStatus?.({
          text: `📍 챕터 ${addedCount}개가 트랙마크로 자동 등록되었습니다!`,
          level: 'success',
          autoDismissMs: 3500,
        });
      }
    },
    [handleImportChapters, setStatus, showHud]
  );

  const browserVideoTrackmarks = useMemo(() => {
    if (!browserDetectedVideoId) return [];
    return allTrackmarks
      .filter((tm) => tm.videoId === browserDetectedVideoId)
      .sort((a, b) => a.time - b.time);
  }, [allTrackmarks, browserDetectedVideoId]);

  return {
    allTrackmarks,
    setAllTrackmarks,
    currentTrackmarks,
    browserVideoTrackmarks,
    trackmarkModalVisible,
    setTrackmarkModalVisible,
    handleAddTrackmark,
    handleDeleteCurrentTrackmark,
    handleDeleteTrackmark,
    handleDeleteTrackmarks,
    handleSelectTrackmark,
    handlePlayTrackmark,
    handleImportChapters,
    handleChaptersExtracted,
  };
}
