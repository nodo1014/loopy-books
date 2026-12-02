/* eslint-disable react-hooks/set-state-in-effect */
import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  Modal,
  Text,
  TouchableOpacity,
  View,
  ScrollView,
  useWindowDimensions,
  Platform,
  StatusBar,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as VideoThumbnails from 'expo-video-thumbnails';
import * as Haptics from 'expo-haptics';
import {
  ExportedFileItem,
  HistoryItem,
  SentenceBookmark,
  Trackmark,
} from '../types';
import { useTheme } from '../theme';
import { formatTime } from '../data/videos';
import { findAutoMatchingSubtitle, isMatchingSubtitleName } from '../core/localMediaManager';
import {
  formatBytes,
  getFormatMeta,
  parseSizeToBytes,
  getFileDuration,
  parseDurationToSeconds,
  getEffectiveFileThumbnail,
  isValidImageThumbUri,
} from './libraryUtils';
import { resolvePlayableLocalUri } from '../core/localMediaUriResolver';
import { resolveAudioMetadataAndArtwork } from '../core/audioMetadataHelper';
import { StorageService } from '../services/storage';
import {
  inspectMedia,
  isAppleMediaConverterAvailable,
  MediaInspectResult,
} from '../core/appleMediaPipeline';
import { resolveLocalAudioSpec } from '../core/audioSpecHelper';
import { getStyles } from './library/LibraryFileDetailsModal.styles';
import { LibraryFileDetailsMoreSheet } from './library/LibraryFileDetailsMoreSheet';
import { LibraryCodecSpecsSection } from './library/LibraryCodecSpecsSection';
import { LibraryStudyMarksSection } from './library/LibraryStudyMarksSection';
import { LibraryFileSpecsSection } from './library/LibraryFileSpecsSection';
import { LibraryMediaPreviewCard } from './library/LibraryMediaPreviewCard';
import { LibraryNonMediaView } from './library/LibraryNonMediaView';

export interface LibraryFileDetailsModalProps {
  visible?: boolean;
  file: ExportedFileItem | null;
  copiedId?: string | null;
  onClose: () => void;
  onPlay?: (file: ExportedFileItem, startAt?: number) => void;
  onPairSubtitle?: (file: ExportedFileItem) => void;
  onUnpairSubtitle?: (file: ExportedFileItem) => void;
  onOpen?: (file: ExportedFileItem) => void;
  onShare?: (file: ExportedFileItem) => void;
  onCopy?: (file: ExportedFileItem) => void;
  onRename?: (file: ExportedFileItem) => void;
  onMove?: (file: ExportedFileItem) => void;
  onDelete?: (file: ExportedFileItem) => void;
  onPlayMedia?: (file: ExportedFileItem, specificSubtitle?: ExportedFileItem, startAt?: number) => void;
  onToggleFavorite?: (file: ExportedFileItem) => void;
  onAddToPlaylist?: (file: ExportedFileItem) => void;
  // 학습 메타데이터 & 시청 기록
  watchHistory?: HistoryItem[];
  bookmarks?: SentenceBookmark[];
  trackmarks?: Trackmark[];
  videoThumbnailUri?: string;
  allFiles?: ExportedFileItem[];
}

export function LibraryFileDetailsModal({
  visible = true,
  file,
  copiedId,
  onClose,
  onPlay,
  onPairSubtitle,
  onOpen,
  onShare,
  onCopy,
  onRename,
  onMove,
  onDelete,
  onPlayMedia,
  onToggleFavorite,
  onAddToPlaylist,
  watchHistory = [],
  bookmarks = [],
  trackmarks = [],
  videoThumbnailUri,
  allFiles = [],
}: LibraryFileDetailsModalProps) {
  const { colors, isDark } = useTheme();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  const insets = useSafeAreaInsets();
  // 노치(Notch) 및 다이내믹 아일랜드(Dynamic Island) 침범 방지 안전 여백 (세로 최소 54, 가로 및 좌우 safeArea 대응)
  const safeTop = Math.max(
    insets.top,
    Platform.OS === 'ios' ? (isLandscape ? 12 : 54) : (StatusBar.currentHeight || 28)
  );
  const safeBottom = Math.max(insets.bottom, Platform.OS === 'ios' ? 24 : 12);
  const safeLeft = Math.max(insets.left, 0);
  const safeRight = Math.max(insets.right, 0);

  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [mediaInfo, setMediaInfo] = useState<MediaInspectResult | null>(null);
  const [isInspecting, setIsInspecting] = useState(false);
  const [localVideoThumb, setLocalVideoThumb] = useState<string | null>(null);

  const styles = useMemo(() => getStyles(colors, isDark), [colors, isDark]);

  const isVideo = Boolean(file && (file.format === 'video' || file.mediaType === 'video'));
  const isAudio = Boolean(file && (file.format === 'audio' || file.mediaType === 'audio'));
  const isMedia = isVideo || isAudio;

  const ext = useMemo(() => {
    if (!file) return '';
    const cleanFileName = file.fileName.trim();
    if (cleanFileName.includes('.')) {
      const p = cleanFileName.split('.').pop();
      if (p) return p.toLowerCase().trim();
    }
    if (file.fileUri) {
      const cleanUri = file.fileUri.split('?')[0].split('#')[0];
      if (cleanUri.includes('.')) {
        const p = cleanUri.split('.').pop();
        if (p) return p.toLowerCase().trim();
      }
    }
    return (file.format || '').toLowerCase().trim();
  }, [file]);

  // 1. 네이티브 코덱 및 기술 정보 비동기 인스펙션 (오직 실제 기기 로컬 파일에 대해서만 수행)
  useEffect(() => {
    let isMounted = true;
    const targetUri = file?.fileUri;
    const isRealLocal = Boolean(
      targetUri &&
      (targetUri.startsWith('file://') || (targetUri.startsWith('/') && !targetUri.startsWith('//'))) &&
      !targetUri.startsWith('http://') &&
      !targetUri.startsWith('https://')
    );
    if (targetUri && isRealLocal && isAppleMediaConverterAvailable() && isMedia) {
      setIsInspecting(true);
      inspectMedia(targetUri)
        .then(async res => {
          if (isMounted && res.success) {
            let enriched = res;
            if (!res.bitrate && file) {
              try {
                const spec = await resolveLocalAudioSpec(
                  targetUri,
                  file.durationSeconds || res.duration,
                  file.fileSize,
                  file.fileName,
                  file
                );
                if (spec.bitrate) {
                  const num = parseInt(spec.bitrate, 10);
                  if (!isNaN(num) && num > 0) {
                    enriched = { ...res, bitrate: num * 1000 };
                  }
                }
              } catch {}
            }
            setMediaInfo(enriched);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (isMounted) setIsInspecting(false);
        });
    } else {
      setMediaInfo(null);
    }
    return () => {
      isMounted = false;
      setMediaInfo(null);
    };
  }, [file, isMedia]);

  // 2. 연관 자막 탐색 (수동 연결 우선, 없으면 동일 파일명 자동 매칭)
  const matchedSubtitle = useMemo(() => {
    if (!file || !allFiles || allFiles.length === 0) return undefined;
    if (file.pairedSubtitleId) {
      const paired = allFiles.find(f => f.id === file.pairedSubtitleId);
      if (paired && isMatchingSubtitleName(file.fileName, paired.fileName)) return paired;
    }
    return findAutoMatchingSubtitle(file.fileName, allFiles, file.folderId);
  }, [file, allFiles]);

  // 3. 시청 기록 조회
  const historyItem = useMemo(() => {
    if (!file || !watchHistory || watchHistory.length === 0) return null;
    return (
      watchHistory.find(h => {
        if (h.youtubeId === file.id || h.id === file.id) return true;
        if (file.youtubeId && h.youtubeId === file.youtubeId) return true;
        if (file.fileUri && h.localUri === file.fileUri) return true;
        return false;
      }) || null
    );
  }, [file, watchHistory]);

  // 4. 총 재생 시간 & 시청 진도율 계산
  const totalDuration = useMemo(() => {
    if (!file) return 0;
    if (file.durationSeconds && file.durationSeconds > 0) return file.durationSeconds;
    if (historyItem?.durationSeconds && historyItem.durationSeconds > 0) return historyItem.durationSeconds;
    if (mediaInfo?.duration && mediaInfo.duration > 0) return Math.round(mediaInfo.duration);
    const durStr = file.duration || historyItem?.duration;
    if (durStr) {
      return parseDurationToSeconds(durStr);
    }
    return 0;
  }, [file, historyItem, mediaInfo]);

  const resumeTime = useMemo(() => {
    if (historyItem?.lastTime && historyItem.lastTime > 3) {
      return Math.round(historyItem.lastTime);
    }
    return 0;
  }, [historyItem]);

  // 5. 해당 파일에 종속된 북마크 목록
  const fileBookmarks = useMemo(() => {
    if (!file || !bookmarks) return [];
    return bookmarks.filter(b => {
      if (b.videoId === file.id) return true;
      if (file.youtubeId && b.videoId === file.youtubeId) return true;
      return false;
    });
  }, [file, bookmarks]);

  // 6. 해당 파일에 종속된 트랙마크 목록
  const fileTrackmarks = useMemo(() => {
    if (!file || !trackmarks) return [];
    return trackmarks.filter(t => {
      if (t.videoId === file.id) return true;
      if (file.youtubeId && t.videoId === file.youtubeId) return true;
      return false;
    });
  }, [file, trackmarks]);

  // 7. 재생 콜백 통합
  const handlePlay = useCallback(
    (startAt: number = 0) => {
      if (!file) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      onClose();
      if (onPlayMedia) {
        onPlayMedia(file, matchedSubtitle, startAt);
      } else if (onPlay) {
        onPlay(file, startAt);
      }
    },
    [file, matchedSubtitle, onClose, onPlayMedia, onPlay]
  );

  // 8. 썸네일 동적 로딩 및 캡처 (비디오 프레임 캡처 & 오디오 앨범아트 추출)
  useEffect(() => {
    let isMounted = true;
    if (!file || !visible) return;

    // 이미 유효한 썸네일이 제공되었는지 확인
    const currentValidThumb = getEffectiveFileThumbnail(file, videoThumbnailUri);
    if (currentValidThumb) {
      return;
    }

    if (isVideo && file.fileUri) {
      resolvePlayableLocalUri(file.fileUri).then((resolvedUri) => {
        if (!isMounted || !resolvedUri) return;
        const durSec = totalDuration;
        let targetSeconds = 0;
        if (resumeTime > 3) {
          targetSeconds = resumeTime;
          if (durSec > 0 && targetSeconds > durSec - 1) {
            targetSeconds = Math.max(0, durSec - 2);
          }
        } else if (durSec > 185) {
          targetSeconds = 180;
        } else if (durSec > 0) {
          targetSeconds = Math.max(0, Math.floor(durSec * 0.3));
        } else {
          targetSeconds = 1;
        }

        VideoThumbnails.getThumbnailAsync(resolvedUri, {
          time: targetSeconds * 1000,
          quality: 0.8,
        })
          .then((res) => {
            if (isMounted && res.uri) {
              setLocalVideoThumb(res.uri);
              StorageService.updateExportedFile(file.id, { thumb: res.uri }).catch(() => {});
            }
          })
          .catch(() => {
            VideoThumbnails.getThumbnailAsync(resolvedUri, {
              time: 0,
              quality: 0.8,
            })
              .then((fallback) => {
                if (isMounted && fallback.uri) {
                  setLocalVideoThumb(fallback.uri);
                  StorageService.updateExportedFile(file.id, { thumb: fallback.uri }).catch(() => {});
                }
              })
              .catch(() => {});
          });
      });
    } else if (isAudio && file.fileUri) {
      resolveAudioMetadataAndArtwork(file, allFiles).then((meta) => {
        if (isMounted && meta.thumb && isValidImageThumbUri(meta.thumb)) {
          setLocalVideoThumb(meta.thumb);
          StorageService.updateExportedFile(file.id, {
            thumb: meta.thumb,
            artist: meta.artist || file.artist,
            album: meta.album || file.album,
            lyricsText: meta.lyricsText || file.lyricsText,
          }).catch(() => {});
        } else if (isMounted && historyItem?.thumb && isValidImageThumbUri(historyItem.thumb)) {
          setLocalVideoThumb(historyItem.thumb);
        }
      });
    }

    return () => {
      isMounted = false;
      setLocalVideoThumb(null);
    };
  }, [isVideo, isAudio, file, visible, videoThumbnailUri, resumeTime, totalDuration, allFiles, historyItem?.thumb]);

  const activeThumbnailUri = localVideoThumb || getEffectiveFileThumbnail(file, videoThumbnailUri);

  if (!file || !visible) return null;

  const meta = getFormatMeta(file.format);
  const fileDurationText = getFileDuration(file) || (totalDuration > 0 ? formatTime(totalDuration) : null);
  const fileSizeText = file.fileSize || formatBytes(parseSizeToBytes(file));

  const playActionButtons = (
    <View style={styles.playButtonsSection}>
      {/* ⭐️ 상단 섹션 타이틀: 어학 플레이어로 열기 안내 (미리보기와의 명확한 위계 분리) */}
      <View style={styles.playSectionHeader}>
        <Ionicons name="open-outline" size={13} color={colors.textSecondary} />
        <Text style={styles.playSectionHeaderText}>
          {isVideo ? '어학 영상 플레이어로 이동' : '어학 오디오 플레이어로 이동'}
        </Text>
      </View>

      {resumeTime > 0 ? (
        <View style={styles.dualPlayButtonsRow}>
          <TouchableOpacity
            style={styles.resumePlayBtn}
            onPress={() => handlePlay(resumeTime)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`플레이어로 이어보기, ${formatTime(resumeTime)}부터`}
          >
            <Ionicons name="play" size={16} color={isDark ? '#f4f4f5' : '#18181b'} />
            <Text style={styles.resumePlayBtnText} numberOfLines={1}>
              이어보기 ({formatTime(resumeTime)})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.restartPlayBtn}
            onPress={() => handlePlay(0)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="처음부터 플레이어로 열기"
          >
            <Ionicons name="reload" size={14} color={colors.textSecondary} />
            <Text style={styles.restartPlayBtnText} numberOfLines={1}>
              처음부터
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity
          style={styles.singlePlayBtn}
          onPress={() => handlePlay(0)}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="학습 플레이어로 열기"
        >
          <Ionicons name="play" size={17} color={isDark ? '#f4f4f5' : '#18181b'} />
          <Text style={styles.singlePlayBtnText}>
            {isVideo ? '처음부터 영상 재생' : '처음부터 음원 재생'}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );

  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="slide"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.container,
          {
            backgroundColor: colors.background,
            paddingTop: safeTop,
            paddingBottom: safeBottom,
            paddingLeft: safeLeft,
            paddingRight: safeRight,
          },
        ]}
      >
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

        {/* ──────────────── 1. 상단 네비게이션 바 ([뒤로]  상세 정보  [★] [⋯]) ──────────────── */}
        <View style={styles.navBar}>
          <TouchableOpacity
            style={styles.navBackBtn}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onClose();
            }}
            hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
            accessibilityLabel="뒤로 가기"
          >
            <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
            <Text style={styles.navBackText}>뒤로</Text>
          </TouchableOpacity>

          <Text style={styles.navTitle} numberOfLines={1}>
            상세 정보
          </Text>

          <View style={styles.navActionsRight}>
            {/* 즐겨찾기 토글 버튼 */}
            {isMedia && onToggleFavorite && (
              <TouchableOpacity
                style={styles.navIconBtn}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  onToggleFavorite(file);
                }}
                hitSlop={{ top: 16, bottom: 16, left: 12, right: 12 }}
                accessibilityLabel="즐겨찾기 토글"
              >
                <Ionicons
                  name={file.isFavorite ? 'star' : 'star-outline'}
                  size={22}
                  color={file.isFavorite ? '#d4af37' : colors.textMuted}
                />
              </TouchableOpacity>
            )}

            {/* 더보기 (···) 옵션 메뉴 */}
            <TouchableOpacity
              style={styles.navIconBtn}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setShowMoreOptions(true);
              }}
              hitSlop={{ top: 16, bottom: 16, left: 12, right: 16 }}
              accessibilityLabel="추가 옵션"
            >
              <Ionicons name="ellipsis-horizontal" size={22} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* ──────────────── 2. 본문 내용 (미디어 vs 비미디어) ──────────────── */}
        {!isMedia ? (
          <LibraryNonMediaView
            styles={styles}
            colors={colors}
            isDark={isDark}
            file={file}
            meta={meta}
            fileSizeText={fileSizeText}
            fileDurationText={fileDurationText}
            copiedId={copiedId}
            onClose={onClose}
            onOpen={onOpen}
            onShare={onShare}
            onCopy={onCopy}
            onMove={onMove}
            onDelete={onDelete}
          />
        ) : isLandscape ? (
          /* 🔄 가로 모드 (Landscape) : 좌우 2분할 덱 (Split 2-Column) */
          <View style={styles.landscapeContainer}>
            {/* 좌측 컬럼 (약 45%): 프리뷰, 재생 버튼 */}
            <ScrollView
              style={styles.landscapeLeftColumn}
              contentContainerStyle={styles.landscapeColumnContent}
              showsVerticalScrollIndicator={false}
            >
              <LibraryMediaPreviewCard
                styles={styles}
                colors={colors}
                isDark={isDark}
                isVideo={isVideo}
                file={file}
                activeThumbnailUri={activeThumbnailUri}
                mediaInfo={mediaInfo}
                meta={meta}
                fileDurationText={fileDurationText}
                fileSizeText={fileSizeText}
                resumeTime={resumeTime}
                onPlay={handlePlay}
              />
              {playActionButtons}
            </ScrollView>

            {/* 우측 컬럼 (약 55% 독립 스크롤): 북마크, 트랙마크, 파일 기본 정보, 코덱 및 사양 */}
            <ScrollView
              style={styles.landscapeRightColumn}
              contentContainerStyle={styles.landscapeColumnContent}
              showsVerticalScrollIndicator={false}
            >
              <LibraryStudyMarksSection
                styles={styles}
                colors={colors}
                fileBookmarks={fileBookmarks}
                fileTrackmarks={fileTrackmarks}
                onPlay={handlePlay}
              />
              <LibraryFileSpecsSection
                styles={styles}
                colors={colors}
                file={file}
                meta={meta}
                fileSizeText={fileSizeText}
                fileDurationText={fileDurationText}
              />
              <LibraryCodecSpecsSection
                styles={styles}
                colors={colors}
                isVideo={isVideo}
                mediaInfo={mediaInfo}
                isInspecting={isInspecting}
                ext={ext}
              />
            </ScrollView>
          </View>
        ) : (
          /* 📱 세로 모드 (Portrait) : 수직 단일 피드 (Single Column) */
          <ScrollView
            style={styles.scrollContainer}
            contentContainerStyle={styles.scrollContentContainer}
            showsVerticalScrollIndicator={false}
          >
            <LibraryMediaPreviewCard
              styles={styles}
              colors={colors}
              isDark={isDark}
              isVideo={isVideo}
              file={file}
              activeThumbnailUri={activeThumbnailUri}
              mediaInfo={mediaInfo}
              meta={meta}
              fileDurationText={fileDurationText}
              fileSizeText={fileSizeText}
              resumeTime={resumeTime}
              onPlay={handlePlay}
            />
            {playActionButtons}
            <LibraryStudyMarksSection
              styles={styles}
              colors={colors}
              fileBookmarks={fileBookmarks}
              fileTrackmarks={fileTrackmarks}
              onPlay={handlePlay}
            />
            <LibraryFileSpecsSection
              styles={styles}
              colors={colors}
              file={file}
              meta={meta}
              fileSizeText={fileSizeText}
              fileDurationText={fileDurationText}
            />
            <LibraryCodecSpecsSection
              styles={styles}
              colors={colors}
              isVideo={isVideo}
              mediaInfo={mediaInfo}
              isInspecting={isInspecting}
              ext={ext}
            />
          </ScrollView>
        )}

        {/* ──────────────── 3. 추가 옵션 하단 시트 모달 ([⋯] 탭 시 표시) ──────────────── */}
        <LibraryFileDetailsMoreSheet
          visible={showMoreOptions}
          file={file}
          isDark={isDark}
          colors={colors}
          styles={styles}
          isMedia={isMedia}
          onClose={() => setShowMoreOptions(false)}
          onParentClose={onClose}
          onPairSubtitle={onPairSubtitle}
          onAddToPlaylist={onAddToPlaylist}
          onRename={onRename}
          onMove={onMove}
          onShare={onShare}
          onCopy={onCopy}
          onDelete={onDelete}
        />
      </View>
    </Modal>
  );
}
